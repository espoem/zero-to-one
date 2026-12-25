import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestDatabase } from './utils/db.ts';

test('RLS WITH CHECK blocks cross-tenant INSERT even when role holds table INSERT privilege', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE ROLE app_tenant;
      CREATE TABLE tenant_rows (id INT PRIMARY KEY, tenant_id INT NOT NULL, note TEXT NOT NULL);
      ALTER TABLE tenant_rows ENABLE ROW LEVEL SECURITY;
      GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_rows TO app_tenant;
      CREATE POLICY tenant_iso ON tenant_rows FOR ALL TO app_tenant
        USING (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::int)
        WITH CHECK (tenant_id = NULLIF(current_setting('app.current_tenant', true), '')::int);
      SET ROLE app_tenant;
      SET app.current_tenant = '1';
      INSERT INTO tenant_rows VALUES (1, 1, 'ok');
    `);
    await assert.rejects(
      db.query("INSERT INTO tenant_rows VALUES (2, 2, 'cross-tenant');"),
      /row-level security policy/i,
    );
    await db.exec('RESET ROLE;');
  } finally {
    await db.close();
  }
});

test('RLS USING returns zero rows when session tenant GUC is unset while table owner bypasses without FORCE', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE ROLE reader_role;
      CREATE TABLE sec_notes (id INT PRIMARY KEY, tenant_id INT NOT NULL);
      INSERT INTO sec_notes VALUES (1, 10), (2, 20);
      ALTER TABLE sec_notes ENABLE ROW LEVEL SECURITY;
      GRANT SELECT ON sec_notes TO reader_role;
      CREATE POLICY p_read ON sec_notes FOR SELECT TO reader_role
        USING (tenant_id = NULLIF(current_setting('app.tenant_unset_demo', true), '')::int);
    `);

    const ownerRows = await db.query('SELECT * FROM sec_notes;');
    assert.equal(ownerRows.rows.length, 2);

    await db.exec('SET ROLE reader_role;');
    const roleRows = await db.query('SELECT * FROM sec_notes;');
    assert.equal(roleRows.rows.length, 0);
    await db.exec('RESET ROLE;');
  } finally {
    await db.close();
  }
});

test('SECURITY DEFINER routine pinned with search_path = pg_catalog, pg_temp ignores caller schema shadowing', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE SCHEMA trusted_app;
      CREATE SCHEMA attacker_schema;
      CREATE TABLE trusted_app.config (val TEXT NOT NULL);
      INSERT INTO trusted_app.config VALUES ('trusted');
      CREATE TABLE attacker_schema.config (val TEXT NOT NULL);
      INSERT INTO attacker_schema.config VALUES ('hijacked');

      CREATE FUNCTION trusted_app.read_safe() RETURNS TEXT
      LANGUAGE sql
      SECURITY DEFINER
      SET search_path = pg_catalog, pg_temp
      AS $$ SELECT val FROM trusted_app.config LIMIT 1; $$;

      SET search_path = attacker_schema, public;
    `);
    const res = await db.query<{ v: string }>('SELECT trusted_app.read_safe() AS v;');
    assert.equal(res.rows[0]!.v, 'trusted');
  } finally {
    await db.close();
  }
});
test('default_transaction_read_only and statement_timeout are settings that the session can change', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE customers (id int PRIMARY KEY, email text NOT NULL);
      INSERT INTO customers VALUES (1, 'ada@example.com'), (2, 'bob@example.com');
      CREATE ROLE assistant;
      GRANT SELECT, DELETE ON customers TO assistant;
      SET ROLE assistant;
      SET default_transaction_read_only = on;
      SET statement_timeout = '5s';
    `);
    const remove = 'DELETE FROM customers WHERE id = 2';
    await assert.rejects(db.query(remove), /read-only transaction/);
    await db.exec('SET default_transaction_read_only = off; SET statement_timeout = 0;');
    await db.query(remove);
    await db.exec('RESET ROLE');
    assert.deepEqual((await db.query('SELECT id FROM customers')).rows, [{ id: 1 }]);
  } finally {
    await db.close();
  }
});
test('a reader of a masked view cannot reach the table, but a SECURITY DEFINER function can write for it', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE customers (id int PRIMARY KEY, city text NOT NULL, email text NOT NULL);
      INSERT INTO customers VALUES (1, 'Brno', 'ada@example.com'), (2, 'Praha', 'bob@example.com');
      CREATE SCHEMA assistant_api;
      CREATE VIEW assistant_api.customers AS
        SELECT id, city, '***@' || split_part(email, '@', 2) AS email FROM customers;
      CREATE ROLE assistant;
      GRANT USAGE ON SCHEMA assistant_api TO assistant;
      GRANT SELECT ON assistant_api.customers TO assistant;
      CREATE FUNCTION remove_customer(customer int) RETURNS void LANGUAGE sql SECURITY DEFINER
        SET search_path = pg_catalog, public, pg_temp
        AS 'DELETE FROM public.customers WHERE id = customer';
      SET ROLE assistant;
    `);
    const visible = await db.query('SELECT * FROM assistant_api.customers WHERE id = 1');
    assert.deepEqual(visible.rows, [{ id: 1, city: 'Brno', email: '***@example.com' }]);
    await assert.rejects(db.query('SELECT email FROM public.customers'), /permission denied/);
    await assert.rejects(
      db.query("UPDATE assistant_api.customers SET city = 'x'"),
      /permission denied/,
    );

    await db.query('SELECT public.remove_customer(2)');
    assert.equal((await db.query('SELECT id FROM assistant_api.customers')).rows.length, 1);
    await db.exec(
      'RESET ROLE; REVOKE EXECUTE ON FUNCTION remove_customer FROM PUBLIC; SET ROLE assistant',
    );
    await assert.rejects(db.query('SELECT public.remove_customer(1)'), /permission denied/);
  } finally {
    await db.close();
  }
});
test('a tenant filter from a setting can be forged, and one from the login cannot', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE orders (id int PRIMARY KEY, tenant int NOT NULL);
      INSERT INTO orders VALUES (1, 1), (2, 2);
      CREATE TABLE tenant_logins (login name PRIMARY KEY, tenant int NOT NULL);
      INSERT INTO tenant_logins VALUES ('assistant_one', 1);
      CREATE VIEW by_setting WITH (security_barrier) AS
        SELECT id FROM orders WHERE tenant = current_setting('app.current_tenant')::int;
      CREATE VIEW by_login WITH (security_barrier) AS
        SELECT id FROM orders
        WHERE tenant = (SELECT tenant FROM tenant_logins WHERE login = session_user);
      CREATE ROLE assistant_one;
      GRANT SELECT ON by_setting, by_login TO assistant_one;
      SET app.current_tenant = '1';
      SET SESSION AUTHORIZATION assistant_one;
      SET app.current_tenant = '2';
    `);
    assert.deepEqual((await db.query('SELECT id FROM by_setting')).rows, [{ id: 2 }]);
    assert.deepEqual((await db.query('SELECT id FROM by_login')).rows, [{ id: 1 }]);
  } finally {
    await db.close();
  }
});
test('default privileges take EXECUTE on later functions away from PUBLIC', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE ROLE assistant;
      ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
      CREATE FUNCTION later() RETURNS int LANGUAGE sql AS 'SELECT 1';
      SET ROLE assistant;
    `);
    await assert.rejects(db.query('SELECT later()'), /permission denied for function/);
  } finally {
    await db.close();
  }
});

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

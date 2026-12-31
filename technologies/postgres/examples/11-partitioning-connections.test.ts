import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestDatabase } from './utils/db.ts';

test('partitioned table rejects PRIMARY KEY or UNIQUE constraint that omits the partition key', async () => {
  const db = await createTestDatabase();
  try {
    await assert.rejects(
      db.exec(`
        CREATE TABLE bad_part (
          id BIGINT PRIMARY KEY,
          event_date DATE NOT NULL
        ) PARTITION BY RANGE (event_date);
      `),
      /must include all partitioning columns/i,
    );
  } finally {
    await db.close();
  }
});

test('attaching a range partition fails when DEFAULT partition already holds overlapping rows', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE logs_p (id INT NOT NULL, day DATE NOT NULL) PARTITION BY RANGE (day);
      CREATE TABLE logs_p_default PARTITION OF logs_p DEFAULT;
      INSERT INTO logs_p VALUES (1, '2026-05-10');
    `);
    await assert.rejects(
      db.exec(`
        CREATE TABLE logs_p_2026 PARTITION OF logs_p
        FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');
      `),
      /default partition.*contains rows|updated partition constraint/i,
    );
  } finally {
    await db.close();
  }
});

test('SET LOCAL resets session GUC at transaction boundary matching safe PgBouncer transaction pooling', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      BEGIN;
      SET LOCAL app.tx_scope = 'tenant_42';
    `);
    const inside = await db.query<{ v: string | null }>(
      "SELECT current_setting('app.tx_scope', true) AS v;",
    );
    assert.equal(inside.rows[0]!.v, 'tenant_42');
    await db.exec('COMMIT;');

    const outside = await db.query<{ v: string | null }>(
      "SELECT current_setting('app.tx_scope', true) AS v;",
    );
    assert.ok(outside.rows[0]!.v === null || outside.rows[0]!.v === '');
  } finally {
    await db.close();
  }
});

test('a new column with a volatile default rewrites the table, a constant or stable one does not', async () => {
  const db = await createTestDatabase();
  const file = async (): Promise<number> => {
    const { rows } = await db.query<{ node: number }>(
      "SELECT pg_relation_filenode('wide') AS node",
    );
    return rows[0]!.node;
  };
  try {
    await db.exec('CREATE TABLE wide (id INT); INSERT INTO wide SELECT generate_series(1, 100)');
    const original = await file();
    await db.exec('ALTER TABLE wide ADD c INT DEFAULT 0, ADD created TIMESTAMPTZ DEFAULT now()');
    assert.equal(await file(), original);
    await db.exec('ALTER TABLE wide ADD token UUID DEFAULT gen_random_uuid()');
    assert.notEqual(await file(), original);
  } finally {
    await db.close();
  }
});

test('a NOT NULL constraint can be added as NOT VALID and validated later', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec('CREATE TABLE people (email TEXT); INSERT INTO people VALUES (NULL)');
    await db.exec('ALTER TABLE people ADD CONSTRAINT email_nn NOT NULL email NOT VALID');
    await assert.rejects(db.query('INSERT INTO people VALUES (NULL)'), { code: '23502' });
    await assert.rejects(db.query('ALTER TABLE people VALIDATE CONSTRAINT email_nn'), {
      code: '23502',
    });
    await db.exec(
      "UPDATE people SET email = 'a@example.com'; ALTER TABLE people VALIDATE CONSTRAINT email_nn",
    );
  } finally {
    await db.close();
  }
});

test('detaching a partition fails while another table references its rows, and afterwards the parent refuses its period', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE sales (id INT NOT NULL, day DATE NOT NULL, PRIMARY KEY (day, id)) PARTITION BY RANGE (day);
      CREATE TABLE sales_2025 PARTITION OF sales FOR VALUES FROM ('2025-01-01') TO ('2026-01-01');
      CREATE TABLE sales_2026 PARTITION OF sales FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');
      CREATE TABLE refunds (sale_day DATE, sale_id INT, FOREIGN KEY (sale_day, sale_id) REFERENCES sales);
      INSERT INTO sales VALUES (1, '2025-05-05'), (2, '2026-05-05');
      INSERT INTO refunds VALUES ('2025-05-05', 1);
    `);
    const detach = () => db.exec('ALTER TABLE sales DETACH PARTITION sales_2025');
    await assert.rejects(detach(), /violates foreign key constraint/i);

    await db.exec('DELETE FROM refunds');
    await detach();
    const left = await db.query<{ id: number }>('SELECT id FROM sales');
    assert.deepEqual(left.rows, [{ id: 2 }]);
    await assert.rejects(
      db.exec("INSERT INTO sales VALUES (3, '2025-06-06')"),
      /no partition of relation/i,
    );

    // The detached table is an ordinary table now and still accepts writes.
    await db.exec("INSERT INTO sales_2025 VALUES (3, '2025-06-06')");
    const old = await db.query<{ id: number }>('SELECT id FROM sales_2025 ORDER BY id');
    assert.deepEqual(old.rows, [{ id: 1 }, { id: 3 }]);
  } finally {
    await db.close();
  }
});

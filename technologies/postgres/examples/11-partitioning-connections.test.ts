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

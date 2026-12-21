import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestDatabase } from './utils/db.ts';

test('float8 0.1 + 0.2 diverges from 0.3 while numeric evaluates exact equality', async () => {
  const db = await createTestDatabase();
  try {
    const res = await db.query<{ float_eq: boolean; num_eq: boolean }>(
      'SELECT (0.1::float8 + 0.2::float8) = 0.3::float8 AS float_eq, (0.1::numeric + 0.2::numeric) = 0.3::numeric AS num_eq;',
    );
    assert.equal(res.rows[0]!.float_eq, false);
    assert.equal(res.rows[0]!.num_eq, true);
  } finally {
    await db.close();
  }
});

test('NOT VALID check constraint allows pre-existing violation while blocking new violating inserts', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE ledger_entries (id INT PRIMARY KEY, amount NUMERIC(10, 2) NOT NULL);
      INSERT INTO ledger_entries VALUES (1, -5.00);
      ALTER TABLE ledger_entries ADD CONSTRAINT chk_positive CHECK (amount > 0) NOT VALID;
    `);

    await assert.rejects(
      db.query('INSERT INTO ledger_entries VALUES (2, -1.00);'),
      /violates check constraint/i,
    );

    const meta = await db.query<{ convalidated: boolean }>(
      "SELECT convalidated FROM pg_constraint WHERE conname = 'chk_positive';",
    );
    assert.equal(meta.rows[0]!.convalidated, false);

    await assert.rejects(
      db.query('ALTER TABLE ledger_entries VALIDATE CONSTRAINT chk_positive;'),
      /violated by some row/i,
    );
  } finally {
    await db.close();
  }
});

test('aborted transaction does not recycle allocated sequence values leaving a permanent gap', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE seq_gap_demo (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        label TEXT NOT NULL
      );
      INSERT INTO seq_gap_demo (label) VALUES ('first');
    `);

    await assert.rejects(
      db.exec(`
        BEGIN;
        INSERT INTO seq_gap_demo (label) VALUES ('aborted');
        SELECT 1 / 0;
        COMMIT;
      `),
    );
    await db.exec('ROLLBACK;');

    await db.exec("INSERT INTO seq_gap_demo (label) VALUES ('after_abort');");
    const rows = await db.query<{ id: string; label: string }>(
      'SELECT id::text, label FROM seq_gap_demo ORDER BY id ASC;',
    );
    assert.deepEqual(
      rows.rows.map((r) => [Number(r.id), r.label]),
      [
        [1, 'first'],
        [3, 'after_abort'],
      ],
    );
  } finally {
    await db.close();
  }
});

test('PostgreSQL 18 virtual generated column computes on read and rejects direct inserts', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE virt_items (
        id INT PRIMARY KEY,
        price NUMERIC(10, 2) NOT NULL,
        qty INT NOT NULL,
        total NUMERIC(12, 2) GENERATED ALWAYS AS (price * qty) VIRTUAL
      );
      INSERT INTO virt_items (id, price, qty) VALUES (1, 12.50, 4);
    `);
    const res = await db.query<{ total: string }>('SELECT total FROM virt_items WHERE id = 1;');
    assert.equal(Number(res.rows[0]!.total), 50);

    await assert.rejects(
      db.query('INSERT INTO virt_items (id, price, qty, total) VALUES (2, 1, 1, 99);'),
      /cannot insert a non-DEFAULT value/i,
    );
  } finally {
    await db.close();
  }
});

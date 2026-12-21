import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestDatabase } from './utils/db.ts';

test('jsonb deduplicates repeated object keys keeping the last value while json preserves raw text', async () => {
  const db = await createTestDatabase();
  try {
    const res = await db.query<{ jb: Record<string, string>; jtext: string }>(
      `SELECT '{"status":"open","status":"closed"}'::jsonb AS jb, '{"status":"open","status":"closed"}'::json::text AS jtext;`,
    );
    assert.equal(res.rows[0]!.jb.status, 'closed');
    assert.match(res.rows[0]!.jtext, /"open".*"closed"/);
  } finally {
    await db.close();
  }
});

test('JSON_TABLE projects nested JSON arrays into typed relational rows', async () => {
  const db = await createTestDatabase();
  try {
    const res = await db.query<{ org: string; price: number }>(`
      SELECT jt.org, jt.price
      FROM JSON_TABLE(
        '{"org":"Acme","items":[{"price":40},{"price":120}]}'::jsonb,
        '$.items[*]'
        COLUMNS (
          org TEXT PATH '$.org',
          price INT PATH '$.price'
        )
      ) AS jt;
    `);
    assert.deepEqual(
      res.rows.map((r) => r.price),
      [40, 120],
    );
  } finally {
    await db.close();
  }
});

test('tsquery phrase operator <-> enforces adjacency and rejects reversed word order', async () => {
  const db = await createTestDatabase();
  try {
    const res = await db.query<{ forward_match: boolean; reversed_match: boolean }>(`
      SELECT
        to_tsvector('english', 'relational database systems') @@ to_tsquery('english', 'database <-> systems') AS forward_match,
        to_tsvector('english', 'relational systems database') @@ to_tsquery('english', 'database <-> systems') AS reversed_match;
    `);
    assert.equal(res.rows[0]!.forward_match, true);
    assert.equal(res.rows[0]!.reversed_match, false);
  } finally {
    await db.close();
  }
});

test('jsonb_path_ops GIN index cannot satisfy key-existence operator ? without fallback', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE docs (id INT PRIMARY KEY, body JSONB NOT NULL);
      INSERT INTO docs SELECT i, jsonb_build_object('tier', 'gold', 'n', i) FROM generate_series(1, 50) AS i;
      CREATE INDEX idx_docs_path ON docs USING gin (body jsonb_path_ops);
      SET enable_seqscan = off;
    `);
    const existPlan = await db.query<{ 'QUERY PLAN': string }>(
      "EXPLAIN SELECT * FROM docs WHERE body ? 'tier';",
    );
    const existText = existPlan.rows.map((r) => r['QUERY PLAN']).join('\n');
    assert.doesNotMatch(existText, /idx_docs_path/);

    const containPlan = await db.query<{ 'QUERY PLAN': string }>(
      `EXPLAIN SELECT * FROM docs WHERE body @> '{"tier":"gold"}'::jsonb;`,
    );
    const containText = containPlan.rows.map((r) => r['QUERY PLAN']).join('\n');
    assert.match(containText, /idx_docs_path/);
  } finally {
    await db.close();
  }
});

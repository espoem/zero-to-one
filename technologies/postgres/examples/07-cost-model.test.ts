import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_COST_PARAMS,
  NVME_COST_PARAMS,
  chooseScanMethod,
  estimateIndexScanCost,
  estimateSeqScanCost,
} from './lib/07-cost-model.ts';
import { createTestDatabase } from './utils/db.ts';

test('lowering random_page_cost from 4.0 to 1.1 flips planner cost choice from SeqScan to IndexScan', () => {
  const stats = {
    pages: 1000,
    tuples: 100_000,
    indexPages: 12,
    matchedTuples: 800,
    hitRatio: 0.2,
    correlation: 0.1,
  };
  const hdd = chooseScanMethod(stats, DEFAULT_COST_PARAMS);
  const nvme = chooseScanMethod(stats, NVME_COST_PARAMS);
  assert.equal(hdd.method, 'SeqScan');
  assert.equal(nvme.method, 'IndexScan');
  assert.equal(
    estimateSeqScanCost(stats, DEFAULT_COST_PARAMS),
    estimateSeqScanCost(stats, NVME_COST_PARAMS),
  );
  assert.ok(
    estimateIndexScanCost(stats, NVME_COST_PARAMS) <
      estimateIndexScanCost(stats, DEFAULT_COST_PARAMS),
  );
});

test('PostgreSQL 18 EXPLAIN ANALYZE includes Buffers output without specifying the BUFFERS option', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE buf_demo (id INT PRIMARY KEY, v INT);
      INSERT INTO buf_demo SELECT i, i FROM generate_series(1, 50) AS i;
    `);
    const plan = await db.query<{ 'QUERY PLAN': string }>(
      'EXPLAIN (ANALYZE) SELECT * FROM buf_demo;',
    );
    const text = plan.rows.map((r) => r['QUERY PLAN']).join('\n');
    assert.match(text, /Buffers:/);
  } finally {
    await db.close();
  }
});

test('extended statistics CREATE STATISTICS improves correlated column row estimate in catalog', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE fleet (id INT PRIMARY KEY, make TEXT NOT NULL, model TEXT NOT NULL);
      INSERT INTO fleet
      SELECT i,
             CASE WHEN i % 10 = 0 THEN 'Audi' ELSE 'Other' || (i % 10)::text END,
             CASE WHEN i % 10 = 0 THEN 'A4' ELSE 'Model' || (i % 10)::text END
      FROM generate_series(1, 1000) AS i;
      ANALYZE fleet;
    `);
    const before = await db.query<{ 'QUERY PLAN': string }>(
      "EXPLAIN (FORMAT JSON) SELECT * FROM fleet WHERE make = 'Audi' AND model = 'A4';",
    );
    const estBefore = (
      before.rows[0]!['QUERY PLAN'] as unknown as Array<{ Plan: { 'Plan Rows': number } }>
    )[0]!.Plan['Plan Rows'];

    await db.exec(`
      CREATE STATISTICS stats_fleet_mm (dependencies, mcv) ON make, model FROM fleet;
      ANALYZE fleet;
    `);
    const after = await db.query<{ 'QUERY PLAN': string }>(
      "EXPLAIN (FORMAT JSON) SELECT * FROM fleet WHERE make = 'Audi' AND model = 'A4';",
    );
    const estAfter = (
      after.rows[0]!['QUERY PLAN'] as unknown as Array<{ Plan: { 'Plan Rows': number } }>
    )[0]!.Plan['Plan Rows'];

    assert.ok(estBefore < 50, `expected independence underestimate before stats, got ${estBefore}`);
    assert.ok(
      estAfter >= 80 && estAfter <= 120,
      `expected ~100 rows after extended stats, got ${estAfter}`,
    );
  } finally {
    await db.close();
  }
});

/** 10,000 wide rows, four on a page. `a` and `b` have 500 and 499 values and are independent. */
const events = `
  CREATE TABLE events (id INT PRIMARY KEY, a INT, b INT, padding TEXT);
  INSERT INTO events
    SELECT g, g * 7 % 500, g * 11 % 499, repeat('x', 1800) FROM generate_series(1, 10000) AS g;
  CREATE INDEX events_a ON events (a);
  CREATE INDEX events_b ON events (b);
`;

test('the scan node follows the condition: index, index-only, bitmap, BitmapAnd, BitmapOr or sequential', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(events);
    await db.query('VACUUM ANALYZE events');
    const plan = async (query: string): Promise<string> =>
      (await db.query<{ 'QUERY PLAN': string }>(`EXPLAIN (COSTS OFF) ${query}`)).rows
        .map((row) => row['QUERY PLAN'])
        .join('\n');
    assert.match(await plan('SELECT * FROM events WHERE id = 5'), /^Index Scan using events_pkey/);
    assert.match(await plan('SELECT id FROM events WHERE id < 50'), /^Index Only Scan/);
    assert.match(await plan('SELECT * FROM events WHERE a = 5'), /^Bitmap Heap Scan/);
    assert.match(await plan('SELECT * FROM events WHERE a < 20 AND b < 20'), /BitmapAnd/);
    assert.match(await plan('SELECT * FROM events WHERE a = 5 OR b = 7'), /BitmapOr/);
    assert.match(await plan('SELECT * FROM events WHERE a < 450'), /^Seq Scan/);
    // The bitmap loses the order of the index.
    assert.match(await plan('SELECT * FROM events WHERE a < 20 ORDER BY a'), /^Sort[^]*Bitmap/);
  } finally {
    await db.close();
  }
});

test('a bitmap that exceeds work_mem turns lossy and rechecks every row of those pages', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(events);
    await db.query('VACUUM ANALYZE events');
    await db.exec('SET enable_seqscan = off; SET enable_indexscan = off');
    const run = async (memory: string): Promise<string> => {
      await db.exec(`SET work_mem = '${memory}'`);
      const { rows } = await db.query<{ 'QUERY PLAN': string }>(
        'EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) SELECT * FROM events WHERE a < 250',
      );
      return rows.map((row) => row['QUERY PLAN']).join('\n');
    };
    const enough = await run('4MB');
    assert.match(enough, /Heap Blocks: exact=\d+\n/);
    assert.doesNotMatch(enough, /Rows Removed by Index Recheck/);
    const small = await run('64kB');
    assert.match(small, /Rows Removed by Index Recheck: \d+/);
    assert.match(small, /Heap Blocks: exact=\d+ lossy=\d+/);
    for (const result of [enough, small]) assert.match(result, /actual rows=5000\.00/);
  } finally {
    await db.close();
  }
});
test('SELECT * reads the table and its TOAST data, and a new column breaks its prepared statement', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE documents (id int PRIMARY KEY, topic int NOT NULL, body text NOT NULL);
      ALTER TABLE documents ALTER body SET STORAGE EXTERNAL;
      INSERT INTO documents SELECT n, n % 100, repeat('x', 8000) FROM generate_series(1, 2000) n;
      CREATE INDEX documents_topic ON documents (topic, id);
    `);
    await db.exec('VACUUM ANALYZE documents');
    const plan = async (columns: string) => {
      const { rows } = await db.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN (ANALYZE, BUFFERS, SERIALIZE TEXT, COSTS OFF, TIMING OFF, SUMMARY OFF)
         SELECT ${columns} FROM documents WHERE topic = 7`,
      );
      const text = rows.map((row) => row['QUERY PLAN']).join('\n');
      return { text, serialization: Number(/output=(\d+)kB/.exec(text)?.[1]) };
    };
    const narrow = await plan('id');
    const wide = await plan('*');
    assert.match(narrow.text, /Index Only Scan/);
    assert.doesNotMatch(wide.text, /Index Only Scan/);
    assert.ok(narrow.serialization <= 1);
    assert.ok(wide.serialization >= 150, wide.text);

    await db.exec(`
      PREPARE all_columns AS SELECT * FROM documents WHERE id = 1;
      PREPARE one_column AS SELECT id FROM documents WHERE id = 1;
      ALTER TABLE documents ADD COLUMN note text;
    `);
    await assert.rejects(
      db.query('EXECUTE all_columns'),
      /cached plan must not change result type/,
    );
    assert.deepEqual((await db.query('EXECUTE one_column')).rows, [{ id: 1 }]);
  } finally {
    await db.close();
  }
});

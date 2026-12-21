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

import assert from 'node:assert/strict';
import test from 'node:test';
import { findDateIslands, findDateIslandsNaive } from './lib/04-gaps-and-islands.ts';
import { createTestDatabase } from './utils/db.ts';

test('findDateIslands matches naive gap-scan oracle across deterministic shuffled inputs with duplicates', () => {
  const cases: number[][] = [
    [],
    [5],
    [5, 5, 5],
    [1, 2, 3, 6, 7, 10, 10],
    [10, 2, 9, 1, 3, 8, 2, 11, 20, -3, -2, -1],
    [0, 2, 4, 6],
  ];
  for (const input of cases) {
    assert.deepEqual(findDateIslands(input), findDateIslandsNaive(input));
  }

  let seed = 1337;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed;
  };
  for (let trial = 0; trial < 50; trial += 1) {
    const len = nextRand() % 25;
    const arr: number[] = [];
    for (let i = 0; i < len; i += 1) arr.push(nextRand() % 20);
    assert.deepEqual(findDateIslands(arr), findDateIslandsNaive(arr));
  }
});

test('RANGE default frame merges peer timestamps while ROWS produces strictly incremental running sums', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE tx_peers (id INT PRIMARY KEY, ts INT NOT NULL, amount INT NOT NULL);
      INSERT INTO tx_peers VALUES (1, 10, 100), (2, 10, 200), (3, 20, 50);
    `);
    const res = await db.query<{ id: number; range_sum: string; rows_sum: string }>(`
      SELECT
        id,
        SUM(amount) OVER (ORDER BY ts) AS range_sum,
        SUM(amount) OVER (ORDER BY ts, id ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS rows_sum
      FROM tx_peers
      ORDER BY id;
    `);
    assert.deepEqual(
      res.rows.map((r) => [r.id, Number(r.range_sum), Number(r.rows_sum)]),
      [
        [1, 300, 100],
        [2, 300, 300],
        [3, 350, 350],
      ],
    );
  } finally {
    await db.close();
  }
});

test('recursive CTE CYCLE clause halts traversal on a 2-node directed cycle and flags is_cycle', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE edges (src INT, dst INT);
      INSERT INTO edges VALUES (1, 2), (2, 1);
    `);
    const res = await db.query<{ src: number; dst: number; is_cycle: boolean }>(`
      WITH RECURSIVE walk AS (
        SELECT src, dst FROM edges WHERE src = 1
        UNION ALL
        SELECT e.src, e.dst FROM edges e JOIN walk w ON e.src = w.dst
      )
      CYCLE dst SET is_cycle USING path
      SELECT src, dst, is_cycle FROM walk;
    `);
    assert.ok(res.rows.some((r) => r.is_cycle === true));
  } finally {
    await db.close();
  }
});

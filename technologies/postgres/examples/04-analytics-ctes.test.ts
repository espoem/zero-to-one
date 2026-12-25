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

test('LAG with IGNORE NULLS returns the last known reading', async () => {
  const db = await createTestDatabase();
  try {
    const { rows } = await db.query(`
      SELECT at, lag(temperature) OVER (ORDER BY at) AS plain,
             lag(temperature) IGNORE NULLS OVER (ORDER BY at) AS known
      FROM (VALUES (1, 20), (2, NULL), (3, NULL), (4, 23)) AS r(at, temperature)
      ORDER BY at
    `);
    assert.deepEqual(rows, [
      { at: 1, plain: null, known: null },
      { at: 2, plain: 20, known: 20 },
      { at: 3, plain: null, known: 20 },
      { at: 4, plain: null, known: 20 },
    ]);
  } finally {
    await db.close();
  }
});

test('a view shows new rows at once, a materialized view only after REFRESH', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE invoices (id INT PRIMARY KEY, seller INT NOT NULL, amount INT NOT NULL);
      INSERT INTO invoices VALUES (1, 1, 100), (2, 2, 50);
      CREATE VIEW live AS SELECT seller, sum(amount)::int AS total FROM invoices GROUP BY seller;
      CREATE MATERIALIZED VIEW stored AS SELECT * FROM live;
      CREATE INDEX invoices_seller ON invoices (seller);
      INSERT INTO invoices VALUES (3, 1, 7);
    `);
    const total = async (source: string): Promise<unknown> =>
      (await db.query<{ total: number }>(`SELECT total FROM ${source} WHERE seller = 1`)).rows[0]
        ?.total;
    assert.equal(await total('live'), 107);
    assert.equal(await total('stored'), 100);

    // The condition of the outer query reaches the table behind the view.
    await db.exec('SET enable_seqscan = off');
    const { rows } = await db.query('EXPLAIN SELECT * FROM live WHERE seller = 1');
    assert.match(JSON.stringify(rows), /invoices_seller.*Index Cond: \(seller = 1\)/);

    const refresh = 'REFRESH MATERIALIZED VIEW CONCURRENTLY stored';
    await assert.rejects(db.query(refresh), { code: '55000' });
    await db.exec('CREATE UNIQUE INDEX part ON stored (seller) WHERE total > 0');
    await assert.rejects(db.query(refresh), { code: '55000' });
    await db.exec('CREATE UNIQUE INDEX whole ON stored (seller)');
    await db.query(refresh);
    assert.equal(await total('stored'), 107);

    await db.exec('REFRESH MATERIALIZED VIEW stored WITH NO DATA');
    await assert.rejects(total('stored'), { code: '55000' });
    await assert.rejects(db.query(refresh), { code: '0A000' });
  } finally {
    await db.close();
  }
});

test('WITH CHECK OPTION rejects a row that the view would not show', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE tasks (id INT PRIMARY KEY, done BOOLEAN NOT NULL);
      CREATE VIEW open_tasks AS SELECT * FROM tasks WHERE NOT done;
      CREATE VIEW checked_tasks AS SELECT * FROM tasks WHERE NOT done WITH CHECK OPTION;
      INSERT INTO open_tasks VALUES (1, true);
    `);
    assert.equal((await db.query('SELECT * FROM open_tasks')).rows.length, 0);
    assert.equal((await db.query('SELECT * FROM tasks')).rows.length, 1);
    await assert.rejects(db.query('INSERT INTO checked_tasks VALUES (2, true)'), { code: '44000' });
  } finally {
    await db.close();
  }
});

test('both forms of relational division agree, except for an empty list and duplicates', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE candidates (id INT PRIMARY KEY);
      CREATE TABLE skills (candidate_id INT, skill TEXT);
      CREATE TABLE required (skill TEXT PRIMARY KEY);
      INSERT INTO candidates VALUES (1), (2), (3), (4);
      INSERT INTO skills VALUES (1, 'sql'), (1, 'go'), (1, 'rust'), (2, 'sql'), (2, 'sql'), (3, 'go');
      INSERT INTO required VALUES ('sql'), ('go');
    `);
    const ids = async (query: string): Promise<number[]> =>
      (await db.query<{ id: number }>(query)).rows.map((row) => row.id);
    const counted = (count: string): string => `
      SELECT s.candidate_id AS id FROM skills s JOIN required r ON r.skill = s.skill
      GROUP BY s.candidate_id
      HAVING ${count} = (SELECT count(*) FROM required) ORDER BY id`;
    const noneMissing = `
      SELECT c.id FROM candidates c
      WHERE NOT EXISTS (
        SELECT FROM required r WHERE NOT EXISTS (
          SELECT FROM skills s WHERE s.candidate_id = c.id AND s.skill = r.skill))
      ORDER BY c.id`;
    assert.deepEqual(await ids(counted('count(DISTINCT s.skill)')), [1]);
    assert.deepEqual(await ids(noneMissing), [1]);
    // Candidate 2 has the row 'sql' twice, and count(*) takes it for two skills.
    assert.deepEqual(await ids(counted('count(*)')), [1, 2]);

    await db.exec('DELETE FROM required');
    assert.deepEqual(await ids(counted('count(DISTINCT s.skill)')), []);
    assert.deepEqual(await ids(noneMissing), [1, 2, 3, 4]);
  } finally {
    await db.close();
  }
});

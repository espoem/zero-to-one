import assert from 'node:assert/strict';
import { createTestDatabase, logSuccess } from './utils/db.ts';

async function run(): Promise<void> {
  const db = await createTestDatabase();

  // Test 1: Recursive CTE Hierarchy
  await db.exec(`
    CREATE TABLE org (
      id INT PRIMARY KEY,
      manager_id INT REFERENCES org(id),
      name TEXT NOT NULL
    );

    INSERT INTO org VALUES 
      (1, NULL, 'CEO'),
      (2, 1, 'VP Tech'),
      (3, 1, 'VP Sales'),
      (4, 2, 'Lead Dev'),
      (5, 4, 'Junior Dev');
  `);

  const recurseResult = await db.query<{ name: string; depth: number }>(`
    WITH RECURSIVE org_tree AS (
      SELECT id, manager_id, name, 1 AS depth
      FROM org
      WHERE manager_id IS NULL
      UNION ALL
      SELECT o.id, o.manager_id, o.name, t.depth + 1
      FROM org o
      INNER JOIN org_tree t ON o.manager_id = t.id
    )
    SELECT name, depth FROM org_tree ORDER BY depth ASC, name ASC;
  `);

  assert.equal(recurseResult.rows.length, 5);
  assert.equal(recurseResult.rows[0]!.name, 'CEO');
  assert.equal(recurseResult.rows[0]!.depth, 1);
  assert.equal(recurseResult.rows[4]!.name, 'Junior Dev');
  assert.equal(recurseResult.rows[4]!.depth, 4);

  // Test 2: generate_series and Window Functions (Running Total & LAG)
  const windowResult = await db.query<{
    day_num: number;
    running_total: number;
    prev_val: number | null;
  }>(`
    WITH sales_data AS (
      SELECT s AS day_num, s * 100 AS daily_sales
      FROM generate_series(1, 5) AS s
    )
    SELECT 
      day_num,
      SUM(daily_sales) OVER (ORDER BY day_num ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) AS running_total,
      LAG(daily_sales) OVER (ORDER BY day_num) AS prev_val
    FROM sales_data;
  `);

  assert.equal(windowResult.rows.length, 5);
  assert.equal(Number(windowResult.rows[0]!.running_total), 100);
  assert.equal(
    Number(windowResult.rows[4]!.running_total),
    1500,
    'Sum of 100+200+300+400+500 = 1500',
  );
  assert.equal(windowResult.rows[0]!.prev_val, null);
  assert.equal(Number(windowResult.rows[1]!.prev_val), 100);

  // Test 3: Gaps and islands via ROW_NUMBER difference
  await db.exec(`
    CREATE TABLE daily_activity (
      activity_date DATE NOT NULL
    );
    INSERT INTO daily_activity(activity_date) VALUES
      ('2026-01-01'), ('2026-01-02'), ('2026-01-03'),
      ('2026-01-06'), ('2026-01-07'),
      ('2026-01-10'), ('2026-01-10');
  `);
  const islands = await db.query<{
    island_start: string;
    island_end: string;
    consecutive_days: string;
  }>(`
    WITH distinct_days AS (
      SELECT DISTINCT activity_date FROM daily_activity
    ),
    grouped AS (
      SELECT activity_date,
             activity_date - ROW_NUMBER() OVER (ORDER BY activity_date)::int AS island_key
      FROM distinct_days
    )
    SELECT MIN(activity_date)::text AS island_start,
           MAX(activity_date)::text AS island_end,
           COUNT(*)::text AS consecutive_days
    FROM grouped
    GROUP BY island_key
    ORDER BY island_start
  `);
  assert.deepEqual(
    islands.rows.map((r) => [r.island_start, r.island_end, Number(r.consecutive_days)]),
    [
      ['2026-01-01', '2026-01-03', 3],
      ['2026-01-06', '2026-01-07', 2],
      ['2026-01-10', '2026-01-10', 1],
    ],
  );

  // Test 4: DAU and cohort retention with parameterised activity predicate
  await db.exec(`
    CREATE TABLE events (
      user_id INT NOT NULL,
      occurred_at TIMESTAMPTZ NOT NULL,
      event TEXT NOT NULL
    );
    INSERT INTO events(user_id, occurred_at, event) VALUES
      (1, '2026-01-02T10:00:00Z', 'session_start'),
      (1, '2026-01-02T11:00:00Z', 'session_start'),
      (2, '2026-01-02T12:00:00Z', 'session_start'),
      (1, '2026-02-03T10:00:00Z', 'session_start'),
      (3, '2026-02-15T10:00:00Z', 'session_start'),
      (2, '2026-03-05T10:00:00Z', 'other_event');
  `);
  const dau = await db.query<{ day: string; dau: string }>(`
    SELECT date_trunc('day', occurred_at AT TIME ZONE 'UTC')::date::text AS day,
           COUNT(DISTINCT user_id)::text AS dau
    FROM events
    WHERE event = 'session_start'
    GROUP BY day
    ORDER BY day
  `);
  assert.deepEqual(
    dau.rows.map((r) => [r.day, Number(r.dau)]),
    [
      ['2026-01-02', 2],
      ['2026-02-03', 1],
      ['2026-02-15', 1],
    ],
  );

  const cohorts = await db.query<{
    cohort_month: string;
    period_index: number;
    active_users: string;
    cohort_size: string;
    retention: string;
  }>(`
    WITH first_seen AS (
      SELECT user_id,
             date_trunc('month', MIN(occurred_at) AT TIME ZONE 'UTC') AS cohort_month
      FROM events
      WHERE event = 'session_start'
      GROUP BY user_id
    ),
    activity AS (
      SELECT DISTINCT user_id,
             date_trunc('month', occurred_at AT TIME ZONE 'UTC') AS active_month
      FROM events
      WHERE event = 'session_start'
    ),
    cohort_sizes AS (
      SELECT cohort_month, COUNT(*)::int AS cohort_size
      FROM first_seen
      GROUP BY cohort_month
    )
    SELECT f.cohort_month::date::text AS cohort_month,
           ((EXTRACT(YEAR FROM a.active_month) - EXTRACT(YEAR FROM f.cohort_month)) * 12
            + (EXTRACT(MONTH FROM a.active_month) - EXTRACT(MONTH FROM f.cohort_month)))::int AS period_index,
           COUNT(DISTINCT a.user_id)::text AS active_users,
           cs.cohort_size::text AS cohort_size,
           (COUNT(DISTINCT a.user_id)::numeric / cs.cohort_size)::text AS retention
    FROM first_seen f
    JOIN activity a USING (user_id)
    JOIN cohort_sizes cs USING (cohort_month)
    GROUP BY f.cohort_month, period_index, cs.cohort_size
    ORDER BY cohort_month, period_index
  `);
  assert.deepEqual(
    cohorts.rows.map((r) => [
      r.cohort_month,
      r.period_index,
      Number(r.active_users),
      Number(r.cohort_size),
      Math.round(Number(r.retention) * 100) / 100,
    ]),
    [
      ['2026-01-01', 0, 2, 2, 1],
      ['2026-01-01', 1, 1, 2, 0.5],
      ['2026-02-01', 0, 1, 1, 1],
    ],
  );
  const churn = cohorts.rows.find((r) => r.cohort_month === '2026-01-01' && r.period_index === 1);
  assert.equal(Math.round((1 - Number(churn!.retention)) * 100) / 100, 0.5);
  logSuccess('04-advanced-sql-ctes-and-window-functions');
}

await run();

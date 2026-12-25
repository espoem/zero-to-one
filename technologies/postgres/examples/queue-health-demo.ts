/**
 * Runs one queue workload next to four kinds of reporting traffic and prints what VACUUM could not
 * remove. Takes about 40 seconds. Usage: npm run demo:queue
 */
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';

const config = {
  host: process.env.PGHOST ?? '127.0.0.1',
  port: Number(process.env.PGPORT ?? 5440),
  user: process.env.PGUSER ?? 'postgres',
  password: process.env.PGPASSWORD ?? 'postgrespassword',
  database: process.env.PGDATABASE ?? 'training_db',
};
const RUN_MS = 9000;
const REPORT_SECONDS = 2;
const BATCH = 100;

type Scenario = 'no reports' | 'gated reports' | 'overlapping reports' | 'one open transaction';

async function connect(): Promise<pg.Client> {
  const client = new pg.Client(config);
  await client.connect();
  return client;
}

async function report(client: pg.Client, gated: boolean): Promise<boolean> {
  await client.query('BEGIN');
  try {
    if (gated) {
      const { rows } = await client.query<{ ok: boolean }>(
        "SELECT pg_try_advisory_xact_lock(hashtext('analytics')) AS ok",
      );
      if (!rows[0]!.ok) return false;
    }
    await client.query('SELECT pg_sleep($1)', [REPORT_SECONDS]);
    return true;
  } finally {
    await client.query('COMMIT');
  }
}

async function run(scenario: Scenario) {
  const [producer, worker, observer] = [await connect(), await connect(), await connect()];
  await producer.query(`
    DROP TABLE IF EXISTS demo_jobs;
    CREATE TABLE demo_jobs (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      run_at timestamptz NOT NULL DEFAULT clock_timestamp()
    ) WITH (autovacuum_enabled = false);
    CREATE INDEX ON demo_jobs (run_at, id);
  `);

  const deadline = Date.now() + RUN_MS;
  const running = () => Date.now() < deadline;
  const retained: number[] = [];
  let jobs = 0;
  let reports = 0;

  observer.on('notice', ({ message }) => {
    const match = /(\d+) are dead but not yet removable/.exec(message ?? '');
    if (match) retained.push(Number(match[1]));
  });

  const produce = async () => {
    while (running()) {
      await producer.query('INSERT INTO demo_jobs SELECT FROM generate_series(1, $1::int)', [
        BATCH,
      ]);
      await sleep(20);
    }
  };
  const work = async () => {
    while (running()) {
      const { rowCount } = await worker.query(
        `DELETE FROM demo_jobs WHERE id = ANY (ARRAY(
           SELECT id FROM demo_jobs ORDER BY run_at, id LIMIT $1 FOR UPDATE SKIP LOCKED))`,
        [BATCH],
      );
      jobs += rowCount ?? 0;
      if (rowCount === 0) await sleep(5);
    }
  };
  const vacuum = async () => {
    while (running()) {
      await observer.query('VACUUM (VERBOSE) demo_jobs');
      await sleep(250);
    }
  };
  const analyse = async (index: number) => {
    const client = await connect();
    await sleep(index * 700);
    while (running()) {
      if (await report(client, scenario === 'gated reports')) reports += 1;
      await sleep(scenario === 'gated reports' ? 400 : 10);
    }
    await client.end();
  };
  const holdOpen = async () => {
    const client = await connect();
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await client.query('SELECT 1');
    await sleep(RUN_MS);
    await client.query('COMMIT');
    await client.end();
  };

  const startReporting = (): Promise<void>[] => {
    if (scenario === 'no reports') return [];
    if (scenario === 'one open transaction') return [holdOpen()];
    return [0, 1, 2].map(analyse);
  };

  await Promise.all([produce(), work(), vacuum(), ...startReporting()]);
  await producer.query('DROP TABLE demo_jobs');
  await Promise.all([producer.end(), worker.end(), observer.end()]);

  return {
    scenario,
    jobs,
    reports,
    'peak unremovable rows': Math.max(...retained),
    'final unremovable rows': retained.at(-1),
  };
}

const results = [];
for (const scenario of [
  'no reports',
  'gated reports',
  'overlapping reports',
  'one open transaction',
] as const) {
  results.push(await run(scenario));
}
console.table(results);

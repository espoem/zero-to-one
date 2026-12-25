import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import pg from 'pg';

const config = {
  host: process.env.PGHOST ?? '127.0.0.1',
  port: Number(process.env.PGPORT ?? 5440),
  user: process.env.PGUSER ?? 'postgres',
  password: process.env.PGPASSWORD ?? 'postgrespassword',
  database: process.env.PGDATABASE ?? 'training_db',
  connectionTimeoutMillis: 1500,
};

async function connect(): Promise<pg.Client> {
  const client = new pg.Client(config);
  // Tests terminate sessions on purpose; without a listener that would crash the process.
  client.on('error', () => {});
  await client.connect();
  return client;
}

const reachable = await connect().then(
  async (client) => {
    await client.end();
    return true;
  },
  () => false,
);
const skip = reachable
  ? false
  : `PostgreSQL not reachable on ${config.host}:${config.port}; run 'docker compose up -d'`;

const CLAIM = `SELECT id FROM queue_jobs WHERE status = 'pending'
  ORDER BY run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED`;

const LEASE = `UPDATE queue_jobs SET status = 'running', attempt = attempt + 1,
    lease_until = clock_timestamp() + $1::interval
  WHERE id = (${CLAIM}) RETURNING id, attempt`;

const REQUEUE_EXPIRED = `UPDATE queue_jobs SET status = 'pending', lease_until = NULL
  WHERE status = 'running' AND lease_until < clock_timestamp()`;

let admin: pg.Client;
const opened: pg.Client[] = [];

async function session(): Promise<pg.Client> {
  const client = await connect();
  opened.push(client);
  return client;
}

/** Runs VACUUM and returns how many dead rows it had to leave behind. */
async function deadButNotRemovable(): Promise<number> {
  let report = '';
  const listen = (notice: { message?: string }) => {
    report += `${notice.message ?? ''}\n`;
  };
  admin.on('notice', listen);
  await admin.query('VACUUM (VERBOSE) queue_jobs');
  admin.off('notice', listen);
  const match = /(\d+) are dead but not yet removable/.exec(report);
  assert.ok(match, `unexpected VACUUM report: ${report}`);
  return Number(match[1]);
}

async function claimBuffers(): Promise<number> {
  const { rows } = await admin.query<{ 'QUERY PLAN': [{ Plan: Record<string, number> }] }>(
    `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${CLAIM}`,
  );
  const plan = rows[0]!['QUERY PLAN'][0].Plan;
  return plan['Shared Hit Blocks']! + plan['Shared Read Blocks']!;
}

if (reachable) {
  before(async () => {
    admin = await connect();
  });
  beforeEach(async () => {
    await Promise.all(opened.splice(0).map((client) => client.end()));
    await admin.query(`
      DROP TABLE IF EXISTS queue_jobs;
      CREATE TABLE queue_jobs (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        run_at timestamptz NOT NULL DEFAULT clock_timestamp(),
        status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running')),
        attempt int NOT NULL DEFAULT 0,
        lease_until timestamptz,
        payload jsonb NOT NULL DEFAULT '{}'
      ) WITH (autovacuum_enabled = false);
      CREATE INDEX queue_jobs_fetch ON queue_jobs (run_at, id) WHERE status = 'pending';
      INSERT INTO queue_jobs (payload) SELECT '{}' FROM generate_series(1, 5000);
    `);
    await admin.query('VACUUM ANALYZE queue_jobs');
  });
  after(async () => {
    await Promise.all(opened.map((client) => client.end()));
    await admin.query('DROP TABLE IF EXISTS queue_jobs');
    await admin.end();
  });
}

test('idle READ COMMITTED reader does not hold back vacuum', { skip }, async () => {
  const reader = await session();
  await reader.query('BEGIN');
  await reader.query('SELECT count(*) FROM queue_jobs');
  await admin.query('DELETE FROM queue_jobs WHERE id <= 4000');
  assert.equal(await deadButNotRemovable(), 0);
});

test('idle REPEATABLE READ reader holds back vacuum until it ends', { skip }, async () => {
  const reader = await session();
  await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  await reader.query('SELECT count(*) FROM queue_jobs');
  await admin.query('DELETE FROM queue_jobs WHERE id <= 4000');
  assert.equal(await deadButNotRemovable(), 4000);
  await reader.query('COMMIT');
  assert.equal(await deadButNotRemovable(), 0);
});

test('worker holding FOR UPDATE during its job holds back vacuum', { skip }, async () => {
  const worker = await session();
  await worker.query('BEGIN');
  const { rows: pid } = await worker.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
  await worker.query('SELECT id FROM queue_jobs WHERE id = 5000 FOR UPDATE');
  const { rows: activity } = await admin.query(
    `SELECT state, backend_xid IS NOT NULL AS has_xid, backend_xmin IS NOT NULL AS has_snapshot
     FROM pg_stat_activity WHERE pid = $1`,
    [pid[0]!.pid],
  );
  assert.deepEqual(activity[0], {
    state: 'idle in transaction',
    has_xid: true,
    has_snapshot: false,
  });
  await admin.query('DELETE FROM queue_jobs WHERE id <= 4000');
  assert.equal(await deadButNotRemovable(), 4000);
});

test(
  'overlapping snapshots move the horizon in steps instead of freezing it',
  { skip },
  async () => {
    const [first, second] = [await session(), await session()];
    const snapshot = async (client: pg.Client) => {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await client.query('SELECT 1');
    };
    await snapshot(first);
    await admin.query('DELETE FROM queue_jobs WHERE id <= 1000');
    await snapshot(second);
    await admin.query('DELETE FROM queue_jobs WHERE id BETWEEN 1001 AND 3000');
    assert.equal(await deadButNotRemovable(), 3000);
    await first.query('COMMIT');
    assert.equal(await deadButNotRemovable(), 2000);
  },
);

test('claim query reads fewer buffers once the horizon is released', { skip }, async () => {
  const reader = await session();
  await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  await reader.query('SELECT 1');
  await admin.query('DELETE FROM queue_jobs WHERE id <= 4900');
  await deadButNotRemovable();
  const pinned = await claimBuffers();
  await reader.query('COMMIT');
  await deadButNotRemovable();
  const released = await claimBuffers();
  assert.ok(pinned > released * 3, `pinned=${pinned} released=${released}`);
});

test('two workers claim different jobs and a rollback returns the job', { skip }, async () => {
  const [a, b] = [await session(), await session()];
  await Promise.all([a.query('BEGIN'), b.query('BEGIN')]);
  const first = (await a.query<{ id: string }>(CLAIM)).rows[0]!.id;
  const second = (await b.query<{ id: string }>(CLAIM)).rows[0]!.id;
  assert.notEqual(first, second);
  await a.query('ROLLBACK');
  await b.query('ROLLBACK');
  assert.equal((await admin.query<{ id: string }>(CLAIM)).rows[0]!.id, first);
});

test('leased job leaves no open transaction and rejects a stale worker', { skip }, async () => {
  const [slow, rescuer] = [await session(), await session()];
  const lease = async (client: pg.Client, duration: string) =>
    (await client.query<{ id: string; attempt: number }>(LEASE, [duration])).rows[0]!;
  const finish = async (client: pg.Client, job: { id: string; attempt: number }) =>
    (
      await client.query('DELETE FROM queue_jobs WHERE id = $1 AND attempt = $2', [
        job.id,
        job.attempt,
      ])
    ).rowCount;

  const stale = await lease(slow, '-1 second');
  await admin.query('DELETE FROM queue_jobs WHERE id > 1000');
  assert.equal(await deadButNotRemovable(), 0);

  await admin.query(REQUEUE_EXPIRED);
  const current = await lease(rescuer, '1 minute');
  assert.equal(current.id, stale.id);
  assert.equal(current.attempt, stale.attempt + 1);
  assert.equal(await finish(slow, stale), 0);
  assert.equal(await finish(rescuer, current), 1);
});

test('advisory-lock gate admits one report at a time', { skip }, async () => {
  const [a, b] = [await session(), await session()];
  const enter = async (client: pg.Client) => {
    await client.query('BEGIN');
    const { rows } = await client.query<{ ok: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtext('analytics')) AS ok",
    );
    return rows[0]!.ok;
  };
  assert.equal(await enter(a), true);
  assert.equal(await enter(b), false);
  await b.query('ROLLBACK');
  await a.query('COMMIT');
  assert.equal(await enter(b), true);
});

test('transaction_timeout ends a transaction made of short statements', { skip }, async () => {
  const client = await session();
  await client.query("SET statement_timeout = '1s'");
  await client.query("SET transaction_timeout = '300ms'");
  await client.query('BEGIN');
  await assert.rejects(async () => {
    for (let i = 0; i < 20; i += 1) await client.query('SELECT pg_sleep(0.05)');
  }, /transaction timeout|Connection terminated|not queryable/);
});

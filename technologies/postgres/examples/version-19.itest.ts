import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';

const primary = {
  host: process.env.PGHOST ?? '127.0.0.1',
  port: Number(process.env.PGPORT ?? 5440),
  user: process.env.PGUSER ?? 'postgres',
  password: process.env.PGPASSWORD ?? 'postgrespassword',
  database: process.env.PGDATABASE ?? 'training_db',
  connectionTimeoutMillis: 1500,
};
const standby = { ...primary, port: Number(process.env.PGSTANDBYPORT ?? 5441) };

const opened: pg.Client[] = [];

async function connect(config: pg.ClientConfig = primary): Promise<pg.Client> {
  const client = new pg.Client(config);
  await client.connect();
  opened.push(client);
  return client;
}

async function skipUnless(config: pg.ClientConfig, name: string): Promise<string | false> {
  try {
    await connect(config);
    return false;
  } catch {
    return `${name} not reachable on ${config.host}:${config.port}; run 'docker compose up -d --wait'`;
  }
}

const skip = await skipUnless(primary, 'primary');
const skipStandby = skip || (await skipUnless(standby, 'standby'));

after(() => Promise.all(opened.map((client) => client.end())));

async function waitUntil(what: string, check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out: ${what}`);
    await sleep(50);
  }
}

test(
  'REPACK (CONCURRENTLY) keeps writes going, and an older snapshot sees an empty table',
  { skip },
  async () => {
    const admin = await connect();
    const writer = await connect();
    const report = await connect();
    await admin.query(`
    DROP TABLE IF EXISTS repack_orders, repack_other;
    CREATE TABLE repack_other (id INT);
    CREATE TABLE repack_orders (id INT PRIMARY KEY, version INT NOT NULL, payload TEXT);
    INSERT INTO repack_orders SELECT g, 0, repeat('x', 400) FROM generate_series(1, 200000) g;
    DELETE FROM repack_orders WHERE id % 4 <> 0;
  `);
    const size = async (): Promise<number> =>
      Number((await admin.query("SELECT pg_relation_size('repack_orders') AS s")).rows[0].s);
    const before = await size();

    // The snapshot is taken by reading another table, so the report holds no lock on this one.
    await report.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await report.query('SELECT count(*) FROM repack_other');

    let running = true;
    let writesDuringRepack = 0;
    const writes = (async () => {
      while (running) {
        await writer.query('UPDATE repack_orders SET version = version + 1 WHERE id = 4');
        writesDuringRepack += 1;
      }
    })();
    try {
      await admin.query('REPACK (CONCURRENTLY) repack_orders');
    } finally {
      running = false;
      await writes;
    }

    assert.ok(
      writesDuringRepack > 10,
      `only ${writesDuringRepack} writes finished during the rebuild`,
    );
    assert.ok((await size()) < before / 2);
    const now = await admin.query(
      'SELECT count(*)::int AS n, max(version) AS version FROM repack_orders',
    );
    assert.deepEqual(now.rows[0], { n: 50000, version: writesDuringRepack });

    const old = await report.query('SELECT count(*)::int AS n FROM repack_orders');
    assert.equal(old.rows[0].n, 0);
    await report.query('COMMIT');
    await admin.query('DROP TABLE repack_orders, repack_other');
  },
);

test('REPACK (CONCURRENTLY) refuses a table without a primary key', { skip }, async () => {
  const admin = await connect();
  await admin.query('DROP TABLE IF EXISTS repack_nokey; CREATE TABLE repack_nokey (id INT)');
  await assert.rejects(admin.query('REPACK (CONCURRENTLY) repack_nokey'));
  await admin.query('REPACK repack_nokey');
  await admin.query('DROP TABLE repack_nokey');
});

test(
  'WAIT FOR LSN times out while replay is paused and then makes the write visible',
  { skip: skipStandby },
  async () => {
    const writer = await connect();
    const reader = await connect(standby);
    await writer.query(
      'DROP TABLE IF EXISTS wait_demo; CREATE TABLE wait_demo (id INT PRIMARY KEY)',
    );
    const position = async (): Promise<string> =>
      (await writer.query('SELECT pg_current_wal_insert_lsn() AS lsn')).rows[0].lsn;
    const wait = async (lsn: string, timeout: string): Promise<string> =>
      (await reader.query(`WAIT FOR LSN '${lsn}' WITH (TIMEOUT '${timeout}', NO_THROW)`)).rows[0]
        .status;
    const count = async (): Promise<number> =>
      (await reader.query('SELECT count(*)::int AS n FROM wait_demo')).rows[0].n;

    assert.equal(await wait(await position(), '10s'), 'success');
    await reader.query('SELECT pg_wal_replay_pause()');
    let lsn: string;
    try {
      await waitUntil('replay is paused', async () => {
        const { rows } = await reader.query('SELECT pg_get_wal_replay_pause_state() AS state');
        return rows[0].state === 'paused';
      });
      await writer.query('INSERT INTO wait_demo VALUES (1)');
      lsn = await position();
      assert.equal(await wait(lsn, '200ms'), 'timeout');
      assert.equal(await count(), 0);
    } finally {
      await reader.query('SELECT pg_wal_replay_resume()');
    }
    assert.equal(await wait(lsn, '10s'), 'success');
    assert.equal(await count(), 1);

    // A snapshot held by the transaction could block replay, so the command is refused.
    await reader.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await count();
    await assert.rejects(reader.query(`WAIT FOR LSN '${lsn}'`));
    await reader.query('ROLLBACK');
    await writer.query('DROP TABLE wait_demo');
  },
);

test('sequences are copied on command and drift between two refreshes', { skip }, async () => {
  const admin = await connect();
  await admin.query('DROP DATABASE IF EXISTS seq_target WITH (FORCE)');
  await admin.query('CREATE DATABASE seq_target');
  const target = await connect({ ...primary, database: 'seq_target' });
  const last = async (): Promise<number> =>
    Number((await target.query('SELECT last_value FROM order_ids')).rows[0].last_value);
  try {
    await admin.query(`
      DROP PUBLICATION IF EXISTS all_sequences;
      DROP SEQUENCE IF EXISTS order_ids;
      CREATE SEQUENCE order_ids;
      SELECT setval('order_ids', 500);
      CREATE PUBLICATION all_sequences FOR ALL SEQUENCES;
    `);
    await target.query('CREATE SEQUENCE order_ids');
    // Publisher and subscriber share one server here, so the slot is created separately.
    await admin.query("SELECT pg_create_logical_replication_slot('seq_sub', 'pgoutput')");
    const level = await admin.query('SHOW effective_wal_level');
    assert.equal(level.rows[0].effective_wal_level, 'logical');
    assert.equal((await admin.query('SHOW wal_level')).rows[0].wal_level, 'replica');

    await target.query(`CREATE SUBSCRIPTION seq_sub
      CONNECTION 'host=127.0.0.1 user=postgres password=postgrespassword dbname=${primary.database}'
      PUBLICATION all_sequences WITH (create_slot = false)`);
    await waitUntil('first copy of the sequence', async () => (await last()) === 500);

    await admin.query("SELECT setval('order_ids', 900)");
    await sleep(1000);
    assert.equal(await last(), 500);

    await target.query('ALTER SUBSCRIPTION seq_sub REFRESH SEQUENCES');
    await waitUntil('second copy of the sequence', async () => (await last()) === 900);
  } finally {
    await target.query('DROP SUBSCRIPTION IF EXISTS seq_sub').catch(() => {});
    await target.end();
    opened.splice(opened.indexOf(target), 1);
    await admin.query('DROP DATABASE seq_target WITH (FORCE)');
    await admin.query('DROP PUBLICATION IF EXISTS all_sequences; DROP SEQUENCE order_ids');
  }
});

test('plan advice changes the join method without a change of the query', { skip }, async () => {
  const client = await connect();
  await client.query(`
    CREATE TEMP TABLE dim (id INT PRIMARY KEY);
    CREATE TEMP TABLE fact (id INT PRIMARY KEY, dim_id INT NOT NULL);
    INSERT INTO dim SELECT generate_series(1, 1000);
    INSERT INTO fact SELECT g, g % 1000 + 1 FROM generate_series(1, 50000) g;
    ANALYZE dim, fact;
    LOAD 'pg_plan_advice';
  `);
  const explain = async (): Promise<string> => {
    const { rows } = await client.query(
      'EXPLAIN (COSTS OFF, PLAN_ADVICE) SELECT * FROM fact f JOIN dim d ON f.dim_id = d.id',
    );
    return rows.map((row) => row['QUERY PLAN']).join('\n');
  };
  assert.match(await explain(), /Hash Join[\s\S]*Generated Plan Advice:[\s\S]*HASH_JOIN\(d\)/);
  await client.query("SET pg_plan_advice.advice = 'NESTED_LOOP_PLAIN(d)'");
  assert.match(await explain(), /Nested Loop/);
});

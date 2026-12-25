// Runs the migrations up to a given number: node migrate.ts [number]
import pg from 'pg';
import { type Migration, migrations } from './migrations.ts';

/** How long a change may wait for a lock. Every request that comes later waits behind it. */
const lockTimeout = '200ms';
const last = Number(process.argv[2] ?? migrations.length);

const owner = new pg.Client({
  connectionString: process.env.OWNER_URL ?? 'postgres://ledger_owner:owner@127.0.0.1:5442/ledger',
  application_name: 'migrate',
});

/** Repeats a step while a longer transaction holds the table. Between two tries requests run. */
async function retry(step: () => Promise<void>): Promise<void> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await step();
    } catch (error) {
      const locked = error instanceof pg.DatabaseError && error.code === '55P03';
      if (!locked || attempt === 100) throw error;
      console.log(`  a longer transaction holds the table, attempt ${attempt}`);
      await new Promise((resolve) => setTimeout(resolve, 100 + Math.random() * 200));
    }
  }
}

async function transaction(statements: () => Promise<void>): Promise<void> {
  await owner.query('BEGIN');
  try {
    await owner.query(`SET LOCAL lock_timeout = '${lockTimeout}'`);
    await statements();
    await owner.query('COMMIT');
  } catch (error) {
    await owner.query('ROLLBACK');
    throw error;
  }
}

async function buildIndex(name: string, on: string): Promise<void> {
  const { rows } = await owner.query<{ indisvalid: boolean }>(
    'SELECT indisvalid FROM pg_index WHERE indexrelid = to_regclass($1)',
    [name],
  );
  if (rows[0]?.indisvalid) return;
  // An interrupted build leaves an index that costs time on every write and helps no query.
  // IF NOT EXISTS would accept it.
  if (rows[0]) await owner.query(`DROP INDEX CONCURRENTLY ${name}`);
  await owner.query(`CREATE INDEX CONCURRENTLY ${name} ON ${on}`);
}

async function run(migration: Migration): Promise<void> {
  const done = () =>
    owner.query('INSERT INTO schema_migrations (name) VALUES ($1)', [migration.name]);
  if ('sql' in migration) {
    await retry(() =>
      transaction(async () => {
        await owner.query(migration.sql);
        await done();
      }),
    );
  } else if ('batch' in migration) {
    let changed: number | null;
    do {
      ({ rowCount: changed } = await owner.query(migration.batch));
    } while (changed);
    await done();
  } else {
    await buildIndex(migration.index, migration.on);
    await done();
  }
}

await owner.connect();
// Without this the server goes on with an index build after this process has died, and the next
// run waits for the advisory lock until the build ends.
await owner.query(`SET client_connection_check_interval = '500ms'`);
// Two deployments at once: the second one waits here and then finds nothing to do.
// It asks again and again instead of calling pg_advisory_lock. A waiting call holds a snapshot,
// and the index build of the first one waits for all older snapshots: a deadlock.
for (;;) {
  const { rows } = await owner.query<{ mine: boolean }>(
    `SELECT pg_try_advisory_lock(hashtext('ledger migrations')) AS mine`,
  );
  if (rows[0]!.mine) break;
  await new Promise((resolve) => setTimeout(resolve, 200));
}
await owner.query(
  'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, at TIMESTAMPTZ DEFAULT now())',
);
const { rows } = await owner.query<{ name: string }>('SELECT name FROM schema_migrations');
const applied = new Set(rows.map(({ name }) => name));
for (const migration of migrations.slice(0, last)) {
  if (applied.has(migration.name)) continue;
  console.log(migration.name);
  await run(migration);
}
await owner.end();

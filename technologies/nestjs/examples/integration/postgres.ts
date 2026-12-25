import { randomBytes } from 'node:crypto';
import { after, type TestContext } from 'node:test';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';

const server = process.env.POSTGRES_URL ?? 'postgres://postgres:postgres@127.0.0.1:55433/postgres';

async function onServer(statement: string): Promise<void> {
  const client = new pg.Client({ connectionString: server, connectionTimeoutMillis: 2_000 });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

const created: string[] = [];

// Not in `t.after`: these hooks run in the order in which they were added, so the database would
// disappear while the applications of the test still use it, and closing them can then hang.
after(async () => {
  for (const name of created) await onServer(`DROP DATABASE ${name} WITH (FORCE)`);
});

/** Creates an empty database for one test. Without a server, it skips the test. */
export async function emptyDatabase(t: TestContext): Promise<string | undefined> {
  const name = `test_${randomBytes(6).toString('hex')}`;
  try {
    await onServer(`CREATE DATABASE ${name}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ECONNREFUSED') throw error;
    t.skip('PostgreSQL does not run: docker compose up -d --wait');
    return undefined;
  }
  created.push(name);
  const url = new URL(server);
  url.pathname = name;
  return url.href;
}

export function connect(
  url: string,
  options: pg.PoolConfig = {},
): NodePgDatabase & { $client: pg.Pool } {
  const pool = new pg.Pool({ connectionString: url, max: 5, ...options });
  // A pool without this listener ends the process when the server closes an idle connection.
  pool.on('error', () => {});
  return drizzle(pool);
}

// Everything that talks to the database. Each function runs in one transaction for one tenant.
import pg from 'pg';

/** Which release this copy of the service is. A rename needs three, see the README. */
const releases = {
  1: { write: ['note'], read: 'note' },
  2: { write: ['note', 'description'], read: 'coalesce(description, note)' },
  3: { write: ['description'], read: 'description' },
} as const;
const release = releases[Number(process.env.RELEASE ?? 3) as keyof typeof releases];

export const pool = new pg.Pool({
  connectionString: process.env.APP_URL ?? 'postgres://ledger_app:app@127.0.0.1:5442/ledger',
  max: Number(process.env.POOL ?? 8),
});
// The pool listens to a connection only while it is idle. Without a listener of its own, one that
// breaks during a transaction ends the process, and with it all other requests.
pool.on('connect', (client) => client.on('error', (error) => console.error(error.message)));
// The pool reports the errors of idle connections again. Without a listener, it would throw.
pool.on('error', () => undefined);

export interface Order {
  readonly key: string;
  readonly source: number;
  readonly target: number;
  readonly amount: number;
  readonly description: string;
}
export type Outcome =
  | { readonly status: 'done' | 'repeated'; readonly id: string }
  | { readonly status: 'other request' | 'no such account' | 'not covered' };

export async function tenantOf(token: string): Promise<number | null> {
  const { rows } = await pool.query<{ id: number | null }>('SELECT tenant_of($1) AS id', [token]);
  return rows[0]!.id;
}

async function asTenant<T>(tenant: number, work: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // `true` limits the setting to this transaction. The next request gets the same connection.
    await db.query(`SELECT set_config('app.tenant', $1, true)`, [tenant]);
    const result = await work(db);
    await db.query('COMMIT');
    db.release();
    return result;
  } catch (error) {
    // If even the rollback fails, the connection is broken and the pool must not reuse it.
    await db.query('ROLLBACK').then(
      () => db.release(),
      () => db.release(true),
    );
    throw error;
  }
}

export async function transfer(tenant: number, order: Order): Promise<Outcome> {
  const { key, source, target, amount, description } = order;
  try {
    return await asTenant(tenant, async (db): Promise<Outcome> => {
      // The unique key decides which of two equal requests is the first one. The second waits
      // here until the first has ended, and then gets its row.
      const { rows } = await db.query<Record<string, string | number | boolean>>(
        `INSERT INTO transfers (tenant_id, request_key, source, target, amount, ${release.write.join()})
         VALUES ($1, $2, $3, $4, $5, ${release.write.map(() => '$6').join()})
         ON CONFLICT (tenant_id, request_key) DO SELECT
         RETURNING id, source, target, amount::float8 AS amount, old.id IS NULL AS created`,
        [tenant, key, source, target, amount, description],
      );
      const row = rows[0]!;
      const id = String(row.id);
      if (!row.created) {
        const same = row.source === source && row.target === target && row.amount === amount;
        return same ? { status: 'repeated', id } : { status: 'other request' };
      }
      // Always the smaller number first, so two opposite transfers cannot wait for each other.
      // NO KEY, because the foreign keys above already hold a KEY SHARE lock on both rows:
      // FOR UPDATE would conflict with the one of another transfer, and PostgreSQL would end one of them as a deadlock.
      await db.query('SELECT 1 FROM accounts WHERE id IN ($1, $2) ORDER BY id FOR NO KEY UPDATE', [
        source,
        target,
      ]);
      await db.query(
        `UPDATE accounts SET balance = balance + CASE id WHEN $1 THEN -$3::bigint ELSE $3 END
         WHERE id IN ($1, $2)`,
        [source, target, amount],
      );
      return { status: 'done', id };
    });
  } catch (error) {
    if (!(error instanceof pg.DatabaseError)) throw error;
    if (error.constraint === 'covered') return { status: 'not covered' };
    if (error.code === '23503') return { status: 'no such account' };
    throw error;
  }
}

export function accounts(tenant: number): Promise<object[]> {
  return asTenant(tenant, async (db) => {
    const { rows } = await db.query(
      'SELECT id, balance::float8 AS balance FROM accounts ORDER BY id',
    );
    return rows;
  });
}

/** One page of the transfers that left an account, oldest first. `after` is the last ID seen. A transfer that commits late can have a smaller ID. */
export function statement(tenant: number, account: number, after: string): Promise<object[]> {
  return asTenant(tenant, async (db) => {
    const { rows } = await db.query(
      `SELECT id, target, amount::float8 AS amount, ${release.read} AS description
       FROM transfers WHERE source = $1 AND id > $2 ORDER BY id LIMIT 100`,
      [account, after],
    );
    return rows;
  });
}

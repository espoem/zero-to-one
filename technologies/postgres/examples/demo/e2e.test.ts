import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { once } from 'node:events';
import { type IncomingMessage, request } from 'node:http';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { accounts, pool } from './ledger.ts';

const running = new Set<ChildProcess>();
const tokens = { 1: 'token-of-tenant-one', 2: 'token-of-tenant-two' } as const;
const startBalance = 10_000;
/** Two ordinary accounts and the cash account that money comes from. */
const [ada, ben, cash] = [1, 2, 3];

function node(file: string, args: string[], env: Record<string, string> = {}): ChildProcess {
  const child = spawn(process.execPath, [file, ...args], {
    cwd: import.meta.dirname,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  running.add(child);
  child.once('exit', () => running.delete(child));
  return child;
}
async function migrate(upTo: number): Promise<string> {
  const child = node('migrate.ts', [String(upTo)]);
  let output = '';
  child.stdout!.on('data', (chunk) => (output += chunk));
  const [code] = await once(child, 'close');
  assert.equal(code, 0, `migrate.ts ended with ${code}:\n${output}`);
  return output;
}
async function start(port: number, release: number, pool = 8): Promise<ChildProcess> {
  const env = { PORT: String(port), RELEASE: String(release), POOL: String(pool) };
  const child = node('server.ts', [], env);
  await new Promise<void>((resolve, reject) => {
    child.stdout!.on('data', (chunk) => String(chunk).includes('ready') && resolve());
    child.once('exit', (code) => reject(new Error(`the service ended with code ${code}`)));
  });
  return child;
}
async function stop(child: ChildProcess): Promise<void> {
  child.kill('SIGTERM');
  if (child.exitCode === null) await once(child, 'exit');
}
async function until(what: string, check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
    await sleep(50);
  }
}

type Tenant = keyof typeof tokens;
let keys = 0;
interface Sent {
  readonly port?: number;
  readonly key?: string;
  readonly tenant?: Tenant;
}
async function send(
  source: number | undefined,
  target: number | undefined,
  amount: number,
  { port = 4210, key = `key-${(keys += 1)}`, tenant = 1 }: Sent = {},
): Promise<{ status: number; id: string }> {
  const response = await fetch(`http://127.0.0.1:${port}/transfers`, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${tokens[tenant]}`, 'idempotency-key': key },
    body: JSON.stringify({ source, target, amount, description: `for ${key}` }),
  });
  const { id } = (await response.json()) as { id: string };
  return { status: response.status, id };
}
async function get<T>(path: string, tenant: Tenant = 1, port = 4210): Promise<T> {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${tokens[tenant]}` },
  });
  assert.equal(response.status, 200, `${path} answered ${response.status}`);
  return (await response.json()) as T;
}
type Account = { id: number; balance: number };
type Line = { id: string; amount: number; description: string };
const balances = async (tenant: Tenant = 1) =>
  (await get<Account[]>('/accounts', tenant)).map(({ balance }) => balance);

const owner = new pg.Client('postgres://ledger_owner:owner@127.0.0.1:5442/ledger');
const app = new pg.Client('postgres://ledger_app:app@127.0.0.1:5442/ledger');

const reports: pg.Client[] = [];
/** A connection for a long transaction. It ends after the tests, also when a test fails. */
async function longReport(): Promise<pg.Client> {
  const report = new pg.Client('postgres://ledger_owner:owner@127.0.0.1:5442/ledger');
  await report.connect();
  reports.push(report);
  return report;
}

/** Every balance must follow from the opening balance and the transfers. */
async function assertBooksAgree(): Promise<void> {
  const { rows } = await owner.query(
    `SELECT a.tenant_id, a.id, a.balance FROM accounts a
     WHERE a.balance <> CASE WHEN a.may_go_negative THEN 0 ELSE $1 END
       + (SELECT coalesce(sum(amount), 0) FROM transfers t
          WHERE t.tenant_id = a.tenant_id AND t.target = a.id)
       - (SELECT coalesce(sum(amount), 0) FROM transfers t
          WHERE t.tenant_id = a.tenant_id AND t.source = a.id)`,
    [startBalance],
  );
  assert.deepEqual(rows, []);
}

before(async () => {
  await migrate(1);
  await owner.connect();
  await app.connect();
  for (const [id, token] of Object.entries(tokens)) {
    await owner.query(`INSERT INTO tenants VALUES ($1, sha256(convert_to($2, 'UTF8')))`, [
      id,
      token,
    ]);
    await owner.query(
      'INSERT INTO accounts VALUES ($1, $3, $2, false), ($1, $4, $2, false), ($1, $5, 0, true)',
      [id, startBalance, ada, ben, cash],
    );
  }
  // The first release, as if the rename had not been planned yet.
  await start(4210, 1);
});
after(async () => {
  for (const child of running) child.kill('SIGKILL');
  await Promise.all([owner, app, pool, ...reports].map((client) => client.end()));
});

test('no policy makes an exception for the role of the service', async () => {
  const { rows } = await owner.query(
    `SELECT rolsuper, rolbypassrls, rolcreaterole,
            (SELECT count(*)::int FROM pg_class WHERE relowner = r.oid) AS owns,
            (SELECT count(*)::int FROM pg_auth_members WHERE member = r.oid) AS member_of
     FROM pg_roles r WHERE rolname = 'ledger_app'`,
  );
  assert.deepEqual(rows, [
    { rolsuper: false, rolbypassrls: false, rolcreaterole: false, owns: 0, member_of: 0 },
  ]);
  const open = await owner.query(
    `SELECT relname FROM pg_class
     WHERE relnamespace = 'ledger'::regnamespace AND relkind = 'r' AND NOT relrowsecurity
       AND has_any_column_privilege('ledger_app', oid, 'SELECT')`,
  );
  assert.deepEqual(open.rows, []);
});

test('without a tenant the service role sees nothing, also on a connection that had one', async () => {
  const visible = async () =>
    (await pool.query('SELECT count(*)::int AS n FROM accounts')).rows[0].n;
  assert.equal(await visible(), 0);
  assert.equal((await accounts(1)).length, 3);
  assert.equal(pool.totalCount, 1, 'the check below must use the same connection');
  assert.equal(await visible(), 0);
});

test('a tenant can neither see nor use the accounts of another one', async () => {
  const { status, id } = await send(ada, ben, 5, { tenant: 2 });
  assert.equal(status, 201);
  assert.deepEqual(await balances(1), [startBalance, startBalance, 0]);
  assert.deepEqual(await balances(2), [startBalance - 5, startBalance + 5, 0]);
  assert.deepEqual(await get<Line[]>(`/accounts/${ada}/statement`, 1), []);
  assert.deepEqual(
    (await get<Line[]>(`/accounts/${ada}/statement`, 2)).map((line) => line.id),
    [id],
  );
  // Account 77 belongs to tenant 2 only. For the owner no policy applies, the key still holds.
  await owner.query('INSERT INTO accounts VALUES (2, 77, 10000)');
  assert.equal((await send(ada, 77, 5)).status, 404);
  await assert.rejects(
    owner.query(
      `INSERT INTO transfers (tenant_id, request_key, source, target, amount, note)
       VALUES (1, 'by hand', 1, 77, 5, '')`,
    ),
    { code: '23503' },
  );
  const wrong = await fetch('http://127.0.0.1:4210/accounts', {
    headers: { authorization: 'Bearer nobody' },
  });
  assert.equal(wrong.status, 401);
});

test('the service role cannot change or delete a transfer, or set a balance rule', async () => {
  for (const sql of [
    'UPDATE transfers SET amount = 1',
    'DELETE FROM transfers',
    'UPDATE accounts SET may_go_negative = true',
    'SELECT * FROM tenants',
  ])
    await assert.rejects(app.query(sql), { code: '42501' }, sql);
});

test('a request that is sent many times at once moves the money once', async () => {
  const [before] = await balances();
  const answers = await Promise.all(
    Array.from({ length: 20 }, () => send(ada, ben, 7, { key: 'same' })),
  );
  assert.deepEqual(answers.map(({ status }) => status).sort(), [...Array(19).fill(200), 201]);
  assert.equal(new Set(answers.map(({ id }) => id)).size, 1);
  assert.equal((await balances())[0], before! - 7);
  assert.equal((await send(ada, ben, 8, { key: 'same' })).status, 422);
  // Another tenant may use the same key for a payment of its own.
  assert.equal((await send(ada, ben, 8, { key: 'same', tenant: 2 })).status, 201);
});

test('opposite transfers at the same time neither deadlock nor lose money', async () => {
  for (let round = 0; round < 10; round += 1) {
    const answers = await Promise.all(
      Array.from({ length: 40 }, (_, i) => (i % 2 ? send(ada, ben, 3) : send(ben, ada, 2))),
    );
    assert.deepEqual([...new Set(answers.map(({ status }) => status))], [201]);
  }
  await assertBooksAgree();
});

test('an account cannot be overdrawn, however many requests try at once', async () => {
  const [balance] = await balances();
  const part = Math.floor(balance! / 4);
  const answers = await Promise.all(Array.from({ length: 12 }, () => send(ada, ben, part)));
  assert.equal(answers.filter(({ status }) => status === 201).length, 4);
  assert.equal(answers.filter(({ status }) => status === 409).length, 8);
  assert.equal((await balances())[0], balance! - 4 * part);
  // A refused transfer leaves no line, and the cash account may go below zero.
  assert.equal((await send(cash, ada, 9_000)).status, 201);
  await assertBooksAgree();
});

test('a wrong request gets 400', async () => {
  for (const [source, target, amount] of [
    [ada, ada, 1],
    [ada, ben, 0],
    [ada, ben, -5],
    [ada, ben, 1.5],
    [ada, undefined, 1],
    [ada, ben, 2 ** 40],
  ] as const)
    assert.equal((await send(source, target, amount)).status, 400);
});

test('a migration behind a long report gives up its place, so requests go on', async () => {
  const report = await longReport();
  await report.query('BEGIN');
  await report.query('SELECT count(*) FROM transfers');
  const migration = migrate(2);
  const times: number[] = [];
  const end = Date.now() + 2_000;
  while (Date.now() < end) {
    const begin = performance.now();
    assert.equal((await send(cash, ada, 1)).status, 201);
    times.push(performance.now() - begin);
  }
  await report.query('COMMIT');
  assert.match(await migration, /attempt 1/);
  assert.ok(Math.max(...times) > 50, 'the migration never waited, so the test shows nothing');
  assert.ok(Math.max(...times) < 1_500, `a request waited ${Math.max(...times)} ms`);
});

test('a rename in three releases loses no request, although old and new copies run together', async () => {
  let open = true;
  let sent = 0;
  const copies = [4210];
  // Writes and reads go to all copies of the service during the whole time.
  const traffic = Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let i = 0; open; i += 1) {
        const port = copies[i % copies.length]!;
        const { status, id } = await send(cash, ben, 1, { port });
        assert.equal(status, 201, `port ${port}`);
        sent += 1;
        const reader = copies[(i + 1) % copies.length]!;
        const page = await get<Line[]>(
          `/accounts/${cash}/statement?after=${id.slice(0, 24)}000000000000`,
          1,
          reader,
        );
        const line = page.find((each) => each.id === id);
        assert.match(
          line?.description ?? 'missing',
          /^for key-/,
          `written ${port}, read ${reader}`,
        );
      }
    }),
  );
  const change = (async () => {
    const together = () => sleep(400);
    // First no new requests, then the end, as a load balancer does it.
    const retire = async (oldest: ChildProcess): Promise<void> => {
      copies.shift();
      await sleep(200);
      await stop(oldest);
    };
    const first = [...running].find((child) => child.spawnargs.includes('server.ts'))!;
    const second = await start(4211, 2);
    copies.push(4211);
    await together();
    await retire(first);
    await migrate(7);
    const third = await start(4212, 3);
    copies.push(4212);
    await together();
    await retire(second);
    await migrate(8);
    await together();
    await start(4210, 3);
    copies.push(4210);
    await retire(third);
  })().finally(() => (open = false));
  // Both must end before the test does, or a copy would start after the cleanup.
  for (const result of await Promise.allSettled([traffic, change]))
    if (result.status === 'rejected') throw result.reason;

  assert.ok(sent > 100, `only ${sent} requests`);
  const { rows } = await owner.query(
    `SELECT count(*)::int AS n FROM transfers WHERE description IS DISTINCT FROM 'for ' || request_key`,
  );
  assert.equal(rows[0].n, 0);
  await assertBooksAgree();
});

test('a migration that is killed while it builds an index can run again', async () => {
  await owner.query('DROP INDEX transfers_source');
  await owner.query(`DELETE FROM schema_migrations WHERE name LIKE '004%'`);
  // CREATE INDEX CONCURRENTLY waits for older transactions. This one keeps it busy.
  const report = await longReport();
  await report.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
  await report.query('SELECT count(*) FROM transfers');
  const valid = async (): Promise<boolean | undefined> =>
    (
      await owner.query(
        `SELECT indisvalid FROM pg_index WHERE indexrelid = to_regclass('transfers_source')`,
      )
    ).rows[0]?.indisvalid;

  const killed = node('migrate.ts', []);
  await until('the unfinished index exists', async () => (await valid()) === false);
  killed.kill('SIGKILL');
  await until('the server has noticed', async () => {
    const { rows } = await owner.query(
      `SELECT 1 FROM pg_stat_activity WHERE application_name = 'migrate'`,
    );
    return rows.length === 0;
  });
  assert.equal(await valid(), false);
  // Writes still work, also when they already have to maintain the unfinished index.
  assert.equal((await send(cash, ada, 1)).status, 201);
  await report.query('COMMIT');

  assert.match(await migrate(8), /004/);
  assert.equal(await valid(), true);
  assert.equal(await migrate(8), '');
});

test('two deployments at the same time run each step once', async () => {
  await owner.query('DROP INDEX transfers_source');
  await owner.query(`DELETE FROM schema_migrations WHERE name LIKE '004%'`);
  const outputs = await Promise.all([migrate(8), migrate(8), migrate(8)]);
  assert.equal(outputs.filter((output) => output.includes('004')).length, 1);
});

test('a character that arrives in two pieces stays whole', async () => {
  const body = Buffer.from(
    JSON.stringify({ source: cash, target: ada, amount: 1, description: 'žluť' }),
  );
  const middle = body.indexOf('ž') + 1;
  const outgoing = request('http://127.0.0.1:4210/transfers', {
    method: 'POST',
    headers: { authorization: `Bearer ${tokens[1]}`, 'idempotency-key': 'two pieces' },
  });
  outgoing.write(body.subarray(0, middle));
  await sleep(100);
  outgoing.end(body.subarray(middle));
  const [response] = (await once(outgoing, 'response')) as [IncomingMessage];
  response.resume();
  assert.equal(response.statusCode, 201);
  const { rows } = await owner.query(
    `SELECT description FROM transfers WHERE tenant_id = 1 AND request_key = 'two pieces'`,
  );
  assert.deepEqual(rows, [{ description: 'žluť' }]);
});

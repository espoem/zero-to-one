import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { after, before, beforeEach, test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';

const server = 'postgres://postgres:postgres@127.0.0.1:55433';
const [first, second] = ['http://127.0.0.1:4310', 'http://127.0.0.1:4311'] as const;
const database = new pg.Pool({ connectionString: `${server}/demo` });
database.on('error', () => {}); // one test closes all connections
const environment = {
  ...process.env,
  DATABASE_URL: `${server}/demo`,
  TOKEN_KEY: 'only-for-this-demo-0123456789abcdef',
  SHUTDOWN_DELAY_MS: '600',
  LEASE_MS: '3000',
  MAIL_URL: '',
};

interface Mail {
  key: string;
  topic: string;
  booking: number;
}

/** A mail service. A test can let it fail or do something when a mail comes. */
const mails: Mail[] = [];
let onMail: (mail: Mail) => number = () => 204;
const mailServer = createServer(async (request, response) => {
  const mail = {
    ...(JSON.parse((await request.toArray()).join('')) as Omit<Mail, 'key'>),
    key: String(request.headers['idempotency-key']),
  };
  const status = onMail(mail);
  if (status < 300) mails.push(mail);
  response.writeHead(status).end();
});

function start(t: TestContext | undefined, name: string, more = {}): ChildProcess {
  const child = spawn(process.execPath, [join(import.meta.dirname, `${name}.js`)], {
    env: { ...environment, ...more },
    stdio: 'inherit',
  });
  children.push(child);
  t?.after(() => stop(child, 'SIGKILL'));
  return child;
}
const children: ChildProcess[] = [];

async function stop(child: ChildProcess, signal: NodeJS.Signals): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill(signal);
  await once(child, 'exit', { signal: AbortSignal.timeout(20_000) });
}

async function until(what: string, isTrue: () => Promise<boolean>, limit = 20_000): Promise<void> {
  const end = Date.now() + limit;
  while (!(await isTrue())) {
    assert.ok(Date.now() < end, `not in time: ${what}`);
    await sleep(50);
  }
}

const statusOf = (url: string): Promise<number> =>
  fetch(url).then(
    (answer) => answer.status,
    () => 0,
  );
const isReady = async (url: string): Promise<boolean> =>
  (await statusOf(`${url}/health/ready`)) === 200;

const tokens: Record<string, string> = {};

function call(
  method: string,
  url: string,
  user?: string,
  body?: unknown,
  key?: string,
): Promise<Response> {
  return fetch(url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(user && { authorization: `Bearer ${tokens[user]}` }),
      ...(key && { 'idempotency-key': key }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

let keys = 0;
/** One hour in a room. Slot 0 is the first hour of 1 May 2030. */
function book(url: string, user: string, slot: number, roomId = 1, key = `request-${++keys}`) {
  const startsAt = new Date(Date.UTC(2030, 4, 1, slot));
  const endsAt = new Date(Date.UTC(2030, 4, 1, slot + 1));
  return call('POST', `${url}/bookings`, user, { roomId, startsAt, endsAt }, key);
}

async function reportedMinutes(): Promise<number> {
  const { rows } = await database.query('SELECT coalesce(sum(minutes), 0)::int n FROM room_days');
  return rows[0].n;
}
async function waiting(): Promise<number> {
  const { rows } = await database.query('SELECT count(*)::int n FROM nest_outbox.messages');
  return rows[0].n;
}
const drained = async (): Promise<boolean> => (await waiting()) === 0;

before(async () => {
  mailServer.listen(0, '127.0.0.1');
  await once(mailServer, 'listening');
  environment.MAIL_URL = `http://127.0.0.1:${(mailServer.address() as AddressInfo).port}/mails`;

  const admin = new pg.Client({ connectionString: `${server}/postgres` });
  await admin.connect();
  await admin.query('DROP DATABASE IF EXISTS demo WITH (FORCE)');
  await admin.query('CREATE DATABASE demo');
  await admin.end();
  const [code] = await once(start(undefined, 'migrate'), 'exit');
  assert.equal(code, 0);

  start(undefined, 'api', { PORT: '4310' });
  start(undefined, 'api', { PORT: '4311' });
  await until('both processes are ready', async () => {
    return (await isReady(first)) && (await isReady(second));
  });
  for (const user of ['ada', 'bob', 'eve']) {
    const body = { email: `${user}@example.com`, password: 'correct horse' };
    const answer = await call('POST', `${first}/auth/token`, undefined, body);
    assert.equal(answer.status, 200);
    tokens[user] = ((await answer.json()) as { accessToken: string }).accessToken;
  }
});

after(async () => {
  await Promise.all(children.map((child) => stop(child, 'SIGKILL')));
  mailServer.closeAllConnections();
  mailServer.close();
  await database.end();
});

beforeEach(async () => {
  await database.query('TRUNCATE bookings, room_days, nest_outbox.messages, nest_outbox.inbox');
  mails.length = 0;
  onMail = () => 204;
});

// Many rounds, because PostgreSQL can meet such requests in different orders.
test('of ten requests for one hour on two processes, one gets the room', async () => {
  for (let slot = 0; slot < 100; slot += 1) {
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        book(i % 2 ? first : second, i % 3 ? 'ada' : 'bob', slot),
      ),
    );
    const statuses = answers.map(({ status }) => status).toSorted();
    assert.deepEqual(statuses, [201, ...Array.from({ length: 9 }, () => 409)]);
  }
  assert.equal(await waiting(), 100); // no message without a booking
});

test('a repeated request gives the same booking, also at the same moment', async () => {
  for (let slot = 0; slot < 100; slot += 1) {
    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        book(i % 2 ? first : second, 'ada', slot, 1, `same-key-${slot}`),
      ),
    );
    const ids = new Set<number>();
    for (const answer of answers) {
      assert.equal(answer.status, 201);
      ids.add(((await answer.json()) as { id: number }).id);
    }
    assert.equal(ids.size, 1);
  }
  assert.equal((await book(first, 'ada', 200, 1, 'same-key-1')).status, 422); // another request
  assert.equal((await book(first, 'bob', 200, 1, 'same-key-1')).status, 201); // another user
});

test('wrong input and missing rights change nothing', async () => {
  assert.equal((await call('GET', `${first}/bookings`)).status, 401);
  assert.equal((await book(first, 'ada', 9, 99)).status, 422);
  const short = { roomId: 1, startsAt: '2030-05-01T10:00:00Z', endsAt: '2030-05-01T09:00:00Z' };
  assert.equal((await call('POST', `${first}/bookings`, 'ada', short, 'long-enough')).status, 400);
  assert.equal((await call('POST', `${first}/bookings`, 'ada', short)).status, 400);
  // Values that PostgreSQL cannot store are an error of the client.
  assert.equal((await book(first, 'ada', 9, 3_000_000_000)).status, 400);
  assert.equal((await call('DELETE', `${first}/bookings/3000000000`, 'ada')).status, 400);
  assert.equal((await call('GET', `${first}/rooms/1/times?day=0000-01-01`)).status, 400);
  assert.equal((await call('GET', `${first}/rooms/report`, 'ada')).status, 403);
  assert.equal(await waiting(), 0);
});

test('only the owner and a manager can cancel, and then the hour is free', async () => {
  const { id } = (await (await book(first, 'ada', 9)).json()) as { id: number };
  const cancel = async (user: string): Promise<number> =>
    (await call('DELETE', `${second}/bookings/${id}`, user)).status;
  assert.equal(await cancel('bob'), 404);
  assert.equal(await cancel('eve'), 204);
  assert.equal(await cancel('ada'), 204); // again, without a second message
  assert.equal(await waiting(), 2);
  assert.equal((await book(first, 'bob', 9)).status, 201);
  const times = await call('GET', `${first}/rooms/1/times?day=2030-05-01`);
  assert.deepEqual(await times.json(), [
    { startsAt: '2030-05-01T09:00:00.000Z', endsAt: '2030-05-01T10:00:00.000Z' },
  ]);
});

test('a worker dies while it sends a mail: the mail comes twice, the minutes count once', async (t) => {
  await book(first, 'ada', 9);
  let worker: ChildProcess | undefined;
  onMail = () => {
    worker?.kill('SIGKILL');
    return 204;
  };
  worker = start(t, 'worker');
  await once(worker, 'exit', { signal: AbortSignal.timeout(20_000) });
  assert.equal(await waiting(), 1); // nobody has written down that the message is done

  onMail = () => 204;
  start(t, 'worker');
  await until('the message is done', drained);
  assert.equal(mails.length, 2);
  assert.equal(mails[0]!.key, mails[1]!.key); // the mail service can notice it
  assert.equal(await reportedMinutes(), 60);
});

test('two workers empty a long backlog, and cancelled hours do not count', async (t) => {
  for (let slot = 0; slot < 300; slot += 1) {
    const { id } = (await (await book(first, 'ada', slot)).json()) as { id: number };
    if (slot % 3 === 0) await call('DELETE', `${first}/bookings/${id}`, 'ada');
  }
  assert.equal(await waiting(), 400);
  start(t, 'worker');
  start(t, 'worker');
  await until('the backlog is empty', drained);
  assert.equal(await reportedMinutes(), 200 * 60);
  assert.equal(mails.length, 400);
  const seen = new Set<number>();
  for (const { topic, booking } of mails) {
    if (topic === 'booking.created') seen.add(booking);
    else assert.ok(seen.has(booking), 'cancelled before it was created');
  }
});

test('the report follows while new bookings never stop', async (t) => {
  start(t, 'worker');
  let isRunning = true;
  let slot = 0;
  const writer = (async () => {
    while (isRunning) await book(first, 'ada', slot++);
  })();
  try {
    await until('the report has started', async () => (await reportedMinutes()) > 0);
    for (let round = 0; round < 5; round += 1) {
      const target = slot * 60;
      await until(
        'the report has caught up',
        async () => (await reportedMinutes()) >= target,
        5_000,
      );
    }
  } finally {
    isRunning = false;
    await writer;
  }
});

test('while the mail service is down, bookings work, and the mails come later', async (t) => {
  onMail = () => 503;
  start(t, 'worker');
  assert.equal((await book(first, 'ada', 9)).status, 201);
  await until('the report is there', async () => (await reportedMinutes()) === 60);
  assert.equal(mails.length, 0);
  onMail = () => 204;
  await until('the mail is sent', drained);
  assert.equal(mails.length, 1);
  assert.equal(await reportedMinutes(), 60); // the repeated message is not counted again
});

test('a process stops during a release, and no request is lost', async (t) => {
  const old = start(t, 'api', { PORT: '4312' });
  const oldUrl = 'http://127.0.0.1:4312';
  await until('the old process is ready', () => isReady(oldUrl));

  // A small router: it asks every 100 ms who is ready, like a load balancer.
  let targets = [oldUrl, first];
  let isRunning = true;
  const router = (async () => {
    while (isRunning) {
      const ready = await Promise.all(
        [oldUrl, first].map(async (url) => [url, await isReady(url)]),
      );
      targets = ready.filter(([, ok]) => ok).map(([url]) => String(url));
      await sleep(100);
    }
  })();
  const statuses: number[] = [];
  const client = async (roomId: number): Promise<void> => {
    for (let slot = 0; isRunning; slot += 1) {
      const url = targets[slot % targets.length]!;
      statuses.push(
        await book(url, 'ada', slot, roomId).then(
          (answer) => answer.status,
          () => 0,
        ),
      );
    }
  };
  const clients = [1, 2, 3].map((roomId) => client(roomId));
  try {
    await sleep(500);
    await stop(old, 'SIGTERM');
    await sleep(300);
  } finally {
    isRunning = false;
    await Promise.all([router, ...clients]);
  }
  assert.ok(statuses.length > 50, `only ${statuses.length} requests`);
  assert.deepEqual([...new Set(statuses)], [201]);
  assert.deepEqual(targets, [first]);
});

test('a new version with a wrong database stops before it opens its port', async (t) => {
  const child = start(t, 'api', { PORT: '4313', DATABASE_URL: `${server}/wrong_name` });
  const [code] = await once(child, 'exit', { signal: AbortSignal.timeout(20_000) });
  assert.equal(code, 1);
  assert.equal(await isReady(first), true); // the old version still works
});

test('while the database is away, the process lives and gets no traffic', async () => {
  const admin = new pg.Client({ connectionString: `${server}/postgres` });
  await admin.connect();
  try {
    await admin.query('ALTER DATABASE demo ALLOW_CONNECTIONS false');
    await admin.query(
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'demo'",
    );
    await until('the process is not ready', async () => !(await isReady(first)));
    assert.equal(await statusOf(`${first}/health/live`), 200);
  } finally {
    await admin.query('ALTER DATABASE demo ALLOW_CONNECTIONS true');
    await admin.end();
  }
  await until('the process is ready again', () => isReady(first)); // without a restart
  assert.equal((await book(first, 'ada', 9)).status, 201);
});

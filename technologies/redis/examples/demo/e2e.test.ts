import assert from 'node:assert/strict';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from 'redis';
import { decodeScore } from '../ts/lib/leaderboard.ts';

const running = new Set<ChildProcess>();
/** Two copies with normal settings, and one where sessions and guests end quickly. */
const ports = [4200, 4201];
const quickPort = 4202;
const perTenSeconds = 200;

/** Starts a copy of the service and waits until it prints that it is ready. */
async function start(port: number, env: Record<string, string> = {}): Promise<ChildProcess> {
  const child = spawn(process.execPath, ['server.ts'], {
    cwd: import.meta.dirname,
    env: {
      ...process.env,
      PORT: String(port),
      RESULTS_PER_10_SECONDS: String(perTenSeconds),
      ...env,
    },
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  running.add(child);
  child.once('exit', () => running.delete(child));
  await new Promise<void>((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('ready')) resolve();
    });
    child.once('exit', (code) => reject(new Error(`the service ended with code ${code}`)));
  });
  return child;
}

function compose(...args: string[]): void {
  const [command = '', ...prefix] = (process.env.COMPOSE ?? 'docker compose').split(' ');
  execFileSync(command, [...prefix, ...args], { cwd: import.meta.dirname, stdio: 'ignore' });
}

async function until(what: string, check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
    await sleep(50);
  }
}

let requests = 0;
interface Call {
  readonly token?: string | undefined;
  readonly body?: object;
  readonly port?: number;
}
/** Sends the requests to both copies in turn. */
function call(route: string, { token, body, port }: Call = {}): Promise<Response> {
  requests += 1;
  const [method = '', path = ''] = route.split(' ');
  return fetch(`http://127.0.0.1:${port ?? ports[requests % ports.length]}${path}`, {
    method,
    signal: AbortSignal.timeout(10_000),
    headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
    ...(body && { body: JSON.stringify(body) }),
  });
}
async function ask<T>(route: string, options: Call = {}): Promise<T> {
  const response = await call(route, options);
  assert.ok(response.ok, `${route} answered ${response.status}`);
  return (await response.json()) as T;
}
async function join(name: string, more: object = {}, port?: number): Promise<string> {
  const body = { name, country: 'cz', style: [0.5, 0.5, 0.5], ...more };
  const { token } = await ask<{ token: string }>('POST /players', { body, ...(port && { port }) });
  return token;
}
const report = async (token: string, match: string, points: number) =>
  (await call('POST /results', { token, body: { match, points } })).status;
type Places = { rank: number; name: string; points: number }[];
const pointsOf = async (token: string) =>
  (await ask<{ points: number }>('GET /me', { token })).points;
const opponentsOf = (token: string, country: string) =>
  ask<{ name: string; online: boolean }[]>(
    `GET /opponents?country=${encodeURIComponent(country)}`,
    { token },
  );
const names = (list: { name: string }[]) => list.map(({ name }) => name);

const redis = createClient({ url: 'redis://127.0.0.1:6398', RESP: 2 });
redis.on('error', () => {});

before(async () => {
  await redis.connect();
  await Promise.all([
    ...ports.map((port) => start(port)),
    start(quickPort, { SESSION_SECONDS: '2', GUEST_SECONDS: '1', RESULTS_PER_10_SECONDS: '5' }),
  ]);
});
after(async () => {
  redis.destroy();
  await Promise.all(
    [...running].map((child) => {
      const ended = once(child, 'exit');
      child.kill('SIGKILL');
      return ended;
    }),
  );
});

test('with equal points, whoever had them first stands higher', async () => {
  // Without the time in the score, the board would put zoe first, by the order of the bytes.
  const [anna, zoe] = [await join('anna'), await join('zoe')];
  assert.equal(await report(anna, 't1', 900), 200);
  await sleep(1100); // the time is counted in whole seconds
  assert.equal(await report(zoe, 't1', 900), 200);
  assert.deepEqual(await ask<Places>('GET /leaderboard'), [
    { rank: 1, name: 'anna', points: 900 },
    { rank: 2, name: 'zoe', points: 900 },
  ]);
  assert.deepEqual(names(await ask<Places>('GET /leaderboard/me', { token: zoe })), [
    'anna',
    'zoe',
  ]);
});

test('every match counts once, also when all results are sent twice at the same time', async () => {
  const players = await Promise.all(
    Array.from({ length: 10 }, async (_, i) => ({ name: `c-${i}`, token: await join(`c-${i}`) })),
  );
  const sent = players.flatMap(({ token }) =>
    Array.from({ length: 20 }, (_, match) => [
      report(token, `c${match}`, match + 1),
      report(token, `c${match}`, match + 1),
    ]).flat(),
  );
  assert.deepEqual(new Set(await Promise.all(sent)), new Set([200]));
  for (const { name, token } of players) {
    assert.equal(await pointsOf(token), 210); // 1 + 2 + … + 20
    const score = Number(await redis.sendCommand(['ZSCORE', 'league:board', name]));
    assert.equal(decodeScore(score).points, 210, 'the board and the profile agree');
  }
});

test('a session lives as long as it is used, and then it ends', async () => {
  const port = quickPort; // two seconds
  const token = await join('sam', {}, port);
  for (let i = 0; i < 6; i++) {
    await sleep(500);
    assert.equal((await call('GET /me', { token, port })).status, 200, `after ${i + 1} steps`);
  }
  await sleep(2300);
  assert.equal((await call('GET /me', { token, port })).status, 401);
});

test('signing out everywhere ends all sessions of one player, also under load', async () => {
  const phone = await join('lea', { device: 'phone' });
  const other = await join('tom');
  const signIn = { body: { name: 'lea', device: 'laptop' } };
  const { token: laptop } = await ask<{ token: string }>('POST /sessions', signIn);
  const { devices } = await ask<{ devices: string[] }>('GET /me', { token: laptop });
  assert.deepEqual(devices.toSorted(), ['laptop', 'phone']);

  // Each of these requests also makes the session longer. None may bring it back.
  let stop = false;
  const load = Array.from({ length: 10 }, async () => {
    while (!stop) await call('GET /me', { token: phone });
  });
  assert.equal((await call('DELETE /sessions', { token: laptop })).status, 204);
  await sleep(200);
  stop = true;
  await Promise.all(load);
  for (const token of [phone, laptop]) assert.equal((await call('GET /me', { token })).status, 401);
  assert.equal((await call('GET /me', { token: other })).status, 200);
  assert.equal((await call('GET /me', { token: 'lea.guess' })).status, 401);
});

test('the search follows every change at once', async () => {
  const me = await join('me', { country: 'de', style: [1, 0, 0] });
  await join('far', { country: 'de', style: [0, 1, 1] });
  const near = await join('near-1', { country: 'de', style: [0.9, 0.1, 0] });
  await join('else', { country: 'at', style: [1, 0, 0] });
  assert.deepEqual(await opponentsOf(me, 'de'), [
    { name: 'near-1', online: false },
    { name: 'far', online: false },
  ]);
  // The hyphen in the name is an operator in a query, unless it is escaped.
  assert.deepEqual(names(await opponentsOf(near, 'de')), ['me', 'far']);
  assert.equal((await opponentsOf(me, 'de'))[0]?.online, true);

  assert.equal(await report(near, 's1', 500), 200); // now 500 points apart
  assert.deepEqual(names(await opponentsOf(me, 'de')), ['far']);
  assert.equal(await report(me, 's1', 450), 200);
  assert.deepEqual(names(await opponentsOf(me, 'de')), ['near-1']);

  assert.equal((await call('DELETE /me', { token: near })).status, 204);
  assert.deepEqual(await opponentsOf(me, 'de'), []);
  assert.ok(!names(await ask<Places>('GET /leaderboard')).includes('near-1'));
  assert.equal((await call('GET /me', { token: near })).status, 401);
});

test('a guest disappears from the search without any program that deletes', async () => {
  const about = 'climbs volcanoes';
  const port = quickPort; // one second
  const guest = await join('visitor', { guest: true, about }, port);
  await join('resident', { about: 'photographs volcanoes' });
  const find = async () => (await ask<string[]>('GET /players?about=volcanoes')).toSorted();
  assert.deepEqual(await find(), ['resident', 'visitor']);
  assert.equal(await report(guest, 'g1', 10), 409);
  await until('the guest is gone', async () => (await find()).length === 1);
  assert.deepEqual(await find(), ['resident']);
});

test('a name that is taken stays with its owner, also when a guest wants it', async () => {
  const owner = await join('owner');
  const body = { name: 'owner', country: 'cz', style: [0, 0, 0], guest: true };
  assert.equal((await call('POST /players', { body, port: quickPort })).status, 409);
  await sleep(1300);
  assert.equal((await call('GET /me', { token: owner })).status, 200);
});

test('nobody can add an operator to a query', async () => {
  const me = await join('mallory', { country: 'fr' });
  await join('hidden', { country: 'it', about: 'secret agent' });
  assert.deepEqual(await opponentsOf(me, 'fr} | @country:{it'), []);
  assert.deepEqual(await ask('GET /players?about=x)|@country:{it}|(y'), []);
  assert.deepEqual(await ask('GET /players?about=*'), []);
});

test('the limit lets exactly the allowed number pass', async () => {
  const token = await join('bot');
  const results = await Promise.all(
    Array.from({ length: perTenSeconds + 50 }, (_, i) => report(token, `b${i}`, 1)),
  );
  assert.equal(results.filter((status) => status === 200).length, perTenSeconds);
  assert.equal(results.filter((status) => status === 429).length, 50);
  assert.equal(await pointsOf(token), perTenSeconds);
});

test('a crash of Redis loses no confirmed result, and a repeated one counts once', async () => {
  const token = await join('eve', { about: 'survives crashes' });
  const matches = Array.from({ length: 60 }, (_, i) => `k${i}`);
  const statusOf = new Map<string, number>();
  const sending = (async () => {
    for (const match of matches) {
      statusOf.set(match, await report(token, match, 7));
      await sleep(5);
    }
  })();
  await until('some results are confirmed', async () => statusOf.size > 10);
  compose('kill', '-s', 'SIGKILL', 'redis');
  await sending;
  const confirmed = [...statusOf].filter(([, status]) => status === 200).length;
  assert.ok(confirmed > 10 && confirmed < matches.length, `${confirmed} were confirmed`);
  assert.ok([...statusOf.values()].every((status) => status === 200 || status === 503));

  compose('up', '-d', '--wait');
  for (const port of ports)
    await until('the service is ready', async () => (await call('GET /health', { port })).ok);
  // The same session still works.
  const saved = await pointsOf(token);
  assert.ok(saved >= confirmed * 7, `${saved} points after ${confirmed} confirmed results`);
  for (const match of matches) assert.equal(await report(token, match, 7), 200);
  assert.equal(await pointsOf(token), matches.length * 7);
  const place = (await ask<Places>('GET /leaderboard/me', { token })).find((p) => p.name === 'eve');
  assert.equal(place?.points, matches.length * 7);
  assert.deepEqual(await ask('GET /players?about=crashes'), ['eve']);
});

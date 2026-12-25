import assert from 'node:assert/strict';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { GlideClient } from '@valkey/valkey-glide';
import { openClient, ordersOf, outsideUrl, pieces, product, saleKeys } from './config.ts';

const running = new Set<ChildProcess>();
const ports = [4000, 4001];
const reservationSeconds = 4;
const [stockKey = '', reservationsKey = '', buyersKey = ''] = saleKeys(product);

/** Starts a program of the demo and waits until it prints that it is ready. */
async function start(file: string, env: Record<string, string> = {}): Promise<ChildProcess> {
  const child = spawn(process.execPath, [file], {
    cwd: import.meta.dirname,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  running.add(child);
  child.once('exit', () => running.delete(child));
  await new Promise<void>((resolve, reject) => {
    child.stdout.on('data', (chunk) => {
      if (String(chunk).includes('ready')) resolve();
    });
    child.once('exit', (code) => reject(new Error(`${file} ended with code ${code}`)));
  });
  return child;
}

async function stop(child: ChildProcess, signal: NodeJS.Signals): Promise<void> {
  const ended = once(child, 'exit');
  child.kill(signal);
  await ended;
}

const setup = () => execFileSync(process.execPath, ['setup.ts'], { cwd: import.meta.dirname });

function compose(...args: string[]): void {
  const [command = '', ...prefix] = (process.env.COMPOSE ?? 'docker compose').split(' ');
  execFileSync(command, [...prefix, ...args], { cwd: import.meta.dirname, stdio: 'ignore' });
}

async function until(what: string, check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 20_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
    await sleep(100);
  }
}

let requests = 0;
/** Sends the requests to both copies of the shop in turn. */
function call(method: string, path = ''): Promise<Response> {
  requests += 1;
  const port = ports[requests % ports.length];
  return fetch(`http://localhost:${port}/products/${product}${path}`, { method });
}
const reserve = async (customer: string) => (await call('PUT', `/reservations/${customer}`)).status;
const buy = async (customer: string) => (await call('PUT', `/orders/${customer}`)).status;

const outside = async () =>
  (await (await fetch(`${outsideUrl}/stats`)).json()) as {
    productRequests: number;
    mailRequests: number;
    mails: string[];
  };

let client: GlideClient;
let worker: ChildProcess;

/** Every piece is in exactly one place: free, reserved or sold. */
async function countPieces(): Promise<{ free: number; reserved: number; sold: number }> {
  const [free, reserved, sold] = await Promise.all([
    client.get(stockKey),
    client.zcard(reservationsKey),
    client.scard(buyersKey),
  ]);
  return { free: Number(free), reserved, sold };
}

before(async () => {
  setup();
  client = await openClient('test');
  await start('outside.ts');
  await Promise.all(
    ports.map((port) =>
      start('shop.ts', {
        SHOP_PORT: String(port),
        RESERVATION_SECONDS: String(reservationSeconds),
      }),
    ),
  );
  worker = await start('worker.ts');
});
after(async () => {
  await Promise.all([...running].map((child) => stop(child, 'SIGTERM')));
  client?.close();
});

test('500 visitors of an empty cache cause one request to the catalogue', async () => {
  const pages = await Promise.all(
    Array.from({ length: 500 }, async () => (await call('GET')).json()),
  );
  for (const page of pages) {
    assert.deepEqual(page, { name: 'Desk lamp', price: '19.90', left: pieces });
  }
  assert.equal((await outside()).productRequests, 1);
});

test('300 customers want 50 pieces, and exactly 50 get one', async () => {
  const answers = await Promise.all(Array.from({ length: 300 }, (_, i) => reserve(`c-${i}`)));
  assert.equal(answers.filter((status) => status === 201).length, pieces);
  assert.equal(answers.filter((status) => status === 409).length, 300 - pieces);
  assert.deepEqual(await countPieces(), { free: 0, reserved: pieces, sold: 0 });
});

test('expired reservations go back, and paying too late is refused', async () => {
  const [late = ''] = await client
    .zrange(reservationsKey, { start: 0, end: 0 })
    .then((members) => members.map(String));
  await until('all pieces are free', async () => (await countPieces()).free === pieces);
  assert.equal(await buy(late), 410);
  assert.deepEqual(await countPieces(), { free: pieces, reserved: 0, sold: 0 });
});

test('a repeated request takes nothing a second time', async () => {
  const twice = async (action: (customer: string) => Promise<number>) => [
    await action('ann'),
    await action('ann'),
  ];
  assert.deepEqual(await twice(reserve), [201, 201]);
  assert.deepEqual(await twice(buy), [200, 200]);
  assert.deepEqual(await countPieces(), { free: pieces - 1, reserved: 0, sold: 1 });
  assert.equal((await client.xlen(ordersOf(product))) <= 1, true, 'there is one order');
});

test('one customer with a script does not get more than five requests at once', async () => {
  const answers = await Promise.all(
    Array.from({ length: 40 }, () => call('PUT', '/reservations/bot')),
  );
  const refused = answers.filter(({ status }) => status === 429);
  // While the 40 requests run, one more may become free every 200 ms.
  assert.ok(refused.length >= 30, `${refused.length} were refused`);
  assert.equal(refused[0]?.headers.get('retry-after'), '1');
});

test('a killed worker loses no mail, and no customer gets two', async () => {
  const customers = Array.from({ length: 30 }, (_, i) => `m-${i}`);
  await Promise.all(customers.map(reserve));
  await Promise.all(customers.map(buy));
  await until('some mails are sent', async () => (await outside()).mails.length > 3);
  await stop(worker, 'SIGKILL');
  assert.ok((await outside()).mails.length < 31, 'the worker was killed in the middle');
  worker = await start('worker.ts');
  await until('all mails are sent', async () => (await outside()).mails.length === 31);
  assert.deepEqual((await outside()).mails.toSorted(), ['ann', ...customers].toSorted());
  await until('nothing is left to do', async () => (await client.xlen(ordersOf(product))) === 0);
});

test('a crash of the server loses no order and no piece', async () => {
  assert.equal(await reserve('eve'), 201);
  assert.equal(await buy('eve'), 200);
  const { sold } = await countPieces();
  compose('kill', '-s', 'SIGKILL', 'valkey');
  assert.equal(await reserve('during'), 503);
  compose('up', '-d', '--wait');
  await until('the shop answers again', async () => (await call('GET')).status === 200);
  setup();
  assert.equal(await buy('eve'), 200, 'the shop still knows the order');
  await until('all reservations have ended', async () => {
    const now = await countPieces();
    return now.free + now.sold === pieces && now.sold === sold;
  });
  await until('the mail is sent', async () => (await outside()).mails.includes('eve'));
});

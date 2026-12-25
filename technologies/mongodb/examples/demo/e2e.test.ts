import assert from 'node:assert/strict';
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { MongoClient } from 'mongodb';
import { type Collections, collectionsOf, openClient, type Product } from './config.ts';
import type { Page } from './search.ts';

const running = new Set<ChildProcess>();
const ports = [4000, 4001];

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

function inDatabaseContainer(command: string): void {
  const [compose = '', ...prefix] = (process.env['COMPOSE'] ?? 'docker compose').split(' ');
  const args = [...prefix, 'exec', '-T', 'mongo', 'sh', '-c', command];
  execFileSync(compose, args, { cwd: import.meta.dirname, stdio: 'ignore' });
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
function call(path: string, options: RequestInit = {}): Promise<Response> {
  requests += 1;
  return fetch(`http://localhost:${ports[requests % ports.length]}${path}`, options);
}

const put = (path: string, body?: unknown): Promise<Response> =>
  call(path, { method: 'PUT', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const order = (id: string, sku: string, count = 1): Promise<Response> =>
  put(`/orders/${id}`, { customer: 'ann', lines: [{ product: sku.split('-')[0], sku, count }] });
const find = async (query: string): Promise<Page> =>
  (await (await call(`/search?${query}`)).json()) as Page;
const namesOf = (page: Page): string[] => page.results.map(({ _id }) => _id).toSorted();

let client: MongoClient;
let collections: Collections;
let projector: ChildProcess;

/** Every piece of a variant is either in the stock or in exactly one order. */
async function countPieces(sku: string): Promise<{ left: number; sold: number }> {
  const product = await collections.products.findOne({ 'variants.sku': sku });
  const [sum] = await collections.orders
    .aggregate([
      { $unwind: '$lines' },
      { $match: { 'lines.sku': sku } },
      { $group: { _id: null, sold: { $sum: '$lines.count' } } },
    ])
    .toArray();
  const left = product?.variants.find((variant) => variant.sku === sku)?.stock ?? Number.NaN;
  return { left, sold: sum?.['sold'] ?? 0 };
}

before(async () => {
  execFileSync(process.execPath, ['setup.ts'], { cwd: import.meta.dirname });
  client = openClient('test');
  collections = collectionsOf(client);
  projector = await start('projector.ts');
  await Promise.all(ports.map((port) => start('shop.ts', { SHOP_PORT: String(port) })));
  await until('the search is ready', async () => (await find('q=lamp')).results?.length === 3);
});
after(async () => {
  await Promise.all([...running].map((child) => stop(child, 'SIGTERM')));
  await client?.close();
});

test('a search finds other forms of a word and forgives a wrong letter', async () => {
  assert.deepEqual(namesOf(await find('q=shoe')), ['road', 'trail', 'walk']);
  assert.deepEqual(namesOf(await find('q=runing')), ['road', 'trail']);
});

test('the numbers beside the results fit to the conditions', async () => {
  const lamps = await find('q=lamp');
  assert.deepEqual(lamps.counts.brands, { Nord: 2, Selene: 1 });
  assert.deepEqual(lamps.counts.colours, { black: 2, white: 2, red: 1 });
  const cheap = await find('q=lamp&maxPrice=5000&colour=white');
  assert.deepEqual(namesOf(cheap), ['luna', 'oslo']);
  assert.deepEqual(cheap.counts.brands, { Nord: 1, Selene: 1 });
});

test('the pages contain every product once', async () => {
  const first = await find('q=');
  const second = await find(`after=${encodeURIComponent(first.next ?? '')}`);
  assert.equal(new Set([...namesOf(first), ...namesOf(second)]).size, 6);
});

test('a new price reaches the search, and a wrong price is refused', async () => {
  assert.equal((await put('/products/walk/prices/walk-black?cents=3000')).status, 204);
  await until('the search knows the price', async () =>
    namesOf(await find('q=shoe&maxPrice=3000')).includes('walk'),
  );
  assert.equal((await put('/products/walk/prices/walk-black?cents=-1')).status, 400);
  assert.equal((await call('/search?maxPrice=cheap')).status, 400);
  // The rules of the database hold for every program, also for this test.
  await assert.rejects(
    collections.products.updateOne({ _id: 'walk' }, { $set: { 'variants.0.price': -1 } }),
    { code: 121 },
  );
});

test('40 customers want 10 pieces, and exactly 10 get one', async () => {
  const answers = await Promise.all(
    Array.from({ length: 40 }, (_, n) => order(`many-${n}`, 'bergen-black')),
  );
  const statuses = answers.map(({ status }) => status);
  assert.equal(statuses.filter((status) => status === 200).length, 10);
  assert.equal(statuses.filter((status) => status === 409).length, 30);
  assert.deepEqual(await countPieces('bergen-black'), { left: 0, sold: 10 });
  await until(
    'the lamp is not offered any more',
    async () => !namesOf(await find('q=lamp')).includes('bergen'),
  );
});

test('a repeated order takes nothing a second time', async () => {
  const [first, second] = [await order('twice', 'oslo-white'), await order('twice', 'oslo-white')];
  assert.deepEqual(await first.json(), await second.json());
  assert.deepEqual(await countPieces('oslo-white'), { left: 9, sold: 1 });
});

test('if one line is sold out, the other lines take nothing', async () => {
  const lines = [
    { product: 'oslo', sku: 'oslo-black', count: 2 },
    { product: 'bergen', sku: 'bergen-black', count: 1 },
  ];
  assert.equal((await put('/orders/half', { customer: 'ann', lines })).status, 409);
  assert.deepEqual(await countPieces('oslo-black'), { left: 10, sold: 0 });
});

test('an operator in an order is refused', async () => {
  const lines = [{ product: { $ne: null }, sku: 'oslo-black', count: 1 }];
  assert.equal((await put('/orders/evil', { customer: 'ann', lines })).status, 400);
});

test('a killed projector misses no change', async () => {
  await stop(projector, 'SIGKILL');
  const { products, listings } = collections;
  await products.updateOne({ _id: 'luna' }, { $set: { name: 'Reading lamp Moon' } });
  await products.deleteOne({ _id: 'road' });
  const kite: Product = {
    _id: 'kite',
    name: 'Red kite',
    brand: 'Hare',
    kind: 'toys',
    variants: [{ sku: 'kite-red', colour: 'red', price: 1500, stock: 3 }],
  };
  await products.insertOne(kite);
  assert.equal(await listings.countDocuments({ _id: 'kite' }), 0);
  projector = await start('projector.ts');
  await until('the listings are current', async () => {
    const ids = await listings.distinct('_id');
    return ids.includes('kite') && !ids.includes('road');
  });
  assert.equal((await listings.findOne({ _id: 'luna' }))?.name, 'Reading lamp Moon');
});

test('a projector that was off for 1200 changes misses none', async () => {
  await stop(projector, 'SIGKILL');
  const { products, listings } = collections;
  const many = Array.from({ length: 1200 }, (_, n): Product => ({
    _id: `bulk-${n}`,
    name: 'Box',
    brand: 'Bulk',
    kind: 'boxes',
    variants: [{ sku: `bulk-${n}-grey`, colour: 'grey', price: 100, stock: 1 }],
  }));
  await products.insertMany(many);
  projector = await start('projector.ts');
  const bulk = { brand: 'Bulk' };
  // The last product is written last, so all others must be there by then.
  await until(
    'the last one is there',
    async () => (await listings.findOne({ _id: 'bulk-1199' })) !== null,
  );
  assert.equal(await listings.countDocuments(bulk), 1200);
  await products.deleteMany(bulk);
  await until('they are gone', async () => (await listings.countDocuments(bulk)) === 0);
});

test('the search stays current while the changes never stop', async () => {
  const { products, listings } = collections;
  let price = 5000;
  let seen = 0;
  const end = Date.now() + 4000;
  while (Date.now() < end) {
    price += 1;
    await products.updateOne(
      { _id: 'luna' },
      { $set: { 'variants.0.price': price, 'variants.1.price': price } },
    );
    await sleep(50);
    const listing = await listings.findOne({ _id: 'luna' });
    if ((listing?.priceFrom ?? 0) > 5000) seen += 1;
  }
  assert.ok(seen > 0, 'the listing changed before the writes ended');
});

test('without its position the projector builds the listings again', async () => {
  await stop(projector, 'SIGKILL');
  const { positions, products, listings } = collections;
  await positions.deleteMany();
  await listings.insertOne({ ...(await listings.findOne())!, _id: 'ghost' });
  projector = await start('projector.ts');
  assert.equal(await listings.countDocuments(), await products.countDocuments());
  assert.equal(await listings.countDocuments({ _id: 'ghost' }), 0);
});

test('a killed primary loses no order, and the search continues', async () => {
  const { primary } = await client.db('admin').command({ hello: 1 });
  const confirmed: string[] = [];
  let next = 0;
  const customer = async (): Promise<void> => {
    while (next < 20) {
      const id = `crash-${next}`;
      const sku = next % 2 === 0 ? 'trail-red' : 'trail-blue';
      next += 1;
      if (next === 6) inDatabaseContainer(`kill -9 $(cat /data/${primary.split(':')[1]}.pid)`);
      // The same ID again and again, until there is an answer.
      await until(`${id} has an answer`, async () => {
        const { status } = await order(id, sku);
        if (status === 200) confirmed.push(id);
        return status === 200 || status === 409;
      });
    }
  };
  await Promise.all([customer(), customer(), customer()]);
  const now = await client.db('admin').command({ hello: 1 });
  assert.notEqual(now['primary'], primary);

  const stored = await collections.orders.countDocuments({ _id: { $in: confirmed } });
  assert.equal(stored, confirmed.length);
  for (const sku of ['trail-red', 'trail-blue']) {
    const { left, sold } = await countPieces(sku);
    assert.equal(left + sold, 10);
  }
  assert.equal((await put('/products/luna/prices/luna-red?cents=100')).status, 204);
  await until('the search knows the new price', async () =>
    namesOf(await find('q=lamp&maxPrice=100')).includes('luna'),
  );
});

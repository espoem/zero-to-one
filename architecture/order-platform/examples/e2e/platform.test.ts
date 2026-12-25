// The whole platform: four programs, four servers and a payment provider that misbehaves.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import {
  Admin,
  Consumer,
  Producer,
  type Message,
  stringDeserializers,
  stringSerializers,
} from '@platformatic/kafka';
import { MongoClient } from 'mongodb';
import type { Order } from '../orders/orders.ts';
import { Programs } from './programs.ts';
import { Provider } from './provider.ts';

const ordersUrl = 'http://127.0.0.1:4470';
const stockUrl = 'http://127.0.0.1:4471';
const programs = new Programs({
  PROVIDER_TIMEOUT_MS: '500',
  CHARGE_AGAIN_MS: '700',
  ORDERS_PER_10_SECONDS: '100000',
});
const names = ['orders api', 'orders worker', 'stock api', 'stock consumer'] as const;
const provider = new Provider();
const kafka = { clientId: 'test', bootstrapBrokers: ['127.0.0.1:9470'] };

async function until<T>(what: string, check: () => Promise<T | false>): Promise<T> {
  const deadline = Date.now() + 40_000;
  for (;;) {
    const result = await check().catch(() => false as const);
    if (result !== false) return result;
    if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
    await sleep(50);
  }
}
/** Waits until the programs have printed `count` such lines. */
const complaints = (start: number, pattern: RegExp, count: number) =>
  until(
    `${count} times ${pattern}`,
    async () =>
      programs.complaints.slice(start).filter((line) => pattern.test(line)).length >= count,
  );
const ready = (url: string) =>
  until(`${url} is ready`, async () => (await fetch(`${url}/health/ready`)).ok);

async function put(path: string, body: object): Promise<void> {
  const response = await fetch(`${stockUrl}${path}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  assert.equal(response.status, 204, await response.text());
}
/** A new product with pieces on the shelf. */
async function product(pieces: number, priceCents = 1_000): Promise<string> {
  const sku = `sku-${randomUUID().slice(0, 8)}`;
  await put(`/products/${sku}`, { name: 'A lamp', priceCents });
  if (pieces > 0) await put(`/products/${sku}/deliveries/${randomUUID()}`, { pieces });
  return sku;
}

const order = (sku: string, key: string = randomUUID(), quantity = 1, priceCents = 1_000) =>
  fetch(`${ordersUrl}/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': key },
    body: JSON.stringify({ customer: 'ada', items: [{ sku, quantity, priceCents }] }),
  });
async function placed(
  sku: string,
  key?: string,
  quantity?: number,
  price?: number,
): Promise<Order> {
  const response = await order(sku, key, quantity, price);
  assert.equal(response.status, 202, await response.clone().text());
  return (await response.json()) as Order;
}
const finished = ({ id }: Order): Promise<Order> =>
  until(`order ${id} is finished`, async () => {
    const found = (await (await fetch(`${ordersUrl}/orders/${id}`)).json()) as Order;
    return ['confirmed', 'refused', 'cancelled'].includes(found.state) && found;
  });

/** Buys one piece in each order, `count` orders in all, some of them at the same time. */
async function buy(sku: string, count: number, atOnce = 10): Promise<Order[]> {
  const orders: Order[] = [];
  let left = count;
  const customer = async () => {
    while (left > 0) {
      left -= 1;
      const key = randomUUID();
      // A real shop page does the same: it sends the order again until somebody answers.
      orders.push(await until('the order is accepted', () => placed(sku, key)));
    }
  };
  await Promise.all(Array.from({ length: atOnce }, customer));
  return orders;
}

const mongoUrl = 'mongodb://127.0.0.1:27470/?replicaSet=stock';
const mongo = new MongoClient(mongoUrl);
const shelf = mongo.db('stock');

/**
 * Compares all systems with each other. Every failure test ends here: whatever broke in between, the
 * shelf, the orders and the money must tell the same story.
 */
async function assertBooksAgree(sku: string, pieces: number, orders: Order[]): Promise<Order[]> {
  const ends: Order[] = [];
  const left = [...orders];
  // Twenty at a time: thousands of open connections would test the test and not the platform.
  await Promise.all(
    Array.from({ length: 20 }, async () => {
      for (let order = left.pop(); order; order = left.pop()) ends.push(await finished(order));
    }),
  );
  const confirmed = ends.filter(({ state }) => state === 'confirmed');
  const sold = confirmed.reduce((sum, { items }) => sum + items[0]!.quantity, 0);

  // The stock service hears about the end a moment later.
  await until('no reservation is open', async () => {
    const open = await shelf
      .collection('reservations')
      .countDocuments({ state: 'held', 'items.sku': sku });
    return open === 0;
  });
  const product = await shelf
    .collection<{ _id: string; pieces: number }>('products')
    .findOne({ _id: sku });
  assert.equal(product?.pieces, pieces - sold, 'pieces on the shelf');
  assert.equal(
    await shelf.collection('reservations').countDocuments({ state: 'sold', 'items.sku': sku }),
    confirmed.length,
    'sold reservations',
  );
  assert.deepEqual(
    orders
      .filter(({ id }) => provider.charged.has(id))
      .map(({ id }) => id)
      .sort(),
    confirmed.map(({ id }) => id).sort(),
    'exactly the confirmed orders are paid',
  );
  for (const { id, totalCents } of confirmed) assert.equal(provider.charged.get(id), totalCents);
  return ends;
}
const count = (orders: Order[], state: Order['state']) =>
  orders.filter((order) => order.state === state).length;

/** Reads topics from the start until `count` records with this key have come. */
async function records(topics: string[], key: string, count: number) {
  const consumer = new Consumer({
    ...kafka,
    groupId: `test-${randomUUID()}`,
    deserializers: stringDeserializers,
  });
  const stream = await consumer.consume({ topics, mode: 'earliest' });
  const found: Message<string, string, string, string>[] = [];
  stream.on('data', (record) => record.key === key && found.push(record));
  try {
    await until(`${count} records are in ${topics}`, async () => found.length >= count);
    return found;
  } finally {
    await stream.close();
    await consumer.close(true);
  }
}

const container = (action: string, name: string, ...args: string[]): Promise<unknown> =>
  promisify(execFile)(process.env['CONTAINERS'] ?? 'docker', [
    action,
    `zto-orders-${name}`,
    ...args,
  ]);

before(async () => {
  await provider.start(4472);
  await programs.prepare();
  for (const name of names) programs.start(name);
  await Promise.all([ready(ordersUrl), ready(stockUrl), mongo.connect()]);
});
afterEach((context) => {
  provider.behaviour = 'pay';
  if ('passed' in context && !context.passed)
    console.error(programs.complaints.slice(-20).join('\n'));
});
after(async () => {
  await Promise.allSettled([programs.stopAll(), mongo.close()]);
  provider.stop();
});

/** A test may leave a program that is still starting. */
beforeEach(() => Promise.all([ready(ordersUrl), ready(stockUrl)]));

test('an order takes its pieces, is paid once and ends confirmed', async () => {
  const sku = await product(5);
  const order = await placed(sku, undefined, 2);
  assert.equal(order.state, 'placed');
  const [end] = await assertBooksAgree(sku, 5, [order]);
  assert.equal(end!.state, 'confirmed');
  assert.equal(provider.charged.get(order.id), 2_000);
});

test('one key gives one order, however many requests arrive at once', async () => {
  const sku = await product(50);
  const key = randomUUID();
  const orders = await Promise.all(Array.from({ length: 30 }, () => placed(sku, key)));
  assert.equal(new Set(orders.map(({ id }) => id)).size, 1);
  assert.equal((await order(sku, key, 2)).status, 422, 'the key belongs to another order');
  await assertBooksAgree(sku, 50, [orders[0]!]);
});

test('more buyers than pieces: exactly the pieces are sold, and nobody else pays', async () => {
  programs.start('another stock consumer');
  // The two consumers take pieces of the same product at the same moment. One round could end well
  // by accident.
  for (let shared = 0; shared < 10;) {
    const sku = await product(7);
    const start = programs.lines.length;
    const ends = await assertBooksAgree(sku, 7, await buy(sku, 40, 40));
    assert.equal(count(ends, 'confirmed'), 7);
    assert.equal(count(ends, 'refused'), 33);
    assert.ok(ends.some(({ reason }) => reason === `${sku} is out of stock`));
    const workers = new Set(programs.lines.slice(start).map(({ program }) => program));
    if (workers.has('stock consumer') && workers.has('another stock consumer')) shared += 1;
  }
  await programs.stop('another stock consumer');
});

test('a piece that somebody is just taking is not sold a second time', async () => {
  const sku = await product(2);
  // Also proves that the consumer runs: the transaction below may only last some seconds.
  const [first] = await assertBooksAgree(sku, 2, [await placed(sku)]);
  const admin = mongo.db('admin');
  const conflicts = async (): Promise<number> =>
    (await admin.command({ serverStatus: 1 }))['metrics'].operation.writeConflicts;
  // A write in a transaction fails at once with a conflict. One without a transaction would wait,
  // and the server counts its conflicts only at the end.
  const waiting = { active: true, op: 'update', ns: 'stock.products' };
  const isWaiting = () => admin.aggregate([{ $currentOp: {} }, { $match: waiting }]).hasNext();

  // This transaction takes the last piece and stays open until the stock service wants it too.
  // It has no automatic repetition, so the test fails if the server ends it too early.
  const session = mongo.startSession();
  let late: Order;
  try {
    session.startTransaction();
    await shelf
      .collection<{ _id: string; pieces: number }>('products')
      .updateOne({ _id: sku }, { $inc: { pieces: -1 } }, { session });
    const before = await conflicts();
    late = await placed(sku);
    await until('both want the piece', async () => (await conflicts()) > before || isWaiting());
    await session.commitTransaction();
  } finally {
    await session.endSession();
  }
  const ends = await assertBooksAgree(sku, 1, [first!, late]);
  assert.deepEqual(ends.map(({ state }) => state).sort(), ['confirmed', 'refused']);
});

test('a customer never pays a price that the page did not show', async () => {
  const sku = await product(5, 1_200);
  const [end] = await assertBooksAgree(sku, 5, [await placed(sku, undefined, 1, 1_000)]);
  assert.equal(end!.reason, `${sku} has a new price`);
});

test('an order with two products takes both or none', async () => {
  const [full, empty] = [await product(5), await product(1)];
  await finished(await placed(empty));
  const response = await fetch(`${ordersUrl}/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      customer: 'ada',
      items: [full, empty].map((sku) => ({ sku, quantity: 1, priceCents: 1_000 })),
    }),
  });
  const end = await finished((await response.json()) as Order);
  assert.equal(end.reason, `${empty} is out of stock`);
  await assertBooksAgree(full, 5, []);
});

test('a declined payment brings the pieces back', async () => {
  const sku = await product(3);
  provider.behaviour = 'decline';
  const ends = await assertBooksAgree(sku, 3, await buy(sku, 3));
  assert.equal(count(ends, 'cancelled'), 3);
  provider.behaviour = 'pay';
  const again = await assertBooksAgree(sku, 3, await buy(sku, 3));
  assert.equal(count(again, 'confirmed'), 3);
});

test('a lost answer of the provider does not charge twice and does not cancel', async () => {
  const sku = await product(5);
  provider.behaviour = 'lose the answer';
  const orders = await buy(sku, 5);
  await until('every order was charged at least twice', async () =>
    orders.every(({ id }) => (provider.requests.get(id) ?? 0) >= 2),
  );
  provider.behaviour = 'pay';
  const ends = await assertBooksAgree(sku, 5, orders);
  assert.equal(count(ends, 'confirmed'), 5);
});

test('while the provider is down, other orders still reach the stock service', async () => {
  const sku = await product(60);
  provider.behaviour = 'be down';
  const orders = await buy(sku, 40);
  await until('all pieces are reserved', async () => {
    const held = { state: 'held', 'items.sku': sku };
    return (await shelf.collection('reservations').countDocuments(held)) === 40;
  });
  const late = await placed(await product(0));
  assert.equal((await finished(late)).state, 'refused');
  provider.behaviour = 'pay';
  const ends = await assertBooksAgree(sku, 60, orders);
  assert.equal(count(ends, 'confirmed'), 40);
});

for (const name of names) {
  test(`killing the ${name} again and again loses and repeats nothing`, async () => {
    const sku = await product(10_000);
    /** Kills the program only while it works. Killing one that still starts would prove little. */
    const isWorking = async (since: number): Promise<boolean> =>
      name === 'stock api'
        ? (await fetch(`${stockUrl}/products/${sku}`)).ok
        : programs.lines.slice(since).filter((line) => line.program === name).length >= 5;
    let killing = true;
    const killer = (async () => {
      // An API is back at once. A consumer waits until the session of the killed one has ended.
      const times = name.endsWith('api') ? 15 : 4;
      for (let kills = 0; kills < times; kills += 1) {
        const since = programs.lines.length;
        await until(`the ${name} works`, () => isWorking(since));
        await sleep(Math.random() * 20);
        programs.kill(name);
      }
    })().finally(() => (killing = false));
    const orders: Order[] = [];
    while (killing) {
      orders.push(...(await buy(sku, 10)));
      await sleep(200);
    }
    await killer;
    const ends = await assertBooksAgree(sku, 10_000, orders);
    assert.equal(count(ends, 'confirmed'), orders.length);
  });
}

test('a dead transaction holds a product only for some seconds', async () => {
  const sku = await product(1);
  const child = spawn(process.execPath, [join(import.meta.dirname, 'abandon.js'), mongoUrl, sku]);
  const exit = once(child, 'exit');
  try {
    await Promise.race([
      once(child.stdout, 'data'),
      exit.then(() => assert.fail('the transaction did not start')),
    ]);
  } finally {
    child.kill('SIGKILL');
    await exit;
  }
  const ends = await assertBooksAgree(sku, 1, [await placed(sku)]);
  assert.equal(count(ends, 'confirmed'), 1);
});

test('while Kafka is away, the shop accepts orders and finishes them later', async () => {
  const sku = await product(20);
  await container('stop', 'kafka');
  const start = programs.complaints.length;
  let orders: Order[];
  try {
    orders = await buy(sku, 20);
    assert.equal((await fetch(`${ordersUrl}/orders/${orders[0]!.id}`)).status, 200);
    await complaints(start, /attempt 3 of|Dead-lettered/, 1);
  } finally {
    await container('start', 'kafka');
  }
  const ends = await assertBooksAgree(sku, 20, orders);
  assert.equal(count(ends, 'confirmed'), 20);
  // The Kafka client may still deliver a message that the outbox has given up, so the books alone
  // would not show it.
  assert.ok(!programs.complaints.slice(start).some((line) => line.includes('Dead-lettered')));
});

test('without Valkey, pages and orders still work', async () => {
  const sku = await product(5);
  const page = () => fetch(`${stockUrl}/products/${sku}`);
  assert.equal((await page()).headers.get('x-page'), 'new');
  assert.equal((await page()).headers.get('x-page'), 'kept');
  await container('stop', 'valkey');
  try {
    const answer = await page();
    assert.equal(answer.headers.get('x-page'), 'new');
    assert.deepEqual(await answer.json(), { sku, name: 'A lamp', priceCents: 1_000, pieces: 5 });
    const ends = await assertBooksAgree(sku, 5, await buy(sku, 5));
    assert.equal(count(ends, 'confirmed'), 5);
  } finally {
    await container('start', 'valkey');
  }
  await until('pages are kept again', async () => (await page()).headers.get('x-page') === 'kept');
});

test('while a database is away, records wait and do not get lost', async () => {
  const sku = await product(20);
  const start = programs.complaints.length;
  let orders: Order[];
  await container('stop', 'mongo');
  try {
    orders = await buy(sku, 20);
    await complaints(start, /^stock consumer: again/, 2);
    // Now the answers of the stock service meet a database that is away.
    await container('stop', 'postgres');
  } finally {
    await container('start', 'mongo');
  }
  try {
    await complaints(start, /^orders worker: the record must wait/, 2);
  } finally {
    await container('start', 'postgres');
  }
  const ends = await assertBooksAgree(sku, 20, orders);
  assert.equal(count(ends, 'confirmed'), 20);
});

for (const name of ['postgres', 'mongo']) {
  test(`a restart of ${name} under load loses nothing`, async () => {
    const sku = await product(100);
    const buying = buy(sku, 100);
    await sleep(300);
    await container('restart', name);
    const ends = await assertBooksAgree(sku, 100, await buying);
    assert.equal(count(ends, 'confirmed'), 100);
  });
}

test('reading both topics again from the start changes nothing', async () => {
  const sku = await product(8);
  const paid = await buy(sku, 5);
  await assertBooksAgree(sku, 8, paid);
  provider.behaviour = 'decline';
  const declined = await buy(sku, 3);
  const orders = [...paid, ...declined];
  await assertBooksAgree(sku, 8, orders);
  await Promise.all([programs.stop('orders worker'), programs.stop('stock consumer')]);
  const admin = new Admin(kafka);
  await until('both groups are empty', async () => {
    await admin.deleteGroups({ groups: ['orders', 'stock'] });
    return true;
  });
  await admin.close();
  const before = programs.lines.length;
  programs.start('orders worker');
  programs.start('stock consumer');
  const repeated = (step: string, id: string) =>
    programs.lines.slice(before).some((line) => line.step === step && line.order === id);
  await until('all records were read again', async () =>
    [
      paid.every(({ id }) => repeated('repeated', id) && repeated('sold', id)),
      declined.every(({ id }) => repeated('repeated', id) && repeated('returned', id)),
    ].every(Boolean),
  );
  const ends = await assertBooksAgree(sku, 8, orders);
  assert.equal(count(ends, 'cancelled'), 3);
});

test('a wrong record goes to the dead letters, and the next orders go on', async () => {
  const orderId = randomUUID();
  const event = (type: string) => JSON.stringify({ type, orderId });
  const wrong = [
    { topic: 'orders', value: 'not JSON', reason: /contract/ },
    { topic: 'orders', value: event('order.placed'), reason: /contract/ },
    { topic: 'orders', value: event('order.cancelled'), reason: /no pieces/ },
    { topic: 'stock', value: event('stock.refused'), reason: /contract/ },
    { topic: 'stock', value: event('stock.reserved'), reason: /UnknownOrder/ },
  ];
  const producer = new Producer({ ...kafka, serializers: stringSerializers });
  // A type that this version does not know is no mistake. These two come first, so as dead letters
  // they would take the places of the expected ones below.
  const unknown = [
    { topic: 'orders', value: event('order.packed') },
    { topic: 'stock', value: event('stock.counted') },
  ];
  const messages = [...unknown, ...wrong].map(({ topic, value }) => ({
    topic,
    key: orderId,
    value,
  }));
  await producer.send({ messages });
  await producer.close();

  const dead = await records(['orders.dead', 'stock.dead'], orderId, wrong.length);
  assert.equal(dead.length, wrong.length);
  for (const { topic, value, reason } of wrong) {
    const letter = dead.find((d) => d.topic === `${topic}.dead` && d.value === value);
    assert.match(letter?.headers.get('reason') ?? 'no dead letter', reason);
  }
  const sku = await product(9);
  await assertBooksAgree(sku, 9, await buy(sku, 9));
});

test('one trace ID leads through all programs, also when the caller sends it', async () => {
  const sku = await product(1);
  const trace = '00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01';
  const response = await fetch(`${ordersUrl}/orders`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'idempotency-key': randomUUID(),
      traceparent: trace,
    },
    body: JSON.stringify({ customer: 'ada', items: [{ sku, quantity: 1, priceCents: 1_000 }] }),
  });
  const { id } = await finished((await response.json()) as Order);
  const steps = () => programs.lines.filter((line) => line.trace === trace).map((l) => l.step);
  await until('the last step is logged', async () => steps().length >= 5);
  // Lines of different programs can arrive in another order.
  assert.deepEqual(steps().sort(), ['confirmed', 'placed', 'reserved', 'sold', 'stock.reserved']);
  // The answer of the stock service carries it too, for programs that this one does not know.
  const [answer] = await records(['stock'], id, 1);
  assert.equal(answer!.headers.get('traceparent'), trace);
});

test('the APIs refuse wrong input', async () => {
  const sku = await product(1);
  const send = (body: unknown, headers = {}) =>
    fetch(`${ordersUrl}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID(), ...headers },
      body: JSON.stringify(body),
    });
  const item = { sku, quantity: 1, priceCents: 1_000 };
  assert.equal((await send({ customer: 'ada', items: [] })).status, 400);
  assert.equal((await send({ customer: 'ada', items: [item, item] })).status, 400);
  assert.equal((await send({ customer: 'ada', items: [{ ...item, quantity: 0 }] })).status, 400);
  assert.equal(
    (await send({ customer: 'ada', items: [item] }, { 'idempotency-key': 'short' })).status,
    400,
  );
  assert.equal((await fetch(`${ordersUrl}/orders/${randomUUID()}`)).status, 404);
  assert.equal((await fetch(`${stockUrl}/products/nothing`)).status, 404);
  await assertBooksAgree(sku, 1, []);
});

test('a repeated delivery adds its pieces once, and the page shows them at once', async () => {
  const sku = await product(2);
  const page = async () =>
    ((await (await fetch(`${stockUrl}/products/${sku}`)).json()) as { pieces: number }).pieces;
  assert.equal(await page(), 2);
  const delivery = `/products/${sku}/deliveries/${randomUUID()}`;
  await Promise.all(Array.from({ length: 5 }, () => put(delivery, { pieces: 3 })));
  assert.equal(await page(), 5);
  // The same ID with other pieces is a mistake. A silent 204 would lose them.
  const other = await fetch(`${stockUrl}${delivery}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pieces: 4 }),
  });
  assert.equal(other.status, 409);
  assert.equal(await page(), 5);
});

test('one address cannot send orders without a limit', async () => {
  await programs.stop('orders api');
  programs.start('orders api', { ORDERS_PER_10_SECONDS: '5' });
  await ready(ordersUrl);
  const sku = await product(100);
  // The tests before this one have used up the limit of this moment.
  await container('exec', 'valkey', 'valkey-cli', 'flushall');
  // A window can end in between, but not twice.
  const answers = await Promise.all(Array.from({ length: 30 }, () => order(sku)));
  const accepted = answers.filter(({ status }) => status === 202).length;
  assert.ok(accepted >= 5 && accepted <= 10, `${accepted} orders were accepted`);
  assert.equal(answers.filter(({ status }) => status === 429).length, 30 - accepted);
});

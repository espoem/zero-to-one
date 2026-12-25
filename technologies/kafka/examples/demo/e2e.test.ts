import assert from 'node:assert/strict';
import { type ChildProcess, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Producer, stringSerializers } from '@platformatic/kafka';
import { bootstrapBrokers, openDatabase, ordersPort, ordersTopic, providerUrl } from './config.ts';

const running = new Set<ChildProcess>();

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
      process.stdout.write(chunk);
      if (String(chunk).includes('ready')) resolve();
    });
    child.once('exit', (code) => reject(new Error(`${file} ended with code ${code}`)));
  });
  return child;
}

async function stop(child: ChildProcess, signal: NodeJS.Signals): Promise<number | null> {
  const ended = once(child, 'exit');
  child.kill(signal);
  const [code] = await ended;
  return code;
}

/** Runs a program to its end. */
async function runOnce(file: string): Promise<void> {
  const child = spawn(process.execPath, [file], {
    cwd: import.meta.dirname,
    stdio: 'inherit',
    timeout: 70_000,
  });
  const [code] = await once(child, 'exit');
  assert.equal(code, 0, `${file} failed`);
}

async function until(what: string, check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 40_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
    await sleep(200);
  }
}

const orders = `http://localhost:${ordersPort}/orders`;
const place = async (id: string, currency = 'EUR') =>
  (await fetch(orders, { method: 'POST', body: JSON.stringify({ id, amount: '40', currency }) }))
    .status;
const cancel = async (id: string) => (await fetch(`${orders}/${id}`, { method: 'DELETE' })).status;

const providerAvailable = (available: boolean) =>
  fetch(`${providerUrl}/available`, { method: 'PUT', body: JSON.stringify(available) });
/** What the provider has booked for an order, in the order of time. */
async function bookings(orderId: string): Promise<string[]> {
  const all = (await (await fetch(`${providerUrl}/bookings`)).json()) as {
    kind: string;
    orderId: string;
  }[];
  return all.filter((booking) => booking.orderId === orderId).map(({ kind }) => kind);
}

const database = openDatabase('payments');
async function payment(orderId: string): Promise<string | undefined> {
  const { rows } = await database.query('select state from payments where order_id = $1', [
    orderId,
  ]);
  return rows[0]?.state;
}
const waiting = async (): Promise<string[]> =>
  (await database.query('select order_id, type from waiting_events order by position')).rows.map(
    (row) => `${row.order_id} ${row.type}`,
  );

const producer = new Producer({
  clientId: 'test',
  bootstrapBrokers,
  serializers: stringSerializers,
});
let payments: ChildProcess;

before(async () => {
  await runOnce('setup.ts');
  await Promise.all([start('orders.ts'), start('provider.ts')]);
  payments = await start('payments.ts');
});
after(async () => {
  await Promise.all([...running].map((child) => stop(child, 'SIGTERM')));
  await Promise.all([database.end(), producer.close()]);
});

test('an order is paid once, and placing it again changes nothing', async () => {
  assert.equal(await place('o-1'), 201);
  assert.equal(await place('o-1'), 409);
  await until('o-1 is paid', async () => (await payment('o-1')) === 'taken');
  assert.deepEqual(await bookings('o-1'), ['charge']);
});

test('a killed consumer loses no order and charges none twice', async () => {
  const ids = Array.from({ length: 40 }, (_, index) => `crash-${index}`);
  await Promise.all(ids.map((id) => place(id)));
  const paid = async () => (await Promise.all(ids.map(payment))).filter(Boolean).length;
  await until('some orders are paid', async () => (await paid()) > 0);
  await stop(payments, 'SIGKILL');
  assert.ok((await paid()) < ids.length, 'the consumer was killed in the middle of its work');
  payments = await start('payments.ts');
  await until('all orders are paid', async () => (await paid()) === ids.length);
  for (const id of ids) assert.deepEqual(await bookings(id), ['charge'], id);
});

test('while the provider is down events wait, and each order keeps its order', async () => {
  await providerAvailable(false);
  await place('down-1');
  await until('the first event waits', async () => (await waiting()).length === 1);
  await cancel('down-1');
  await place('down-2');
  await until('all events wait', async () => (await waiting()).length === 3);
  assert.equal(await payment('down-1'), undefined);

  await providerAvailable(true);
  await until('nothing waits', async () => (await waiting()).length === 0);
  assert.deepEqual(await bookings('down-1'), ['charge', 'refund']);
  assert.equal(await payment('down-1'), 'returned');
  assert.equal(await payment('down-2'), 'taken');
});

test('dead letters are replayed after a repair, and a cancelled order is not charged', async () => {
  const deadLetter = (id: string) =>
    new Promise<void>((resolve) => {
      payments.stdout?.on('data', (chunk) => {
        if (String(chunk).includes(`OrderPlaced of ${id} is a dead letter`)) resolve();
      });
    });
  const rejected = [deadLetter('pln-1'), deadLetter('pln-2')];
  await place('pln-1', 'PLN');
  await place('pln-2', 'PLN');
  await Promise.all(rejected);
  await cancel('pln-2');
  await until('the cancellation is known', async () => {
    const known = await database.query(`select from cancelled_orders where order_id = 'pln-2'`);
    return known.rowCount === 1;
  });

  assert.equal(await stop(payments, 'SIGTERM'), 0);
  payments = await start('payments.ts', { CURRENCIES: 'EUR,CZK,PLN' });
  await runOnce('replay.ts');
  await until('pln-1 is paid', async () => (await payment('pln-1')) === 'taken');
  // A marker with the same key comes after the replayed event of pln-2.
  const id = randomUUID();
  await producer.send({
    messages: [
      { topic: ordersTopic, key: 'pln-2', value: '{}', headers: { id, eventType: 'Marker' } },
    ],
  });
  await until('the marker is handled', async () => {
    const seen = await database.query('select from processed_events where event_id = $1', [id]);
    return seen.rowCount === 1;
  });
  assert.deepEqual(await bookings('pln-2'), []);
});

test('a repeated event has no effect, and a record without ID does not stop the consumer', async () => {
  const value = JSON.stringify({ orderId: 'twice', amount: '40', currency: 'EUR' });
  const headers = { id: randomUUID(), eventType: 'OrderPlaced' };
  const send = (message: object) =>
    producer.send({ messages: [{ topic: ordersTopic, key: 'twice', value, ...message }] });
  await send({ headers });
  await send({ headers });
  await send({});
  // Has the same key, so it is read after the three records above.
  const last = { id: randomUUID(), eventType: 'OrderCancelled' };
  await send({ headers: last });
  await until('the last event took effect', async () => (await payment('twice')) === 'returned');
  assert.deepEqual(await bookings('twice'), ['charge', 'refund']);
});

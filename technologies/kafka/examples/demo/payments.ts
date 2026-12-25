// The payment service. It reads the events of all orders and takes or returns the money.
import { Consumer, Producer, stringDeserializers, stringSerializers } from '@platformatic/kafka';
import type { PoolClient } from 'pg';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  bootstrapBrokers,
  deadLetterTopic,
  openDatabase,
  ordersTopic,
  providerUrl,
  transaction,
} from './config.ts';

interface OrderEvent {
  readonly id: string;
  readonly orderId: string;
  readonly type: string;
  readonly payload: string;
}

/** The provider does not answer. The event is fine and must wait. */
class ProviderDown extends Error {}
/** This version of the program cannot handle the event. Trying again would not help. */
class Rejected extends Error {}

const uuid = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
const currencies = new Set((process.env.CURRENCIES ?? 'EUR,CZK').split(','));
const pool = openDatabase('payments');
const producer = new Producer({
  clientId: 'payments',
  bootstrapBrokers,
  serializers: stringSerializers,
  idempotent: true,
});

/** The ID of the event is the idempotency key, so a repeated call books nothing twice. */
async function book(kind: 'charge' | 'refund', event: OrderEvent): Promise<void> {
  const response = await fetch(`${providerUrl}/bookings`, {
    method: 'POST',
    headers: { 'idempotency-key': event.id },
    body: JSON.stringify({ kind, orderId: event.orderId }),
    signal: AbortSignal.timeout(2000),
  }).catch((cause: unknown) => {
    throw new ProviderDown('no answer', { cause });
  });
  if (response.status >= 500) throw new ProviderDown(`status ${response.status}`);
  if (!response.ok) throw new Rejected(`the provider refused with status ${response.status}`);
}

function parsePayment(payload: string): { amount: string; currency: string } {
  try {
    const { amount, currency } = JSON.parse(payload);
    if (typeof amount === 'string' && typeof currency === 'string') return { amount, currency };
  } catch {
    // Not JSON: rejected below.
  }
  throw new Rejected('the event cannot be read');
}

async function apply(client: PoolClient, event: OrderEvent): Promise<void> {
  if (event.type === 'OrderPlaced') {
    const { amount, currency } = parsePayment(event.payload);
    const cancelled = await client.query('select from cancelled_orders where order_id = $1', [
      event.orderId,
    ]);
    if (cancelled.rowCount === 0) {
      if (!currencies.has(currency)) throw new Rejected(`unknown currency ${currency}`);
      await book('charge', event);
      await client.query('insert into payments (order_id, amount, currency) values ($1, $2, $3)', [
        event.orderId,
        amount,
        currency,
      ]);
    }
  } else if (event.type === 'OrderCancelled') {
    const taken = await client.query('select from payments where order_id = $1', [event.orderId]);
    if (taken.rowCount === 1) {
      await book('refund', event);
      await client.query(`update payments set state = 'returned' where order_id = $1`, [
        event.orderId,
      ]);
    }
    await client.query('insert into cancelled_orders values ($1)', [event.orderId]);
  }
  // Other types are not for this service. They count as handled.
  await client.query('insert into processed_events values ($1)', [event.id]);
}

/** Lets only one process at a time work on an order, until the transaction ends. */
const lockOrder = (client: PoolClient, orderId: string) =>
  client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [orderId]);

async function toDeadLetters(event: OrderEvent, reason: string): Promise<void> {
  await producer.send({
    messages: [
      {
        topic: deadLetterTopic,
        key: event.orderId,
        value: event.payload,
        headers: { id: event.id, eventType: event.type, reason },
      },
    ],
  });
  console.log(`payments: ${event.type} of ${event.orderId} is a dead letter: ${reason}`);
}

/** Handles a new event, or lets it wait behind the others of its order. */
const receive = (event: OrderEvent): Promise<void> =>
  transaction(pool, async (client) => {
    await lockOrder(client, event.orderId);
    const known = await client.query('select from processed_events where event_id = $1', [
      event.id,
    ]);
    if (known.rowCount === 1) return;
    const wait = () =>
      client.query(
        `insert into waiting_events (event_id, order_id, type, payload)
         values ($1, $2, $3, $4) on conflict (event_id) do nothing`,
        [event.id, event.orderId, event.type, event.payload],
      );
    const others = await client.query('select from waiting_events where order_id = $1 limit 1', [
      event.orderId,
    ]);
    if (others.rowCount === 1) {
      await wait();
      return;
    }
    try {
      await apply(client, event);
    } catch (error) {
      if (error instanceof ProviderDown) await wait();
      else if (error instanceof Rejected) await toDeadLetters(event, error.message);
      else throw error;
    }
  });

/** Tries the first waiting event of an order. Returns true if the next one may follow at once. */
const retryFirst = (orderId: string): Promise<boolean> =>
  transaction(pool, async (client) => {
    await lockOrder(client, orderId);
    const { rows } = await client.query<OrderEvent>(
      `select event_id as id, order_id as "orderId", type, payload
       from waiting_events where order_id = $1 order by position limit 1`,
      [orderId],
    );
    const [event] = rows;
    if (event === undefined) return false;
    try {
      await apply(client, event);
    } catch (error) {
      if (error instanceof ProviderDown) {
        // Waits 1, 2, 4, … seconds, at most one minute. There is no last attempt: an event
        // is not wrong because the provider is down.
        await client.query(
          `update waiting_events set attempts = attempts + 1,
             next_attempt_at = now() + least(60, power(2, least(attempts, 6))) * interval '1 second'
           where event_id = $1`,
          [event.id],
        );
        return false;
      }
      if (!(error instanceof Rejected)) throw error;
      await toDeadLetters(event, error.message);
    }
    await client.query('delete from waiting_events where event_id = $1', [event.id]);
    return true;
  });

async function retryWaiting(signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    // Only the first event of an order counts; the others cannot overtake it.
    const { rows } = await pool.query<{ orderId: string }>(
      `select "orderId" from (
         select distinct on (order_id) order_id as "orderId", next_attempt_at
         from waiting_events order by order_id, position
       ) as firsts where next_attempt_at <= now()`,
    );
    for (const { orderId } of rows) while (await retryFirst(orderId));
    await sleep(500, undefined, { signal }).catch(() => undefined);
  }
}

const consumer = new Consumer({
  clientId: 'payments',
  groupId: 'payments',
  bootstrapBrokers,
  deserializers: stringDeserializers,
  sessionTimeout: 3000,
  heartbeatInterval: 1000,
});
const stream = await consumer.consume({
  topics: [ordersTopic],
  mode: 'committed',
  fallbackMode: 'earliest',
  autocommit: false,
});

const stopping = new AbortController();
process.once('SIGTERM', () => {
  stopping.abort();
  void stream.close();
});
console.log('payments: ready');

async function consumeOrders(): Promise<void> {
  for await (const message of stream) {
    const event = {
      id: message.headers.get('id') ?? '',
      orderId: message.key ?? '',
      type: message.headers.get('eventType') ?? '',
      payload: message.value ?? '',
    };
    // Without an ID nobody can recognize a repetition, so such a record never takes effect.
    if (uuid.test(event.id) && event.orderId !== '') await receive(event);
    else await toDeadLetters(event, 'the record has no event ID or no order ID');
    // Everything about the event is in the database or in the dead-letter topic now.
    await message.commit();
  }
}

// Any other error, such as a lost database, ends the process. Its supervisor starts it again,
// and the event comes again, because its offset was not committed.
await Promise.all([consumeOrders(), retryWaiting(stopping.signal)]);
await Promise.all([consumer.close(true), producer.close()]);
await pool.end();

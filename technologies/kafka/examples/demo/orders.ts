// The order service. It never talks to Kafka: it writes events into its outbox table.
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import type { PoolClient } from 'pg';
import { openDatabase, ordersPort, transaction } from './config.ts';

interface Order {
  readonly id: string;
  readonly amount: string;
  readonly currency: string;
}

const pool = openDatabase('orders');

/** Debezium reads the insert from the log of the database, so the row can go at once. */
async function publish(client: PoolClient, orderId: string, type: string, payload: object) {
  const { rows } = await client.query<{ id: string }>(
    `insert into outbox (aggregatetype, aggregateid, type, payload)
     values ('order', $1, $2, $3) returning id`,
    [orderId, type, payload],
  );
  await client.query('delete from outbox where id = $1', [rows[0]?.id]);
}

/** Returns false if the order exists already. */
const place = ({ id, amount, currency }: Order): Promise<boolean> =>
  transaction(pool, async (client) => {
    const { rowCount } = await client.query(
      'insert into orders (id, amount, currency) values ($1, $2, $3) on conflict do nothing',
      [id, amount, currency],
    );
    if (rowCount === 0) return false;
    await publish(client, id, 'OrderPlaced', { orderId: id, amount, currency });
    return true;
  });

/** Returns false if there is no such order, or if it was cancelled before. */
const cancel = (id: string): Promise<boolean> =>
  transaction(pool, async (client) => {
    const { rowCount } = await client.query(
      `update orders set state = 'cancelled' where id = $1 and state = 'placed'`,
      [id],
    );
    if (rowCount === 0) return false;
    await publish(client, id, 'OrderCancelled', { orderId: id });
    return true;
  });

function parseOrder(body: string): Order | undefined {
  try {
    const { id, amount, currency } = JSON.parse(body);
    const valid =
      typeof id === 'string' &&
      typeof amount === 'string' &&
      /^\d{1,10}(\.\d{1,2})?$/.test(amount) &&
      Number(amount) > 0 &&
      typeof currency === 'string';
    return valid ? { id, amount, currency } : undefined;
  } catch {
    return undefined;
  }
}

async function route(method: string, path: string, body: string): Promise<number> {
  if (method === 'POST' && path === '/orders') {
    const order = parseOrder(body);
    if (order === undefined) return 400;
    return (await place(order)) ? 201 : 409;
  }
  const id = /^\/orders\/([\w-]+)$/.exec(path)?.[1];
  if (method === 'DELETE' && id !== undefined) return (await cancel(id)) ? 204 : 409;
  return 404;
}

const server = createServer(async (request, response) => {
  try {
    response.statusCode = await route(request.method ?? '', request.url ?? '', await text(request));
  } catch (error) {
    console.error(error);
    response.statusCode = 500;
  }
  response.end();
}).listen(ordersPort, () => console.log(`orders: ready on port ${ordersPort}`));

process.once('SIGTERM', () => server.close(() => pool.end()));

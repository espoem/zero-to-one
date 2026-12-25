// The web service. It keeps nothing in its own memory, so any number of copies can run.
import { createServer } from 'node:http';
import { readThrough } from '../lib/04-cache-aside.ts';
import { openClient, outsideUrl, reservationSeconds, saleKeys, shopPort } from './config.ts';

interface Answer {
  readonly status: number;
  readonly body: object;
  readonly headers?: Record<string, string>;
}

/** Five requests at once, then one every 200 ms. */
const msPerRequest = 200;
const burst = 5;

const client = await openClient(`shop-${shopPort}`);

async function loadProduct(id: string): Promise<string> {
  const response = await fetch(`${outsideUrl}/products/${id}`);
  if (!response.ok) throw new Error(`the catalogue answered ${response.status}`);
  return response.text();
}

async function show(id: string): Promise<Answer> {
  // The description may be a little old. The stock comes fresh from the counter.
  const [description, stock] = await Promise.all([
    readThrough(client, `product:${id}`, () => loadProduct(id), { ttlSeconds: 60 }),
    client.get(saleKeys(id)[0] ?? ''),
  ]);
  return { status: 200, body: { ...JSON.parse(description), left: Number(stock) } };
}

async function limited(customer: string): Promise<Answer | undefined> {
  const words = [String(msPerRequest), String(burst)];
  const wait = Number(await client.fcall('gcra_request', [`rate:{${customer}}`], words));
  if (wait === 0) return undefined;
  const headers = { 'Retry-After': String(Math.ceil(wait / 1000)) };
  return { status: 429, body: { error: 'too many requests' }, headers };
}

const statusOf: Record<string, number> = {
  reserved: 201,
  bought: 200,
  'sold-out': 409,
  expired: 410,
};

async function change(name: 'sale_reserve' | 'sale_buy', id: string, customer: string) {
  const state = String(
    await client.fcall(name, saleKeys(id), [customer, String(reservationSeconds)]),
  );
  return { status: statusOf[state] ?? 500, body: { state } };
}

async function route(method: string, path: string): Promise<Answer> {
  const [, kind, id = '', action, customer = ''] = path.split('/');
  if (kind !== 'products' || !/^[a-z]+$/.test(id)) return { status: 404, body: {} };
  if (method === 'GET' && action === undefined) return show(id);
  if (method !== 'PUT' || !/^[\w-]{1,40}$/.test(customer)) return { status: 404, body: {} };
  const refusal = await limited(customer);
  if (refusal !== undefined) return refusal;
  if (action === 'reservations') return change('sale_reserve', id, customer);
  if (action === 'orders') return change('sale_buy', id, customer);
  return { status: 404, body: {} };
}

const server = createServer((request, response) => {
  route(request.method ?? '', request.url ?? '')
    .catch((error: unknown): Answer => {
      console.error(String(error));
      // Every request can be repeated without harm, so the customer may simply try again.
      return { status: 503, body: { error: 'try again' }, headers: { 'Retry-After': '1' } };
    })
    .then(({ status, body, headers }) => {
      response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      response.end(JSON.stringify(body));
    });
});
server.listen(shopPort, () => console.log(`shop ready on ${shopPort}`));

process.once('SIGTERM', () => {
  server.close(() => client.close());
});

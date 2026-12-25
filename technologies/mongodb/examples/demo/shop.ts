// The web service. It keeps nothing in its own memory, so any number of copies can run.
import { createServer, type IncomingMessage } from 'node:http';
import { json } from 'node:stream/consumers';
import { MongoServerError } from 'mongodb';
import { collectionsOf, type Line, openClient, shopPort } from './config.ts';
import { placeOrder, SoldOut } from './orders.ts';
import { search } from './search.ts';

interface Answer {
  readonly status: number;
  readonly body: unknown;
}

class BadRequest extends Error {}
const INVALID_DOCUMENT = 121;

const client = openClient(`shop-${shopPort}`);
const collections = collectionsOf(client);

/** Cents are whole numbers. */
function centsOf(text: string): number {
  if (!/^\d{1,9}$/.test(text)) throw new BadRequest('a price is a whole number of cents');
  return Number(text);
}

function isLine(value: Partial<Record<keyof Line, unknown>>): value is Line {
  const { product, sku, count } = value;
  return (
    typeof product === 'string' &&
    typeof sku === 'string' &&
    Number.isInteger(count) &&
    Number(count) > 0
  );
}

/** Text must be text. An object in its place could contain an operator of a query. */
async function readOrder(request: IncomingMessage): Promise<{ customer: string; lines: Line[] }> {
  const body = (await json(request).catch(() => null)) as Record<string, unknown> | null;
  const { customer, lines } = body ?? {};
  if (typeof customer !== 'string' || !Array.isArray(lines) || lines.length === 0) {
    throw new BadRequest('customer and lines are needed');
  }
  if (!lines.every((line) => isLine(Object(line)))) throw new BadRequest('a line is wrong');
  return { customer, lines: lines.map(({ product, sku, count }) => ({ product, sku, count })) };
}

async function changePrice(id: string, sku: string, price: number): Promise<Answer> {
  const { matchedCount } = await collections.products.updateOne(
    { _id: id, 'variants.sku': sku },
    { $set: { 'variants.$.price': price } },
  );
  return { status: matchedCount === 1 ? 204 : 404, body: null };
}

async function route(request: IncomingMessage): Promise<Answer> {
  const { pathname, searchParams } = new URL(request.url ?? '', 'http://shop');
  const [, kind, id = '', part, sku = ''] = pathname.split('/').map(decodeURIComponent);
  const what = `${request.method} ${kind}`;
  if (what === 'GET search') {
    const maxPrice = searchParams.get('maxPrice');
    const page = await search(collections, {
      words: searchParams.get('q') || null,
      brand: searchParams.get('brand') || null,
      colour: searchParams.get('colour') || null,
      maxPrice: maxPrice === null ? null : centsOf(maxPrice),
      after: searchParams.get('after'),
    });
    return { status: 200, body: page };
  }
  if (what === 'GET products') {
    const product = await collections.products.findOne({ _id: id });
    return { status: product === null ? 404 : 200, body: product };
  }
  if (what === 'PUT products' && part === 'prices') {
    return changePrice(id, sku, centsOf(searchParams.get('cents') ?? ''));
  }
  if (what === 'PUT orders') {
    const { customer, lines } = await readOrder(request);
    return { status: 200, body: await placeOrder(client, id, customer, lines) };
  }
  return { status: 404, body: null };
}

function answerFor(error: unknown): Answer {
  if (error instanceof BadRequest) return { status: 400, body: { error: error.message } };
  if (error instanceof SoldOut) return { status: 409, body: { error: 'sold out' } };
  if (error instanceof MongoServerError && error.code === INVALID_DOCUMENT) {
    return { status: 400, body: { error: 'the product would not be valid' } };
  }
  console.error(String(error));
  // Every request can be repeated without harm, so the customer may simply try again.
  return { status: 503, body: { error: 'try again' } };
}

const server = createServer((request, response) => {
  route(request)
    .catch(answerFor)
    .then(({ status, body }) => {
      response.writeHead(status, { 'Content-Type': 'application/json' });
      response.end(status === 204 ? undefined : JSON.stringify(body));
    });
});
await client.connect();
server.listen(shopPort, () => console.log(`shop ready on ${shopPort}`));

process.once('SIGTERM', () => {
  server.close(() => client.close());
});

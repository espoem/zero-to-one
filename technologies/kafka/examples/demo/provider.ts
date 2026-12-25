// A stand-in for the payment provider. It keeps everything in memory.
import { createServer, type IncomingMessage } from 'node:http';
import { json } from 'node:stream/consumers';
import { setTimeout as sleep } from 'node:timers/promises';
import { providerUrl } from './config.ts';

interface Booking {
  readonly kind: 'charge' | 'refund';
  readonly orderId: string;
}

const bookings = new Map<string, Booking>();
let available = true;

async function answer(route: string, request: IncomingMessage): Promise<[number, unknown?]> {
  if (route === 'GET /bookings') return [200, [...bookings.values()]];
  // The caller can disappear while it sends. Then this line throws and nothing is booked.
  const body = await json(request);
  if (route === 'PUT /available') {
    available = body === true;
    return [200];
  }
  if (!available) return [503];
  const key = request.headers['idempotency-key'];
  if (route !== 'POST /bookings' || typeof key !== 'string') return [400];
  // The same key books only once, however often the request comes.
  if (!bookings.has(key)) bookings.set(key, body as Booking);
  // The money has moved, but the caller does not know it yet. A crash in this moment is the
  // reason for the idempotency key.
  await sleep(30);
  return [201];
}

const server = createServer(async (request, response) => {
  try {
    const [status, body] = await answer(`${request.method} ${request.url}`, request);
    response.writeHead(status).end(body === undefined ? undefined : JSON.stringify(body));
  } catch (error) {
    console.error(`provider: request failed: ${String(error)}`);
    response.writeHead(400).end();
  }
}).listen(Number(new URL(providerUrl).port), () => console.log('provider: ready'));

process.once('SIGTERM', () => server.close());

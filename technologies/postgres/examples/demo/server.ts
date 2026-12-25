import { createServer, type IncomingMessage } from 'node:http';
import { accounts, type Order, pool, statement, tenantOf, transfer } from './ledger.ts';

const port = Number(process.env.PORT ?? 4210);
const firstId = '00000000-0000-0000-0000-000000000000';

class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readOrder(request: IncomingMessage): Promise<Order> {
  // Decodes across chunks, so a character that is split between two of them stays whole.
  request.setEncoding('utf8');
  let text = '';
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 10_000) throw new Refused(413, 'too large');
  }
  let body: Partial<Record<keyof Order, unknown>> | null;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Refused(400, 'not JSON');
  }
  const { source, target, amount, description } = body ?? {};
  const key = request.headers['idempotency-key'];
  const isInt = (value: unknown): value is number =>
    Number.isInteger(value) && Number(value) > 0 && Number(value) < 2 ** 31;
  if (
    typeof key !== 'string' ||
    key.length < 1 ||
    key.length > 100 ||
    !isInt(source) ||
    !isInt(target) ||
    source === target ||
    !isInt(amount) ||
    typeof description !== 'string' ||
    description.length > 500 ||
    description.includes('\0')
  )
    throw new Refused(400, 'needs a header idempotency-key, source, target, amount, description');
  return { key, source, target, amount, description };
}

async function answer(request: IncomingMessage): Promise<[status: number, body: unknown]> {
  const url = new URL(request.url ?? '/', 'http://demo');
  const token = request.headers.authorization?.replace('Bearer ', '') ?? '';
  const tenant = await tenantOf(token);
  if (tenant === null) throw new Refused(401, 'unknown token');

  if (request.method === 'GET' && url.pathname === '/accounts')
    return [200, await accounts(tenant)];

  const page = /^\/accounts\/(\d{1,9})\/statement$/.exec(url.pathname);
  if (request.method === 'GET' && page) {
    const after = url.searchParams.get('after') ?? firstId;
    if (!/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(after)) throw new Refused(400, 'after');
    return [200, await statement(tenant, Number(page[1]), after)];
  }
  if (request.method === 'POST' && url.pathname === '/transfers') {
    const outcome = await transfer(tenant, await readOrder(request));
    const status = {
      done: 201,
      repeated: 200,
      'other request': 422,
      'no such account': 404,
      'not covered': 409,
    }[outcome.status];
    return [status, outcome];
  }
  throw new Refused(404, 'not found');
}

const server = createServer((request, response) => {
  answer(request)
    .catch((error: unknown): [number, unknown] => {
      if (error instanceof Refused) return [error.status, { error: error.message }];
      console.error(error);
      return [500, { error: 'internal error' }];
    })
    .then(([status, body]) => {
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    });
});
server.listen(port, '127.0.0.1', () => console.log(`ready on ${port}`));
process.once('SIGTERM', () => {
  server.close(() => pool.end());
  server.closeIdleConnections();
});

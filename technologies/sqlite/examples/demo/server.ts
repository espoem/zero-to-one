// The HTTP server. Usage: node server.ts <database file> <port>
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Change } from '../ts/lib/11-sync-log.ts';
import { Store, type Position } from './store.ts';

const MAX_BODY = 1024 * 1024;

class BadRequest extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new BadRequest(413, 'the request is larger than 1 MiB');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new BadRequest(400, 'the body is not JSON');
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isId = (value: unknown): boolean => typeof value === 'string' && value !== '';
const isCount = (value: unknown, min: number): boolean =>
  Number.isSafeInteger(value) && (value as number) >= min;

const isChange = (c: unknown): c is Change =>
  isObject(c) &&
  isId(c['device']) &&
  isCount(c['n'], 1) &&
  isId(c['note']) &&
  (c['text'] === null || typeof c['text'] === 'string') &&
  isCount(c['base'], 0);
const isPosition = (p: unknown): p is Position =>
  isObject(p) && isCount(p['seq'], 1) && isId(p['device']) && isCount(p['n'], 1);

function parse(body: unknown): { changes: Change[]; position: Position | null } {
  if (!isObject(body)) throw new BadRequest(400, 'expected { changes, position }');
  const { changes, position } = body;
  if (!Array.isArray(changes) || changes.length > 100 || !changes.every(isChange)) {
    throw new BadRequest(400, 'changes must be a list of at most 100 changes');
  }
  if (position !== null && !isPosition(position)) throw new BadRequest(400, 'wrong position');
  return { changes, position };
}

const [path = 'server.db', port = '4220'] = process.argv.slice(2);
const store = new Store(path);

const server = createServer(async (request, response) => {
  const send = (status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };
  try {
    if (request.method !== 'POST' || request.url !== '/sync') return send(404, 'use POST /sync');
    const { changes, position } = parse(await readJson(request));
    const reply = store.sync(changes, position);
    send(reply.kind === 'refused' ? 409 : 200, reply);
  } catch (error) {
    if (error instanceof BadRequest) return send(error.status, error.message);
    console.error(error);
    send(500, 'internal error');
  }
});

server.listen(Number(port), '127.0.0.1', () => {
  console.log(`listening on ${(server.address() as AddressInfo).port}`);
});
process.on('SIGTERM', () => {
  server.close(() => store.db.close());
});

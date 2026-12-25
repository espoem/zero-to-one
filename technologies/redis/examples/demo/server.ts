// The web service. It keeps nothing in its own memory, so any number of copies can run.
import { createServer, type IncomingMessage } from 'node:http';
import { openLeague, type Player } from './league.ts';

const env = process.env;
const port = Number(env.PORT ?? 4200);
const league = await openLeague({
  url: env.REDIS_URL ?? 'redis://127.0.0.1:6398',
  sessionSeconds: Number(env.SESSION_SECONDS ?? 1800),
  guestSeconds: Number(env.GUEST_SECONDS ?? 3600),
  resultsPer10Seconds: Number(env.RESULTS_PER_10_SECONDS ?? 20),
});

interface Answer {
  readonly status: number;
  readonly body?: object;
  readonly headers?: Record<string, string>;
}
class Refusal extends Error {
  readonly answer: Answer;
  constructor(status: number, error: string, headers?: Record<string, string>) {
    super(error);
    this.answer = { status, body: { error }, ...(headers && { headers }) };
  }
}

const isName = (value: unknown): value is string =>
  typeof value === 'string' && /^[\w-]{1,30}$/.test(value);

async function read(request: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of request.setEncoding('utf8')) {
    text += chunk;
    if (text.length > 10_000) throw new Refusal(413, 'too large');
  }
  try {
    const body: unknown = JSON.parse(text);
    if (typeof body === 'object' && body !== null) return body as Record<string, unknown>;
  } catch {
    // The answer below covers both cases.
  }
  throw new Refusal(400, 'the body must be a JSON object');
}

function playerFrom({ name, country, about = '', style, guest = false }: Record<string, unknown>) {
  const styleIsValid =
    Array.isArray(style) &&
    style.length === 3 &&
    style.every((part) => typeof part === 'number' && part >= 0 && part <= 1);
  if (
    !isName(name) ||
    typeof country !== 'string' ||
    country.length !== 2 ||
    typeof about !== 'string' ||
    typeof guest !== 'boolean' ||
    !styleIsValid
  )
    throw new Refusal(400, 'this is not a valid player');
  return { name, country, about, style: style as number[], guest, points: 0 } satisfies Player;
}

async function mustBeSignedIn(request: IncomingMessage): Promise<string> {
  const token = /^Bearer (\S+)$/.exec(request.headers.authorization ?? '')?.[1];
  const name = token === undefined ? undefined : await league.whoIs(token);
  if (name === undefined) throw new Refusal(401, 'sign in first');
  return name;
}

async function signIn(name: string, device: unknown): Promise<Answer> {
  const token = await league.signIn(name, typeof device === 'string' ? device : 'unknown');
  if (token === undefined) throw new Refusal(404, 'unknown player');
  return { status: 201, body: { token } };
}

async function report(request: IncomingMessage): Promise<Answer> {
  const name = await mustBeSignedIn(request);
  const { match, points } = await read(request);
  if (!isName(match) || !Number.isInteger(points) || Number(points) < 1 || Number(points) > 1000)
    throw new Refusal(400, 'this is not a valid result');
  const seconds = await league.mustWait(name);
  if (seconds !== undefined)
    throw new Refusal(429, 'too many results', { 'Retry-After': String(seconds) });
  const outcome = await league.result(name, match, Number(points));
  if (!outcome.startsWith('counted')) throw new Refusal(409, outcome);
  return { status: 200, body: { outcome } };
}

const routes: Record<
  string,
  (request: IncomingMessage, query: URLSearchParams) => Promise<Answer>
> = {
  'GET /health': async () => ({ status: (await league.isReady()) ? 200 : 503 }),
  'POST /players': async (request) => {
    const body = await read(request);
    const player = playerFrom(body);
    if (!(await league.join(player))) throw new Refusal(409, 'the name is taken');
    return signIn(player.name, body.device);
  },
  'POST /sessions': async (request) => {
    const { name, device } = await read(request);
    if (!isName(name)) throw new Refusal(400, 'this is not a name');
    return signIn(name, device);
  },
  'DELETE /sessions': async (request) => {
    await league.signOutEverywhere(await mustBeSignedIn(request));
    return { status: 204 };
  },
  'GET /me': async (request) => {
    const name = await mustBeSignedIn(request);
    const [player, devices] = await Promise.all([league.profile(name), league.devices(name)]);
    if (player === undefined) throw new Refusal(404, 'unknown player');
    return { status: 200, body: { ...player, devices } };
  },
  'DELETE /me': async (request) => {
    await league.leave(await mustBeSignedIn(request));
    return { status: 204 };
  },
  'POST /results': report,
  'GET /leaderboard': async () => ({ status: 200, body: await league.top() }),
  'GET /leaderboard/me': async (request) => {
    return { status: 200, body: await league.around(await mustBeSignedIn(request)) };
  },
  'GET /opponents': async (request, query) => {
    const me = await league.profile(await mustBeSignedIn(request));
    if (me === undefined) throw new Refusal(404, 'unknown player');
    const body = await league.opponents(me, query.get('country') ?? me.country);
    return { status: 200, body };
  },
  'GET /players': async (_, query) => {
    return { status: 200, body: await league.find(query.get('about') ?? '') };
  },
};

const server = createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url ?? '/', 'http://localhost');
  const route = routes[`${request.method} ${pathname}`];
  Promise.resolve<Answer>(route?.(request, searchParams) ?? { status: 404 })
    .catch((error: unknown): Answer => {
      if (error instanceof Refusal) return error.answer;
      console.error(String(error));
      // A result carries the ID of its match, so the caller may send it again without harm.
      return { status: 503, body: { error: 'try again' }, headers: { 'Retry-After': '1' } };
    })
    .then(({ status, body, headers }) => {
      response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
      response.end(body && JSON.stringify(body));
    });
});
server.listen(port, () => console.log(`league ready on ${port}`));

process.once('SIGTERM', () => {
  server.close(() => void league.close());
});

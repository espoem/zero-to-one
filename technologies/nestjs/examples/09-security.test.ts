import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { Controller, Get, Post, StandardSchemaValidationPipe } from '@nestjs/common';
import { AuthenticationModule, PasswordHasher, Public } from '@nestjs/authentication';
import { AuthorizationModule, Can } from '@nestjs/authorization';
import type { NestNodeApplication } from '@nestjs/platform-node';
import { BookingPolicy, SecureBookingsModule } from './apps/09-secure-bookings.ts';
import { startApp } from './support.ts';

const password = 'correct horse';

function start(t: TestContext): Promise<NestNodeApplication> {
  return startApp(t, SecureBookingsModule, (app) => {
    app.useGlobalPipes(new StandardSchemaValidationPipe());
    app.useSecurityHeaders();
    app.enableCsrfProtection();
  });
}

interface Tokens {
  accessToken: string;
  refreshToken: string;
}

async function tokensOf(app: NestNodeApplication, name: string): Promise<Tokens> {
  const answer = await app.inject({
    method: 'POST',
    url: '/auth/token',
    payload: { email: `${name}@example.com`, password },
  });
  assert.equal(answer.statusCode, 200);
  return answer.json();
}

async function get(app: NestNodeApplication, url: string, token?: string): Promise<number> {
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  return (await app.inject({ url, headers })).statusCode;
}

test('401 without a sign-in, 403 without the right, 404 for a booking of somebody else', async (t) => {
  const app = await start(t);
  const ada = (await tokensOf(app, 'ada')).accessToken;
  const eve = (await tokensOf(app, 'eve')).accessToken;
  assert.equal(await get(app, '/bookings'), 401);
  assert.equal(await get(app, '/bookings', ada), 403);
  assert.equal(await get(app, '/bookings', eve), 200);
  assert.equal(await get(app, '/bookings/1', ada), 200);
  assert.equal(await get(app, '/bookings/2', ada), 404);
  assert.equal(await get(app, '/bookings/2', eve), 200);
});

test('a route without a rule is closed for everybody', async (t) => {
  const app = await start(t);
  const eve = (await tokensOf(app, 'eve')).accessToken;
  assert.equal(await get(app, '/bookings/1/invoice', eve), 403);
});

test('a changed token is refused', async (t) => {
  const app = await start(t);
  const { accessToken } = await tokensOf(app, 'ada');
  const [head, , signature] = accessToken.split('.');
  const claims = Buffer.from(JSON.stringify({ sub: 'u-eve' })).toString('base64url');
  assert.equal(await get(app, '/bookings', `${head}.${claims}.${signature}`), 401);
});

test('a refresh token that is used twice ends the sign-in', async (t) => {
  const app = await start(t);
  const first = (await tokensOf(app, 'ada')).refreshToken;
  const renew = (refreshToken: string) =>
    app.inject({ method: 'POST', url: '/auth/refresh', payload: { refreshToken } });
  const second = (await renew(first)).json<Tokens>().refreshToken;
  assert.equal((await renew(first)).statusCode, 401);
  assert.equal((await renew(second)).statusCode, 401);
});

test('the session cookie is not readable for scripts and does not work for writes from other sites', async (t) => {
  const app = await start(t);
  const answer = await app.inject({
    method: 'POST',
    url: '/auth/session',
    payload: { email: 'ada@example.com', password },
  });
  const cookie = String(answer.headers['set-cookie']);
  assert.match(cookie, /^__Host-sid=/);
  for (const part of ['HttpOnly', 'Secure', 'SameSite=Lax'])
    assert.match(cookie, RegExp(part, 'i'));

  const sid = cookie.split(';')[0]!;
  assert.equal(
    (await app.inject({ url: '/bookings/1', headers: { cookie: sid } })).statusCode,
    200,
  );
  const foreign = await app.inject({
    method: 'POST',
    url: '/auth/session',
    headers: { cookie: sid, 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' },
    payload: { email: 'ada@example.com', password },
  });
  assert.equal(foreign.statusCode, 403);
});

test('after five attempts for a token, the next one gets a 429', async (t) => {
  const app = await start(t);
  const guess = async (url: string): Promise<number> => {
    const payload = { email: 'ada@example.com', password: 'wrong' };
    return (await app.inject({ method: 'POST', url, payload })).statusCode;
  };
  // Each route that checks a password needs the limit, or a script uses the other one.
  for (const url of ['/auth/token', '/auth/session']) {
    const answers = [];
    for (let attempt = 1; attempt <= 6; attempt += 1) answers.push(await guess(url));
    assert.deepEqual(answers, [401, 401, 401, 401, 401, 429]);
  }
});

test('each response carries the security headers', async (t) => {
  const app = await start(t);
  const { headers } = await app.inject({ url: '/unknown' });
  assert.equal(headers['x-content-type-options'], 'nosniff');
  assert.match(String(headers['content-security-policy']), /default-src 'self'/);
});

test('equal passwords have different hashes, and an old hash asks for a new one', async () => {
  const old = new PasswordHasher({ logN: 10 });
  const [first, second] = [await old.hash(password), await old.hash(password)];
  assert.notEqual(first, second);
  assert.ok(await old.verify(password, second));
  assert.ok(!(await old.verify('wrong', second)));
  assert.ok(!(await old.verify(password, undefined)));
  assert.ok(new PasswordHasher({ logN: 11 }).needsRehash(first));
});

test('the wrong order of the two modules stops the start', async (t) => {
  @Controller()
  class Rooms {
    @Get()
    @Can(BookingPolicy, 'viewAll')
    list(): void {}
  }
  const wrong = {
    imports: [AuthorizationModule.forRoot(), AuthenticationModule.forRoot()],
    controllers: [Rooms],
    providers: [BookingPolicy],
  };
  await assert.rejects(
    startApp(t, wrong),
    /import AuthenticationModule before AuthorizationModule/,
  );
});

test('a list of allowed origins does not answer other sites', async (t) => {
  @Public()
  @Controller()
  class Prices {
    @Get()
    list(): string {
      return 'prices';
    }
    @Post()
    change(): string {
      return 'changed';
    }
  }
  const app = await startApp(t, { controllers: [Prices] }, (it) => {
    it.enableCors({ origin: ['https://app.example.com'] });
  });
  const allowed = async (origin: string): Promise<unknown> =>
    (await app.inject({ url: '/', headers: { origin } })).headers['access-control-allow-origin'];
  assert.equal(await allowed('https://app.example.com'), 'https://app.example.com');
  assert.equal(await allowed('https://evil.example'), undefined);
  // CORS decides who may read the answer. The request itself still runs.
  const foreign = {
    method: 'POST',
    url: '/',
    headers: { origin: 'https://evil.example' },
  } as const;
  assert.equal((await app.inject(foreign)).body, 'changed');
});

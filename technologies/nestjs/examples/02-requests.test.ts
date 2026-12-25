import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  Body,
  Controller,
  Cookies,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  RawBody,
  Redirect,
  Res,
  SignedCookies,
  Sse,
  UploadedFile,
  UseInterceptors,
  Version,
  VersioningType,
  type MessageEvent,
} from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { FileInterceptor, NodeAdapter } from '@nestjs/platform-node';
import { interval, map, take, type Observable } from 'rxjs';
import { listen, startApp } from './support.ts';

test('the answer follows from the method, the decorators and the returned value', async (t) => {
  @Controller('jobs')
  class Jobs {
    @Post()
    create(@Body() job: unknown): unknown {
      return job;
    }

    @Post('start')
    @HttpCode(202)
    @Header('Cache-Control', 'no-store')
    start(): void {}

    @Get('count')
    count(): number {
      return 5;
    }

    @Get('old')
    @Redirect('/jobs', 301)
    old(): void {}
  }
  const app = await startApp(t, { controllers: [Jobs] });

  const created = await app.inject({ method: 'POST', url: '/jobs', payload: { id: 1 } });
  assert.deepEqual([created.statusCode, created.json()], [201, { id: 1 }]);
  const started = await app.inject({ method: 'POST', url: '/jobs/start' });
  assert.deepEqual([started.statusCode, started.body], [202, '']);
  assert.equal(started.headers['cache-control'], 'no-store');
  const count = await app.inject({ method: 'GET', url: '/jobs/count' });
  assert.deepEqual([count.body, count.headers['content-type']], ['5', 'text/plain; charset=utf-8']);
  const old = await app.inject({ method: 'GET', url: '/jobs/old' });
  assert.deepEqual([old.statusCode, old.headers.location], [301, '/jobs']);
});

test('a wildcard gives a list of decoded parts, also with dots and slashes', async (t) => {
  @Controller('files')
  class Files {
    @Get('*path')
    file(@Param('path') parts: string[]): string[] {
      return parts;
    }
  }
  const app = await startApp(t, { controllers: [Files] });
  const parts = async (url: string): Promise<unknown> =>
    (await app.inject({ method: 'GET', url })).json();
  assert.deepEqual(await parts('/files/2026/plan.pdf'), ['2026', 'plan.pdf']);
  assert.deepEqual(await parts('/files/..%2Fsecret'), ['../secret']);
});

test('query values are texts, and a repeated name gives a list', async (t) => {
  @Controller()
  class Search {
    @Get('search')
    search(@Query() query: unknown): unknown {
      return query;
    }
  }
  const app = await startApp(t, { controllers: [Search] });
  const answer = await app.inject({ method: 'GET', url: '/search?seats=4&tag=a&tag=b&at[from]=9' });
  assert.deepEqual(answer.json(), { seats: '4', tag: ['a', 'b'], 'at[from]': '9' });
});

test('a body is refused if it is too large, broken or dangerous, and ignored if its type is unknown', async (t) => {
  @Controller()
  class Notes {
    @Post('notes')
    create(@Body() body: unknown): { got: string } {
      return { got: typeof body };
    }
  }
  const app = await startApp(t, { controllers: [Notes] });
  const send = async (payload: string, type = 'application/json'): Promise<unknown[]> => {
    const headers = { 'content-type': type };
    const answer = await app.inject({ method: 'POST', url: '/notes', headers, payload });
    return [answer.statusCode, answer.json().got];
  };
  assert.deepEqual(await send('{"a":1}'), [201, 'object']);
  assert.deepEqual(await send(`{"a":"${'x'.repeat(102_400)}"}`), [413, undefined]);
  assert.deepEqual(await send('{bad'), [400, undefined]);
  assert.deepEqual(await send('{"__proto__":{"admin":true}}'), [400, undefined]);
  assert.deepEqual(await send('hello', 'text/plain'), [201, 'undefined']);
});

test('a method that asks for the response must send it itself', async (t) => {
  @Controller()
  class Reports {
    @Get('lost')
    lost(@Res() _response: unknown): { lost: boolean } {
      return { lost: true };
    }

    @Get('sent')
    sent(@Res({ passthrough: true }) response: { status(code: number): void }): { sent: boolean } {
      response.status(203);
      return { sent: true };
    }
  }
  const app = await startApp(t, { controllers: [Reports] });
  const lost = app.inject({ method: 'GET', url: '/lost' }).then(() => 'an answer');
  assert.equal(await Promise.race([lost, sleep(100, 'silence')]), 'silence');
  const sent = await app.inject({ method: 'GET', url: '/sent' });
  assert.deepEqual([sent.statusCode, sent.json()], [203, { sent: true }]);
});

test('a changed signed cookie is not returned, but the plain decorator still shows it', async (t) => {
  @Controller()
  class Session {
    constructor(private readonly host: HttpAdapterHost) {}

    @Post('login')
    login(@Res({ passthrough: true }) response: unknown): void {
      const options = { signed: true, httpOnly: true, sameSite: 'lax', maxAge: 3600 } as const;
      this.host.httpAdapter.setCookie(response, 'user', '7', options);
    }

    @Get('me')
    me(@SignedCookies('user') user?: string, @Cookies('user') raw?: string): unknown {
      return { user, raw: raw?.slice(0, 4) };
    }
  }
  const app = await NestFactory.create({ controllers: [Session] }, new NodeAdapter(), {
    logger: false,
    cookies: { secret: 'only-for-this-test' },
  });
  await app.init();
  t.after(() => app.close());

  const login = await app.inject({ method: 'POST', url: '/login' });
  const header = String(login.headers['set-cookie']);
  assert.match(header, /; Path=\/; Max-Age=3600; HttpOnly; SameSite=Lax$/);
  const cookie = header.split(';')[0] ?? '';
  const me = async (value: string): Promise<unknown> =>
    (await app.inject({ method: 'GET', url: '/me', headers: { cookie: value } })).json();
  assert.deepEqual(await me(cookie), { user: '7', raw: 's:7.' });
  assert.deepEqual(await me(cookie.replace('7.', '8.')), { raw: 's:8.' });
});

test('the raw body has the exact bytes that the sender signed', async (t) => {
  @Controller()
  class Hooks {
    @Post('hooks')
    receive(@RawBody() raw: Buffer, @Body() body: unknown): unknown {
      const sign = (data: string | Buffer): string =>
        createHmac('sha256', 'shared').update(data).digest('hex');
      return { raw: sign(raw), again: sign(JSON.stringify(body)) };
    }
  }
  const app = await NestFactory.create({ controllers: [Hooks] }, new NodeAdapter(), {
    logger: false,
    rawBody: true,
  });
  await app.init();
  t.after(() => app.close());
  const payload = '{"paid":1.0,  "id":7}';
  const headers = { 'content-type': 'application/json' };
  const answer = await app.inject({ method: 'POST', url: '/hooks', headers, payload });
  const expected = createHmac('sha256', 'shared').update(payload).digest('hex');
  assert.equal(answer.json().raw, expected);
  assert.notEqual(answer.json().again, expected);
});

test('an uploaded file above the limit is refused', async (t) => {
  @Controller()
  class Files {
    @Post('files')
    @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 } }))
    upload(@UploadedFile() file: { originalname: string; size: number }): unknown {
      return { name: file.originalname, size: file.size };
    }
  }
  const url = `${await listen(await startApp(t, { controllers: [Files] }))}/files`;
  const send = (content: string): Promise<Response> => {
    const body = new FormData();
    body.append('file', new Blob([content]), 'plan.txt');
    return fetch(url, { method: 'POST', body });
  };
  assert.deepEqual(await (await send('short')).json(), { name: 'plan.txt', size: 5 });
  assert.equal((await send('longer than ten')).status, 413);
});

test('a stream reports an early error as a status and a late one by breaking the connection', async (t) => {
  @Controller()
  class Exports {
    @Get('missing')
    // oxlint-disable-next-line require-yield -- the error comes before the first value
    async *missing(): AsyncGenerator<string> {
      throw new NotFoundException();
    }

    @Get('broken')
    async *broken(): AsyncGenerator<string> {
      yield 'first line\n';
      await sleep(5);
      throw new Error('disk full');
    }
  }
  const base = await listen(await startApp(t, { controllers: [Exports] }));
  assert.equal((await fetch(`${base}/missing`)).status, 404);
  const broken = await fetch(`${base}/broken`);
  assert.equal(broken.status, 200);
  await assert.rejects(broken.text(), /terminated/);
});

test('a stream stops when the client goes away', async (t) => {
  const stopped = Promise.withResolvers<string>();
  @Controller()
  class Rows {
    @Get('rows')
    async *rows(): AsyncGenerator<{ row: number }> {
      try {
        for (let row = 0; ; row++) {
          yield { row };
          await sleep(5);
        }
      } finally {
        stopped.resolve('stopped');
      }
    }
  }
  const base = await listen(await startApp(t, { controllers: [Rows] }));
  const abort = new AbortController();
  const answer = await fetch(`${base}/rows`, { signal: abort.signal });
  assert.equal(answer.headers.get('content-type'), 'application/x-ndjson');
  const first = await answer.body?.getReader().read();
  assert.equal(new TextDecoder().decode(first?.value).split('\n')[0], '{"row":0}');
  abort.abort();
  assert.equal(await stopped.promise, 'stopped');
});

test('server-sent events get a number as their ID', async (t) => {
  @Controller()
  class Clock {
    @Sse('ticks')
    ticks(): Observable<MessageEvent> {
      return interval(1).pipe(
        take(2),
        map((n) => ({ data: { n } })),
      );
    }
  }
  const base = await listen(await startApp(t, { controllers: [Clock] }));
  const text = await (await fetch(`${base}/ticks`)).text();
  assert.equal(text.trim(), 'id: 1\ndata: {"n":0}\n\nid: 2\ndata: {"n":1}');
});

test('the default version is for routes without a version, not for requests without one', async (t) => {
  @Controller('rooms')
  class Rooms {
    @Version('1')
    @Get()
    first(): string {
      return 'one';
    }

    @Version('2')
    @Get()
    second(): string {
      return 'two';
    }

    @Get('plan')
    plan(): string {
      return 'plan';
    }
  }
  const byPath = await startApp(t, { controllers: [Rooms] }, (app) =>
    app.enableVersioning({ type: VersioningType.URI }),
  );
  const status = async (url: string): Promise<number> =>
    (await byPath.inject({ method: 'GET', url })).statusCode;
  assert.equal((await byPath.inject({ method: 'GET', url: '/v2/rooms' })).body, 'two');
  assert.deepEqual([await status('/rooms/plan'), await status('/v1/rooms/plan')], [200, 404]);

  const byHeader = await startApp(t, { controllers: [Rooms] }, (app) =>
    app.enableVersioning({ type: VersioningType.HEADER, header: 'x-version', defaultVersion: '1' }),
  );
  const ask = async (headers: Record<string, string>): Promise<string> =>
    (await byHeader.inject({ method: 'GET', url: '/rooms', headers })).body;
  assert.equal(await ask({ 'x-version': '2' }), 'two');
  assert.match(await ask({}), /Cannot GET/);
});

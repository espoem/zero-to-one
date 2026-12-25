import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  Body,
  Controller,
  Get,
  Headers,
  Inject,
  Injectable,
  Post,
  ServiceUnavailableException,
  UseInterceptors,
} from '@nestjs/common';
import { CACHE_MANAGER, CacheInterceptor, CacheModule, type Cache } from '@nestjs/cache-manager';
import { HttpClient, HttpClientModule } from '@nestjs/http-client';
import { IdempotencyModule, Idempotent } from '@nestjs/idempotency';
import { Bulkhead, Resilience, ResilienceModule, Retry, Signal } from '@nestjs/resilience';
import { Cron, ScheduleModule, SchedulerRegistry } from '@nestjs/schedule';
import { listen, startApp } from './support.ts';

test('a payment with the same key runs once', async (t) => {
  let charges = 0;
  @Controller('payments')
  class Payments {
    @Post()
    @Idempotent({ required: true })
    async pay(@Body('amount') amount: number): Promise<object> {
      charges += 1;
      await sleep(20);
      if (amount === 0) throw new ServiceUnavailableException();
      return { receipt: charges };
    }
  }
  const app = await startApp(t, {
    imports: [IdempotencyModule.forRoot()],
    controllers: [Payments],
  });
  const pay = (key: string, amount: number) =>
    app.inject({
      method: 'POST',
      url: '/payments',
      headers: { 'idempotency-key': key },
      payload: { amount },
    });

  const [first, second] = await Promise.all([pay('a', 5), pay('a', 5)]);
  assert.deepEqual([first.statusCode, second.statusCode], [201, 409]); // the first still runs
  const repeated = await pay('a', 5);
  assert.equal(repeated.headers['idempotent-replayed'], 'true');
  assert.deepEqual(repeated.json(), { receipt: 1 });
  assert.equal((await pay('a', 6)).statusCode, 422); // the same key for something else
  assert.equal(charges, 1);

  await pay('b', 0);
  await pay('b', 0);
  assert.equal(charges, 3); // a 503 is not kept, so the handler runs again
});

test('a slow service costs little time, and then no time at all', async (t) => {
  let calls = 0;
  let aborted = 0;
  let isSlow = true;
  @Controller()
  class Prices {
    @Get()
    @Resilience('prices')
    async price(@Signal() signal: AbortSignal): Promise<string> {
      calls += 1;
      if (!isSlow) return 'price';
      return sleep(5_000, 'late', { signal }).catch((error) => {
        aborted += 1;
        throw error;
      });
    }
  }
  const prices = {
    timeout: '20ms',
    retry: { attempts: 2, backoff: { delay: '1ms' } },
    circuitBreaker: { minimumCalls: 4, failureRateThreshold: 50, openDuration: '100ms' },
  } as const;
  const app = await startApp(t, {
    imports: [ResilienceModule.forRoot({ presets: { prices } })],
    controllers: [Prices],
  });
  const status = async (): Promise<number> => (await app.inject('/')).statusCode;

  assert.deepEqual([await status(), await status()], [504, 504]);
  assert.deepEqual([calls, aborted], [4, 4]);
  assert.equal(await status(), 503); // open: the service is not called
  assert.equal(calls, 4);
  isSlow = false;
  await sleep(120);
  assert.equal(await status(), 200);
});

test('a retry does not repeat a POST', async (t) => {
  let calls = 0;
  @Controller()
  class Bookings {
    @Post()
    @Retry({ attempts: 3 })
    create(): void {
      calls += 1;
      throw new ServiceUnavailableException();
    }
  }
  const app = await startApp(t, { imports: [ResilienceModule.forRoot()], controllers: [Bookings] });
  assert.equal((await app.inject({ method: 'POST', url: '/' })).statusCode, 503);
  assert.equal(calls, 1);
});

test('a bulkhead refuses work above the limit', async (t) => {
  const release = Promise.withResolvers<void>();
  const started = Promise.withResolvers<void>();
  @Controller()
  class Reports {
    @Get()
    @Bulkhead({ maxConcurrent: 1, maxQueue: 0 })
    async build(): Promise<string> {
      started.resolve();
      await release.promise;
      return 'report';
    }
  }
  const app = await startApp(t, { imports: [ResilienceModule.forRoot()], controllers: [Reports] });
  const first = app.inject('/').then((answer) => answer.statusCode);
  await started.promise;
  assert.equal((await app.inject('/')).statusCode, 503);
  release.resolve();
  assert.equal(await first, 200);
});

test('the cache interceptor gives the answer of one user to another', async (t) => {
  @Controller('me')
  @UseInterceptors(CacheInterceptor)
  class Profile {
    @Get()
    show(@Headers('authorization') user: string): string {
      return `profile of ${user}`;
    }
  }
  const app = await startApp(t, { imports: [CacheModule.register()], controllers: [Profile] });
  const show = async (authorization: string): Promise<string> =>
    (await app.inject({ url: '/me', headers: { authorization } })).body;
  assert.equal(await show('ada'), 'profile of ada');
  assert.equal(await show('bob'), 'profile of ada'); // the key is only the address
});

test('many requests for a missing entry start one load', async (t) => {
  let loads = 0;
  @Injectable()
  class Rooms {
    constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}
    find(): Promise<string> {
      return this.cache.wrap(
        'rooms',
        async () => {
          loads += 1;
          await sleep(10);
          return 'rooms';
        },
        60_000,
      );
    }
  }
  const app = await startApp(t, { imports: [CacheModule.register()], providers: [Rooms] });
  const rooms = app.get(Rooms);
  await Promise.all(Array.from({ length: 50 }, () => rooms.find()));
  assert.equal(loads, 1);
});

test('a scheduled job starts again although the last run has not ended', async (t) => {
  const running = { plain: 0, waiting: 0 };
  const mostAtOnce = { plain: 0, waiting: 0 };
  const run = async (job: 'plain' | 'waiting'): Promise<void> => {
    running[job] += 1;
    mostAtOnce[job] = Math.max(mostAtOnce[job], running[job]);
    await sleep(10);
    running[job] -= 1;
  };
  @Injectable()
  class Reports {
    @Cron('0 3 * * *', { name: 'plain' })
    plain(): Promise<void> {
      return run('plain');
    }
    @Cron('0 3 * * *', { name: 'waiting', waitForCompletion: true })
    waiting(): Promise<void> {
      return run('waiting');
    }
  }
  const app = await startApp(t, { imports: [ScheduleModule.forRoot()], providers: [Reports] });
  const jobs = app.get(SchedulerRegistry);
  for (const name of ['plain', 'waiting']) {
    const job = jobs.getCronJob(name);
    await Promise.all([job.fireOnTick(), job.fireOnTick()]);
  }
  assert.deepEqual(mostAtOnce, { plain: 2, waiting: 1 });
});

test('the HTTP client throws for an error status and for a timeout', async (t) => {
  @Controller()
  class Partner {
    @Get('missing')
    missing(): void {
      throw new ServiceUnavailableException();
    }
    @Get('slow')
    slow(): Promise<void> {
      return sleep(300);
    }
  }
  const partner = await listen(await startApp(t, { controllers: [Partner] }));
  const app = await startApp(t, {
    imports: [HttpClientModule.register({ baseUrl: partner, timeout: '50ms' })],
  });
  const http = app.get(HttpClient, { strict: false });
  await assert.rejects(http.get('/missing'), /503/);
  await assert.rejects(http.get('/slow'), /time/i);
});

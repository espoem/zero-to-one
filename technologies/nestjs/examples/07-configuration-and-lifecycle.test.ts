import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  ConsoleLogger,
  Controller,
  Get,
  Injectable,
  ServiceUnavailableException,
  type BeforeApplicationShutdown,
  type OnApplicationShutdown,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { EventEmitter2, EventEmitterModule, OnEvent } from '@nestjs/event-emitter';
import { z } from 'zod';
import { listen, startApp } from './support.ts';

const quiet = { logger: false, abortOnError: false } as const;

/** Sets variables for one test. */
function setEnvironment(t: TestContext, values: Record<string, string>): void {
  const before = { ...process.env };
  Object.assign(process.env, values);
  t.after(() => {
    process.env = before;
  });
}

const settings = z.object({
  PORT: z.coerce.number().int().max(65535).default(3000),
  DATABASE_URL: z.url(),
  SHOW_PRICES: z.stringbool().default(false),
});

test('one place reads the environment and gives typed values', async (t) => {
  setEnvironment(t, { DATABASE_URL: 'postgres://localhost/rooms', SHOW_PRICES: 'false' });
  const context = await NestFactory.createApplicationContext(
    { providers: [{ provide: 'SETTINGS', useFactory: () => settings.parse(process.env) }] },
    quiet,
  );
  assert.deepEqual(context.get('SETTINGS'), {
    PORT: 3000,
    DATABASE_URL: 'postgres://localhost/rooms',
    SHOW_PRICES: false,
  });
  await context.close();
});

test('the config module names all wrong variables and stops the start', async (t) => {
  setEnvironment(t, { PORT: '99999' });
  delete process.env.DATABASE_URL;
  const load = async (): Promise<unknown> =>
    NestFactory.createApplicationContext(
      { imports: [ConfigModule.forRoot({ ignoreEnvFile: true, validationSchema: settings })] },
      quiet,
    );
  await assert.rejects(load, (error: Error) => {
    assert.match(error.message, /PORT: Too big/);
    assert.match(error.message, /DATABASE_URL: Invalid input/);
    return true;
  });
});

test('the config service gives converted values, and get accepts any name', async (t) => {
  setEnvironment(t, { PORT: '8080', DATABASE_URL: 'postgres://localhost/rooms' });
  const context = await NestFactory.createApplicationContext(
    { imports: [ConfigModule.forRoot({ ignoreEnvFile: true, validationSchema: settings })] },
    quiet,
  );
  const config = context.get(ConfigService);
  assert.equal(config.get('PORT'), 8080);
  assert.equal(config.get('DATABSE_URL'), undefined);
  assert.throws(() => config.getOrThrow('DATABSE_URL'), /does not exist/);
  await context.close();
});

test('a JSON log has fields, and redact does not look into texts', (t) => {
  const lines: Array<Record<string, unknown>> = [];
  const collect = (line: string | Uint8Array): boolean => {
    lines.push(JSON.parse(String(line)));
    return true;
  };
  const mocks = [process.stdout, process.stderr].map((s) => t.mock.method(s, 'write', collect));
  const logger = new ConsoleLogger('Bookings', { json: true, redact: ['password'] });
  logger.log('Created', { bookingId: 7, password: 'secret' });
  logger.log('Login with password=secret');
  logger.error('Payment failed', new Error('timeout'), { bookingId: 7 });
  for (const { mock } of mocks) mock.restore();

  const [created, login, failed] = lines;
  assert.ok(created && login && failed);
  assert.equal(created.message, 'Created');
  assert.deepEqual(created.params, { bookingId: 7, password: '[REDACTED]' });
  assert.equal(login.message, 'Login with password=secret');
  assert.equal((failed.error as Error).message, 'timeout');
  assert.deepEqual(failed.params, { bookingId: 7 });
});

test('an event in memory hides errors and is lost without a listener', async () => {
  const log: string[] = [];
  @Injectable()
  class Mailer {
    @OnEvent('booking.created')
    async send(id: number): Promise<void> {
      await sleep(1);
      log.push(`mail for ${id}`);
    }
    @OnEvent('booking.created')
    fail(): void {
      throw new Error('no printer');
    }
  }
  @Injectable()
  class Importer implements OnModuleInit {
    constructor(private readonly events: EventEmitter2) {}
    onModuleInit(): void {
      log.push(`too early: ${this.events.emit('booking.created', 1)}`);
    }
  }
  const context = await NestFactory.createApplicationContext(
    { imports: [EventEmitterModule.forRoot()], providers: [Mailer, Importer] },
    quiet,
  );
  const events = context.get(EventEmitter2, { strict: false });
  assert.equal(events.emit('booking.created', 2), true); // no error, and nobody has waited
  assert.deepEqual(log, ['too early: false']);
  await events.emitAsync('booking.created', 3);
  assert.deepEqual(log, ['too early: false', 'mail for 2', 'mail for 3']);
  await context.close();
});

/** Ends the readiness first, waits for the routers, and closes the database at the very end. */
@Injectable()
class Database implements OnModuleDestroy, BeforeApplicationShutdown, OnApplicationShutdown {
  protected isOpen = true;
  isReady = true;
  /** The test ends the delay itself, so it does not depend on the speed of the computer. */
  readonly delay = Promise.withResolvers<void>();

  query(): string {
    if (!this.isOpen) throw new Error('the pool is closed');
    return 'row';
  }
  onModuleDestroy(): void {
    this.isReady = false;
  }
  async beforeApplicationShutdown(): Promise<void> {
    await this.delay.promise;
  }
  onApplicationShutdown(): void {
    this.isOpen = false;
  }
}

@Injectable()
class ImpatientDatabase extends Database {
  override onModuleDestroy(): void {
    this.isOpen = false;
  }
}

/** Starts a slow request, closes the application and looks at what clients see. */
async function closeDuringRequest(t: TestContext, useClass: typeof Database): Promise<object> {
  const slowStarted = Promise.withResolvers<void>();
  const slowMayEnd = Promise.withResolvers<void>();
  @Controller()
  class Example {
    constructor(private readonly database: Database) {}
    @Get('slow')
    async slow(): Promise<string> {
      slowStarted.resolve();
      await slowMayEnd.promise;
      return this.database.query();
    }
    @Get('fast')
    fast(): string {
      return this.database.query();
    }
    @Get('ready')
    ready(): string {
      if (!this.database.isReady) throw new ServiceUnavailableException();
      return 'ready';
    }
  }
  const providers = [{ provide: Database, useClass }];
  const app = await startApp(t, { controllers: [Example], providers });
  const url = await listen(app);
  const status = async (path: string): Promise<number> => (await fetch(`${url}/${path}`)).status;

  assert.equal(await status('ready'), 200);
  const slow = status('slow');
  await slowStarted.promise;
  const closed = app.close();
  const during = { ready: await status('ready'), fast: await status('fast') };
  app.get(Database).delay.resolve();
  slowMayEnd.resolve();
  const result = { ...during, slow: await slow };
  await closed;
  await assert.rejects(status('fast'));
  return result;
}

test('requests during the shutdown get an answer', async (t) => {
  assert.deepEqual(await closeDuringRequest(t, Database), { ready: 503, fast: 200, slow: 200 });
});

test('a pool that closes in onModuleDestroy breaks open requests', async (t) => {
  assert.deepEqual(await closeDuringRequest(t, ImpatientDatabase), {
    ready: 200,
    fast: 500,
    slow: 500,
  });
});

test('an error in onModuleInit stops the start, an error in onModuleDestroy does not stop the end', async () => {
  const log: string[] = [];
  @Injectable()
  class Broken implements OnModuleInit {
    onModuleInit(): void {
      throw new Error('no database');
    }
  }
  await assert.rejects(
    NestFactory.createApplicationContext({ providers: [Broken] }, quiet),
    /no database/,
  );
  @Injectable()
  class Careless implements OnModuleDestroy, OnApplicationShutdown {
    onModuleDestroy(): void {
      throw new Error('lost');
    }
    onApplicationShutdown(): void {
      log.push('closed');
    }
  }
  const context = await NestFactory.createApplicationContext({ providers: [Careless] }, quiet);
  await context.close();
  assert.deepEqual(log, ['closed']);
});

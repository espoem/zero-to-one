import assert from 'node:assert/strict';
import { createHistogram, type RecordableHistogram } from 'node:perf_hooks';
import { test, type TestContext } from 'node:test';
import {
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  Param,
  type CallHandler,
  type DynamicModule,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
  TerminusModule,
  type HealthCheckResult,
} from '@nestjs/terminus';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import { finalize, type Observable } from 'rxjs';
import { startApp } from './support.ts';

@Injectable()
class PaymentClient {
  pay(): Promise<string> {
    throw new Error('A test must never pay real money.');
  }
}

@Controller('payments')
class PaymentsController {
  constructor(private readonly client: PaymentClient) {}
  @Get()
  pay(): Promise<string> {
    return this.client.pay();
  }
}

class PaymentsModule {
  static forRoot(): DynamicModule {
    return {
      module: PaymentsModule,
      controllers: [PaymentsController],
      providers: [PaymentClient],
    };
  }
}

const paymentsModule = PaymentsModule.forRoot();

@Module({ imports: [paymentsModule] })
class AppModule {}

const fakeClient = { pay: async (): Promise<string> => 'paid by a fake' };

@Module({
  controllers: [PaymentsController],
  providers: [{ provide: PaymentClient, useValue: fakeClient }],
})
class FakePaymentsModule {}

async function startTest(
  t: TestContext,
  builder: TestingModuleBuilder,
): Promise<NestNodeApplication> {
  const testing = await builder.compile();
  const app = testing.createNestApplication<NestNodeApplication>(new NodeAdapter(), {
    logger: false,
  });
  await app.init();
  t.after(() => app.close());
  return app;
}

test('a test starts the real application and replaces only the outside world', async (t) => {
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PaymentClient)
    .useValue(fakeClient);
  const answer = await (await startTest(t, builder)).inject('/payments');
  assert.equal(answer.body, 'paid by a fake');
});

test('a replacement for something that does not exist is ignored without an error', async (t) => {
  const statusWith = async (module: DynamicModule): Promise<number> => {
    const builder = Test.createTestingModule({ imports: [AppModule] })
      .overrideModule(module)
      .useModule(FakePaymentsModule);
    return (await (await startTest(t, builder)).inject('/payments')).statusCode;
  };
  assert.equal(await statusWith(paymentsModule), 200);
  // The same call again makes another object, so the real client stays.
  assert.equal(await statusWith(PaymentsModule.forRoot()), 500);

  const typo = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider('PaymentClient')
    .useValue(fakeClient);
  assert.equal((await (await startTest(t, typo)).inject('/payments')).statusCode, 500);
});

test('a database that is down stops the traffic and not the process', async (t) => {
  let isDown = false;
  const ping = async (): Promise<void> => {
    if (isDown) throw new Error('connect ECONNREFUSED 10.0.0.7:5432');
  };
  @Controller('health')
  class Health {
    constructor(
      private readonly health: HealthCheckService,
      private readonly indicator: HealthIndicatorService,
    ) {}
    @Get('live')
    @HealthCheck()
    live(): Promise<HealthCheckResult> {
      return this.health.check([]);
    }
    @Get('ready')
    @HealthCheck()
    ready(): Promise<HealthCheckResult> {
      return this.health.check([
        () => this.indicator.check('database').attempt(ping).withTimeout('1s'),
        () => this.indicator.check('cache').degraded('off'),
      ]);
    }
  }
  const module = { imports: [TerminusModule.forRoot({ logger: false })], controllers: [Health] };
  const app = await startApp(t, module);
  const status = async (path: string): Promise<number> =>
    (await app.inject(`/health/${path}`)).statusCode;

  assert.deepEqual([await status('live'), await status('ready')], [200, 200]);
  isDown = true;
  assert.deepEqual([await status('live'), await status('ready')], [200, 503]);
  // Everybody who can open the address sees the error with the internal address.
  assert.match((await app.inject('/health/ready')).body, /10\.0\.0\.7/);
});

test('a metric has one name for each route and not for each address', async (t) => {
  const durations = new Map<string, RecordableHistogram>();
  @Injectable()
  class Timing implements NestInterceptor {
    constructor(@Inject('DURATIONS') private readonly all: typeof durations) {}
    intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
      const route = `${context.getClass().name}.${context.getHandler().name}`;
      const histogram = this.all.get(route) ?? createHistogram();
      this.all.set(route, histogram);
      const start = performance.now();
      return next.handle().pipe(
        finalize(() => {
          histogram.record(Math.max(1, Math.round((performance.now() - start) * 1_000)));
        }),
      );
    }
  }
  @Controller('rooms')
  class Rooms {
    @Get(':id')
    find(@Param('id') id: string): string {
      return id;
    }
  }
  const app = await startApp(t, {
    controllers: [Rooms],
    providers: [
      { provide: 'DURATIONS', useValue: durations },
      { provide: APP_INTERCEPTOR, useClass: Timing },
    ],
  });
  for (const id of [1, 2, 3]) await app.inject(`/rooms/${id}`);
  assert.deepEqual([...durations.keys()], ['Rooms.find']);
  assert.equal(durations.get('Rooms.find')?.count, 3);
});

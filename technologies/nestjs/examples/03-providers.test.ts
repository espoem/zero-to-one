import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  Controller,
  Get,
  Inject,
  Injectable,
  Module,
  Optional,
  Scope,
  type ModuleMetadata,
} from '@nestjs/common';
import {
  ContextIdFactory,
  DiscoveryModule,
  DiscoveryService,
  INQUIRER,
  LazyModuleLoader,
  NestFactory,
  REQUEST,
  type ContextId,
  type HostComponentInfo,
} from '@nestjs/core';
import { startApp } from './support.ts';

interface WithHeaders {
  headers: Record<string, string>;
}

const start = (module: ModuleMetadata): ReturnType<typeof NestFactory.createApplicationContext> =>
  NestFactory.createApplicationContext(module, { logger: false, abortOnError: false });

@Injectable()
class Database {}

test('a token leads to a value, a class, a factory or another token', async () => {
  const context = await start({
    providers: [
      Database,
      { provide: 'LIMIT', useValue: 20 },
      { provide: 'STORE', useExisting: Database },
      { provide: 'COPY', useClass: Database },
      {
        provide: 'CLIENT',
        inject: ['LIMIT', { token: 'LABEL', optional: true }],
        useFactory: async (limit: number, label = 'none') => {
          await sleep(1);
          return `client with ${limit} connections, label ${label}`;
        },
      },
    ],
  });
  assert.equal(context.get('CLIENT'), 'client with 20 connections, label none');
  assert.equal(context.get('STORE'), context.get(Database));
  assert.notEqual(context.get('COPY'), context.get(Database));
  await context.close();
});

test('the last provider for a token wins without a warning', async () => {
  const context = await start({
    providers: [
      { provide: 'LIMIT', useValue: 1 },
      { provide: 'LIMIT', useValue: 2 },
    ],
  });
  assert.equal(context.get('LIMIT'), 2);
  await context.close();
});

test('a factory that fails stops the start', async () => {
  const useFactory = async (): Promise<never> => {
    throw new Error('no database');
  };
  await assert.rejects(start({ providers: [{ provide: 'DB', useFactory }] }), /no database/);
});

test('factories that do not need each other run at the same time', async () => {
  // Each factory waits for a signal from the other one. One after the other they would never end.
  const [first, second] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const factory =
    (own: PromiseWithResolvers<void>, other: PromiseWithResolvers<void>) =>
    async (): Promise<string> => {
      own.resolve();
      await other.promise;
      return 'ready';
    };
  const context = await start({
    providers: [
      { provide: 'A', useFactory: factory(first, second) },
      { provide: 'B', useFactory: factory(second, first) },
    ],
  });
  assert.equal(context.get('B'), 'ready');
  await context.close();
});

test('an optional dependency that is missing leaves room for a default', async () => {
  @Injectable()
  class Mailer {
    constructor(@Optional() @Inject('SENDER') readonly sender = 'noreply@example.com') {}
  }
  const context = await start({ providers: [Mailer] });
  assert.equal(context.get(Mailer).sender, 'noreply@example.com');
  await context.close();
});

test('each class gets its own transient object', async () => {
  @Injectable({ scope: Scope.TRANSIENT })
  class Log {
    constructor(@Inject(INQUIRER) readonly owner: object) {}
  }
  @Injectable()
  class Rooms {
    constructor(
      readonly log: Log,
      readonly second: Log,
    ) {}
  }
  @Injectable()
  class Bookings {
    constructor(readonly log: Log) {}
  }
  const context = await start({ providers: [Log, Rooms, Bookings] });
  const [rooms, bookings] = [context.get(Rooms), context.get(Bookings)];
  assert.notEqual(rooms.log, bookings.log);
  assert.equal(rooms.log, rooms.second);
  assert.equal(rooms.log.owner.constructor.name, 'Rooms');
  await context.close();
});

test('request scope climbs up to the controller', async (t) => {
  const created: string[] = [];
  @Injectable()
  class Repository {
    constructor() {
      created.push('Repository');
    }
  }
  @Injectable({ scope: Scope.REQUEST })
  class CurrentUser {
    readonly name: string | undefined;
    constructor(@Inject(REQUEST) request?: WithHeaders) {
      created.push('CurrentUser');
      this.name = request?.headers['x-user'];
    }
  }
  @Injectable()
  class Bookings {
    constructor(
      readonly user: CurrentUser,
      readonly repository: Repository,
    ) {
      created.push('Bookings');
    }
  }
  @Controller()
  class BookingsController {
    constructor(private readonly bookings: Bookings) {
      created.push('BookingsController');
    }
    @Get('mine')
    mine(): { user: string | undefined } {
      return { user: this.bookings.user.name };
    }
  }
  const app = await startApp(t, {
    controllers: [BookingsController],
    providers: [Bookings, Repository, CurrentUser],
  });
  assert.deepEqual(created.splice(0), ['Repository']);

  const ask = async (user: string): Promise<unknown> =>
    (await app.inject({ method: 'GET', url: '/mine', headers: { 'x-user': user } })).json();
  assert.deepEqual(await ask('ada'), { user: 'ada' });
  assert.deepEqual(created.splice(0), ['CurrentUser', 'Bookings', 'BookingsController']);

  assert.throws(() => app.get(Bookings), /use "resolve\(\)" instead/);
  assert.equal((await app.resolve(Bookings)).user.name, undefined);
  const id = ContextIdFactory.create();
  app.registerRequestByContextId({ headers: { 'x-user': 'job' } }, id);
  assert.equal((await app.resolve(Bookings, id)).user.name, 'job');
});

test('data of a request in a shared object leaks into other requests', async (t) => {
  @Controller()
  class Leaky {
    private user = '';
    constructor(private readonly storage: AsyncLocalStorage<string>) {}
    @Get('me')
    async me(): Promise<{ field: string; storage: string | undefined }> {
      this.user = this.storage.getStore() ?? '';
      await sleep(5);
      return { field: this.user, storage: this.storage.getStore() };
    }
  }
  const storage = new AsyncLocalStorage<string>();
  const providers = [{ provide: AsyncLocalStorage, useValue: storage }];
  const app = await startApp(t, { controllers: [Leaky], providers }, (nest) =>
    nest.use((request: WithHeaders, _response: unknown, next: () => void) =>
      storage.run(request.headers['x-user'] ?? '', next),
    ),
  );
  const ask = async (user: string): Promise<unknown> =>
    (await app.inject({ method: 'GET', url: '/me', headers: { 'x-user': user } })).json();
  assert.deepEqual(await Promise.all([ask('ada'), ask('bob')]), [
    { field: 'bob', storage: 'ada' },
    { field: 'bob', storage: 'bob' },
  ]);
});

test('a durable class that reads the user keeps the first user of the tenant', async (t) => {
  let created = 0;
  @Injectable({ scope: Scope.REQUEST })
  class CurrentUser {
    readonly name: string | undefined;
    constructor(@Inject(REQUEST) request: { user?: string }) {
      this.name = request.user;
    }
  }
  @Injectable({ scope: Scope.REQUEST, durable: true })
  class TenantPrices {
    constructor(readonly user: CurrentUser) {
      created++;
    }
  }
  @Controller()
  class PricesController {
    constructor(private readonly prices: TenantPrices) {}
    @Get('prices')
    show(): unknown {
      return { user: this.prices.user.name };
    }
  }
  const tenants = new Map<string, ContextId>();
  ContextIdFactory.apply({
    attach(contextId: ContextId, request: WithHeaders) {
      const tenant = request.headers['x-tenant'] ?? '';
      const own = tenants.get(tenant) ?? ContextIdFactory.create();
      tenants.set(tenant, own);
      return {
        resolve: (info: HostComponentInfo) => (info.isTreeDurable ? own : contextId),
        payload: { tenant, user: request.headers['x-user'] },
      };
    },
  });
  t.after(() => ContextIdFactory.apply({ attach: () => undefined }));
  const app = await startApp(t, {
    controllers: [PricesController],
    providers: [CurrentUser, TenantPrices],
  });
  const ask = async (tenant: string, user: string): Promise<unknown> => {
    const headers = { 'x-tenant': tenant, 'x-user': user };
    return (await app.inject({ method: 'GET', url: '/prices', headers })).json();
  };
  assert.deepEqual(await ask('north', 'ada'), { user: 'ada' });
  assert.deepEqual(await ask('north', 'bob'), { user: 'ada' });
  assert.deepEqual(await ask('south', 'cid'), { user: 'cid' });
  assert.equal(created, 2);
});

test('a module loaded later gets no lifecycle hooks', async () => {
  let initialised = 0;
  @Injectable()
  class Reports {
    onModuleInit(): void {
      initialised++;
    }
  }
  @Module({ providers: [Reports] })
  class ReportsModule {}
  const context = await start({ providers: [Database] });
  const reference = await context.get(LazyModuleLoader).load(() => ReportsModule);
  const again = await context.get(LazyModuleLoader).load(() => ReportsModule);
  assert.ok(reference.get(Reports) instanceof Reports);
  assert.equal(again.get(Reports), reference.get(Reports));
  assert.equal(initialised, 0);
  await context.close();
});

test('classes with a decorator can be found at run time', async () => {
  const Job = DiscoveryService.createDecorator<string>();
  @Job('nightly')
  @Injectable()
  class Cleanup {}
  const context = await start({ imports: [DiscoveryModule], providers: [Cleanup, Database] });
  const discovery = context.get(DiscoveryService, { strict: false });
  const jobs = discovery
    .getProviders({ metadataKey: Job.KEY })
    .map((wrapper) => [wrapper.name, discovery.getMetadataByDecorator(Job, wrapper)]);
  assert.deepEqual(jobs, [['Cleanup', 'nightly']]);
  await context.close();
});

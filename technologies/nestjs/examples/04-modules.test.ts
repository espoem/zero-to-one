import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ConfigurableModuleBuilder,
  Global,
  Inject,
  Injectable,
  Module,
  forwardRef,
  type DynamicModule,
} from '@nestjs/common';
import { NestFactory, SerializedGraph } from '@nestjs/core';

type Root = Parameters<typeof NestFactory.createApplicationContext>[0];
type Options = NonNullable<Parameters<typeof NestFactory.createApplicationContext>[1]>;
const start = (
  root: Root,
  options?: Options,
): ReturnType<typeof NestFactory.createApplicationContext> =>
  NestFactory.createApplicationContext(root, { logger: false, abortOnError: false, ...options });

@Injectable()
class Rooms {}

@Injectable()
class Bookings {
  constructor(readonly rooms: Rooms) {}
}

@Module({ providers: [Rooms], exports: [Rooms] })
class RoomsModule {}

test('a provider is private until its module exports it', async () => {
  @Module({ providers: [Rooms] })
  class Closed {}
  await assert.rejects(
    start({ module: class App {}, imports: [Closed], providers: [Bookings] }),
    /argument Rooms at index \[0\] is available in the App module/,
  );
});

test('an import is not passed on unless the module exports it', async () => {
  @Module({ imports: [RoomsModule] })
  class Silent {}
  @Module({ imports: [RoomsModule], exports: [RoomsModule] })
  class Core {}
  await assert.rejects(start({ module: class App {}, imports: [Silent], providers: [Bookings] }));
  const context = await start({ module: class App {}, imports: [Core], providers: [Bookings] });
  assert.ok(context.get(Bookings).rooms instanceof Rooms);
  await context.close();
});

test('a class in the providers of two modules gives two objects', async () => {
  @Module({ providers: [Rooms, Bookings] })
  class Copy {}
  const context = await start({ module: class App {}, imports: [RoomsModule, Copy] });
  const original = context.select(RoomsModule).get(Rooms, { strict: true });
  assert.notEqual(context.get(Bookings, { strict: false }).rooms, original);
  await context.close();
});

test('an imported module wins against a global one', async () => {
  @Global()
  @Module({ providers: [{ provide: 'LIMIT', useValue: 'global' }], exports: ['LIMIT'] })
  class Defaults {}
  @Module({ providers: [{ provide: 'LIMIT', useValue: 'imported' }], exports: ['LIMIT'] })
  class Special {}
  const copy = { provide: 'SEEN', useFactory: (limit: string) => limit, inject: ['LIMIT'] };
  @Module({ imports: [Special], providers: [copy] })
  class Feature {}
  const context = await start({ module: class App {}, imports: [Defaults, Feature] });
  assert.equal(context.get('SEEN', { strict: false }), 'imported');
  await context.close();
});

test('each call of register makes a new module', async () => {
  @Injectable()
  class Ids {
    constructor(@Inject('PREFIX') readonly prefix: string) {}
  }
  @Module({ providers: [Ids], exports: [Ids] })
  class IdsModule {
    static register(prefix: string): DynamicModule {
      return { module: IdsModule, providers: [{ provide: 'PREFIX', useValue: prefix }] };
    }
  }
  const user = (provide: string): object => ({ provide, useFactory: (i: Ids) => i, inject: [Ids] });
  const app = {
    module: class App {},
    imports: ['a', 'b'].map((name) => ({
      module: { [name]: class {} }[name] as new () => object,
      imports: [IdsModule.register('room')],
      providers: [user(name) as never],
    })),
  };
  const same = async (options?: Options): Promise<boolean> => {
    const context = await start(app, options);
    const equal = context.get('a', { strict: false }) === context.get('b', { strict: false });
    await context.close();
    return equal;
  };
  assert.equal(await same(), false);
  assert.equal(await same({ moduleIdGeneratorAlgorithm: 'deep-hash' }), true);

  const twice = await start({
    module: class App {},
    imports: [IdsModule.register('room'), IdsModule.register('booking')],
    providers: [user('ids') as never],
  });
  assert.equal(twice.get<Ids>('ids').prefix, 'room');
  await twice.close();
});

test('the builder adds the asynchronous method and the options token', async () => {
  const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<{
    prefix: string;
  }>()
    .setClassMethodName('forRoot')
    .setExtras({ isGlobal: false }, (definition, extras) => ({
      ...definition,
      global: extras.isGlobal,
    }))
    .build();
  @Injectable()
  class Ids {
    constructor(@Inject(MODULE_OPTIONS_TOKEN) readonly options: { prefix: string }) {}
  }
  @Module({ providers: [Ids], exports: [Ids] })
  class IdsModule extends ConfigurableModuleClass {}
  const imports = [
    IdsModule.forRootAsync({ isGlobal: true, useFactory: async () => ({ prefix: 'room' }) }),
  ];
  const context = await start({ module: class App {}, imports });
  assert.deepEqual(context.get(Ids, { strict: false }).options, { prefix: 'room' });
  await context.close();
});

test('two files that import each other fail before Nest starts', async () => {
  await assert.rejects(import('./apps/04-circular/broken-rooms.ts'), {
    name: 'ReferenceError',
    message: "Cannot access 'BrokenRooms' before initialization",
  });
});

test('forwardRef works when the parameter type is a type import', async () => {
  const { CircularRooms } = await import('./apps/04-circular/rooms.ts');
  const { CircularBookings } = await import('./apps/04-circular/bookings.ts');
  const context = await start({
    module: class App {},
    providers: [CircularRooms, CircularBookings],
  });
  assert.equal(context.get(CircularRooms).bookings, context.get(CircularBookings));
  await context.close();
});

test('a class with forwardRef is not the object of its constructor', async () => {
  @Injectable()
  class Prices {
    #currency = 'EUR';
    readonly self: Prices;
    constructor(@Inject(forwardRef(() => Invoices)) readonly invoices: unknown) {
      this.self = this;
    }
    currency(): string {
      return this.#currency;
    }
  }
  @Injectable()
  class Invoices {
    constructor(@Inject(forwardRef(() => Prices)) readonly prices: Prices) {}
  }
  const context = await start({ module: class App {}, providers: [Prices, Invoices] });
  const prices = context.get(Prices);
  assert.notEqual(prices.self, prices);
  assert.throws(() => prices.currency(), TypeError);
  await context.close();
});

test('a test can check which module imports which', async () => {
  @Module({ imports: [RoomsModule], providers: [Bookings] })
  class BookingsModule {}
  const context = await start(
    { module: class App {}, imports: [BookingsModule] },
    { snapshot: true, preview: true },
  );
  const { nodes, edges } = context.get(SerializedGraph).toJSON();
  const label = (id: string): string | undefined => nodes[id]?.label;
  const imports = Object.values(edges)
    .filter((edge) => edge.metadata.type === 'module-to-module')
    .map((edge) => `${label(edge.source)} -> ${label(edge.target)}`)
    .filter((edge) => !edge.includes('InternalCoreModule'));
  assert.deepEqual(imports.sort(), ['App -> BookingsModule', 'BookingsModule -> RoomsModule']);
  await context.close();
});

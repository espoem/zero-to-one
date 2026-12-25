import { Global, Module, type OnApplicationShutdown } from '@nestjs/common';
import { OutboxModule, OutboxStorage, type OutboxTransport } from '@nestjs/outbox';
import { fromPg, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import pg from 'pg';
import { settings } from './settings.ts';

const steps = [
  `CREATE TABLE orders (
     id uuid PRIMARY KEY,
     customer text NOT NULL,
     request_key text NOT NULL,
     items jsonb NOT NULL,
     total_cents bigint NOT NULL,
     state text NOT NULL DEFAULT 'placed'
       CHECK (state IN ('placed', 'reserved', 'refused', 'confirmed', 'cancelled')),
     reason text,
     trace text NOT NULL,
     created_at timestamptz NOT NULL DEFAULT now(),
     -- The next two columns turn a reserved order into a job for the payment worker.
     charge_at timestamptz NOT NULL DEFAULT now(),
     attempts integer NOT NULL DEFAULT 0,
     UNIQUE (customer, request_key)
   )`,
  `CREATE INDEX orders_to_charge ON orders (charge_at) WHERE state = 'reserved'`,
];

export class Database extends pg.Pool implements OnApplicationShutdown {
  constructor() {
    super({
      connectionString: settings.DATABASE_URL,
      max: 10,
      connectionTimeoutMillis: 2_000,
    });
    // The pool listens to a connection only while it is idle. Without a listener of its own, one
    // that breaks during a transaction ends the process, and with it all other requests.
    this.on('connect', (client) => client.on('error', (error) => console.error(error.message)));
    // The pool reports the errors of idle connections again. Without a listener, it would throw.
    this.on('error', () => undefined);
  }
  async onApplicationShutdown(): Promise<void> {
    await this.end();
  }
}

/** Runs `work` in one transaction. */
export async function transaction<T>(
  database: Database,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await database.connect();
  let broken: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // If even ROLLBACK fails, the connection is lost and must not go back to the pool.
    await client.query('ROLLBACK').catch((lost: Error) => (broken = lost));
    throw error;
  } finally {
    client.release(broken);
  }
}

const createStore = (database: Database, storage?: OutboxStorage) =>
  new PostgresOutboxStore({ executor: fromPg(database), migrate: false }, storage);

/** Runs before a release, in a process of its own. */
export async function migrate(): Promise<void> {
  const database = new Database();
  await transaction(database, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(4470)');
    await client.query('CREATE TABLE IF NOT EXISTS steps (step integer PRIMARY KEY)');
    const { rowCount } = await client.query('SELECT FROM steps');
    for (const [index, step] of steps.entries()) {
      if (index < (rowCount ?? 0)) continue;
      await client.query(step);
      await client.query('INSERT INTO steps VALUES ($1)', [index]);
    }
  });
  await createStore(database).migrate();
  await database.end();
}

/** The connections and the outbox. Only a program with a transport sends the messages. */
@Global()
@Module({ providers: [Database], exports: [Database] })
export class DatabaseModule {
  static forRoot(transport?: new () => OutboxTransport) {
    return {
      module: DatabaseModule,
      imports: [
        OutboxModule.forRoot({
          ...(transport && { transports: { kafka: transport } }),
          relay: { enabled: transport !== undefined, pollInterval: '100ms', lease: '15s' },
          // The largest number that the table can hold. With the default of 20 attempts, a long
          // failure of Kafka would move good messages to the dead letters.
          retry: { attempts: 2 ** 31 - 1, backoff: { delay: '200ms', maxDelay: '10s' } },
        }),
      ],
      providers: [
        {
          provide: PostgresOutboxStore,
          inject: [Database, OutboxStorage],
          useFactory: createStore,
        },
      ],
    };
  }
}

import { AsyncLocalStorage } from 'node:async_hooks';
import {
  ConflictException,
  Injectable,
  Module,
  type DynamicModule,
  type ModuleMetadata,
} from '@nestjs/common';
import { DrizzleModule, getDrizzleToken, InjectDrizzle } from '@nestjs/drizzle';
import {
  OnOutboxMessage,
  Outbox,
  OutboxModule,
  OutboxStorage,
  type OutboxHandlerContext,
  type OutboxRelayOptions,
} from '@nestjs/outbox';
import { fromDrizzle, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { DrizzleQueryError, eq, sql } from 'drizzle-orm';
import {
  integer,
  pgTable,
  serial,
  type PgDatabase,
  type PgQueryResultHKT,
} from 'drizzle-orm/pg-core';

export type Database = PgDatabase<PgQueryResultHKT>;
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export const bookings = pgTable('bookings', {
  id: serial().primaryKey(),
  roomId: integer('room_id').notNull(),
  startHour: integer('start_hour').notNull(),
  endHour: integer('end_hour').notNull(),
});
export type Booking = typeof bookings.$inferSelect;
export type NewBooking = typeof bookings.$inferInsert;

export const calendarEntries = pgTable('calendar_entries', {
  id: serial().primaryKey(),
  bookingId: integer('booking_id').notNull(),
});

const roomLock = 1;

/** The constraint `no_overlap` is the only thing that really prevents double bookings. */
export const migration = [
  sql`CREATE EXTENSION IF NOT EXISTS btree_gist`,
  sql`CREATE TABLE bookings (
    id serial PRIMARY KEY,
    room_id integer NOT NULL,
    start_hour integer NOT NULL,
    end_hour integer NOT NULL,
    CONSTRAINT no_overlap EXCLUDE USING gist
      (room_id WITH =, int4range(start_hour, end_hour) WITH &&)
  )`,
  sql`CREATE TABLE calendar_entries (id serial PRIMARY KEY, booking_id integer NOT NULL)`,
];

/** Carries the transaction to all repositories, without a parameter in every method. */
@Injectable()
export class Transactions {
  private readonly storage = new AsyncLocalStorage<Transaction>();

  constructor(@InjectDrizzle() private readonly database: Database) {}

  /** The open transaction, or the database itself. */
  get current(): Database {
    return this.storage.getStore() ?? this.database;
  }

  /** Joins an open transaction or starts a new one. */
  run<T>(work: (transaction: Transaction) => Promise<T>): Promise<T> {
    const open = this.storage.getStore();
    if (open) return work(open);
    return this.database.transaction((tx) => this.storage.run(tx, () => work(tx)));
  }
}

@Injectable()
export class BookingsRepository {
  constructor(private readonly transactions: Transactions) {}

  async insert(booking: NewBooking): Promise<Booking> {
    const [row] = await this.transactions.current.insert(bookings).values(booking).returning();
    return row!;
  }

  findByRoom(roomId: number): Promise<Booking[]> {
    return this.transactions.current.select().from(bookings).where(eq(bookings.roomId, roomId));
  }
}

function isOverlap(error: unknown): boolean {
  const cause = error instanceof DrizzleQueryError ? error.cause : undefined;
  return cause !== undefined && 'code' in cause && cause.code === '23P01';
}

@Injectable()
export class BookingsService {
  constructor(
    private readonly transactions: Transactions,
    private readonly repository: BookingsRepository,
    private readonly outbox: Outbox<Transaction>,
  ) {}

  /** The booking and its message are saved together, or not at all. */
  async create(input: NewBooking): Promise<Booking> {
    try {
      const booking = await this.transactions.run(async (tx) => {
        // Bookings of one room take turns. Without this, two inserts at the same moment can wait
        // for each other until PostgreSQL stops one of them with a deadlock.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(${roomLock}, ${input.roomId})`);
        const row = await this.repository.insert(input);
        await this.outbox.add(tx, { topic: 'booking.created', payload: row });
        return row;
      });
      this.outbox.notify();
      return booking;
    } catch (error) {
      if (isOverlap(error)) throw new ConflictException('The room is taken at this time.');
      throw error;
    }
  }
}

/** Writes each booking once into the calendar, even if the message comes twice. */
@Injectable()
export class CalendarHandler {
  constructor(private readonly transactions: Transactions) {}

  @OnOutboxMessage('booking.created', { consumer: 'calendar' })
  async add(booking: Booking, context: OutboxHandlerContext<Transaction>): Promise<void> {
    await this.transactions.run(async (tx) => {
      await context.processInTransaction(tx, async () => {
        await tx.insert(calendarEntries).values({ bookingId: booking.id });
      });
    });
  }
}

interface BookingsOptions {
  connect: () => Database;
  relay?: OutboxRelayOptions | undefined;
  /** A test can put a broken handler here. */
  calendar?: typeof CalendarHandler;
  providers?: ModuleMetadata['providers'];
}

@Module({})
export class BookingsModule {
  static forRoot({
    connect,
    relay,
    calendar = CalendarHandler,
    providers = [],
  }: BookingsOptions): DynamicModule {
    return {
      module: BookingsModule,
      imports: [
        DrizzleModule.forRootAsync({ useFactory: () => ({ db: connect() }) }),
        OutboxModule.forRoot({
          relay: { pollInterval: '20ms', ...relay },
          retry: { attempts: 3, backoff: { delay: '10ms' } },
        }),
      ],
      providers: [
        {
          provide: PostgresOutboxStore,
          inject: [getDrizzleToken(), OutboxStorage],
          useFactory: (database: Database, storage: OutboxStorage) =>
            new PostgresOutboxStore({ executor: fromDrizzle(database) }, storage),
        },
        Transactions,
        BookingsRepository,
        BookingsService,
        { provide: CalendarHandler, useClass: calendar },
        ...providers,
      ],
    };
  }
}

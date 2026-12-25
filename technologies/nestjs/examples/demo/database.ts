import { Global, Module } from '@nestjs/common';
import { DrizzleModule, getDrizzleToken } from '@nestjs/drizzle';
import { OutboxModule, OutboxStorage } from '@nestjs/outbox';
import { fromDrizzle, PostgresOutboxStore } from '@nestjs/outbox/postgres';
import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { date, integer, pgTable, primaryKey, serial, text, timestamp } from 'drizzle-orm/pg-core';
import pg from 'pg';
import { settings } from './settings.ts';

export type Database = NodePgDatabase & { $client: pg.Pool };
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export const users = pgTable('users', {
  id: serial().primaryKey(),
  email: text().notNull(),
  role: text({ enum: ['guest', 'manager'] }).notNull(),
  passwordHash: text('password_hash').notNull(),
});

export const rooms = pgTable('rooms', { id: serial().primaryKey(), name: text().notNull() });

export const bookings = pgTable('bookings', {
  id: serial().primaryKey(),
  roomId: integer('room_id').notNull(),
  ownerId: integer('owner_id').notNull(),
  requestKey: text('request_key').notNull(),
  startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
  endsAt: timestamp('ends_at', { withTimezone: true }).notNull(),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
});

/** Written only by the worker. */
export const roomDays = pgTable(
  'room_days',
  {
    roomId: integer('room_id').notNull(),
    day: date().notNull(),
    minutes: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.roomId, table.day] })],
);

/** Never change a step that has run somewhere. Add a new one. */
export const steps = [
  sql`CREATE EXTENSION IF NOT EXISTS btree_gist`,
  sql`CREATE TABLE users (
    id serial PRIMARY KEY,
    email text NOT NULL UNIQUE,
    role text NOT NULL,
    password_hash text NOT NULL
  )`,
  sql`CREATE TABLE rooms (id serial PRIMARY KEY, name text NOT NULL UNIQUE)`,
  sql`CREATE TABLE bookings (
    id serial PRIMARY KEY,
    room_id integer NOT NULL REFERENCES rooms,
    owner_id integer NOT NULL REFERENCES users,
    request_key text NOT NULL,
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
    cancelled_at timestamptz,
    UNIQUE (owner_id, request_key),
    CONSTRAINT no_overlap EXCLUDE USING gist
      (room_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (cancelled_at IS NULL)
  )`,
  sql`CREATE TABLE room_days (
    room_id integer NOT NULL REFERENCES rooms,
    day date NOT NULL,
    minutes integer NOT NULL,
    PRIMARY KEY (room_id, day)
  )`,
];

export function connect(): Database {
  const pool = new pg.Pool({
    connectionString: settings.DATABASE_URL,
    max: 10,
    connectionTimeoutMillis: 2_000,
  });
  // A pool without this listener ends the process when the server closes an idle connection.
  pool.on('error', (error) => console.error(error.message));
  return drizzle(pool);
}

export function outboxStore(database: Database, storage?: OutboxStorage): PostgresOutboxStore {
  return new PostgresOutboxStore({ executor: fromDrizzle(database), migrate: false }, storage);
}

/** The connection and the outbox. Only the worker delivers messages. */
@Global()
@Module({})
export class DatabaseModule {
  static forRoot({ delivers }: { delivers: boolean }) {
    const lease = settings.LEASE_MS;
    return {
      module: DatabaseModule,
      imports: [
        DrizzleModule.forRootAsync({ useFactory: () => ({ db: connect() }) }),
        OutboxModule.forRoot({
          relay: { enabled: delivers, pollInterval: '200ms', lease },
          retry: { attempts: 20, backoff: { delay: '500ms', maxDelay: '1m' } },
        }),
      ],
      providers: [
        {
          provide: PostgresOutboxStore,
          inject: [getDrizzleToken(), OutboxStorage],
          useFactory: outboxStore,
        },
      ],
    };
  }
}

import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { ConflictException, Injectable, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  Command,
  CommandBus,
  CommandHandler,
  CqrsModule,
  EventBus,
  EventsHandler,
  type ICommandHandler,
  type IEventHandler,
} from '@nestjs/cqrs';
import { getDrizzleToken } from '@nestjs/drizzle';
import {
  NonRetryableMessageError,
  OnOutboxMessage,
  Outbox,
  OutboxDeadLetters,
  type OutboxHandlerContext,
} from '@nestjs/outbox';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import {
  bookings,
  BookingsModule,
  BookingsRepository,
  BookingsService,
  calendarEntries,
  migration,
  Transactions,
  type Database,
  type Transaction,
} from './apps/08-bookings.ts';

const quiet = { logger: false, abortOnError: false } as const;
const morning = { roomId: 1, startHour: 9, endHour: 11 };

async function start(
  t: TestContext,
  options: Omit<Parameters<typeof BookingsModule.forRoot>[0], 'connect'> = {},
): Promise<{ app: INestApplicationContext; db: Database }> {
  const connect = (): Database => drizzle(new PGlite({ extensions: { btree_gist } }));
  const app = await NestFactory.createApplicationContext(
    BookingsModule.forRoot({ connect, ...options }),
    quiet,
  );
  t.after(() => app.close());
  const db = app.get<Database>(getDrizzleToken(), { strict: false });
  for (const statement of migration) await db.execute(statement);
  return { app, db };
}

/** Waits until the relay has nothing left to do. */
async function drained(db: Database): Promise<void> {
  const limit = Date.now() + 5_000;
  while ((await db.$count(sql`nest_outbox.messages`)) > 0) {
    assert.ok(Date.now() < limit, 'messages are still waiting');
    await sleep(10);
  }
}

test('the database refuses a double booking, and the client gets a 409', async (t) => {
  const { app, db } = await start(t);
  const service = app.get(BookingsService);
  await service.create(morning);
  await assert.rejects(
    service.create({ ...morning, startHour: 10, endHour: 12 }),
    ConflictException,
  );
  await service.create({ ...morning, startHour: 11, endHour: 12 });
  await drained(db);
  assert.equal(await db.$count(bookings), 2);
  assert.equal(await db.$count(calendarEntries), 2); // no message for the refused booking
});

test('a repository joins the open transaction', async (t) => {
  const { app, db } = await start(t);
  const work = app.get(Transactions).run(async () => {
    await app.get(BookingsRepository).insert(morning);
    throw new Error('the payment failed');
  });
  await assert.rejects(work, /the payment failed/);
  assert.equal(await db.$count(bookings), 0);
});

test('the outbox refuses to write outside of a transaction', async (t) => {
  const { app, db } = await start(t);
  const outbox = app.get<Outbox<Database>>(Outbox, { strict: false });
  await assert.rejects(async () => outbox.add(db, { topic: 'booking.created', payload: 1 }), {
    name: 'OutboxTransactionRequiredError',
  });
});

test('a failed delivery is repeated, and handlers that were successful do not run again', async (t) => {
  const mails: number[] = [];
  @Injectable()
  class Mailer {
    @OnOutboxMessage('booking.created', { consumer: 'mail' })
    send(_: unknown, context: OutboxHandlerContext<Transaction>): void {
      mails.push(context.attempt);
      if (mails.length < 3) throw new Error('the mail server is down');
    }
  }
  const { app, db } = await start(t, { providers: [Mailer] });
  await app.get(BookingsService).create(morning);
  await drained(db);
  assert.deepEqual(mails, [1, 2, 3]);
  assert.equal(await db.$count(calendarEntries), 1);
});

test('a message that cannot succeed becomes a dead letter', async (t) => {
  @Injectable()
  class Invoices {
    @OnOutboxMessage('booking.created', { consumer: 'invoices' })
    write(): void {
      throw new NonRetryableMessageError('no address');
    }
  }
  const { app, db } = await start(t, { providers: [Invoices] });
  await app.get(BookingsService).create(morning);
  await drained(db);
  const letters = await app.get(OutboxDeadLetters, { strict: false }).list();
  assert.equal(letters.length, 1);
  assert.equal(letters[0]?.reason, 'rejected');
});

test('an event of the event bus does not belong to the command', async () => {
  class Book extends Command<number> {}
  class Booked {}
  const log: string[] = [];
  @CommandHandler(Book)
  class BookHandler implements ICommandHandler<Book> {
    constructor(private readonly events: EventBus) {}
    async execute(): Promise<number> {
      this.events.publish(new Booked());
      return 7;
    }
  }
  @EventsHandler(Booked)
  class SendMail implements IEventHandler<Booked> {
    async handle(): Promise<void> {
      await sleep(1);
      log.push('mail');
      throw new Error('the mail server is down');
    }
  }
  const app = await NestFactory.createApplicationContext(
    { imports: [CqrsModule.forRoot()], providers: [BookHandler, SendMail] },
    quiet,
  );
  await app.init();
  assert.equal(await app.get(CommandBus, { strict: false }).execute(new Book()), 7);
  assert.deepEqual(log, []); // the command has its answer, the mail has not even started
  await sleep(20);
  assert.deepEqual(log, ['mail']); // its error is only in the log
  await app.close();
});

test('a new column without a default breaks the old version of the program', async (t) => {
  const { app, db } = await start(t);
  const oldProgram = app.get(BookingsRepository);
  await db.execute(sql`ALTER TABLE bookings ADD COLUMN source text NOT NULL`);
  await assert.rejects(oldProgram.insert(morning));
  await db.execute(sql`ALTER TABLE bookings ALTER COLUMN source SET DEFAULT 'web'`);
  await oldProgram.insert(morning);
});

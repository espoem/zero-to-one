import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { ConflictException, Injectable, type INestApplicationContext } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { OnOutboxMessage, type OutboxRelayOptions } from '@nestjs/outbox';
import { sql } from 'drizzle-orm';
import {
  bookings,
  BookingsModule,
  BookingsService,
  calendarEntries,
  migration,
  type Booking,
  type Database,
} from '../apps/08-bookings.ts';
import { migrate } from '../apps/08-migrate.ts';
import { connect, emptyDatabase } from './postgres.ts';

const slot = (startHour: number) => ({ roomId: 1, startHour, endHour: startHour + 1 });

function open(t: TestContext, url: string, options = {}): ReturnType<typeof connect> {
  const db = connect(url, options);
  t.after(() => db.$client.end());
  return db;
}

async function start(
  t: TestContext,
  url: string,
  relay?: OutboxRelayOptions,
  mails: number[] = [],
): Promise<INestApplicationContext> {
  @Injectable()
  class Mailer {
    @OnOutboxMessage('booking.created', { consumer: 'mail' })
    async send(booking: Booking): Promise<void> {
      await sleep(5);
      mails.push(booking.id);
    }
  }
  const module = BookingsModule.forRoot({
    connect: () => connect(url),
    relay,
    providers: [Mailer],
  });
  const app = await NestFactory.createApplicationContext(module, {
    logger: false,
    abortOnError: false,
  });
  t.after(() => app.close());
  return app;
}

async function drained(db: Database): Promise<void> {
  const limit = Date.now() + 15_000;
  while ((await db.$count(sql`nest_outbox.messages`)) > 0) {
    assert.ok(Date.now() < limit, 'messages are still waiting');
    await sleep(20);
  }
}

test('of twenty bookings at the same time, one wins', async (t) => {
  const url = await emptyDatabase(t);
  if (!url) return;
  const db = open(t, url);
  await migrate(db, migration);
  const service = (await start(t, url)).get(BookingsService);
  // Many rounds, because the inserts can meet in different orders.
  for (let hour = 0; hour < 100; hour += 1) {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => service.create(slot(hour))),
    );
    const errors = results.filter((result) => result.status === 'rejected');
    assert.equal(errors.length, 19);
    for (const { reason } of errors) assert.ok(reason instanceof ConflictException, String(reason));
  }
  assert.equal(await db.$count(bookings), 100);
});

test('two relays share the messages, and each message is handled once', async (t) => {
  const url = await emptyDatabase(t);
  if (!url) return;
  const db = open(t, url);
  await migrate(db, migration);
  const mails: number[] = [];
  const first = await start(t, url, {}, mails);
  await start(t, url, {}, mails);
  const service = first.get(BookingsService);
  await Promise.all(Array.from({ length: 60 }, (_, hour) => service.create(slot(hour))));
  await drained(db);
  assert.equal(mails.length, 60);
  assert.equal(new Set(mails).size, 60);
  assert.equal(await db.$count(calendarEntries), 60);
});

test('a relay dies after the effect: the message comes again, the effect does not', async (t) => {
  const url = await emptyDatabase(t);
  if (!url) return;
  const db = open(t, url);
  await migrate(db, migration);
  const web = await start(t, url, { enabled: false });
  await web.get(BookingsService).create(slot(9));

  const script = fileURLToPath(new URL('./08-crashing-relay.js', import.meta.url));
  const child = spawn(process.execPath, [script], {
    env: { ...process.env, TEST_DATABASE: url },
    stdio: 'inherit',
  });
  t.after(() => child.kill('SIGKILL'));
  const [, signal] = await once(child, 'exit', { signal: AbortSignal.timeout(20_000) });
  assert.equal(signal, 'SIGKILL');
  assert.equal(await db.$count(calendarEntries), 1);
  assert.equal(await db.$count(sql`nest_outbox.messages`), 1); // nobody has written it down

  const mails: number[] = [];
  await start(t, url, { lease: '1s', publishTimeout: '500ms' }, mails);
  await drained(db);
  assert.equal(mails.length, 1); // delivered again
  assert.equal(await db.$count(calendarEntries), 1); // but not written again
});

test('a query on the pool inside of a transaction waits for a second connection', async (t) => {
  const url = await emptyDatabase(t);
  if (!url) return;
  const db = open(t, url, { max: 1, connectionTimeoutMillis: 200 });
  const work = db.transaction(async () => {
    await db.execute(sql`SELECT 1`); // must be tx.execute
  });
  await assert.rejects(work, (error: Error) => {
    assert.match(String(error.cause ?? error), /timeout exceeded when trying to connect/);
    return true;
  });
});

test('read, compute and write loses updates, one statement does not', async (t) => {
  const url = await emptyDatabase(t);
  if (!url) return;
  const db = open(t, url);
  await db.execute(sql`CREATE TABLE rooms (id integer PRIMARY KEY, visits integer NOT NULL)`);
  await db.execute(sql`INSERT INTO rooms VALUES (1, 0), (2, 0)`);
  const visits = async (id: number): Promise<number> => {
    const { rows } = await db.execute<{ visits: number }>(
      sql`SELECT visits FROM rooms WHERE id = ${id}`,
    );
    return rows[0]!.visits;
  };
  const slowly = db.transaction(async (tx) => {
    const before = await visits(1);
    await db.execute(sql`UPDATE rooms SET visits = visits + 1 WHERE id = 1`); // another request
    await tx.execute(sql`UPDATE rooms SET visits = ${before + 1} WHERE id = 1`);
  });
  await slowly;
  assert.equal(await visits(1), 1); // two visits, one is lost
  const add = () => db.execute(sql`UPDATE rooms SET visits = visits + 1 WHERE id = 2`);
  await Promise.all([add(), add()]);
  assert.equal(await visits(2), 2);
});

test('three processes migrate at the same time, and each step runs once', async (t) => {
  const url = await emptyDatabase(t);
  if (!url) return;
  const runs = await Promise.all([1, 2, 3].map(() => migrate(open(t, url), migration)));
  assert.deepEqual(runs.toSorted(), [0, 0, migration.length]);
});

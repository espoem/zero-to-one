# Module 08 — Persistence, Transactions and the Outbox

A booking must be saved, nobody else may get the same room, and a message about it must reach other systems. Each step alone is easy. This module makes them correct together, also when two requests arrive at once or a process dies in the middle.

**After this module you can:**

- choose a library for the database and keep its code in one place;
- put several repositories into one transaction;
- prevent double bookings with a rule in the database;
- send messages that are never lost, and change your data only once when one comes again;
- change tables without stopping the service.

**You need:** [Module 04](04-modules-and-circular-dependencies.md), [Module 07](07-configuration-logging-and-lifecycle.md) and basic SQL.

---

## 1. Choose a library

Nest works with every database library. It gives you a place for the connection and closes it at the end.

| Library | Package for Nest | How you work |
| --- | --- | --- |
| Drizzle | `@nestjs/drizzle` | Tables as TypeScript values, queries close to SQL, types from the tables |
| TypeORM | `@nestjs/typeorm` | Classes with decorators, a repository for each class |
| Prisma | none, a provider of your own | A schema file, and a client generated from it |
| MikroORM | `@mikro-orm/nestjs`, by its own team | Classes; changes are collected and saved together |
| `pg` | none, a provider of your own | Plain SQL |

The examples use Drizzle with PostgreSQL. The ideas of this module are the same for all of them. Note the version: `@nestjs/drizzle` is at `0.0.2`, so its interface can still change. The other official packages have stable versions.

```typescript
export const bookings = pgTable('bookings', {
  id: serial().primaryKey(),
  roomId: integer('room_id').notNull(),
  startHour: integer('start_hour').notNull(),
  endHour: integer('end_hour').notNull(),
});

@Module({
  imports: [
    DrizzleModule.forRootAsync({
      inject: [SETTINGS],
      useFactory: (settings: Settings) => ({ drizzle, connection: settings.DATABASE_URL }),
    }),
  ],
})
export class AppModule {}
```

The module closes the connections after the last request ([Module 07](07-configuration-logging-and-lifecycle.md#5-stop-without-losing-requests)).

**A pool has a size.** The library keeps a few open connections, 10 by default in `pg`, and each query borrows one. All processes together must stay below the limit of the server, which is 100 by default in PostgreSQL. With 20 processes and 10 connections each, you are far over it.

---

## 2. Repositories

Put the queries of one table into one class:

```typescript
@Injectable()
export class BookingsRepository {
  constructor(private readonly transactions: Transactions) {}

  findByRoom(roomId: number): Promise<Booking[]> {
    return this.transactions.current.select().from(bookings).where(eq(bookings.roomId, roomId));
  }
}
```

The service then speaks about bookings, not about SQL, and a unit test can replace the repository.

Do not write a general `Repository<T>` with `find`, `save` and `delete` for all tables. It hides what the database can do, and each special query needs a way around it.

---

## 3. Transactions

A transaction makes several writes one step. All of them happen, or none.

```typescript
await this.db.transaction(async (tx) => {
  await tx.insert(bookings).values(booking);
  await tx
    .update(rooms)
    .set({ visits: sql`visits + 1` })
    .where(eq(rooms.id, booking.roomId));
});
```

**Use `tx`, not `this.db`.** A query on `this.db` takes another connection. It is outside of the transaction, and it stays saved after a rollback. If the pool is full, it is worse: each transaction holds one connection and waits for a second one, and nobody ever gets it.

How does a repository get `tx`? A parameter in each method works, but it spreads everywhere. `AsyncLocalStorage` can carry it:

```typescript
@Injectable()
export class Transactions {
  private readonly storage = new AsyncLocalStorage<Transaction>();
  constructor(@InjectDrizzle() private readonly database: Database) {}

  /** The open transaction, or the database itself. */
  get current(): Database {
    return this.storage.getStore() ?? this.database;
  }

  run<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    const open = this.storage.getStore();
    if (open) return work(open);
    return this.database.transaction((tx) => this.storage.run(tx, () => work(tx)));
  }
}
```

Every repository uses `transactions.current`. The service decides where the transaction starts and ends. The package `nestjs-cls` offers the same idea ready-made.

**Keep transactions short.** No HTTP call and no mail inside. While you wait for another server, you hold a connection and maybe locks. If you roll back, the mail is already gone.

---

## 4. Two requests at the same time

This code looks correct:

```typescript
const taken = await this.repository.findOverlap(input);
if (taken) throw new ConflictException();
await this.repository.insert(input);
```

Two requests can both read "free" and then both insert. A transaction does not help: with the default level of PostgreSQL, neither sees the row of the other. Tests never show it, and a busy day does.

**Let the database decide.** PostgreSQL has a rule for exactly this:

```sql
CREATE EXTENSION btree_gist;
ALTER TABLE bookings ADD CONSTRAINT no_overlap
  EXCLUDE USING gist (room_id WITH =, int4range(start_hour, end_hour) WITH &&);
```

No two rows may have the same room and overlapping hours. The second insert waits for the first one and fails with the code `23P01`. Translate it into a `409`. An [integration test](../examples/integration/08-postgres.test.ts) sends 20 equal bookings at once, in 100 rounds: each time one wins, 19 get a `409`.

**Let the bookings of one room take turns.** With the rule alone, the data is right, but the losers are slow. PostgreSQL first writes the row and then looks for a conflict. Two inserts at the same moment find each other, and both wait. After one second PostgreSQL stops one of them with a deadlock (`40P01`), and your client gets a `500`. In our test this happened in almost every round. A lock at the start of the transaction prevents it:

```typescript
await tx.execute(sql`SELECT pg_advisory_xact_lock(${roomLock}, ${input.roomId})`);
```

The lock ends with the transaction. Bookings of other rooms do not wait. If you have a table of rooms, you can lock the row of the room with `FOR NO KEY UPDATE`, as the [demo](../examples/demo/README.md) does. Keep the rule too: it also protects you from code that forgets the lock.

| Problem | Solution |
| --- | --- |
| A value must be unique | `UNIQUE` |
| Times must not overlap | `EXCLUDE` |
| Change a number | One statement: `SET visits = visits + 1` |
| Take from a stock | `UPDATE … WHERE in_stock >= 3`, then look at the number of changed rows |
| Read, think, write | `SELECT … FOR UPDATE`, or a `version` column that must not have changed |
| A rule over many rows | The level `SERIALIZABLE`, and repeat the transaction after the error `40001` |

---

## 5. The outbox

After a booking, the calendar service needs a message. Where do you send it?

- **After the commit:** the process dies in between. The booking exists, and the message never leaves.
- **Before the commit:** the commit fails. The calendar shows a booking that does not exist.

No order is right, because these are two systems. The solution is to write the message **into the same database, in the same transaction**. A separate loop, the **relay**, reads the table and delivers.

```mermaid
flowchart LR
    subgraph T1["Transaction 1"]
        B["bookings"]
        O["outbox"]
    end
    O --> R["Relay: takes a lease, delivers, marks as done"]
    R --> C["Consumer"]
    subgraph T2["Transaction 2"]
        I["inbox"]
        E["calendar_entries"]
    end
    C --> I
    I --> E
```

The relay can die after the delivery and before the mark. So the message can come **twice**. The consumer remembers the IDs of its messages in an **inbox**, in the same transaction as the effect.

<!-- algorithm: CLAIM lib=../examples/lib/08-outbox.ts#claim -->

```text
CLAIM(row, now, lease)
1   // invariant: a message has at most one effect; a done message has had its effect
2   if row is done: return nothing
3   if row is leased and now < row.leaseEnds: return nothing     // another relay works on it
4   row.state = leased;  row.token = row.token + 1;  row.leaseEnds = now + lease
5   return row
```

<!-- algorithm: SETTLE lib=../examples/lib/08-outbox.ts#settle -->

```text
SETTLE(row, token, delivered)
1   // invariant: only the newest claim changes the row
2   if row is not leased or row.token != token: return     // too late, another relay has it
3   if delivered: row.state = done
4   else row.state = waiting
```

<!-- algorithm: CONSUME lib=../examples/lib/08-outbox.ts#consume -->

```text
CONSUME(consumer, id)
1   // invariant: the number of effects = the number of IDs in the inbox
2   in one transaction
3       write (consumer, id) into the inbox   // unique, so a second one waits here
4       if it was there already: return
5       write the effect
```

**Optimizations:** A relay takes many messages with one claim, which saves round trips; if it dies, all of them wait for the end of the lease. `SKIP LOCKED` lets several relays work side by side without waiting; without a key, the order of messages is then not guaranteed. A call to `notify()` after the commit saves the wait for the next poll.

Implementation: [TypeScript](../examples/lib/08-outbox.ts), [Python](../examples/python/lib/outbox.py) and [Scala](../examples/scala/lib/Outbox.scala). A [bounded model](../examples/tla/08-outbox.tla.ts) runs two relays that crash, are late and report errors at any point.

**In Nest** you do not write this yourself. `@nestjs/outbox` has tables, relay and inbox:

```typescript
const booking = await this.transactions.run(async (tx) => {
  const row = await this.repository.insert(input);
  await this.outbox.add(tx, { topic: 'booking.created', payload: row });
  return row;
});
this.outbox.notify(); // do not wait for the next poll

@OnOutboxMessage('booking.created', { consumer: 'calendar' })
async add(booking: Booking, context: OutboxHandlerContext<Transaction>) {
  await this.transactions.run(async (tx) => {
    await context.processInTransaction(tx, async () => {
      await tx.insert(calendarEntries).values({ bookingId: booking.id });
    });
  });
}
```

Good to know:

- `add()` refuses the plain database. It wants a transaction.
- **Without `processInTransaction()`** the inbox entry comes after the handler. If the process dies in between, the handler runs again. For a mail there is no complete protection, because a mail server does not join your transaction. Give it the message ID as a key, if it can drop the second one.
- A failed delivery is repeated with growing pauses. After the last attempt, the message becomes a **dead letter**. Watch their number, and offer a way to send them again.
- `NonRetryableMessageError` makes a dead letter at once, for errors that no repetition can fix.
- Messages with the same `key` keep their order. One bad message then stops all others with this key, until it succeeds or becomes a dead letter.
- `publishTimeout` must be much shorter than `lease`.
- The name in `consumer` must never change. A new name has an empty inbox.
- In production, run `npx @nestjs/outbox migrate` before the start. Only elsewhere does the program create the tables itself.

---

## 6. Commands, queries and events

`@nestjs/cqrs` splits the service into small classes: a **command** changes something, a **query** reads, an **event** says what has happened.

```typescript
export class CreateBooking extends Command<Booking> {
  constructor(readonly input: NewBooking) {
    super();
  }
}

@CommandHandler(CreateBooking)
export class CreateBookingHandler implements ICommandHandler<CreateBooking> {
  execute({ input }: CreateBooking) { … }
}

const booking = await this.commandBus.execute(new CreateBooking(input));
```

This helps in a large application: each use case is one class with its own dependencies. In a small one it is only more files.

**The event bus is not an outbox.** `eventBus.publish()` works in memory. The command does not wait for the handlers, and their errors only reach the log. For everything that must happen, write to the outbox in the command handler.

The full pattern CQRS also has separate tables for reading, filled from events. Then a user can save something and not see it in the next moment. Do this only if normal queries are really too slow.

---

## 7. Change tables

Migrations are SQL files with a fixed order. A table in the database remembers which ones have run.

```bash
npx drizzle-kit generate   # writes the SQL; read it
npx drizzle-kit migrate    # runs it, as its own step of the release
```

- **Never let the library adapt the tables at the start in production** (`synchronize: true` in TypeORM). A renamed field becomes "drop the column, add a column".
- Run migrations before the new version starts, as one step. If each process does it, they compete. The [example](../examples/apps/08-migrate.ts) shows a lock that makes this safe.
- The user of the running program needs no right to change tables.

**During a release, old and new code run at the same time.** So each step must work with both. To rename a column:

1. Add the new column, empty or with a default. The old code does not know it.
2. Release code that writes both columns and still reads the old one.
3. Copy the old values, in small parts.
4. Release code that reads the new column and still writes both.
5. Allow `NULL` in the old column. Then release code that uses only the new one.
6. Drop the old column.

Steps 4 and 5 are two releases. In one, the old processes would read a column that the new ones no longer write.

A new `NOT NULL` column without a default fails in two ways. If the table has rows, the migration itself fails. If it is empty, the migration works, and each insert of the old version fails.

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| An outbox written by hand, or messages that got lost | `@nestjs/outbox`, since 2026 |
| `new CreateBooking()` returned `any` from the command bus | `extends Command<Booking>` gives the type, since 11 of `@nestjs/cqrs` |
| Custom repositories in TypeORM with `@EntityRepository` | Deprecated in TypeORM 0.3, removed in 1.0; write a normal provider |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Two teams in one room**

- **Naive assumption / failure mode:** The service looks for an overlapping booking and inserts if there is none; the tests are green.
- **Mechanism and observable signal:** Two requests read before either of them writes; once a month two teams meet in front of the same door, and the logs show two normal requests a few milliseconds apart.
- **Production practice and trade-off:** An `EXCLUDE` rule in the database, and `23P01` becomes a `409`; the rule needs an index that makes each insert a little slower.

**Case 2: The service that hangs at noon**

- **Naive assumption / failure mode:** Inside of a transaction, one repository still uses the database object and not the transaction.
- **Mechanism and observable signal:** With ten connections and ten transactions at once, each waits for an eleventh connection; all requests stop, while the database has nothing to do.
- **Production practice and trade-off:** One class supplies the current transaction to all repositories, and `connectionTimeoutMillis` turns a hang into an error; the hidden transaction makes the code shorter but harder to follow.

## Expert and Niche Boundary Cases

- **Effect saved, mark missing — Trigger:** the process dies between the commit of the consumer and the mark in the outbox. **Observable signal:** the same message ID arrives again after the lease. **Blast radius:** each handler without an inbox in the same transaction. **Decision/containment rule:** effects in the same database use `processInTransaction()`; other systems get the message ID as a key against duplicates. Proof: [`../examples/08-outbox.test.ts`](../examples/08-outbox.test.ts) › `"with any accidents, each message has exactly one effect in the end"`.
- **Write outside of the transaction — Trigger:** `outbox.add()` gets the database and not the transaction. **Observable signal:** `OutboxTransactionRequiredError`. **Blast radius:** this request; without the check, messages for bookings that do not exist. **Decision/containment rule:** only the service starts transactions, and it passes `tx` on. Proof: [`../examples/08-persistence.test.ts`](../examples/08-persistence.test.ts) › `"the outbox refuses to write outside of a transaction"`.
- **Column without a default — Trigger:** a migration adds a `NOT NULL` column to an empty table while the old version still runs. **Observable signal:** inserts of the old version fail until the release is complete. **Blast radius:** all writes to this table. **Decision/containment rule:** add it with a default or as nullable, and tighten the rule in a later release. Proof: [`../examples/08-persistence.test.ts`](../examples/08-persistence.test.ts) › `"a new column without a default breaks the old version of the program"`.

## Continuity

- **Previous module:** [Module 07: Configuration, Logging and Lifecycle](07-configuration-logging-and-lifecycle.md)
- **Next module:** [Module 09: Authentication and Authorization](09-authentication-and-authorization.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 8 of the ordered route.
- **Cross-track ownership:** optional reading: [postgres · Module 08](../../postgres/modules/08-concurrency-mvcc-and-isolation.md) explains isolation levels and locks in full. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. Why is "look first, then insert" not safe?</summary>

Two requests can both look before either inserts. Only a rule in the database sees both. See [§ 4](#4-two-requests-at-the-same-time).
</details>

<details><summary>2. How do several repositories share one transaction?</summary>

The service starts it. The transaction travels as a parameter or in `AsyncLocalStorage`, and all repositories use it. See [§ 3](#3-transactions).
</details>

<details><summary>3. What happens if you use the database object inside of a transaction?</summary>

The query runs on another connection, outside of the transaction. With a full pool, everything waits forever. See [§ 3](#3-transactions).
</details>

<details><summary>4. Why not simply send the message after the commit?</summary>

The process can die in between. Then the data exists, and the message is lost. See [§ 5](#5-the-outbox).
</details>

<details><summary>5. An outbox delivers "at least once". How do you get one effect?</summary>

The consumer writes the message ID and the effect in one transaction, and skips known IDs. See [§ 5](#5-the-outbox).
</details>

<details><summary>6. What is the token of a lease for?</summary>

A relay that was stuck may report after its lease has ended. Its token is old, so the report changes nothing. See [§ 5](#5-the-outbox).
</details>

<details><summary>7. When is `@nestjs/cqrs` worth it?</summary>

With many use cases that have different dependencies. Its events are in memory and do not replace an outbox. See [§ 6](#6-commands-queries-and-events).
</details>

<details><summary>8. How do you rename a column without stopping the service?</summary>

Add the new one, write both, copy, read the new one but still write both, allow `NULL` in the old one, stop writing it, drop it. Each step works with the old and the new code. See [§ 7](#7-change-tables).
</details>

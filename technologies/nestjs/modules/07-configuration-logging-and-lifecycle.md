# Module 07 — Configuration, Logging and Lifecycle

An application starts with settings, tells what it does, and one day it must stop. All three look simple, and all three cause outages. This module makes the start strict, the logs useful and the end harmless.

**After this module you can:**

- check all settings before the first request;
- write logs that a machine can search, without passwords;
- run code at the right moment of the start and the end;
- stop a server without losing a single request;
- say when an event in memory is enough and when it is not.

**You need:** [Module 03](03-providers-and-scopes.md) and [Module 05](05-validation-and-serialization.md).

---

## 1. Settings

Settings come from environment variables. They are texts, they may be missing, and they may have typing errors. Read them **once**, at the start, with a schema:

```typescript
export const settingsSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url(),
  SHOW_PRICES: z.stringbool().default(false),
});
export type Settings = z.infer<typeof settingsSchema>;
export const SETTINGS = Symbol('SETTINGS');

@Global()
@Module({
  providers: [{ provide: SETTINGS, useFactory: () => settingsSchema.parse(process.env) }],
  exports: [SETTINGS],
})
export class SettingsModule {}
```

If something is wrong, the program ends with a list of all errors. This is much better than an error in the first night that needs the missing value. After that, no other file reads `process.env`. TypeScript knows every name and every type.

The package `@nestjs/config` does more: it reads `.env` files, combines several sources and splits settings by subject. It takes the same schema:

```typescript
ConfigModule.forRoot({ isGlobal: true, validationSchema: settingsSchema });

constructor(config: ConfigService<Settings, true>) {
  const port = config.get('PORT', { infer: true }); // number
}
```

Know its edges:

- `config.get('DATABSE_URL')` with a typing error gives `undefined`. The type parameters above let the compiler find it. Or use `getOrThrow`.
- A variable of the process wins against the `.env` file. Between several files, the first wins.
- Files from the option `load` are **not** checked by the schema.
- Defaults of the schema are written back to `process.env`.

**Secrets.** Never put them into the repository or into the image. In production, the platform supplies them. Many platforms can offer them as files; read the file in the factory. An error message with the full settings is a leak, so log only the names.

---

## 2. Logs

```typescript
const app = await NestFactory.create(AppModule, new NodeAdapter(), {
  logger: new ConsoleLogger({
    json: true,
    redact: ['password', 'authorization', 'cookie'],
  }),
});

private readonly logger = new Logger(BookingsService.name);
this.logger.log('Booking created', { bookingId, roomId });
this.logger.error('Payment failed', error, { bookingId });
```

One line, one event, and the values as **fields**:

```json
{
  "level": "log",
  "message": "Booking created",
  "context": "BookingsService",
  "params": { "bookingId": 7, "roomId": 3 }
}
```

Now you can search for `bookingId = 7`. With the text `Booking 7 created in room 3` you cannot.

- **`redact` masks fields and not texts.** A line like `Login with password=…` goes out as it is. The same holds for the text of an error.
- Write to the standard output. Files, rotation and transport belong to the platform.
- `NEST_LOG_LEVEL='>=warn'` sets the level without a new build. The levels are `verbose`, `debug`, `log`, `warn`, `error`, `fatal`.
- Give each line the ID of the request. Take it from `AsyncLocalStorage` ([Module 03](03-providers-and-scopes.md#4-data-of-a-request-without-new-objects)).

**What to log:** each decision of the business, each error once, each call to another system with its time. **What not:** bodies of requests, tokens, addresses. Log an error where you handle it. If every layer logs it and throws it on, one problem looks like five.

---

## 3. Events in memory

`@nestjs/event-emitter` connects modules without a direct call:

```typescript
this.events.emit('booking.created', { bookingId });

@OnEvent('booking.created')
sendMail(event: BookingCreated) {}
```

It is a function call with a different name, no more:

- `emit` does not wait. An error in the listener is written to the log, and the caller never hears about it.
- If the process ends, the event is gone. Nobody sends the mail later.
- Listeners exist only after the start is complete. An event from `onModuleInit` reaches nobody.
- Other processes do not see it.

Use it for things that may be lost, for example to clear a cache. For a mail, an invoice or a message to another system, use the outbox ([Module 08](08-persistence-transactions-and-outbox.md)) or a queue ([Module 10](10-queues-caching-and-resilience.md)).

---

## 4. Hooks

```mermaid
flowchart TD
    A["onModuleInit"] --> B["onApplicationBootstrap"]
    B --> C["The port opens"]
    C --> D["Running"]
    D -->|"SIGTERM or app.close()"| E["onModuleDestroy"]
    E --> F["beforeApplicationShutdown"]
    F --> G["The port closes, open requests end"]
    G --> H["onApplicationShutdown"]
```

| Hook                        | Use it for                                              |
| --------------------------- | ------------------------------------------------------- |
| `onModuleInit`              | Prepare this class: connect, load a table               |
| `onApplicationBootstrap`    | Work that needs all modules: start consumers and timers |
| `onModuleDestroy`           | Take no new work: report "not ready", stop consumers    |
| `beforeApplicationShutdown` | Wait for the routers                                    |
| `onApplicationShutdown`     | Close connections                                       |

- Hooks run module by module. At the start, imported modules come before those that import them; at the end it is the other way round ([Module 01](01-application-model-and-build.md)).
- Nest waits for a promise from a hook. A hook that never ends blocks the start or the end.
- An error in `onModuleInit` stops the start. An error in a hook of the end is logged, and the rest goes on.
- Request-scoped classes have no hooks.
- **The hooks of the end run after a signal only with `app.enableShutdownHooks()`.** Without this line, `SIGTERM` ends the process at once.

---

## 5. Stop without losing requests

Every release stops all old processes. If each one loses three requests, your customers notice every release.

The problem: the platform sends `SIGTERM`, and **at the same time** it tells its routers to stop sending requests. For a few seconds, some routers do not know it yet. If your port is already closed, their requests fail.

<!-- algorithm: NEXT-SERVER-STATE lib=../examples/lib/07-shutdown.ts#nextServerState -->

```text
NEXT-SERVER-STATE(server, event)
1   // invariant: while requests are active, the database is open
2   if event = signal: ready = false               // routers see it with their next check
3   if event = delay over and not ready: close the port
4   if event = request starts and the port is open: active = active + 1
5   if event = request ends: active = active - 1
6   if the port is closed and active = 0
7       close the database
```

**Optimizations:** The server does not wait for a fixed time at the end; it closes when the last request is done. Only the delay for the routers is fixed, and it costs a few seconds in each release. The price of a short delay is lost requests.

Implementation: [TypeScript](../examples/lib/07-shutdown.ts), [Python](../examples/python/lib/shutdown.py) and [Scala](../examples/scala/lib/Shutdown.scala). A [bounded model](../examples/tla/07-shutdown.tla.ts) checks that no request loses its database and that no router meets a closed port. Two seeded bugs break these rules: closing the port at once, and closing the database at once.

In Nest it is a few lines:

```typescript
@Injectable()
export class Shutdown implements OnModuleDestroy, BeforeApplicationShutdown, OnApplicationShutdown {
  isReady = true; // GET /ready answers 503 when this is false

  onModuleDestroy() {
    this.isReady = false;
  }
  async beforeApplicationShutdown() {
    await setTimeout(5_000); // longer than two checks of the router
  }
  async onApplicationShutdown() {
    await this.pool.end(); // all requests are done
  }
}
```

Between the last two hooks, Nest closes the port and waits for open requests. During the delay, new requests still get an answer, with the header `Connection: close`.

**The most common mistake** is `pool.end()` in `onModuleDestroy`. Many examples show it. Then each request that is still running fails with a `500`.

**Everything has a limit.** The platform waits only for some time (30 seconds in Kubernetes by default) and then kills the process. So: delay + longest request < this time. Set a time limit for requests, and end long streams yourself. For jobs that take longer, see [Module 10](10-queues-caching-and-resilience.md).

---

## 6. Then vs now

| Then | Now |
| --- | --- |
| `@nestjs/config` checked settings with Joi | Each Standard Schema library, since version 12 of Nest; Joi needs version 18 |
| Objects after the log text became lines of their own | They are fields of the same line, since 12 |
| Pino or Winston for JSON logs | `ConsoleLogger` writes JSON since 11 and masks fields since 12; a library is still faster for very many lines |

After an upgrade to 12, look at your log searches. Fields now stand below `params`. `flattenParams: true` puts them at the top level.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Errors in every release**

- **Naive assumption / failure mode:** The team calls `enableShutdownHooks()` and closes the pool in `onModuleDestroy`, as in many examples.
- **Mechanism and observable signal:** Requests that are still running find a closed pool; each release shows a short peak of `500`, and it is gone before anybody looks.
- **Production practice and trade-off:** Report "not ready", wait, let the requests end, and close the pool in `onApplicationShutdown`; each process needs some seconds longer to stop, so a release takes longer.

**Case 2: The setting that was missing for a week**

- **Naive assumption / failure mode:** The code for refunds reads `process.env.PAYMENT_KEY` when it needs it.
- **Mechanism and observable signal:** In the new environment the variable has another name; everything runs until the first refund a week later, and it fails with a strange `401` from the payment provider.
- **Production practice and trade-off:** Check all settings at the start; the release then stops at the first process, and the old version keeps running. Local work needs a complete `.env` file, so keep an example file in the repository.

## Expert and Niche Boundary Cases

- **Closing too early — Trigger:** the pool closes in `onModuleDestroy`. **Observable signal:** `500` for open requests, and also for new ones during the delay. **Blast radius:** all requests of the process in its last seconds. **Decision/containment rule:** connections close in `onApplicationShutdown`. Proof: [`../examples/07-configuration-and-lifecycle.test.ts`](../examples/07-configuration-and-lifecycle.test.ts) › `"a pool that closes in onModuleDestroy breaks open requests"`.
- **Event before the listeners — Trigger:** a class emits an event in `onModuleInit`. **Observable signal:** `emit` returns `false`, and nothing happens. **Blast radius:** this event at every start. **Decision/containment rule:** emit in `onApplicationBootstrap` at the earliest, or call the service directly. Proof: [`../examples/07-configuration-and-lifecycle.test.ts`](../examples/07-configuration-and-lifecycle.test.ts) › `"an event in memory hides errors and is lost without a listener"`.
- **Secret in a text — Trigger:** `redact` is on, and somebody writes a password into the text of the line. **Observable signal:** the secret is in the log system. **Blast radius:** everybody who can read logs, and all copies. **Decision/containment rule:** values go into fields; a lint rule forbids templates in log calls. Proof: [`../examples/07-configuration-and-lifecycle.test.ts`](../examples/07-configuration-and-lifecycle.test.ts) › `"a JSON log has fields, and redact does not look into texts"`.

## Continuity

- **Previous module:** [Module 06: Guards, Interceptors, Filters and Middleware](06-guards-interceptors-filters-and-middleware.md)
- **Next module:** [Module 08: Persistence, Transactions and Outbox](08-persistence-transactions-and-outbox.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 7 of the ordered route.
- **Cross-track ownership:** optional reading: [nodejs · Module 14](../../nodejs/modules/14-production-operations.md) covers the operation of Node.js processes. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. Where do you read environment variables?</summary>

In one place, at the start, with a schema. The rest of the code receives typed values by injection. See [§ 1](#1-settings).
</details>

<details><summary>2. What makes a log line useful?</summary>

One event, a fixed text, values as fields, and the ID of the request. No secrets. See [§ 2](#2-logs).
</details>

<details><summary>3. You mask the field `password`, but passwords appear in the log. Why?</summary>

Masking works on fields. Somebody wrote the value into the text. See [§ 2](#2-logs).
</details>

<details><summary>4. When is an event in memory enough?</summary>

If it may be lost: for a cache or a counter. Not for mails or invoices. See [§ 3](#3-events-in-memory).
</details>

<details><summary>5. Describe a clean shutdown.</summary>

Not ready, a delay for the routers, port closed, open requests end, connections closed. All of it within the time that the platform gives. See [§ 5](#5-stop-without-losing-requests).
</details>

<details><summary>6. Why is a delay needed? The platform knows that the process stops.</summary>

The signal and the update of the routers happen at the same time. Some routers still send requests for a while. See [§ 5](#5-stop-without-losing-requests).
</details>

<details><summary>7. Your hooks do not run after `SIGTERM`. What is missing?</summary>

`app.enableShutdownHooks()`. Or the signal never arrives, for example because a shell is the first process in the container. See [§ 4](#4-hooks).
</details>

<details><summary>8. What is the difference between `onModuleInit` and `onApplicationBootstrap`?</summary>

The first prepares one class when its module is ready. The second runs when all modules are ready, so consumers and timers start there. See [§ 4](#4-hooks).
</details>

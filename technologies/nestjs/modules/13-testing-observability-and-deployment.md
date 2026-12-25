# Module 13 — Testing, Observability and Deployment

The code works on your computer. This module shows how to test it, how to see what it does in production, and how to replace it with a new version while people use it.

**After this module you can:**

- choose what a test replaces and what stays real;
- write health checks that help and do no harm;
- find a slow route with metrics, traces and logs;
- release a new version without lost requests;
- move an old application to NestJS 12.

**You need:** [Module 07](07-configuration-logging-and-lifecycle.md) and [Module 08](08-persistence-transactions-and-outbox.md).

---

## 1. Tests

| Test | Starts | Finds |
| --- | --- | --- |
| Of a class | `new BookingsService(fakeStore)` | Wrong rules |
| Of the application | All modules, no port | Wrong wiring, guards, pipes, status codes |
| With a real database | The application and PostgreSQL | Wrong SQL, constraints, locks |

**Start with plain classes.** A service gets everything through its constructor, so you can create it with `new`. You need no Nest for that, and the test runs in a millisecond.

**Then test the whole application.** Most Nest mistakes are between the classes: a guard that is not registered, or a pipe that does not run. Only a request finds them:

```typescript
const testing = await Test.createTestingModule({ imports: [AppModule] })
  .overrideProvider(PaymentClient) // only the outside world is fake
  .useValue({ pay: async () => 'paid by a fake' })
  .compile();

const app = testing.createNestApplication<NestNodeApplication>(new NodeAdapter());
await app.init();
const answer = await app.inject('/payments'); // no port needed
await app.close();
```

- **Pass the adapter.** Without it, the test uses Express, and your production does not.
- **Repeat what `main.ts` does.** Global pipes and other settings from `main.ts` are not in the test. Put them into a function that both call, or register them as providers with `APP_PIPE`.
- **Replace few things.** Payments, e-mail and the clock: yes. Your own database: no. A fake database accepts two bookings for one room; PostgreSQL does not.
- **Close the application.** Otherwise the test does not end.
- **Start a real port only for** streams, WebSockets and the shutdown.

### A replacement that does nothing

`overrideProvider()` with a wrong token gives **no error**. The real provider stays. The same happens with a module that comes from a method:

```typescript
export const paymentsModule = PaymentsModule.forRoot(); // use this object in AppModule

.overrideModule(paymentsModule)           // works
.overrideModule(PaymentsModule.forRoot()) // another object: ignored
```

So a test can talk to a real payment service, and it is green. Two rules help: give tests no real keys, and let the real client throw when it has none.

---

## 2. Health checks

The platform asks your program two different questions:

| Question               | Address         | If the answer is no                         |
| ---------------------- | --------------- | ------------------------------------------- |
| Is the process broken? | `/health/live`  | The platform kills it and starts a new one  |
| Can it work now?       | `/health/ready` | The platform sends no requests until it can |

```typescript
@Get('live')
@HealthCheck()
live() {
  return this.health.check([]); // an answer is enough
}

@Get('ready')
@HealthCheck()
ready() {
  const ping = async () => {
    await this.pool.query('select 1'); // return nothing: a result would appear in the answer
  };
  return this.health.check([
    () => this.indicator.check('database').attempt(ping).withTimeout('1s'),
  ]);
}
```

This is `@nestjs/terminus`. The answer is `200` or `503`.

- **Never ask the database in the live check.** If the database is down for a minute, the platform kills all your processes. A restart does not repair a database, and when it comes back, all processes start at once.
- **Ask only for what you cannot work without.** If the cache is down, you are slow but alive. `degraded()` shows this and keeps the status `200`.
- **Think about shared services.** All processes ask the same database. If it is down, all of them are "not ready", and users get an error page of the platform and not yours. This is right only if no route works without it.
- **Set a time limit.** A check that hangs is worse than one that fails.
- **Keep the address inside your network.** The answer contains the error text, and that text can contain internal addresses.

---

## 3. See what happens

Three kinds of data answer three questions:

| Data    | Question            | Example                                    |
| ------- | ------------------- | ------------------------------------------ |
| Metrics | Is something wrong? | 2% of the requests fail                    |
| Traces  | Where?              | The room query takes 900 ms                |
| Logs    | Why?                | "lock timeout", with the ID of the request |

**Measure four things for each route:** how many requests, how many errors, how long they take, and how full the process is (event loop, connections of the pool). For the time, look at the slowest 1%, not at the average. The average hides the users who wait.

An interceptor can measure all routes:

```typescript
intercept(context: ExecutionContext, next: CallHandler) {
  const route = `${context.getClass().name}.${context.getHandler().name}`; // Rooms.find
  const start = performance.now();
  return next.handle().pipe(finalize(() => this.durations.record(route, performance.now() - start)));
}
```

- **Use the name of the route, not the address.** `/rooms/1`, `/rooms/2` and so on become one million time series, and your metrics server falls over. The same is true for user IDs.
- **An interceptor does not see everything.** A request that a guard rejects never reaches it. For the full picture, measure in a middleware or in the proxy.

**Traces:** OpenTelemetry is the standard. Its automatic part must load before Nest, so it goes on the command line (`node --import …`) and not into `main.ts`. The packages of Nest 12 are ES modules, so it needs an extra loader flag, also with a CommonJS build. On 2026-12-24, the documentation of Nest says that OpenTelemetry's part for Nest does not support version 12 yet; HTTP and database calls still appear.

**`@nestjs/observe`** comes from the Nest team and shows each provider in the trace. It sends the data to a paid service with a free tier, and it is before version 1.0. Decide first whether your data may leave your network.

---

## 4. A release without a break

A new version replaces the old one **step by step**: start a new process, wait until it is ready, stop an old one.

```mermaid
flowchart LR
    A["3 old"] --> B["3 old, 1 starts"]
    B -->|"it is ready"| C["3 old, 1 new"]
    C --> D["2 old, 1 new"]
    D -->|"and so on"| E["3 new"]
    B -->|"it is never ready"| F["stop: 3 old still work"]
```

<!-- algorithm: NEXT-STEP lib=../examples/lib/13-rollout.ts#nextStep -->

```text
NEXT-STEP(fleet, size, extra)
1   // invariant: at least size processes answer, and at most size + extra run (extra ≥ 1)
2   if fleet.old = 0 and fleet.ready ≥ size: return done
3   if fleet.old > 0 and fleet.old + fleet.ready > size: return stop old
4   if new processes < size and all processes < size + extra: return start new
5   return wait
```

**Optimizations:** A larger `extra` makes the release faster, because several processes start at the same time. It costs memory and more database connections for some minutes. The algorithm keeps no history; it looks only at the numbers, so it can continue after a crash.

Implementation: [TypeScript](../examples/lib/13-rollout.ts), [Python](../examples/python/lib/rollout.py) and [Scala](../examples/scala/lib/Rollout.scala). A [bounded model](../examples/tla/13-rollout.tla.ts) lets new processes become ready, fail again or never start. Kubernetes does this for you; you choose `maxSurge` (our `extra`) and `maxUnavailable` (0 here).

**What you must do yourself:**

1. **An honest ready check.** It is the only thing that stops a broken version. A check that always says yes turns the release into an outage.
2. **A clean stop.** See [Module 07, § 5](07-configuration-logging-and-lifecycle.md#5-stop-without-losing-requests). With Terminus, `TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 5_000 })` adds the delay. It works only for `SIGTERM` and only after `app.enableShutdownHooks()`.
3. **Two versions at the same time.** For some minutes, old and new code use the same database and the same queue. Change the tables first in a way that both understand, and remove old columns in a later release. See [Module 08](08-persistence-transactions-and-outbox.md).
4. **Migrations before the release, once.** If each process runs them at its start, they run against each other.

### The container

```dockerfile
FROM node:26-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
# Put node_modules, dist and .env into .dockerignore.
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:26-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json /app/dist ./
USER node
CMD ["node", "main.js"]
```

- **`npm ci`, not `npm install`:** you get exactly the versions that you tested.
- **Start `node` directly.** With `npm start`, the signal goes to npm first, and your hooks may never run.
- **Copy `package.json`.** Its `"type": "module"` tells Node.js how to read your files.
- **Use exact image versions** in real projects, best with a digest.

### Without a server

On AWS Lambda and similar platforms, a process starts when a request comes. The first request waits for the whole start. Keep the application object between calls, bundle the code, and load rare modules later with `LazyModuleLoader`. For a job without HTTP, `NestFactory.createApplicationContext()` starts faster, but guards, pipes and interceptors do not run there.

Two traps: each copy opens its own database connections, so 500 copies need a pooler; and timers or events in memory stop when the platform freezes the process.

---

## 5. Then vs now

| Version | Released | What changed for you |
| --- | --- | --- |
| 8 | July 2021 | Versions in routes, `StreamableFile`, `LazyModuleLoader`, RxJS 7 |
| 9 | July 2022 | `ConfigurableModuleBuilder`, durable providers, a console (REPL), `ioredis` for Redis |
| 10 | June 2023 | Node.js 16 or newer; wildcards in Redis patterns |
| 11 | January 2025 | Express 5 and Fastify 5, logs as JSON, Node.js 20 or newer |
| 12 | August 2026 | ES modules, Standard Schema, `errorCode`, since 12.3 `NodeAdapter` recommended |

### From 11 to 12

`nest upgrade` moves all packages at once and changes the simple things. `--dry-run` shows them first. Then check this list:

| Topic | What to do |
| --- | --- |
| Node.js | 20.19 or newer; 22.12 or newer on the 22 line. The CLI needs newer ones |
| Your own CommonJS | It can stay. Node.js loads ES modules with `require()` |
| AWS Lambda with CommonJS | Set `NODE_OPTIONS=--experimental-require-module` |
| Jest | Needs Node.js 24.9 or newer; or change to Vitest |
| Hooks | They run level by level. Look at code that needs a certain order |
| Joi | Version 18 or newer |
| NATS | `@nats-io/transport-node` and not `nats` |
| Health checks | `HealthIndicatorService` and not your own subclass of `HealthIndicator` |

From an older version, go **one major version at a time**, with green tests after each step. Never mix major versions of the `@nestjs/*` core packages.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: One slow database, no application**

- **Naive assumption / failure mode:** The live check asks the database, because the application is useless without it.
- **Mechanism and observable signal:** The database is slow for a minute; the platform kills every process, the restart counter climbs, and the new processes open hundreds of connections at once.
- **Production practice and trade-off:** The live check asks nothing, and the ready check asks the database with a time limit; a process that hangs in another way needs its own signal, such as the delay of the event loop.

**Case 2: A green release that breaks everything**

- **Naive assumption / failure mode:** The process listens on its port, so it is ready.
- **Mechanism and observable signal:** The new version has a wrong password for the database; the platform sees an open port, stops all old processes, and each request gets a `500`.
- **Production practice and trade-off:** The ready check uses the same pool as the requests, and the release stops at the first process; it takes longer, because each process must prove itself.

## Expert and Niche Boundary Cases

- **The test that pays — Trigger:** the token in `overrideProvider()` has a spelling mistake, or `forRoot()` is called again. **Observable signal:** none; the real client runs in the test. **Blast radius:** real money, real e-mails. **Decision/containment rule:** no real keys in tests, and check once that the fake was called. Proof: [`../examples/13-testing-and-operations.test.ts`](../examples/13-testing-and-operations.test.ts) › `"a replacement for something that does not exist is ignored without an error"`.
- **A version that never gets ready — Trigger:** the new version cannot start. **Observable signal:** the release waits, and the number of old processes stays the same. **Blast radius:** none for users; the next release waits too. **Decision/containment rule:** set a time limit for the release, and go back automatically. Proof: [`../examples/13-rollout.test.ts`](../examples/13-rollout.test.ts) › `"a version that never gets ready stops the release, and the old one stays"`.
- **The health check that talks too much — Trigger:** `/health/ready` is open to the internet, and the database is down. **Observable signal:** the answer contains an internal address and a port. **Blast radius:** knowledge for attackers. **Decision/containment rule:** block the path in the proxy, or use another port. Proof: [`../examples/13-testing-and-operations.test.ts`](../examples/13-testing-and-operations.test.ts) › `"a database that is down stops the traffic and not the process"`.
- **One time series per room — Trigger:** a metric uses the address of the request as its label. **Observable signal:** the memory of the metrics server grows with your data. **Blast radius:** the monitoring of all teams. **Decision/containment rule:** labels come only from a short, fixed list, such as the names of the routes. Proof: [`../examples/13-testing-and-operations.test.ts`](../examples/13-testing-and-operations.test.ts) › `"a metric has one name for each route and not for each address"`.

## Continuity

- **Previous module:** [Module 12: OpenAPI, WebSockets and GraphQL](12-openapi-websockets-and-graphql.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 13 of the ordered route, the last one.
- **Cross-track ownership:** optional reading: [kubernetes · Module 04](../../kubernetes/modules/04-pods-and-workloads.md) covers how the platform runs your processes, and [system-design · Module 11](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md) covers goals for reliability. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. What do you replace in a test of the whole application?</summary>

Only the outside world: payments, e-mail, the clock. The database stays real, because constraints and locks are part of the behaviour. See [§ 1](#1-tests).
</details>

<details><summary>2. A test with `overrideProvider()` still calls the real service. Why?</summary>

The token is wrong, and Nest ignores this without an error. For a dynamic module, you must pass the same object. See [§ 1](#a-replacement-that-does-nothing).
</details>

<details><summary>3. What is the difference between the live check and the ready check?</summary>

The first decides about a restart, the second about traffic. Only the second one asks the database. See [§ 2](#2-health-checks).
</details>

<details><summary>4. Users say that the site is slow, but the average time is fine. What do you do?</summary>

Look at the slowest 1% for each route, then open a trace of one slow request. See [§ 3](#3-see-what-happens).
</details>

<details><summary>5. Why is a user ID a bad label for a metric?</summary>

Each value makes a new time series. The metrics server runs out of memory. See [§ 3](#3-see-what-happens).
</details>

<details><summary>6. How do you release without lost requests?</summary>

Start new processes first, wait for the ready check, stop old ones with a delay, and keep the database usable for both versions. See [§ 4](#4-a-release-without-a-break).
</details>

<details><summary>7. Your shutdown hooks do not run in the container. What do you check?</summary>

`enableShutdownHooks()`, and whether `node` gets the signal itself or `npm` stands between them. See [§ 4](#the-container).
</details>

<details><summary>8. How do you move from NestJS 9 to 12?</summary>

One major version at a time, with all packages together and green tests after each step. `nest upgrade` helps only from 11 to 12. See [§ 5](#from-11-to-12).
</details>

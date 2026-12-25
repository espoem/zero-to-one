# Module 10 — Queues, Caching and Resilience

Other systems are slow, or they are down. Clients lose answers and ask again. This module shows how an application stays correct and fast on such days.

**After this module you can:**

- move slow work out of the request;
- make a payment safe to repeat;
- limit the damage when another service is down;
- cache without old or foreign data;
- run a scheduled job once, although three processes run.

**You need:** [Module 06](06-guards-interceptors-filters-and-middleware.md) and [Module 08](08-persistence-transactions-and-outbox.md).

---

## 1. Work after the answer

A user should not wait for a mail server. Put the work into a queue, and answer. A **worker** does the work later, often in another process.

```mermaid
flowchart LR
    C["Client"] -->|"POST /bookings"| A["API"]
    A -->|"add job"| Q[("Queue")]
    A -->|"201"| C
    Q -->|"job"| W["Worker"]
    W -->|"send"| M["Mail server"]
    W -.->|"error: later again"| Q
```

`@nestjs/bullmq` connects Nest with BullMQ. BullMQ keeps its jobs in Redis or, since version 6, in PostgreSQL:

```typescript
BullModule.forRoot({
  backendFactory: createPostgresBackend, // from 'bullmq'; leave it out for Redis
  connection: { connectionString: databaseUrl, migrate: true },
  defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 1_000 } },
});
BullModule.registerQueue({ name: 'invoices' });
```

```typescript
@Processor('invoices', { concurrency: 5 })
export class InvoiceWorker extends WorkerHost {
  async process(job: Job<Invoice>): Promise<void> {}
}

await this.queue.add('send', { bookingId }, { jobId: `booking-${bookingId}` });
```

Know these rules:

- **A job runs only once by default.** Without `attempts`, the first error is the end.
- **A job can run twice.** A worker can die after the mail and before the note that the job is done. Another worker then starts the job again. So the work must be safe to repeat.
- **`jobId` avoids duplicates** while the old job still exists. If you remove finished jobs, the same ID can come again.
- **Some errors never go away.** Throw `UnrecoverableError`, and BullMQ does not try again.
- **Finished jobs stay** until you set `removeOnComplete` and `removeOnFail`.
- **Put IDs into a job, not whole records.** The record can change before the worker starts.

The [complete example](../examples/apps/10-queue.ts) runs on PostgreSQL.

**Queue or outbox?** The queue writes through its own connection. If the program dies between your commit and `add()`, the job is lost. The outbox of [Module 08](08-persistence-transactions-and-outbox.md) is part of your transaction. If the work must not get lost, write to the outbox, and let its handler add the job.

**A process with many steps** and pauses of days, such as "pay, wait for the delivery, ask for a review", fits `@nestjs/workflows`. You write one `async` method. The result of each step goes into the database, and after a crash the method continues there. A step can still run twice, so give its `idempotencyKey` to the system that you call.

---

## 2. Requests that come twice

A client sends a payment. The answer gets lost, and the client tries again. Did the first one work? The client cannot know. So it creates a random key for each payment and sends the same key with each attempt:

```typescript
IdempotencyModule.forRoot({ scope: (req) => req.user?.id });

@Post()
@Idempotent({ required: true })
pay(@Body() payment: PaymentDto) {}
```

| Situation                    | Answer                                              |
| ---------------------------- | --------------------------------------------------- |
| The key is new               | The handler runs                                    |
| The first request still runs | `409` with `Retry-After`                            |
| The first request is done    | The stored answer, with `Idempotent-Replayed: true` |
| Same key, other content      | `422`                                               |
| No key                       | `400`                                               |

- **`scope` is necessary.** Without it, two users with the same key share one answer.
- **The client creates the key once per decision** of the user, not once per request.
- **Errors from `500` up are not stored.** The next request runs the handler again. If the payment went through and only the last step failed, the customer pays twice. So give the payment provider a key as well, made of the user and the key of the client.
- In production you need a store in a database. The program does not start with the store in memory.

---

## 3. When another service is down

A slow service is worse than a dead one. Each request waits, memory fills up, and in the end your application is down too. `@nestjs/resilience` has five tools:

| Tool            | Question                      | Decorator                         |
| --------------- | ----------------------------- | --------------------------------- |
| Timeout         | How long do I wait?           | `@Timeout('1.5s')`                |
| Retry           | Is it worth a second attempt? | `@Retry({ attempts: 3 })`         |
| Circuit breaker | Should I ask at all?          | `@CircuitBreaker()`               |
| Bulkhead        | How many may run at once?     | `@Bulkhead({ maxConcurrent: 2 })` |
| Fallback        | What do I answer instead?     | `@Fallback('lastPrices')`         |

```typescript
ResilienceModule.forRoot({
  presets: {
    prices: {
      timeout: '2s',
      retry: { attempts: 2 },
      circuitBreaker: { failureRateThreshold: 50, openDuration: '30s' },
    },
  },
});

@Get('prices')
@Resilience('prices')
find(@Signal() signal: AbortSignal) {
  return this.partner.prices(signal);
}
```

- **Pass the signal on.** A timeout ends the waiting. Only the signal ends the work.
- **The timeout counts for each attempt.** Two attempts with 2 seconds each can take more than 4 seconds.
- **Repeat only what is safe.** On a `POST` route, `@Retry()` does nothing by default.
- **Retry in one place.** Three layers with three attempts each make 27 calls to a service that is already in trouble.
- The decorators work on routes, not on methods of services. In a service, use `resilience.preset('prices').execute(({ signal }) => …)`.

### How a circuit breaker works

After several failures, the breaker **opens**: calls fail at once, and the service can recover. After a pause, one **probe** may pass. Its result decides.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Closed
    Closed --> Open: too many failures
    Open --> Probing: the pause is over
    Probing --> Closed: the probe works
    Probing --> Open: the probe fails
```

A slow answer can arrive after the breaker has opened. It says something about the past, so it must not close the breaker. The **epoch** detects such answers.

<!-- algorithm: ALLOW lib=../examples/lib/10-circuit-breaker.ts#allow -->

```text
ALLOW(breaker, now)
1   // invariant: no call starts during the pause; at most one probe runs
2   if breaker is closed: return yes
3   if breaker is probing or now < breaker.openUntil: return no
4   breaker.mode = probing
5   breaker.epoch = breaker.epoch + 1
6   return yes                            // the caller remembers the epoch
```

<!-- algorithm: RECORD lib=../examples/lib/10-circuit-breaker.ts#record -->

```text
RECORD(breaker, epoch, success, now)
1   // invariant: the result of an older epoch changes nothing
2   if epoch ≠ breaker.epoch: return
3   if success: breaker.mode = closed, breaker.failures = 0; return
4   breaker.failures = breaker.failures + 1
5   if breaker is closed and breaker.failures < maxFailures: return
6   breaker.mode = open
7   breaker.openUntil = now + pause
8   breaker.epoch = breaker.epoch + 1
```

**Optimizations:** There is no timer. The next call looks at the clock, so an unused breaker costs nothing. Our version counts failures in a row and needs one number. The package looks at the share of failures in the last 20 calls. That needs more memory, but it also sees a service that fails every second time.

Implementation: [TypeScript](../examples/lib/10-circuit-breaker.ts), [Python](../examples/python/lib/circuit_breaker.py) and [Scala](../examples/scala/lib/CircuitBreaker.scala). A [bounded model](../examples/tla/10-circuit-breaker.tla.ts) tries all orders of two slow calls.

### Calls to other services

`@nestjs/http-client` is a small client on top of `fetch`:

```typescript
HttpClientModule.register({ name: 'partner', baseUrl: 'https://api.example.com/v1', timeout: '5s' });

constructor(@InjectHttpClient('partner') private readonly partner: HttpClient) {}
const { data } = await this.partner.get<Price[]>('/prices');
```

It throws for error statuses. It already makes up to three attempts for `GET`, `PUT` and `DELETE`. If you also use `@Retry()`, turn off one of the two.

**Webhooks** are calls in the other direction: a partner calls you. `@nestjs/webhooks` checks the signature. It needs the exact bytes of the request, so create the application with `rawBody: true`. Partners send the same event again when your answer is late, so store the ID of each event.

---

## 4. Caching

A cache keeps an answer for some time. You win speed, and you may show old data. Ask first: **how old may this data be?** If nobody can answer, do not cache.

```typescript
CacheModule.register({ ttl: 60_000 }); // milliseconds; without it, entries never expire

constructor(@Inject(CACHE_MANAGER) private readonly cache: Cache) {}
const rooms = await this.cache.wrap('rooms', () => this.repository.findAll(), 60_000);
```

`wrap` looks into the cache and calls the function only if there is nothing. If 50 requests in one process miss the same entry, only one of them loads it. Three traps remain:

- **`CacheInterceptor` uses the address as the key.** It does not look at the user. On a route with personal data, one user sees the data of another. Use it only for public answers.
- **The cache in memory belongs to one process.** Three processes have three caches with different content. A shared store such as Redis helps.
- **The cache in memory returns the same object** each time. If you change it, you change it for all.

### Delete at the right moment

After a change in the database, delete the entry. One case is still open: a reader took the old value from the database **before** the change and stores it **after** the deletion. Then the old value stays until it expires.

```mermaid
sequenceDiagram
    participant R as Reader
    participant C as Cache
    participant D as Database
    participant W as Writer
    R->>C: look: nothing, version 1
    R->>D: read: old value
    W->>D: write the new value
    W->>C: invalidate: version 2
    R->>C: store the old value for version 1
    Note over C: Refused: the version is 2
```

A version for each key closes the gap:

<!-- algorithm: LOOK lib=../examples/lib/10-guarded-cache.ts#look -->

```text
LOOK(slot)
1   // invariant: for each version, at most one reader loads
2   if slot has a value: return hit
3   if somebody loads: return wait
4   slot.loading = true
5   return load                           // the caller remembers slot.version
```

<!-- algorithm: STORE lib=../examples/lib/10-guarded-cache.ts#store -->

```text
STORE(slot, version, value)
1   // invariant: after an invalidation, no older value gets into the cache
2   if version ≠ slot.version: return
3   slot.value = value                    // nothing after an error
4   slot.loading = false
```

**Optimizations:** Readers that wait do not load the database a second time. The price is one number for each key, which must stay after the value is gone. A short lifetime is the cheap alternative: the old value then disappears by itself after some seconds.

Implementation: [TypeScript](../examples/lib/10-guarded-cache.ts), [Python](../examples/python/lib/guarded_cache.py) and [Scala](../examples/scala/lib/GuardedCache.scala). A [bounded model](../examples/tla/10-guarded-cache.tla.ts) tries all orders of two readers and two changes.

---

## 5. Scheduled jobs

```typescript
@Cron('0 2 * * *', { timeZone: 'Europe/Prague', waitForCompletion: true })
async exportInvoices(): Promise<void> {}
```

- **Every process runs every job.** With three processes, the export runs three times.
- **A long job overlaps with itself.** `waitForCompletion: true` skips the next start, but only in the same process.
- **Call `ScheduleModule.forRoot()` in one module only.** Each further call registers all jobs again.
- **A missed run is lost.** If the process is down at two o'clock, nobody runs the job later. So a job should ask "what is still open?" and not "what happened today?"

For several processes, `@nestjs/locks` has two decorators. `@OnOneInstance()` picks one process, and `@WithoutOverlapping()` skips a start while the last run is active. Both need a store that all processes share, and you connect it yourself.

**A lock is not enough for writing.** Its owner can stop for a minute, for example during a long garbage collection. The lock expires, somebody else gets it, and then the first owner wakes up and writes. A **fencing token** helps: each new lock has a higher number, and the database refuses writes with a lower number than the last one.

---

## 6. Files

Do not store uploads on the disk of the server. The next process does not see them, and the next release may delete them. `@nestjs/storage` has the same methods for a local folder, for S3 and for a store in memory for tests:

- Keep public and private files on separate disks.
- Give out private files with signed addresses that expire after some minutes.
- Let clients send large files directly to the storage, with a signed upload address.
- Never use the file name from the client as the key.

---

## 7. Then vs now

| Then | Now |
| --- | --- |
| `@nestjs/bull` with Bull | `@nestjs/bullmq`; Bull gets only bug fixes |
| BullMQ up to version 5 needs Redis | Since version 6, PostgreSQL works too |
| `HttpModule` from `@nestjs/axios`, with Observables | `@nestjs/http-client`, with `fetch` and promises; Axios still works |
| `ttl` of `cache-manager` in seconds, up to version 4 | Milliseconds, since version 5 |
| Own code for idempotency, circuit breakers and locks | Official packages for NestJS 12 |

**The most dangerous one is `ttl`.** The type is a number before and after. An old `ttl: 60` means 60 milliseconds today, so the cache is almost always empty, and no error tells you.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A slow partner stops the shop**

- **Naive assumption / failure mode:** If the partner for prices is down, only the prices are missing.
- **Mechanism and observable signal:** The partner does not refuse, it answers after 60 seconds; thousands of requests wait, memory grows, and pages without prices are slow too.
- **Production practice and trade-off:** A short timeout with a signal, a breaker and the last known prices as a fallback; customers sometimes see a price that is some minutes old.

**Case 2: An old price stays for a day**

- **Naive assumption / failure mode:** We delete the entry after each change, so the cache is always right.
- **Mechanism and observable signal:** A reader stores a value that it read before the change; one product shows the old price until the entry expires, and nobody can repeat the error.
- **Production practice and trade-off:** Store only if the version is still the same, or use a lifetime of some seconds; the first costs a number per key, the second more reads.

## Expert and Niche Boundary Cases

- **An answer from the past — Trigger:** a call starts before the breaker opens, and its success arrives afterwards. **Observable signal:** the breaker closes and opens again and again while the service is down. **Blast radius:** all callers of this service. **Decision/containment rule:** count only results of the current epoch. Proof: [`../examples/10-circuit-breaker.test.ts`](../examples/10-circuit-breaker.test.ts) › `"a late answer from before the failure does not close the breaker"`.
- **Personal data in a shared cache — Trigger:** `CacheInterceptor` on a route whose answer depends on the user. **Observable signal:** a user sees the profile of somebody else; all answers have the status `200`. **Blast radius:** everybody who opens the route before the entry expires. **Decision/containment rule:** cache in the service, with the user in the key. Proof: [`../examples/10-resilience.test.ts`](../examples/10-resilience.test.ts) › `"the cache interceptor gives the answer of one user to another"`.
- **A failure after the payment — Trigger:** the provider takes the money, and the next step answers with `503`. **Observable signal:** two payments with the same key. **Blast radius:** one customer, each time. **Decision/containment rule:** also give the provider a key; the stored answer does not cover errors from `500` up. Proof: [`../examples/10-resilience.test.ts`](../examples/10-resilience.test.ts) › `"a payment with the same key runs once"`.
- **A worker that is too busy — Trigger:** a job blocks the event loop for longer than `lockDuration`, 30 seconds by default. **Observable signal:** the worker cannot renew its lock, and a second worker starts the same job. **Blast radius:** all effects of the job happen twice. **Decision/containment rule:** move heavy work into a thread or another process, and make the job safe to repeat. Proof: non-executable — it needs two workers and a pause of half a minute.

## Continuity

- **Previous module:** [Module 09: Authentication, Authorization and Security](09-authentication-and-authorization.md)
- **Next module:** [Module 11: Microservices and Transports](11-microservices-and-transports.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 10 of the ordered route.
- **Cross-track ownership:** optional reading: [redis · Module 04](../../redis/modules/04-caching-patterns.md) covers patterns for caches, and [distributed-systems · Module 08](../../../architecture/distributed-systems/modules/08-distributed-coordination-and-locks.md) covers locks. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. When do you use a queue, and when the outbox?</summary>

The outbox, if the work must not get lost, because it is part of the transaction. A queue for limits, delays and many workers. Both together: the handler of the outbox adds the job. See [§ 1](#1-work-after-the-answer).
</details>

<details><summary>2. Can a job run twice?</summary>

Yes. A worker can die after the work and before the note that it is done. The work must be safe to repeat. See [§ 1](#1-work-after-the-answer).
</details>

<details><summary>3. How do you make a payment safe to repeat?</summary>

The client sends the same key with each attempt. The server runs the handler once and stores the answer. The provider gets a key too. See [§ 2](#2-requests-that-come-twice).
</details>

<details><summary>4. Why is a timeout without a signal only half of the solution?</summary>

The client gets its answer, but the work goes on and still needs memory and connections. See [§ 3](#3-when-another-service-is-down).
</details>

<details><summary>5. What does a circuit breaker do after the pause?</summary>

It lets one probe pass. If the probe works, the breaker closes. If not, it waits again. See [§ 3](#how-a-circuit-breaker-works).
</details>

<details><summary>6. Why can a cache show an old value although you delete it after each change?</summary>

A reader can store a value that it read before the change. A version for each key prevents it. See [§ 4](#delete-at-the-right-moment).
</details>

<details><summary>7. When is `CacheInterceptor` dangerous?</summary>

When the answer depends on the user. The key is only the address. See [§ 4](#4-caching).
</details>

<details><summary>8. Your nightly export runs three times. Why?</summary>

Three processes run, and each has its own scheduler. Use `@OnOneInstance()` with a shared store. See [§ 5](#5-scheduled-jobs).
</details>

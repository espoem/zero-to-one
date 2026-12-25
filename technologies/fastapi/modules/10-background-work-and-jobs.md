# Module 10 — Background Work and Jobs

Some work takes longer than a client wants to wait: an export, a mail, a call to a slow service. It has to happen after the answer. The important question is what happens to it if the process stops in the middle.

**After this module you can:**

- use `BackgroundTasks` and name their limits;
- decide when work needs a job in a database;
- write a queue in PostgreSQL that several workers can use;
- handle a worker that dies, hangs or comes back late;
- start a job only once, even if the client sends its request again.

**You need:** [Module 04](04-dependencies-and-resource-lifetime.md) and [Module 06](06-sqlalchemy-sessions-and-migrations.md).

---

## 1. Tasks after the answer

```python
@app.post("/orders", status_code=201)
async def create(order: NewOrder, background: BackgroundTasks) -> OrderOut:
    ...
    background.add_task(send_mail, order.email)
    return result
```

The client gets its answer first. Then the tasks run one after the other in the same process. An `async def` runs in the event loop, a `def` in the thread pool.

This is simple, and it has clear limits:

| Event | Result |
| --- | --- |
| A task raises an exception | The client has already seen a success. The tasks after it do not run. |
| The process is killed or has no memory left | All waiting tasks are gone. No list of them exists. |
| A normal stop | The server waits for the tasks, up to its time limit. Then it cancels them. |
| Many requests at the same time | The tasks compete with the requests for the same process. |

**A task needs its own session.** A dependency with `scope="function"` is closed before the task starts. Give the task an id and not a database object. The task then loads what it needs.

Use background tasks only for work that may get lost, for example for a note in a statistics service.

---

## 2. Tasks that run all the time

A loop that runs as long as the process belongs into the lifespan ([Module 04](04-dependencies-and-resource-lifetime.md)):

```python
@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    stop = asyncio.Event()
    async with asyncio.TaskGroup() as group:
        group.create_task(refresh_prices(stop))
        yield
        stop.set()
```

Three things surprise people:

1. **Each process runs it.** With four processes, the loop runs four times. That is fine for a local cache and wrong for a daily mail.
2. **One error ends all tasks, but not the server.** If a task in a `TaskGroup` fails, the group cancels the others and the lifespan ends. Uvicorn goes on answering requests without them. Catch the errors of single steps inside of the loop.
3. **`asyncio.create_task` alone is not enough.** The event loop keeps only a weak reference to a task. Without another reference, a running task can disappear. A `TaskGroup` keeps the reference.

---

## 3. A job in the database

Work that must not get lost needs a row in a table. The request only writes this row:

```mermaid
flowchart LR
    C["client"] -->|"POST /exports"| A["API"]
    A -->|"one transaction"| D[("documents and jobs")]
    A -->|"202 and Location"| C
    D -->|"next open job"| W["workers"]
    W -->|"result"| D
    C -->|"GET /jobs/17"| A
```

The answer is **202 Accepted** with the address of the job. The client asks this address, or listens to a stream ([Module 09](09-streaming-sse-and-websockets.md)).

**Why the same database?** The row for the job and the change of the data are in one transaction. So there is never a job without data or data without a job. With a separate queue, the process can stop between the two writes. If you need a separate queue, write a row first and let another process copy it. This pattern is called **outbox**.

**The same request twice.** If the answer gets lost, the client sends the request again. It adds an `Idempotency-Key`, a random text that stays the same for all tries:

```python
row = insert(Job).values(key=idempotency_key, document_id=new.document_id)
await session.execute(row.on_conflict_do_nothing(index_elements=[Job.key]))
job = (await session.scalars(select(Job).where(Job.key == idempotency_key))).one()
```

The unique key in the database makes this safe, also for requests at the same moment. If the key exists with other data, the client has made a mistake and gets a 422.

The complete example is [jobs.py](../examples/python/apps/jobs.py).

---

## 4. A lease for each job

A worker takes a job, and then its machine dies. Who does the job now? If the row says only "in work", it stays so forever. So a worker gets the job only for a limited time, a **lease**.

After that time, another worker may take it. But maybe the first one was only slow. Then it comes back and wants to store an old result. A number for each attempt solves this:

<!-- algorithm: CLAIM lib=../examples/lib/10-job-lease.ts#claim -->

```text
CLAIM(job, now, lease, attempts)
1   if job is not open or now < job.free_at, return nothing
2   if job.attempt = attempts, mark the job as failed and return
3   job.attempt = job.attempt + 1
4   job.free_at = now + lease
5   // invariant: only the worker with the number job.attempt may finish the job
```

`FINISH` and `POSTPONE` compare the number of the worker with `job.attempt`. A late worker has an old number and is refused.

**Optimizations:** One column `free_at` stands for a new job, a pause after an error and the end of a lease. So one index is enough, and it contains only open jobs. No extra process has to look for dead workers, because the next worker that looks for a job finds theirs. The price is that a job of a dead worker waits until its lease ends.

Implementation: [TypeScript](../examples/lib/10-job-lease.ts), [Python](../examples/python/lib/job_lease.py) and [Scala](../examples/scala/lib/JobLease.scala). The [model](../examples/tla/10-job-lease.tla.ts) lets workers crash and come back late at any moment.

> [!IMPORTANT]
> The number protects only the database. If the late worker has already sent a mail, the mail is sent twice. Give the other service a key for the job too, so that it can recognise the repetition.

---

## 5. The worker

A worker does three steps. The transaction is **not** open during the work:

```mermaid
sequenceDiagram
    participant W as Worker
    participant D as Database
    W->>D: take the next open job, commit
    Note over W: the work, with a time limit
    W->>D: store the result if the attempt is still mine, commit
```

The query for the first step:

```python
query = (
    select(Job, func.now())
    .where(Job.state == "open", Job.free_at <= func.now())
    .order_by(Job.free_at)
    .limit(1)
    .with_for_update(skip_locked=True)
)
```

- `SKIP LOCKED` lets each worker pass over rows that another one is just taking. Without it, all workers wait for the same row.
- `now()` is the clock of the database. The clocks of the machines may differ.
- The work has a time limit that is as long as the lease. For longer work, call `postpone` from time to time to get more time.

**After an error**, the job goes back with a pause that doubles with each attempt. A random part spreads the jobs, so that they do not all hit the other service at the same moment. After the last attempt, the job is `failed`. Somebody must see that: count these jobs and set an alarm.

**The stop.** On a stop signal, the worker finishes its job and takes no new one. The platform must give it enough time. If it is killed anyway, the lease ends and another worker takes over.

Run the workers as their own process and not in the lifespan of the API. Then you can give them a different number of copies, and heavy work does not slow down requests.

---

## 6. Which tool?

| Need | Tool |
| --- | --- |
| May get lost, takes less than a second | `BackgroundTasks` |
| Must not get lost, up to some hundred jobs per second | A table in your PostgreSQL |
| Many jobs, plans, priorities, a ready user interface | A library or service for jobs, for example Celery |
| Many receivers for the same event | An event log or broker |
| Once a day | The scheduler of the platform, which adds one job with the date as its key |

The number in the second row is a cautious starting point. Measure your own load, because it depends on the size of the rows and on how the table is cleaned.

**Clean up.** Delete done jobs after some time. A table that is changed all the time also needs a working `VACUUM`.

---

## 7. Then vs now

| Before | Now |
| --- | --- |
| `@app.on_event("startup")` with `create_task` | A lifespan with a `TaskGroup` |
| Dependencies with `yield` were closed before background tasks (0.106 to 0.117) | `scope` decides: `request` after them, `function` before the answer |
| Every queue needed Redis or RabbitMQ | `SKIP LOCKED` in PostgreSQL is enough for many services |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The invoices that nobody got**

- **Naive assumption / failure mode:** Invoices are sent with `BackgroundTasks`, because the example in the documentation also sends a mail.
- **Mechanism and observable signal:** Each new version of the service restarts the processes, and waiting tasks disappear with them; customers ask for invoices, but no log contains an error.
- **Production practice and trade-off:** Write a job in the same transaction as the order and send the mail from a worker; there is one more process to run and a table to clean.

**Case 2: The export that ran twice**

- **Naive assumption / failure mode:** A lease of 30 seconds is enough, because an export takes 10.
- **Mechanism and observable signal:** A large customer needs 40 seconds, so a second worker starts the same export after 30; both store a result, the last one wins, and `attempt` is 2 for all large customers.
- **Production practice and trade-off:** Stop the work at the end of the lease or ask for more time during the work, and refuse results of old attempts; the worker needs a bit more code, but each result has exactly one owner.

## Expert and Niche Boundary Cases

- **Second task never runs — Trigger:** the first of two background tasks raises an exception. **Observable signal:** status 200 and an error in the server log. **Blast radius:** all later tasks of this request. **Decision/containment rule:** one task per request, or catch errors in each. Proof: [`../examples/python/test_10_background.py`](../examples/python/test_10_background.py) › `"test_a_failed_background_task_stops_the_next_one_and_the_client_sees_success"`.
- **Closed session — Trigger:** a task uses the session of a dependency with `scope="function"`. **Observable signal:** the dependency is closed before the task begins. **Blast radius:** every such task, but only after the answer. **Decision/containment rule:** open a new session in the task. Proof: [`../examples/python/test_10_background.py`](../examples/python/test_10_background.py) › `"test_a_function_scope_is_closed_before_the_background_task_runs"`.
- **Cut at the stop — Trigger:** a task runs longer than `--timeout-graceful-shutdown`. **Observable signal:** the task begins but never ends. **Blast radius:** all long tasks at each new version. **Decision/containment rule:** no long work in the web process. Proof: [`../examples/python/test_10_background.py`](../examples/python/test_10_background.py) › `"test_a_stop_with_a_time_limit_ends_the_background_task"`.

## Continuity

- **Previous module:** [Module 09: Streaming, SSE and WebSockets](09-streaming-sse-and-websockets.md)
- **Next module:** [Module 11: Structure, Settings and OpenAPI](11-structure-settings-and-openapi.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 10 of the ordered route.
- **Cross-track ownership:** optional reading: [postgres · Module 08](../../postgres/modules/08-concurrency-mvcc-and-isolation.md) explains row locks and `SKIP LOCKED` inside PostgreSQL.

---

## Interview Drill

<details><summary>1. What are the limits of `BackgroundTasks`?</summary>

They live in the memory of the process. If it stops, they are lost. Errors do not reach the client, and there is no second try. See [§ 1](#1-tasks-after-the-answer).
</details>

<details><summary>2. Why should the job be in the same database as the data?</summary>

Both are written in one transaction. So a job without data, or data without a job, cannot exist. See [§ 3](#3-a-job-in-the-database).
</details>

<details><summary>3. A worker dies during a job. What happens?</summary>

Its lease ends, and the next worker takes the job with a higher attempt number. See [§ 4](#4-a-lease-for-each-job).
</details>

<details><summary>4. Why is a time limit alone not enough?</summary>

The first worker may only be slow. Without the attempt number, it could store its old result over the new one. See [§ 4](#4-a-lease-for-each-job).
</details>

<details><summary>5. What does `SKIP LOCKED` do?</summary>

The query passes over rows that another transaction has locked. So several workers take different jobs without waiting for each other. See [§ 5](#5-the-worker).
</details>

<details><summary>6. Why is no transaction open during the work?</summary>

It would hold a connection and a lock for the whole time, and old row versions could not be removed. See [§ 5](#5-the-worker).
</details>

<details><summary>7. A client does not know whether its request arrived. What now?</summary>

It sends the request again with the same idempotency key. The unique key in the database makes sure that only one job exists. See [§ 3](#3-a-job-in-the-database).
</details>

<details><summary>8. Can a job run exactly once?</summary>

No. A worker can die after the work and before storing it. The result is stored once, but effects outside of the database need their own key. See [§ 4](#4-a-lease-for-each-job).
</details>

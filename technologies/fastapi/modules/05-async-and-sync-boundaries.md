# Module 05 — Async and Sync Boundaries

FastAPI handles all requests of a process in one thread. This is quick as long as nobody blocks it. One wrong line can stop every request, and no error tells you why. This module shows which code belongs where.

**After this module you can:**

- choose between `def` and `async def` for each endpoint;
- find a call that blocks the event loop;
- explain why a service with 40 threads can stand still;
- run several calls at once with a time limit;
- move heavy work to another process.

**You need:** [Module 04](04-dependencies-and-resource-lifetime.md).

---

## 1. One thread for all requests

The **event loop** is a loop in one thread. It runs a function until the function reaches an `await` that has to wait. Then it continues with another one.

```mermaid
sequenceDiagram
    participant A as request A
    participant L as event loop
    participant B as request B
    A->>L: await database
    L->>B: run B
    B->>L: await database
    L->>A: the answer for A is here, continue
```

So thousands of requests can wait at the same time. But only one can calculate. As long as a function runs without `await`, nobody else moves.

---

## 2. `def` or `async def`

FastAPI looks at how you wrote the function:

| You write   | FastAPI                   | A blocking call in it  |
| ----------- | ------------------------- | ---------------------- |
| `async def` | Runs it in the event loop | **Stops all requests** |
| `def`       | Runs it in a thread       | Stops only this thread |

A measurement with 80 requests at once, each of which waits 50 ms:

| Endpoint                                     | Total time |
| -------------------------------------------- | ---------: |
| `async def` with `await asyncio.sleep(0.05)` |     0.07 s |
| `def` with `time.sleep(0.05)`                |     0.15 s |
| `async def` with `time.sleep(0.05)`          |      4.6 s |

The last row is the classic mistake. The code works, and one request alone is as quick as before.

**The rule:**

1. All libraries in the function support `await`: write `async def`.
2. The function calls a library that blocks, for example `requests` or a synchronous database driver: write `def`.
3. Both: write `async def` and move the blocking call to a thread.

```python
@app.get("/mixed")
async def mixed(name: str) -> int:
    return len(await run_in_threadpool(Path(name).read_bytes))
```

The rule holds for endpoints, dependencies, exception handlers and background tasks. It does not hold for functions that you call yourself: a normal function inside an `async def` runs in the event loop.

---

## 3. The thread pool

All `def` functions of a process share **40 threads**. The 41st waits. This includes dependencies: a `def` dependency with `yield` needs a thread to open and another moment in a thread to close.

You can change the number at startup:

```python
anyio.to_thread.current_default_thread_limiter().total_tokens = 100
```

Think twice. More threads need more memory, and only one of them runs Python code at a time. If the threads wait for a database with 10 connections, 100 threads only wait in another place.

`asyncio.to_thread` uses a different pool, that of the event loop. Its default size is the number of processors plus 4, at most 32. The two pools do not know about each other.

**How threads and connections block each other.** Assume 40 threads and 10 connections, all functions written with `def`:

1. Ten requests get a connection in their dependency and give the thread back.
2. Forty more requests arrive. Their dependencies take all 40 threads and wait for a connection.
3. The first ten need a thread to run their endpoint. There is none.

Nothing moves until the waiting threads reach their time limit. The repair is to let requests wait **before** they take a thread:

```python
Depends(connection, scope="function", max_concurrency=10)
```

With an async driver, this problem does not exist, because waiting needs no thread.

---

## 4. A limit for work at the same time

A limit needs exact rules, or places get lost. The thread pool, `max_concurrency` and a pool of connections all work like this:

<!-- algorithm: LIMITER lib=../examples/lib/05-limiter.ts#leave -->

```text
LIMITER(limit)
1   active = empty list, waiting = empty queue
2   ENTER(task):
3       if active has fewer than limit tasks, add task to active
4       else add task to the end of waiting
5   LEAVE(task):                        // finished, or gives up while it waits
6       remove task from active and from waiting
7       while active has fewer than limit tasks and waiting is not empty
8           // invariant: every task in waiting arrived after every task in active
9           move the first task of waiting to active
10  // invariant: waiting is empty, or active has exactly limit tasks
```

**Optimizations:** The place goes directly to the first in the queue. If it only became free, a new task could take it first, and an old one could wait forever. The price is a short moment in which the place is reserved for a task that has not started yet. The lists here make the code easy to read. A real limiter uses a hash map and a queue, so that leaving takes constant time.

Line 6 contains the case that is easy to forget: a client gives up while its request waits. Its entry must disappear without giving a place to anybody.

Implementation: [TypeScript](../examples/lib/05-limiter.ts), [Python](../examples/python/lib/limiter.py) and [Scala](../examples/scala/lib/Limiter.scala). The [model](../examples/tla/05-limiter.tla.ts) tries all orders of three tasks for one place.

---

## 5. Several calls at once

If an endpoint needs data from two services, ask both at the same time:

```python
try:
    async with asyncio.timeout(1), asyncio.TaskGroup() as group:
        stars = group.create_task(rating())
        texts = group.create_task(comments())
except TimeoutError:
    raise HTTPException(504, "A service did not answer in time") from None
return stars.result(), texts.result()
```

- **`TaskGroup`** waits for all tasks. If one fails, it cancels the others and raises an `ExceptionGroup`. Catch it with `except*`.
- **`asyncio.timeout`** gives all of them one time limit. Without a limit, one slow service makes your service slow.

Do not share one database session between such tasks. A connection can do one thing at a time ([Module 06](06-sqlalchemy-sessions-and-migrations.md)).

**A time limit does not stop a thread.** After the `TimeoutError`, the function in the thread continues and keeps the thread busy. With `anyio.move_on_after` around `run_in_threadpool`, the limit does not even help the client: it waits until the thread has finished. Give the library its own time limit, such as `timeout=` of an HTTP client or `statement_timeout` in PostgreSQL.

**A client that goes away does not stop your endpoint.** The function runs to its end, and the result is thrown away. For long work, ask `await request.is_disconnected()` between the steps. Streams are different: their work is cancelled ([Module 09](09-streaming-sse-and-websockets.md)).

---

## 6. Heavy work

A thread helps while it waits. It does not help much with calculation, because in the normal Python build only one thread runs Python code at a time. The loop still gets its turn, but all requests become slower.

Use processes:

```python
async def open_workers() -> AsyncIterator[Executor]:
    with ProcessPoolExecutor(max_workers=2) as workers:
        yield workers


@app.get("/fingerprint")
async def heavy(text: str, workers: Workers) -> str:
    return await asyncio.get_running_loop().run_in_executor(workers, fingerprint, text)
```

| Work | Place |
| --- | --- |
| Waits for a network or a disk | `async def` with an async library, or `def` |
| Calculates for less than about 1 ms | Where it is |
| Calculates longer | A process pool |
| Takes seconds or must not get lost | A job in a queue ([Module 10](10-background-work-and-jobs.md)) |

Some libraries, such as NumPy or `hashlib`, let other threads run while they calculate. For them a thread is enough. Measure before you decide. The arguments for another process are copied, so do not send large objects.

The complete example is [boundaries.py](../examples/python/apps/boundaries.py).

---

## 7. Context variables

A `ContextVar` holds a value for the current request, for example an id for the log. It follows `await` and goes **into** a thread, but a change in a thread does not come back:

| Set in                 | Visible in the endpoint |
| ---------------------- | ----------------------- |
| `async def` dependency | Yes                     |
| `def` dependency       | **No**                  |

So write dependencies that set context variables with `async def`, even if they never wait.

---

## 8. Finding a blocking call

**The signal.** All endpoints become slow at the same time, also simple ones such as `/health`. The processor may have nothing to do.

**In development**, let asyncio report slow steps:

```bash
PYTHONASYNCIODEBUG=1 uvicorn main:app
# Executing <Task ...> took 0.312 seconds
```

The limit is `loop.slow_callback_duration`, 0.1 seconds by default. The debug mode slows the program down, so do not use it in production.

**In production**, measure the delay of the loop: a task sleeps for 100 ms and reports how much later it woke up. A tool such as `py-spy dump --pid …` shows the line where the process is at this moment.

---

## 9. Then vs now

| Before | Now |
| --- | --- |
| `asyncio.gather` | `asyncio.TaskGroup` (Python 3.11): cancels the others after an error |
| `asyncio.wait_for` for each call | `async with asyncio.timeout(…)` (3.11) for a block |
| `loop.run_in_executor(None, f)` | `asyncio.to_thread(f)` (3.9) or `run_in_threadpool` |
| `requests` in an async endpoint | An async client, one for the program ([Module 04](04-dependencies-and-resource-lifetime.md#5-things-for-the-whole-program)) |

Python builds without the global lock ("free-threaded") let threads calculate at the same time. Check that all your compiled packages support this build before you use it.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: One slow partner stops the whole service**

- **Naive assumption / failure mode:** An endpoint with `async def` calls a partner with `requests.get`, which has worked in every test.
- **Mechanism and observable signal:** The call blocks the event loop; when the partner needs 10 seconds, no other request moves, the health check fails too, and the platform restarts a healthy process.
- **Production practice and trade-off:** Use an async client with a time limit, or write the endpoint with `def`; the second choice is quick to do but limits the process to 40 such calls at once.

**Case 2: More threads made it worse**

- **Naive assumption / failure mode:** Under load, requests fail with "no connection available", so the team raises the thread pool from 40 to 200.
- **Mechanism and observable signal:** Dependencies wait for a connection inside a thread, and the requests that have a connection find no free thread; with 200 threads more requests take part in the same blockade, while the database is idle.
- **Production practice and trade-off:** Limit the dependency with `max_concurrency` to the size of the pool, so that requests wait without a thread; the wait is then visible as latency and needs an upper limit of its own.

## Expert and Niche Boundary Cases

- **Reset in another thread — Trigger:** a `def` dependency with `yield` sets a `ContextVar` and resets it with the token. **Observable signal:** `ValueError: … was created in a different Context` after each request. **Blast radius:** all paths with this dependency. **Decision/containment rule:** `async def` for each dependency that touches context variables. Proof: [`../examples/python/test_05_boundaries.py`](../examples/python/test_05_boundaries.py) › `"test_a_sync_generator_cannot_reset_its_context_variable"`.
- **Time limit around a thread — Trigger:** `asyncio.timeout` around a blocking call in a thread. **Observable signal:** clients get 504, and the number of busy threads keeps growing. **Blast radius:** with `asyncio.to_thread`, each later call of it waits for a thread; with `run_in_threadpool`, the place becomes free too early, and the process gets more threads than the limit allows. **Decision/containment rule:** a time limit inside the library itself. Proof: [`../examples/python/test_05_boundaries.py`](../examples/python/test_05_boundaries.py) › `"test_a_time_limit_does_not_stop_a_thread"`.
- **Work for nobody — Trigger:** clients give up after 5 seconds and try again, and the endpoint needs 10. **Observable signal:** load grows although the number of users stays the same. **Blast radius:** the service and its database. **Decision/containment rule:** your time limit must be shorter than that of the client. Proof: [`../examples/python/test_05_boundaries.py`](../examples/python/test_05_boundaries.py) › `"test_the_endpoint_continues_after_the_client_is_gone"`.

## Continuity

- **Previous module:** [Module 04: Dependencies and Resource Lifetime](04-dependencies-and-resource-lifetime.md)
- **Next module:** [Module 06: SQLAlchemy Sessions and Migrations](06-sqlalchemy-sessions-and-migrations.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 5 of the ordered route.
- **Cross-track ownership:** optional reading: [python · Module 10](../../../languages/python/modules/10-asyncio-internals-and-structured-concurrency.md) explains the event loop from the inside.

---

## Interview Drill

<details><summary>1. What is the difference between `def` and `async def` for an endpoint?</summary>

FastAPI runs `async def` in the event loop and `def` in a thread. A blocking call in the first stops all requests, in the second only one thread. See [§ 2](#2-def-or-async-def).
</details>

<details><summary>2. Is `async def` always faster?</summary>

No. It helps if the function waits with `await`. With a blocking library it is much slower under load than `def`. See [§ 2](#2-def-or-async-def).
</details>

<details><summary>3. All endpoints are slow at the same time, but the processor is idle. What do you suspect?</summary>

A blocking call in the event loop, or a thread pool in which every thread waits. `py-spy` shows the lines of both, the debug mode of asyncio only the slow step of the loop. See [§ 8](#8-finding-a-blocking-call).
</details>

<details><summary>4. How many `def` endpoints can run at once?</summary>

40 for each process, together with `def` dependencies and other work of the framework in threads. You can change the number, but often a pool of connections is the real limit. See [§ 3](#3-the-thread-pool).
</details>

<details><summary>5. An endpoint resizes images for 300 ms. Where should this run?</summary>

In a process pool, or as a job if the client does not need the result at once. In the event loop it would stop everybody for 300 ms. See [§ 6](#6-heavy-work).
</details>

<details><summary>6. What happens to your endpoint when the client closes the connection?</summary>

It runs to its end. Only streams are cancelled. For long work, check `await request.is_disconnected()`. See [§ 5](#5-several-calls-at-once).
</details>

<details><summary>7. What does `TaskGroup` do better than `gather`?</summary>

If one task fails, it cancels the others and waits until they have ended. With `gather`, they continue in the background. See [§ 5](#5-several-calls-at-once).
</details>

<details><summary>8. A request id for the log is set in a `def` dependency and is missing in the endpoint. Why?</summary>

The dependency runs in a thread with a copy of the context. Its change does not come back. Write it with `async def`. See [§ 7](#7-context-variables).
</details>

# Module 10: Asyncio Internals & Structured Concurrency

Asynchronous programming in Python (`asyncio`) provides high-concurrency, single-threaded cooperative multitasking designed specifically for I/O-bound network applications. Rather than spawning thousands of heavy operating system threads—each requiring megabytes of reserved stack space and kernel context switching—`asyncio` multiplexes tens of thousands of concurrent network connections on a single OS thread using an asynchronous event loop powered by kernel I/O readiness notifications (`epoll` on Linux, `kqueue` on macOS/BSD).

In modern Python engineering, unstructured async primitives (`asyncio.gather()`, unanchored `create_task()` calls) have been replaced by **Structured Concurrency** (`asyncio.TaskGroup`), strict cancellation contracts (`asyncio.CancelledError`), contextual timeouts (`asyncio.timeout`), and context variable propagation (`contextvars`).

---

## 1. The Asyncio Architecture: Coroutines, Tasks & Event Loop

At the hardware and OS boundary, `asyncio` is an implementation of the **Reactor Pattern**.

```mermaid
flowchart TD
    subgraph Reactor["Asyncio Event Loop (epoll / kqueue)"]
        ReadyQueue["Ready Queue (FIFO: Tasks ready to execute)"]
        IOSelector["I/O Selector (Sockets waiting for Read / Write events)"]
        TimerHeap["Timer Heap (Min-Heap: Tasks sleeping until deadline)"]
    end

    AppTask["Running Coroutine / Task"] -->|"await socket.read() / await sleep(1)"| Register["Register FD with I/O Selector or Timer Heap"]
    Register --> YieldToLoop["Yield control back to Event Loop"]
    YieldToLoop --> Select["Loop polls OS Selector & Timer Heap"]
    Select -->|"Event Ready / Timeout Expired"| Dispatch["Move Task to Ready Queue"]
    Dispatch --> Exec["Pop & Resume Task on Event Loop Thread"]
```

### 1.1 Coroutines vs Futures vs Tasks

- **Coroutine (`async def`)**: A function compiled with the `CO_COROUTINE` flag. Calling it does not execute its body; it returns a `coroutine` object implementing `__await__`. A coroutine does nothing until explicitly awaited or scheduled as a task.
- **Future (`asyncio.Future`)**: A low-level container representing an eventual result that is not yet available. It tracks callbacks and state: `PENDING`, `CANCELLED`, or `FINISHED`.
- **Task (`asyncio.Task`)**: A subclass of `Future` that wraps a coroutine and registers it with the event loop. The task drives the coroutine forward by repeatedly calling its `.send(None)` method whenever the task becomes ready, advancing it from one `await` yield point to the next.

> [!WARNING]
> **The Fire-and-Forget GC Trap**: When invoking `asyncio.create_task(coro())`, you **must** retain a strong reference to the returned task object (e.g. in a set: `background_tasks.add(task)`). If no strong reference is kept, Python's garbage collector can deallocate the task mid-flight while it is waiting for an I/O event, causing silent task termination and unhandled exception drops!

---

## 2. Structured Concurrency: `asyncio.TaskGroup`

Historically, Python developers spawned concurrent tasks using `asyncio.gather()`. However, `gather()` violates the principles of **Structured Concurrency**:

1. If task $A$ fails with an exception, `gather()` immediately raises the exception to the caller, leaving tasks $B$ and $C$ running orphaned in the background without clean cancellation.
2. If the calling scope is cancelled, background tasks could leak beyond the lifetime of the calling function.

### 2.1 The `TaskGroup` Contract (Python 3.11+)

Inspired by Martin Sústrik's and Nathaniel J. Smith's structured concurrency research, `asyncio.TaskGroup` guarantees that **the lifetime of concurrent operations is strictly bounded by the lexical scope of the `with` block**:

```mermaid
sequenceDiagram
    autonumber
    participant Main as Parent Coroutine
    participant TG as asyncio.TaskGroup
    participant T1 as Task 1 (Worker)
    participant T2 as Task 2 (Failing Worker)

    Main->>TG: async with asyncio.TaskGroup() as tg:
    TG->>T1: tg.create_task(worker_1())
    TG->>T2: tg.create_task(worker_2())
    Note over T1,T2: Both tasks execute concurrently on loop
    T2-->>TG: Task 2 raises ValueError!
    Note over TG: TaskGroup catches error and IMMEDIATELY cancels all siblings!
    TG->>T1: task_1.cancel()
    T1-->>TG: Task 1 handles CancelledError & cleans up
    TG-->>Main: Raises ExceptionGroup("unhandled errors in a TaskGroup", [ValueError])
    Note over Main: All tasks GUARANTEED finished or cancelled before exiting block!
```

```python
import asyncio


async def fetch_user(user_id: int) -> dict[str, int]:
    await asyncio.sleep(0.01)
    return {"id": user_id}


async def fetch_profile(user_id: int) -> dict[str, str]:
    await asyncio.sleep(0.01)
    if user_id < 0:
        raise ValueError(f"Invalid user id: {user_id}")
    return {"name": "Alice"}


async def load_dashboard(user_id: int):
    async with asyncio.TaskGroup() as tg:
        t1 = tg.create_task(fetch_user(user_id))
        t2 = tg.create_task(fetch_profile(user_id))
    # Both tasks are guaranteed completed when exiting the block!
    return t1.result(), t2.result()
```

---

## 3. Cancellation Semantics & The `CancelledError` Invariant

Cancellation in `asyncio` is cooperative. Calling `task.cancel()` does not terminate the OS thread or abort bytecode execution abruptly; instead, the event loop injects an `asyncio.CancelledError` exception into the coroutine at the exact point of its currently suspended `await` expression.

### 3.1 The Cardinal Rule of `CancelledError`

Starting in Python 3.8, **`asyncio.CancelledError` inherits from `BaseException`**, not `Exception`!

```python
BaseException
 ├── Exception
 │    ├── ValueError
 │    ├── KeyError
 │    └── ... (Application exceptions)
 ├── KeyboardInterrupt
 └── asyncio.CancelledError
```

**Why was this changed?** Developers frequently write generic exception handlers: `except Exception: logger.error(...)`. If `CancelledError` inherited from `Exception`, generic handlers would swallow the cancellation signal, preventing the task from unwinding, hanging task groups, and ignoring shutdown requests.

> [!CAUTION]
> If you write `except BaseException:`, you **must** re-raise `CancelledError`! Never swallow `CancelledError` without re-raising it:
>
> ```python
> try:
>     await process_stream()
> except asyncio.CancelledError:
>     # Clean up resources
>     await release_locks()
>     raise  # MANDATORY: re-raise cancellation signal!
> ```

### 3.2 Shielding Tasks: `asyncio.shield()`

If a critical cleanup step (such as committing an audit log or closing a transaction) must not be aborted even if the enclosing task is cancelled, wrap the coroutine in `asyncio.shield()`:

```python
await asyncio.shield(critical_audit_log_commit())
```

---

## 4. Modern Timeouts: `asyncio.timeout`

In legacy Python, setting timeouts required `asyncio.wait_for(coro(), timeout=5.0)`. However, `wait_for` suffered from cancellation edge cases: if the timeout expired at the exact moment the inner coroutine was finishing, unhandled race conditions could lose the result or drop exceptions.

Python 3.11+ introduced `asyncio.timeout(delay)` as an asynchronous context manager:

```python
import asyncio


async def fetch_with_deadline():
    try:
        async with asyncio.timeout(2.0):
            result = await fetch_remote_resource()
            return result
    except TimeoutError:
        # Raised cleanly when 2.0s elapses
        return "fallback"
```

---

## 5. Context Propagation: `contextvars`

In synchronous multi-threaded applications, thread-local storage (`threading.local()`) is commonly used to store request-scoped data (such as correlation IDs, authentication tokens, and tenant IDs). However, **`threading.local` is completely broken in `asyncio`!** Because thousands of concurrent coroutines execute on the _same_ OS thread, modifying a thread-local variable overwrites the state for all other concurrent coroutines on that thread.

### 5.1 Using `ContextVar`

Python 3.7+ introduced **PEP 567** `contextvars`. A `ContextVar` provides coroutine-local storage:

- Every `asyncio.Task` inherits a copy of the current context when spawned via `create_task()` or `TaskGroup`.
- Mutations inside a task modify only that task's local context without leaking to concurrent tasks.

```python
from contextvars import ContextVar
import asyncio

# Request-scoped correlation ID
request_id_ctx: ContextVar[str] = ContextVar("request_id", default="unassigned")


async def worker(task_name: str, req_id: str):
    # Set context variable for this specific task
    request_id_ctx.set(req_id)
    await asyncio.sleep(0.01)
    # The variable value is strictly isolated to this coroutine context!
    assert request_id_ctx.get() == req_id


async def main():
    async with asyncio.TaskGroup() as tg:
        tg.create_task(worker("t1", "REQ-1001"))
        tg.create_task(worker("t2", "REQ-1002"))


asyncio.run(main())
```

---

## 6. Running Blocking Code: `asyncio.to_thread()`

The fatal failure mode of async applications is calling a synchronous, blocking function (such as `time.sleep()`, synchronous database drivers, or heavy CPU cryptography) directly inside an `async def` function. Because the event loop runs on a single thread, **a blocking call freezes the event loop completely**, halting all other concurrent tasks, heartbeat timers, and network I/O.

To safely execute blocking functions without stalling the event loop, use `asyncio.to_thread()`:

```python
import asyncio
import time


def sync_heavy_computation(data: str) -> str:
    # Synchronous blocking call
    time.sleep(0.5)
    return data.upper()


async def async_handler():
    # Runs sync_heavy_computation in a separate worker thread from CPython's ThreadPoolExecutor,
    # freeing the event loop to continue serving other coroutines!
    result = await asyncio.to_thread(sync_heavy_computation, "payload")
    return result
```

---

## 7. Streaming Backpressure: `asyncio.Queue` & `Queue.shutdown()`

In producer-consumer streaming pipelines, fast producers can easily overwhelm slow consumers, consuming gigabytes of memory buffering unconsumed messages.

- An `asyncio.Queue(maxsize=N)` enforces backpressure: when the queue contains $N$ items, `await queue.put(item)` suspends the producer coroutine until a consumer processes an item via `await queue.get()`.
- In Python 3.13+, `asyncio.Queue.shutdown()` was introduced: producers call `queue.shutdown()` to signal that no more items will be sent. Subsequent `put()` calls raise `asyncio.QueueShutDown`, and waiting consumers exit cleanly once all buffered items are consumed.

<!-- algorithm: QUEUE_SHUTDOWN lib=../examples/lib/queue_state.py#BoundedQueue -->

```text
QUEUE_SHUTDOWN(queue, action)
1  if action = PUT(item)
2      // invariant: a shut-down or full bounded queue rejects puts without changing its buffered items
3      if queue.shut_down or (queue.maxsize > 0 and size(queue) ≥ queue.maxsize)
4          raise QueueShutDown if queue.shut_down else QueueFull
5      append item to queue.items
6  else if action = GET
7      // invariant: buffered items drain FIFO before a shut-down queue reports QueueShutDown
8      if queue.items is non-empty
9          return remove-first(queue.items)
10     if queue.shut_down
11         raise QueueShutDown
12     raise QueueEmpty
13 else if action = SHUTDOWN(immediate)
14     queue.shut_down ← true
15     if immediate
16         clear queue.items
17 return
```

**Complexity:** $O(1)$ amortized per put, get, and shutdown with a deque-backed buffer; immediate shutdown is $O(B)$ when clearing $B$ buffered items.

**Optimizations:** A bounded queue is an $O(1)$ backpressure valve because `put` awaits capacity instead of buffering without limit; non-immediate shutdown drains already accepted work while immediate shutdown abandons it; the trade-off is that graceful drain requires producers to stop before consumers finish, while immediate shutdown trades in-flight work for fast cancellation. The pure state model lives in [examples/lib/queue_state.py](../examples/lib/queue_state.py).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `asyncio.shield` keeps work running after the caller is cancelled**

- **Naive assumption / failure mode:** Wrapping a coroutine in `asyncio.shield()` is assumed to make the operation finish before the cancelled parent unwinds.
- **Mechanism and observable signal:** The outer await raises `CancelledError` while the shielded inner task continues running independently; if the parent does not retain or await the shielded task later, its result is dropped and its exception may never be retrieved; the observable signal is work continuing after cancellation, delayed writes, or an "exception was never retrieved" warning.
- **Production practice and trade-off:** Shield only bounded, idempotent cleanup or commit operations, retain the inner task reference, and await or monitor it at shutdown; the trade-off is explicit task tracking in exchange for not orphaning background work.

**Case 2: Shutting down a queue while producers are still submitting**

- **Naive assumption / failure mode:** Calling `queue.shutdown()` is treated as a harmless signal that consumers can stop, even while producer coroutines are still awaiting `put()`.
- **Mechanism and observable signal:** After shutdown, `put()` raises `asyncio.QueueShutDown`; producers not coordinating with shutdown fail with an exception or drop work, while graceful shutdown with buffered items requires consumers to drain before `get()` starts raising; the observable signal is producer tracebacks at rollout or tasks accepted by clients but never processed.
- **Production practice and trade-off:** Stop or await producers first, then call `shutdown(immediate=False)` and let workers drain with `queue.join()`, or use `immediate=True` only when discarding buffered work is explicitly acceptable; the trade-off is a more explicit lifecycle protocol in exchange for deterministic draining.

**Case 3: Context set after task creation is invisible to the child**

- **Naive assumption / failure mode:** Code creates a background task and then sets a `ContextVar` expecting the already-running task to observe the new request ID or tenant.
- **Mechanism and observable signal:** Each task captures a copy of the context at creation time, so later mutations in the parent are isolated from the child; the observable signal is worker logs or downstream calls carrying the old or default context value for one request while new tasks carry the new value.
- **Production practice and trade-off:** Set context values before spawning child tasks or pass the context explicitly in the task payload; the trade-off is slightly more explicit data flow in exchange for trace and tenant isolation that matches task lifetime.

## Expert and Niche Boundary Cases

- **Swallowed `CancelledError` leaves the task uncancelled — Trigger:** A task catches `asyncio.CancelledError` and returns normally without re-raising or adjusting the cancellation count. **Observable signal:** The task reports `cancelled() is False`, returns a value to its awaiter, and still records a nonzero `cancelling()` count, so callers believe work succeeded while cancellation was requested. **Blast radius:** `TaskGroup` shutdown, timeouts, and server drain logic relying on cancellation to stop work. **Decision/containment rule:** Re-raise `CancelledError` after cleanup unless the task intentionally absorbs cancellation as part of a documented protocol. Proof: non-executable — the pytest suite tests `TaskGroup` sibling cancellation and the `CancelledError` hierarchy, but has no test where a task swallows `CancelledError` and returns normally; see [§3](#3-cancellation-semantics--the-cancellederror-invariant).
- **`asyncio.to_thread` cannot cancel the underlying thread — Trigger:** A coroutine awaiting `asyncio.to_thread(blocking_call)` is cancelled while the worker thread is still running the synchronous function. **Observable signal:** The awaiting task receives `CancelledError`, but the worker thread continues mutating shared state or holding a resource until the blocking call returns. **Blast radius:** Cancellation-sensitive cleanups that assume the worker stopped when the coroutine unwound. **Decision/containment rule:** Make delegated functions cooperatively cancellable with timeouts or run genuinely interruptible work in a separate process, and treat `to_thread` cancellation as abandoning the result only. Proof: non-executable — the pytest suite tests successful `asyncio.to_thread` delegation only (`test_asyncio_to_thread_delegation`) and has no cancellation test showing the worker thread keeps running; see [§6](#6-running-blocking-code-asyncioto_thread).
- **`maxsize=0` silently disables backpressure — Trigger:** Queue configuration passes `maxsize=0` from an environment variable or default, assuming any positive-looking configuration caps buffering. **Observable signal:** `asyncio.Queue(maxsize=0)` is unbounded, so `put()` never suspends producers and buffered items grow with incoming rate; the observable signal is unbounded memory growth instead of producer throttling. **Blast radius:** Streaming and worker pipelines configured without validation. **Decision/containment rule:** Validate that configured capacity is at least one, or model unbounded mode explicitly rather than as an accidental zero; the trade-off is rejecting ambiguous configuration values at startup. Proof: non-executable — the pytest suite uses `maxsize=2` queues (`test_asyncio_queue_backpressure_and_shutdown`, `test_bounded_queue_model_backpressure_and_shutdown_semantics`) and has no `maxsize=0` unbounded-buffer test; see [§7](#7-streaming-backpressure-asyncioqueue--queueshutdown).

## Continuity

- **Previous module:** [Module 09: Concurrency: GIL, Threads, Processes & Subinterpreters](09-concurrency-gil-threads-and-subinterpreters.md) compared OS-thread and process concurrency; this module covers cooperative event-loop concurrency and its cancellation contracts.
- **Next module:** [Module 11: Testing with Pytest & Hypothesis](11-testing-pytest-and-hypothesis.md) shows how to verify these async lifecycle invariants with deterministic tests and properties.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — this is stop 10 of 15 on the ordered route, covering the asyncio reactor, `TaskGroup`, cancellation, timeouts, `contextvars`, `to_thread`, and bounded queues.
- **Cross-track ownership:** [languages/javascript · Module 06 §4: The HTML event loop processing model](../../../languages/javascript/modules/06-agents-realms-job-queue.md#4-the-html-event-loop-processing-model) owns generic event-loop task and microtask scheduling theory; this track adds asyncio's reactor implementation, structured concurrency, cancellation counters, `contextvars`, and queue backpressure.

---

## Interview Drill

<details><summary>1. What happens if you call a blocking synchronous function (like `time.sleep(5)`) inside an `async def` coroutine?</summary>

Calling a blocking synchronous function inside a coroutine freezes the entire CPython event loop for that duration (5 seconds). Because the event loop executes cooperatively on a single thread, it cannot poll I/O selectors, dispatch ready tasks, evaluate timeouts, or respond to network packets while the synchronous function holds the CPU thread. All concurrent network connections stall, timers fire late, and health check heartbeats fail. Blocking operations must always be delegated to background threads using `asyncio.to_thread()` or `loop.run_in_executor()`.
</details>

<details><summary>2. Why does `asyncio.CancelledError` inherit from `BaseException` rather than `Exception`?</summary>

Prior to Python 3.8, `CancelledError` inherited from `Exception`. In production code, developers frequently write generic exception handlers: `except Exception as e: logger.error(e)`. This caused generic handlers to inadvertently catch and swallow `CancelledError`, preventing the coroutine from unwinding and terminating. By making `CancelledError` inherit directly from `BaseException` (like `KeyboardInterrupt` and `SystemExit`), standard `except Exception` blocks ignore it, allowing the cancellation signal to propagate cleanly through task hierarchies and ensure proper shutdown.
</details>

<details><summary>3. Why is `threading.local` dangerous in async code, and what replaces it?</summary>

`threading.local` associates data with the physical OS thread. In `asyncio`, thousands of independent, concurrent coroutines run interleaved on the _same_ physical OS thread. If one coroutine sets a thread-local variable, that value becomes immediately visible to—and will overwrite the state of—all other coroutines executing on that thread, causing severe race conditions and data leaks across tenant requests. It is replaced by `contextvars.ContextVar`, which associates data with the logical coroutine context. Each `asyncio.Task` maintains its own isolated context dictionary that automatically copies on task creation and isolates mutations.
</details>

<details><summary>4. What are the key architectural advantages of `asyncio.TaskGroup` over `asyncio.gather()`?</summary>

1. **Guaranteed Scoping**: When an `async with asyncio.TaskGroup()` block exits, all tasks created within the group are guaranteed to have completed, failed, or been cancelled. Tasks can never leak beyond the scope.
2. **Immediate Sibling Cancellation**: If any task inside a `TaskGroup` raises an unhandled exception, the task group automatically and immediately cancels all other still-running tasks in the group, preventing wasted CPU and unanchored orphan execution.
3. **Comprehensive Error Reporting**: If multiple concurrent tasks fail, `TaskGroup` bundles all exceptions into an `ExceptionGroup` (PEP 654), ensuring zero exceptions are silently dropped or masked.

</details>

<details><summary>5. How does `asyncio.Queue(maxsize=N)` implement backpressure?</summary>

When an `asyncio.Queue` is initialized with a positive `maxsize`, it limits the number of items that can be buffered simultaneously. When the queue reaches `maxsize`, any subsequent call to `await queue.put(item)` suspends the producer coroutine: the task is removed from the event loop's ready queue and placed on an internal wait list. The producer remains suspended until a consumer coroutine calls `await queue.get()` and removes an item, which wakes up the producer. This forces the producer's production rate to match the consumer's consumption rate, preventing unbounded memory growth.
</details>

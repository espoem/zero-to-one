# Module 09: Concurrency: GIL, Threads, Processes & Subinterpreters

Concurrency in Python has historically been defined—and constrained—by the **Global Interpreter Lock (GIL)**. For over three decades, the GIL ensured that CPython could execute only one thread of Python bytecode at any given millisecond, making multi-threaded CPU-bound speedups impossible without dropping down to native C extensions or spawning multiple operating system processes.

However, modern Python is in the midst of a historic concurrency transformation: **Free-Threaded CPython (PEP 703 / PEP 779)** officially allows Python to run without the GIL, while **Subinterpreters (PEP 734)** provide isolated, multi-core interpreter execution within a single OS process.

Choosing the right concurrency model requires an architectural understanding of the GIL's mechanics, the trade-offs of the free-threaded build, process start methods (`fork` vs `spawn` vs `forkserver`), and the operational boundaries between threads, processes, and subinterpreters.

---

## 1. The Global Interpreter Lock (GIL)

The Global Interpreter Lock is a mutual exclusion lock implemented in C that prevents multiple native OS threads from executing Python bytecode simultaneously within a single CPython process.

```mermaid
flowchart TD
    subgraph Threads["OS Native Threads (threading module)"]
        T1["Thread 1 (CPU-Bound Task)"]
        T2["Thread 2 (CPU-Bound Task)"]
    end

    subgraph GILState["CPython Runtime Mutex (GIL)"]
        Mutex["GIL Mutex\n(Acquired by Thread 1)"]
    end

    T1 -->|"Holds GIL (Executes Bytecode)"| Mutex
    T2 -.->|"Blocked / Waiting for GIL"| Mutex
    Mutex --> Core["Single Physical CPU Core Active\n(Other CPU Cores Idle!)"]
```

### 1.1 Why Does the GIL Exist?

The GIL was introduced in CPython's earliest days for three fundamental reasons:

1. **Memory Safety & Reference Counting**: CPython's primary memory management engine is reference counting. Every object modification or read increments or decrements `ob_refcnt`. Without a lock, concurrent threads would suffer data races on reference counts, causing memory corruption and double-free crashes.
2. **C Extension Simplicity**: The GIL made writing C extensions (such as database drivers and NumPy) simple: C authors could assume that calls into Python objects were thread-safe without managing fine-grained mutexes.
3. **Single-Threaded Performance**: Fine-grained locking on every object introduces massive lock acquisition overhead. A single global lock allowed CPython to achieve world-class single-threaded execution speed.

### 1.2 The Switch Interval & When the GIL is Released

The GIL does **not** permanently lock out other threads. CPython automatically releases and reacquires the GIL under two conditions:

1. **Blocking I/O Operations**: Whenever a thread executes system calls (reading/writing files, waiting for network sockets, executing `time.sleep()`), CPython explicitly drops the GIL (`Py_BEGIN_ALLOW_THREADS`). Other Python threads can execute while the first thread waits for the kernel.
2. **The Switch Interval**: For CPU-bound tasks, CPython forces the running thread to drop the GIL after a configurable time interval (`sys.getswitchinterval()`, default $5\text{ms}$ or $0.005\text{s}$), giving waiting threads an opportunity to acquire the lock.

> [!IMPORTANT]
> Because the GIL is released during blocking I/O, **multi-threading (`threading.Thread`) is highly effective for I/O-bound concurrency** (such as making concurrent HTTP requests or querying databases). It is ineffective _only_ for CPU-bound computations.

---

## 2. Free-Threaded CPython (PEP 703 / PEP 779)

In Python 3.13 and 3.14+, **PEP 703** and **PEP 779** introduced the experimental and officially supported **Free-Threaded CPython build** (compiled with `--disable-gil`). In this build, the Global Interpreter Lock is removed entirely, enabling true multi-core CPU parallelism across standard Python threads.

```python
import sys

# Check whether the current runtime is running with the GIL enabled
if hasattr(sys, "_is_gil_enabled"):
    print(f"GIL Enabled: {sys._is_gil_enabled()}")
else:
    print("Standard GIL build")
```

### 2.1 How Free-Threading Works Internally

Removing the GIL required CPython engineers to replace global locking with three architectural innovations:

1. **Biased Reference Counting (BRC)**: Objects track the thread that allocated them (the "owning thread"). The owning thread increments and decrements reference counts without atomic instructions. Other threads modify a separate atomic counter, minimizing multi-core synchronization overhead.
2. **Per-Object Locking & Critical Sections**: Instead of a global lock, mutable containers (such as `list` and `dict`) use fine-grained internal locks to protect internal C pointers during mutations.
3. **Thread-Safe Allocator (`mimalloc`)**: Small object allocations use Microsoft's `mimalloc`, providing thread-local allocation pools that eliminate lock contention on heap management.

### 2.2 The GIL Re-Enabling Trap

In free-threaded Python, if you import an older C extension that was compiled against the legacy ABI (`abi3`) and has not been explicitly compiled with support for free-threading (`Py_MOD_PER_INTERPRETER_GIL_SUPPORTED` / `abi3t`), **CPython automatically re-enables the GIL at runtime!** A runtime warning is emitted, and the process reverts back to single-threaded bytecode execution.

### 2.3 The False Sense of Security: Data Races in Pure Python

Many developers incorrectly believed that the GIL prevented race conditions in Python application code. **It never did!** The GIL guarantees only that internal CPython C data structures are safe from memory corruption; it does **not** make multi-step Python operations atomic.

```python
# ANTI-PATTERN: Data race even under the GIL!
count = 0


def increment():
    global count
    for _ in range(100_000):
        # count += 1 translates to:
        # 1. LOAD_GLOBAL count
        # 2. LOAD_CONST 1
        # 3. BINARY_OP +
        # 4. STORE_GLOBAL count
        # Threads can be preempted between step 1 and step 4!
        count += 1
```

Running this function across 2 threads produces a final count far below 200,000 due to lost updates. In free-threaded Python, this race condition manifests even more aggressively. **Explicit locks (`threading.Lock`) remain mandatory for application-level state synchronization.**

---

## 3. Multiprocessing & OS Process Start Methods

To bypass the GIL and achieve true multi-core parallel processing on standard CPython builds, Python provides the `multiprocessing` package. Each worker is an independent operating system process with its own dedicated CPython interpreter and private memory space.

### 3.1 Start Methods: `fork` vs `spawn` vs `forkserver`

| Start Method | Supported Platforms | Mechanics & Performance | Critical Gotchas |
| --- | --- | --- | --- |
| **`spawn`** | Windows (default), macOS (default), Linux | Starts a fresh Python process from scratch. Re-imports the entry-point module. Slowest start ($50\text{--}200\text{ms}$). | Code executing in main module must be guarded by `if __name__ == '__main__':`. |
| **`fork`** | Linux (legacy default) | Uses the POSIX `fork()` syscall. Clones the parent process instantly via Copy-on-Write (COW). Fastest startup. | **Deadly in multi-threaded programs**: Clones only the calling thread, leaving mutexes held by other threads permanently locked in the child process! |
| **`forkserver`** | Linux (modern default in 3.14/3.15+), macOS | Starts a clean single-threaded server process at startup; workers are forked from the server process on demand. | Safe from multi-threaded deadlock; fast startup; does not inherit parent's thread state. |

```python
import multiprocessing as mp

# Configure safe start method explicitly
if __name__ == "__main__":
    mp.set_start_method("forkserver")
```

---

## 4. Subinterpreters & `concurrent.interpreters` (PEP 734)

A major limitation of `multiprocessing` is that processes have completely separate memory spaces: sharing data between processes requires serializing objects through IPC pipes (`pickle`), which introduces heavy CPU serialization overhead.

**PEP 734** (Python 3.14+) introduces **Subinterpreters** with **Per-Interpreter GILs** into the standard library via `concurrent.interpreters` and `InterpreterPoolExecutor`:

- Multiple independent CPython interpreters run within the **same** operating system process.
- Each subinterpreter has its own private GIL, allowing multiple subinterpreters to execute Python bytecode concurrently on separate CPU cores!
- Subinterpreters communicate via high-speed shared memory channels (`interpreters.create_channel()`), avoiding IPC sockets and reducing inter-worker communication latency.

```python
# Modern PEP 734 Subinterpreters (Conceptual & Staged Architecture):
from concurrent.interpreters import InterpreterPoolExecutor


def cpu_heavy_work(data_chunk: bytes) -> int:
    return sum(data_chunk)


with InterpreterPoolExecutor(max_workers=4) as executor:
    futures = [executor.submit(cpu_heavy_work, b"...") for _ in range(4)]
    results = [f.result() for f in futures]
```

---

## 5. Choosing the Right Concurrency Model

```mermaid
flowchart TD
    Start{"What is the primary nature of the task?"} -->|"I/O-Bound\n(Network calls, DB queries, Web APIs)"| Q_IO{"High Concurrency\n(> 1,000 connections?)"}
    Q_IO -->|"Yes (Massive Scale)"| AsyncIO["asyncio / TaskGroup\n(Single-threaded event loop, minimal RAM)"]
    Q_IO -->|"No (< 100 threads)"| Threading["concurrent.futures.ThreadPoolExecutor\n(Simpler synchronous code, GIL released on I/O)"]

    Start -->|"CPU-Bound\n(Data analysis, ML inference, image rendering)"| Q_CPU{"Is Free-Threaded Python (3.13+ non-GIL)\navailable and C extensions supported?"}
    Q_CPU -->|"Yes"| FreeThreads["ThreadPoolExecutor on Free-Threaded Python\n(Shared memory, zero serialization overhead)"]
    Q_CPU -->|"No"| Q_Shared{"Need shared in-process memory\nor isolated processes?"}
    Q_Shared -->|"Subinterpreters (PEP 734)"| SubInterpreters["InterpreterPoolExecutor\n(Multi-core, per-interpreter GIL)"]
    Q_Shared -->|"Isolated Processes"| ProcessPool["concurrent.futures.ProcessPoolExecutor\n(Robust, isolated, multi-core, uses spawn/forkserver)"]
```

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `spawn` workers re-import the entry module and repeat side effects**

- **Naive assumption / failure mode:** Moving to the `spawn` start method is expected to isolate only worker computation, while top-level module code is assumed to run once in the parent.
- **Mechanism and observable signal:** Each spawned child starts a fresh interpreter and imports the main module under `__mp_main__`; unguarded top-level setup such as migrations, metric registration, or file creation runs once per worker, producing duplicate records or races; the observable signal is duplicated log lines or initialization counts multiplied by worker count.
- **Production practice and trade-off:** Guard the process entry point with `if __name__ == "__main__":` and move setup into explicit worker initializer functions; the trade-off is a small amount of initialization plumbing in exchange for predictable startup side effects across platforms.

**Case 2: Importing a non-free-threaded extension silently re-enables the GIL**

- **Naive assumption / failure mode:** A service runs on a free-threaded build and assumes CPU-bound Python threads will scale because the interpreter binary was built without the GIL.
- **Mechanism and observable signal:** Importing a C extension that does not declare free-threading support causes CPython to re-enable the GIL at runtime with a warning, so from that import onward threads serialize on bytecode execution even though the build flag is enabled; the observable signal is a runtime warning plus `sys._is_gil_enabled()` flipping to `True` and missing multi-core scaling.
- **Production practice and trade-off:** Verify every extension wheel's free-threading support, assert GIL state after all imports in a startup check, and keep a GIL-enabled fallback deployment until the dependency set is complete; the trade-off is a larger compatibility matrix in exchange for real parallelism.

## Expert and Niche Boundary Cases

- **Switch interval is a hint, not a preemption guarantee — Trigger:** A thread enters a long-running C call that does not release the GIL, or a high-priority thread competes with CPU-bound Python loops while `sys.setswitchinterval` is tuned. **Observable signal:** Other Python threads wait far longer than the configured interval before acquiring the GIL because the interval only controls when the eval loop offers to drop it. **Blast radius:** Latency-sensitive request threads starve behind extension code or tight bytecode loops. **Decision/containment rule:** Release the GIL in native extensions, move blocking or CPU-heavy work to native code, processes, or subinterpreters, and treat the switch interval as a tuning knob rather than a scheduler guarantee. Proof: non-executable — the pytest suite has no test showing a long-running C call or busy loop ignores `sys.setswitchinterval`; `test_gil_switch_interval_inspection` covers get/set only; see [§1.2](#12-the-switch-interval--when-the-gil-is-released).
- **Non-daemon threads keep the process alive after main returns — Trigger:** A service creates worker threads without joining them or marking them as daemon threads, then receives a shutdown signal. **Observable signal:** The main function returns but the interpreter waits for non-daemon threads to exit, so the container exceeds its grace period and receives `SIGKILL`; the observable signal is truncated logs and dropped in-flight work. **Blast radius:** Graceful shutdown and rolling deployments for multi-threaded services. **Decision/containment rule:** Track every thread explicitly, signal a shutdown event, and join threads within the grace budget; use daemon threads only for disposable work that can be abandoned. Proof: non-executable — the pytest suite has no test observing a non-daemon worker thread keep the interpreter alive after main returns; see [§1](#1-the-global-interpreter-lock-gil).
- **Executor workers and arguments must be picklable — Trigger:** `ProcessPoolExecutor.submit` receives a lambda, nested function, or unpicklable object argument. **Observable signal:** The future fails with `PicklingError` or `AttributeError` while the parent process continues running; the observable signal is a worker pool that appears alive but never completes tasks. **Blast radius:** Process pools wrapping request handlers or closure-built callbacks. **Decision/containment rule:** Submit module-level functions and explicitly serializable payloads, and validate worker payloads in preflight before accepting production traffic. Proof: non-executable — the pytest suite runs a picklable top-level worker through `ProcessPoolExecutor` (`test_process_pool_executor_parallel_computation`) but has no unpicklable lambda/nested-function failure test; see [§3](#3-multiprocessing--os-process-start-methods).

## Continuity

- **Previous module:** [Module 08: CPython Internals, Bytecode & Garbage Collection](08-cpython-internals-and-bytecode.md) explained reference counts and memory safety under the interpreter; this module covers what happens when multiple threads share that runtime.
- **Next module:** [Module 10: Asyncio Internals & Structured Concurrency](10-asyncio-internals-and-structured-concurrency.md) focuses on cooperative single-threaded concurrency and its cancellation and context-propagation contracts.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — this is stop 09 of 15 on the ordered route, covering the GIL, free-threaded CPython, process start methods, and PEP 734 subinterpreters.
- **Cross-track ownership:** [algorithms/dsa · Module 14 §2: Concurrency Primitives and Lock-Free Data Structures](../../../algorithms/dsa/modules/14-parallel-algorithms-concurrency-and-interview-execution.md#2-concurrency-primitives-and-lock-free-data-structures) owns language-neutral locks, data-race theory, and lock-free structures; this track adds the GIL, biased reference counting, free-threaded builds, process start methods, and subinterpreters.

---

## Interview Drill

<details><summary>1. Why does multi-threading in standard CPython fail to speed up CPU-bound programs?</summary>

Because of the Global Interpreter Lock (GIL). In standard CPython, only one native OS thread can hold the GIL and execute Python bytecode instructions at any given instant. When running a CPU-bound workload across multiple threads, the operating system distributes the threads across multiple CPU cores. However, only the single thread currently holding the GIL can execute; all other threads block waiting for the mutex. Furthermore, the threads continuously compete to acquire and release the lock at every switch interval ($5\text{ms}$), introducing thread-context-switching overhead that causes multi-threaded CPU-bound programs to run _slower_ than a single-threaded equivalent.
</details>

<details><summary>2. Why does `multiprocessing` with the `fork` start method cause deadlocks in multi-threaded programs?</summary>

The POSIX `fork()` system call duplicates the calling process's memory space via copy-on-write, but it duplicates **only the single thread that invoked `fork()`**; all other threads in the parent process disappear in the child. If any of those other threads held a lock (such as a database connection pool lock, a logging lock, or an internal memory allocator mutex) at the exact instant `fork()` was called, that lock remains marked as "acquired" in the child's memory. However, the thread that held the lock does not exist in the child and will never release it. The moment any code in the child process attempts to acquire that lock, the child process deadlocks permanently.
</details>

<details><summary>3. What is the difference between Biased Reference Counting and traditional reference counting in free-threaded Python?</summary>

Traditional reference counting modifies `ob_refcnt` using atomic CPU instructions (such as `LOCK XADD` on x86-64), which forces multi-core CPU caches to synchronize on every single reference increment or decrement, severely degrading multi-threaded scalability. Biased Reference Counting (BRC, PEP 703) assigns an "owner thread" to each object (the thread that allocated it). When the owner thread increments or decrements the reference count, it uses fast, non-atomic instructions without synchronization. When non-owning threads access the object, they update a secondary atomic reference counter. When the owner thread prepares to deallocate the object, it merges both counters. This eliminates 80–90% of atomic synchronization overhead on thread-local objects.
</details>

<details><summary>4. Why does an operation like `counter += 1` require explicit locking even under the GIL?</summary>

Because `counter += 1` is not an atomic operation at the bytecode level. It decomposes into four discrete instructions: `LOAD_GLOBAL`, `LOAD_CONST`, `BINARY_OP`, and `STORE_GLOBAL`. If Thread 1 executes `LOAD_GLOBAL` (reading value 10) and is preempted by the CPython switch interval before executing `STORE_GLOBAL`, Thread 2 can run, read value 10, increment it, and store 11. When Thread 1 resumes, it adds 1 to its previously loaded value (10) and writes 11 back, silently overwriting Thread 2's update. The GIL guarantees only that individual CPython bytecode instructions do not corrupt memory; it does not protect multi-instruction application transactions.
</details>

<details><summary>5. How do Subinterpreters (PEP 734) differ from standard Multiprocessing?</summary>

- **Multiprocessing**: Spawns independent operating system processes. Each process has its own separate virtual memory address space. Sharing data requires serializing objects into byte streams (`pickle`) and passing them through IPC pipes or Unix domain sockets, which incurs significant CPU serialization overhead.
- **Subinterpreters**: Run multiple isolated CPython interpreters within the **same** operating system process and address space. Each subinterpreter possesses its own isolated GIL and namespace, enabling concurrent multi-core execution without process boundaries. They communicate through in-memory communication channels and shared memory buffers, avoiding OS process IPC overhead.

</details>

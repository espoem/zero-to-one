# Module 14 — Parallel Algorithms, Concurrency Foundations, and Interview Execution

This concluding module bridges theoretical algorithm design with multicore execution and high-stakes technical interview execution. We formally analyze parallel computation using the **Work-Span Model** and **Brent's Theorem**, examine blocking and lock-free concurrency primitives (mutexes, counting semaphores, lost-update races, Coffman deadlock conditions, CAS, Treiber Stack, ABA avoidance), establish the **UMPIRE** problem-solving framework, and provide the complete TypeScript $\leftrightarrow$ Python interview translation matrix.

---

## 1. Parallel Computation: The Work-Span Model and Brent's Theorem

In sequential algorithms, time complexity is measured by total step count $T(n)$. In multicore and parallel systems, two distinct metrics govern execution time:

```mermaid
flowchart TD
    subgraph WorkSpanModel["The Work-Span Framework"]
        direction TD
        T1["Work T_1: Total execution time on 1 processor\n(Sum of all instructions across all threads)"]
        TInf["Span T_infinity: Longest chain of sequential dependencies\n(Critical path length on an infinite processor machine)"]
        T1 --> Speedup["Theoretical Parallelism: P = T_1 / T_infinity"]
        TInf --> Speedup
    end
```

### 1. Fundamental Lower Bounds

For any parallel execution on $p$ processors:

- **Work Law**: $T_p \ge \frac{T_1}{p}$ (A machine with $p$ cores cannot complete more work per unit time than $p \times 1$ core).
- **Span Law**: $T_p \ge T_\infty$ (Adding infinite processors cannot beat the sequential critical path).

### 2. Brent's Theorem (Greedy Scheduler Bound)

Brent's Theorem proves that a greedy task scheduler (which never leaves a processor idle if a task is ready) guarantees: $$T_p \le \frac{T_1 - T_\infty}{p} + T_\infty < \frac{T_1}{p} + T_\infty$$

```mermaid
flowchart LR
    direction LR
    Work["Work T_1"] --> Brent["Brent's Scheduler: T_p <= (T_1 / p) + T_infinity"]
    Span["Span T_infinity"] --> Brent
    Brent --> Linear["Near-linear speedup as long as p << T_1 / T_infinity"]
```

### 3. Parallel Merge Sort Analysis

- **Sequential Merge Sort**: Work $T_1(n) = 2 T_1(n/2) + O(n) = O(n \log n)$.
- **Naive Parallel Merge Sort** (Parallel recursive calls, sequential merge): $$T_\infty(n) = T_\infty(n/2) + O(n) = O(n)$$ Parallelism is only $\frac{O(n \log n)}{O(n)} = O(\log n)$ (poor scalability).
- **Fully Parallel Merge Sort** (Parallel recursive calls + $O(\log^2 n)$ parallel merge via binary search partition): $$T_\infty(n) = T_\infty(n/2) + O(\log^2 n) = O(\log^3 n)$$ Work remains $T_1(n) = O(n \log n)$. Parallelism increases to: $$\frac{T_1}{T_\infty} = \frac{O(n \log n)}{O(\log^3 n)} = O\left(\frac{n}{\log^2 n}\right) \quad (\text{Massive scaling on } p \text{ cores!})$$

![Work-Span DAG, Brent's Theorem, and Parallel Merge Sort](../assets/14-work-span-parallel-mergesort-animated.svg)

_Animated Work-Span DAG ($T_1$, $T\_\infty$, and Brent's greedy scheduler bound) paired with Fully Parallel Merge Sort using binary-search pivot partitioning to merge sorted halves concurrently across cores in $O(\log^3 n)$ span._

---

## 2. Concurrency Primitives and Lock-Free Data Structures

### 1. Hardware Primitives: Compare-And-Swap (CAS)

Modern CPUs provide atomic read-modify-write instructions:

```c
bool CAS(atomic<int>* address, int expected, int desired) {
    if (*address == expected) {
        *address = desired;
        return true;
    }
    return false;
}
```

```mermaid
flowchart TD
    Read["1. Read current value V from shared memory"] --> Compute["2. Compute new state V_next locally"]
    Compute --> CAS_Op{"3. CAS(address, V, V_next)"}
    CAS_Op -->|"Success"| Done["Operation Complete!"]
    CAS_Op -->|"Failure (Interfered by another thread)"| Read
```

### 2. Lock-Free Treiber Stack

A lock-free LIFO stack using atomic CAS on the `top` pointer:

<!-- algorithm: TREIBER_STACK lib=../examples/lib/concurrency-and-interview.ts#TreiberStack -->

```text
TREIBER_STACK(S, op, val)
1  if op == PUSH
2      node = NODE(val, NIL)
3      repeat
4          // invariant: S.top heads a valid acyclic LIFO chain; node.next links to the observed snapshot
5          oldTop = S.top
6          node.next = oldTop
7      until CAS(S.top, oldTop, node)
8      return
9  repeat
10     oldTop = S.top
11     if oldTop == NIL  return NIL
12     nextNode = oldTop.next
13 until CAS(S.top, oldTop, nextNode)
14 return oldTop.val
```

**Complexity:** $O(1)$ uncontended step time, $O(k)$ retry steps under $k$-thread contention (lock-free: system-wide progress guaranteed), and $O(n)$ space.

**Optimizations:** Exponential backoff reduces cache-line invalidation storms under heavy CAS contention; pairing pointers with version tags (`(ptr, tag)`) or using hazard pointers/epoch-based reclamation prevents ABA and use-after-free when nodes are freed or recycled, at the cost of double-width CAS or reclamation metadata.

**Implementation:** [`concurrency-and-interview.ts`](../examples/lib/concurrency-and-interview.ts) (`TreiberStack`). Python: [`TreiberStack`](../examples/python/lib/concurrency_and_interview.py); Scala: [`TreiberStack`](../examples/scala/lib/ConcurrencyAndInterview.scala).

```typescript
interface StackNode<T> {
  value: T;
  next: StackNode<T> | null;
}

export class TreiberStack<T> {
  // In real multi-threaded runtimes (e.g. C++/Rust/Java), top is an AtomicReference
  private top: StackNode<T> | null = null;

  push(value: T): void {
    const newNode: StackNode<T> = { value, next: null };
    while (true) {
      const oldTop = this.top;
      newNode.next = oldTop;
      // In JS single-threaded event loop, simulated CAS:
      if (this.top === oldTop) {
        this.top = newNode;
        return;
      }
    }
  }

  pop(): T | null {
    while (true) {
      const oldTop = this.top;
      if (oldTop === null) return null;
      const nextNode = oldTop.next;
      if (this.top === oldTop) {
        this.top = nextNode;
        return oldTop.value;
      }
    }
  }
}
```

### 3. The ABA Problem and Remediation

The **ABA Problem** occurs when a thread reads value $A$ at memory address $M$, is preempted, another thread changes $M$ from $A \to B \to A$, and the first thread executes CAS, mistakenly assuming nothing changed.

- **Remediation**:
  1. **Tagged / Versioned Pointers**: Pair every pointer with an incrementing 64-bit sequence counter: `(pointer, version)`. A double-width CAS (e.g. `CMPXCHG16B` on x86-64) updates both simultaneously.
  2. **Hazard Pointers**: Threads register active pointers in thread-local storage, preventing memory deallocation while read operations are ongoing.

![Lock-Free Treiber Stack CAS, ABA Race, and Tagged Pointer Defense](../assets/14-cas-aba-treiber-stack-animated.svg)

_Three-panel lock-free concurrency trace: Treiber Stack hardware CAS spin loop (left), the ABA corruption race between Thread 1 and Thread 2 (center), and double-width Tagged Version Pointers `(ptr, tag + 1)` via `CMPXCHG16B` rejecting stale versions (right)._

### 4. Mutual Exclusion, Semaphores, and Shared-State Races

Blocking synchronization is the other half of shared-memory concurrency: instead of retrying a CAS until it succeeds, a thread sleeps in a kernel or runtime wait queue until another thread releases a permit. The primitives below are language-neutral and are realised by `std::mutex`/`std::counting_semaphore` in C++, `threading.Lock` plus `threading.Semaphore` (unbounded signalling) or `threading.BoundedSemaphore` (capped pool) in Python, and `sync.Mutex` plus buffered channels in Go.

**Race condition and lost update.** A data race exists when two threads access the same memory location, at least one access is a write, and there is no synchronisation between them. The canonical failure is the non-atomic read-modify-write `counter = counter + 1`, which compiles into three steps:

```text
load  r, [counter]        # T1 and T2 both read 5
add   r, r, 1             # both compute 6
store [counter], r        # both write 6; one increment is lost
```

A valid interleaving `load(T1), load(T2), add(T1), add(T2), store(T1), store(T2)` leaves `counter = 6`, not `7`. Mutual exclusion prevents this only if every access to the shared invariant uses the same lock; locking a getter but not a setter, or using a per-object lock that disagrees with a global invariant, still races.

**Mutex versus semaphore.** A **mutex** is a binary lock with ownership: only the thread that acquired it may release it, so it protects a critical section. A **semaphore** is a non-negative counter with two atomic operations (Dijkstra's `P`/`wait` decrements when positive, otherwise blocks; `V`/`signal` increments and wakes a waiter). A **binary semaphore** has the same 0/1 state as a mutex but has no ownership and is therefore suited to signalling between threads: initialised to 0 with a cap of 1, a signal issued before the matching wait is retained as one permit credit. A **counting semaphore** initialised to $N$ with the same cap $N$ admits at most $N$ concurrent holders of a resource pool (connections, permits, worker slots); implementations differ on what happens when `V` is issued at the cap: Python `BoundedSemaphore` raises `ValueError`, C++ `counting_semaphore::release` has a precondition that the update not exceed `max()` minus the current counter (violating it is undefined behaviour, so the caller must enforce matched release), and Python `threading.Semaphore` silently increments an unbounded counter. Pool gating must therefore use a bounded primitive or enforce matched release by construction.

| Primitive | State | Ownership | Primary use | Failure if misused |
| :-- | :-- | :-- | :-- | :-- |
| **Mutex** | `FREE` / `HELD` (1 permit) | Owner releases only | Protect a critical section / invariant | Recursive re-entry deadlocks a non-recursive mutex |
| **Binary semaphore** | 0 or 1 permits | None | Signal an event between threads | Unmatched/extra signals over-post the bound and break mutual exclusion; no owner detects misuse. A pre-wait signal is retained as a permit credit, not lost (lost wakeups are a condition-variable pitfall). |
| **Counting semaphore** | $N$ permits, $N \ge 0$ | None | Bound a pool of $N$ equivalent resources | Over-posting breaks the bound; missing `V` leaks capacity |
| **Condition variable** | Wait queue + mutex | Caller holds mutex | Wait for a predicate to become true | Spurious wakeups require a `while (!predicate)` loop |

**Invariants and proof obligations.** Let $P_0$ be the initial permits, $M \ge P_0$ the maximum permits, and $W(t)$ and $S(t)$ the number of completed `wait` and `signal` operations up to time $t$. Then $\text{permits}(t) = P_0 - W(t) + S(t)$, and a `wait` blocks while permits is $0$, so $\text{permits}(t) \ge 0$ holds by construction. The upper bound $\text{permits}(t) \le M$ at every quiescent point holds iff $S(t) \le W(t) + (M - P_0)$ for every $t$: for a bounded pool initialised to $N$ with $P_0 = M = N$, this reduces to $S(t) \le W(t)$, every signal must match a completed wait; for a binary signalling semaphore with $P_0 = 0$ and $M = 1$, one signal issued before any wait is retained as a credit ($S - W \le 1$) rather than lost. A second unmatched signal would over-post the bound unless the implementation rejects it; for example, an unbounded `V` on a binary semaphore initialised to 1 admits a second holder ($1 \to 0 \to 1 \to 0$) while the first still holds the critical section. For a mutex, the critical-section occupancy $c(t) \in \{0,1\}$ and an acquire succeeds only from `FREE`; therefore $c(t) \le 1$ under any interleaving. Semaphores therefore provide **safety** only under the matching discipline (bounded release, every holder signals exactly once); they do not automatically provide **fairness**: a barging thread can repeatedly reacquire before a blocked waiter is scheduled unless the runtime provides FIFO handoff.

**Deadlock and Coffman's conditions.** A set of threads is deadlocked when each is waiting for an event that only another blocked thread can cause. Coffman et al. (1971) proved that deadlock requires all four conditions simultaneously: **mutual exclusion**, **hold and wait**, **no preemption**, and **circular wait**. For single-instance resources, build the wait-for graph with an edge $T_i \to T_j$ when $T_i$ waits for a resource held by $T_j$; a directed cycle is necessary and sufficient for deadlock.

<!-- algorithm: HAS_WAIT_CYCLE lib=../examples/lib/concurrency-and-interview.ts#hasWaitCycle -->

```text
HAS_WAIT_CYCLE(edges)
1  adj = adjacency list built from directed wait edges (u -> v)
2  color = map initializing every node to WHITE (0)
3  procedure DFS(u):
4      color[u] = GRAY (1)
5      // invariant: GRAY nodes form the exact active wait chain on the current DFS path
6      for each v in adj[u]
7          if color[v] == GRAY   return true
8          if color[v] == WHITE and DFS(v)  return true
9      color[u] = BLACK (2)
10     return false
11 for each node u in keys(adj)
12     if color[u] == WHITE and DFS(u)  return true
13 return false
```

**Complexity:** $\Theta(V + E)$ time and $\Theta(V + E)$ auxiliary space.

**Optimizations:** Three-color DFS stops on the first back edge rather than enumerating all cycles; in production lock managers, running cycle detection periodically (or enforcing total lock ordering upfront to prevent circular wait altogether) avoids paying DFS overhead on every single lock acquisition. Deadlock prevention removes one condition (for example global lock ordering removes circular wait, `tryLock` with backoff removes hold-and-wait); detection runs cycle detection periodically and aborts a victim; avoidance (Banker's algorithm) admits a request only if a safe sequence remains. Bounded concurrency in system-design worker queues and admission control is the application-level counterpart of a counting semaphore; distributed leases and fencing tokens are covered by [`architecture/distributed-systems`](../../../architecture/distributed-systems/README.md), and queue-level backpressure by [`system-design` Module 07](../../../architecture/system-design/modules/07-asynchrony-queues-streams-and-workflows.md#5-backpressure-bounded-queues-and-poison-messages) and [`Module 08`](../../../architecture/system-design/modules/08-rate-limiting-load-shedding-and-resilience.md#45-admission-control-and-adaptive-concurrency-limits).

**Implementation:** [`concurrency-and-interview.ts`](../examples/lib/concurrency-and-interview.ts) (`hasWaitCycle`). Python: [`has_wait_cycle`](../examples/python/lib/concurrency_and_interview.py); Scala: [`hasWaitCycle`](../examples/scala/lib/ConcurrencyAndInterview.scala).

The interleaving, semaphore permit-conservation and signalling-credit behaviour, wait-for-cycle detection, and exhaustive two-thread lock-acquisition deadlock search (including non-recursive self-deadlock) are proved deterministically in [`examples/concurrency-and-interview.test.ts`](../examples/concurrency-and-interview.test.ts). The test model uses a try-lock mutex and bounded semaphore; blocking queues, recursive re-entry, and FIFO fairness remain prose-level claims rather than modelled behaviours.

---

## 3. The UMPIRE Interview Problem-Solving Framework

For DSA technical rounds, code correctness is only table stakes. Interviewers evaluate communication, rigorous verification, edge-case anticipation, and trade-off articulation.

```mermaid
flowchart TD
    U["1. Understand:\nClarify constraints, types, bounds, and edge cases"]
    M["2. Match:\nMap problem attributes to algorithmic patterns"]
    P["3. Plan:\nStep-by-step pseudo-logic, invariants, and complexity goals"]
    I["4. Implement:\nClean, idiomatic code with zero extraneous state"]
    R["5. Review:\nDry-run with concrete trace; audit boundary conditions"]
    E["6. Evaluate:\nArticulate exact Time & Space complexities + trade-offs"]

    U --> M
    M --> P
    P --> I
    I --> R
    R --> E
```

### Step-by-Step Execution Protocol

1. **Understand (U)**:
   - Ask clarifying questions: Can the input contain negative numbers? Duplicates? Can the array be empty?
   - Confirm size limits ($n \le 10^5 \implies O(n \log n)$ or $O(n)$; $n \le 20 \implies O(2^n)$ or $O(n^2 2^n)$ bitmask DP).
2. **Match (M)**:
   - Contiguous subarray $\to$ Sliding Window (non-negative) or Prefix Sums (with negatives).
   - Sorted array / monotone condition $\to$ Binary Search on Answer / Two Pointers.
   - Next greater / smaller $\to$ Monotonic Stack.
   - Dependencies / ordering $\to$ Topological Sort (Kahn's or DFS).
   - Shortest path unit weights $\to$ BFS; non-negative weights $\to$ Dijkstra; weights $\in \{0, 1\} \to$ 0-1 BFS.
3. **Plan (P)**:
   - Communicate the chosen invariant aloud _before_ writing code.
   - State the target time and space complexities. Get the interviewer's nod.
4. **Implement (I)**:
   - Write clean, modular functions.
   - Avoid manual array shifting (`queue.shift()` is $O(n)$ in V8; use pointers or deques).
   - Guard against integer overflow (`lo + ((hi - lo) >>> 1)`).
5. **Review (R)**:
   - Trace through a small, non-trivial example step-by-step.
   - Manually check 5 critical edge cases: Empty input, single element, all duplicates, strictly sorted/reversed, extreme values (min/max integer).
6. **Evaluate (E)**:
   - State both **Time** and **Auxiliary Space** complexities explicitly.
   - Discuss engineering trade-offs (e.g. iterative BFS stack safety vs recursion simplicity).

---

## 4. TypeScript to Python Interview Translation Matrix

In live coding interviews, many candidates choose Python for concise standard library primitives (`heapq`, `deque`, `Counter`, `@cache`), while writing TypeScript in production.

| Pattern / Operation | TypeScript (Node 26 / V8) | Python (3.14+) |
| --- | --- | --- |
| **Double-Ended Queue** | Custom `CircularDeque` or array indices ($O(1)$) | `from collections import deque` (`q.append()`, `q.popleft()`) |
| **Min-Priority Queue** | Custom binary `MinHeap` class | `import heapq` (`heapq.heappush(h, val)`, `heapq.heappop(h)`) |
| **Max-Priority Queue** | Custom `MaxHeap` or negate keys in `MinHeap` | `heapq.heappush(h, -val)` |
| **Binary Search** | Custom `lowerBound` / `upperBound` loop | `import bisect` (`bisect.bisect_left(a, x)`, `bisect.bisect_right(a, x)`) |
| **Frequency Counter** | `Map<T, number>` | `from collections import Counter` (`c = Counter(nums)`) |
| **Default Map** | `map.get(k) ?? defaultValue` | `from collections import defaultdict` (`d = defaultdict(list)`) |
| **Top-Down Memoization** | `memo = new Map()` or multidimensional array | `from functools import cache` (`@cache` decorator) |
| **Integer Division** | `Math.floor(a / b)` or `(a / b) \| 0` (32-bit) | `a // b` (floor division) |
| **32-bit Modulo Math** | `((a % m) + m) % m` | `a % m` (Python `%` is always positive modulo) |
| **Bitwise Unsigned** | `(x & 0xffffffff) >>> 0` | `x & 0xffffffff` (Python has arbitrary precision ints) |
| **Pair / Tuple Keys** | `` `${i},${j}` `` or `i * W + j` (numeric hash) | `(i, j)` (native hashable tuple) |

---

## Version History & Architectural Evolution

| Version / Milestone | Year | Architectural Shifts & Key Capabilities | Deprecations & Breaking Hazards |
| --- | :-: | --- | --- |
| **Word-RAM Model & Bitwise Parallelism** (Fredman-Willard / Hagerup) | 1990–1998 | Computational model where words of $w \ge \log n$ bits execute $O(1)$ arithmetic and bitwise operations; Fusion Trees achieving $o(n \log n)$ integer sorting; constant-time find-first-set / trailing zero operations. | Pure pointer machine assumptions fail to predict performance on real CPU registers; algorithms relying on huge word widths exceeding physical ALU limits break real-world runtime bounds. |
| **Cache-Oblivious Model & Memory Hierarchies** (Frigo, Leiserson, Prokop et al.) | 1999–2002 | Algorithms optimal across all levels of an unknown memory hierarchy ($M$ cache size, $B$ block size) without hardware parameter tuning; van Emde Boas cache-oblivious tree layouts; Funnelsort. | Recursive layout and divide-and-conquer function call overhead can dominate cache benefits on small inputs; non-contiguous memory allocations degrade TLB performance. |
| **Lock-Free Concurrency & Safe Memory Reclamation** (Michael-Scott / Herlihy) | 1996–2004 | Lock-free queues (MS-Queue) and stacks (Treiber Stack) using Compare-And-Swap (CAS); Hazard Pointers and Epoch-Based Reclamation (EBR) solving concurrent use-after-free and ABA memory hazards. | Raw pointer CAS susceptible to the ABA corruption disaster; thread spinning during severe contention causes CPU cache line bouncing and performance degradation below simple mutexes. |
| **Parallel Work-Stealing Runtimes & DAG Schedulers** (Cilk / ForkJoin) | 2005–2014 | Multicore Work-Span scheduling ($T_1, T_\infty$); Cilk work-stealing provably bounding execution time $T_p \le T_1 / p + T_\infty$; Java ForkJoin framework; lock-free deque task queues. | Naive recursive task spawning induces severe GC pressure and thread stack allocation overhead; span bottlenecks ($T_\infty$) prevent linear scaling across high core counts. |
| **Modern SIMD Vectorization & Cache-Conscious Structures** | 2015–2022 | AVX-512 and ARM NEON data-parallel SIMD intrinsics; SWAR (SIMD Within A Register); contiguous Swiss Tables (Robin Hood hashing with 1-byte control metadata bytes); fast bit-manipulation extensions (BMI2). | Scalar algorithms and pointer-heavy linked nodes suffer massive memory latency stalls due to cache misses; SIMD vectorization requires strict memory boundary alignment. |
| **Quantum Asymptotics & Post-Quantum Complexity** | 2024–2026 | Shor's algorithm ($O((\log N)^2 \cdot \log \log N)$ quantum integer factorization) breaking classical RSA/ECC hardness; Grover's algorithm providing quadratic speedup ($O(\sqrt{N})$) for unstructured search; Post-Quantum lattice cryptography (SVP/LWE) establishing quantum-resistant asymptotic lower bounds. | Classical cryptographic assumptions of polynomial hardness shattered; quantum computing error rates requiring fault-tolerant surface codes before asymptotic gains materialize in practice. |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Unbounded semaphore `release()` silently exceeding pool capacity under retry bugs**

- **Naive assumption / failure mode:** Using an unbounded counting semaphore (`threading.Semaphore` style) to guard a database connection pool or worker limit, assuming error paths never double-release permits.
- **Mechanism and observable signal:** An exception handler releases a permit that was never acquired (or releases twice on retry), pushing available permits above configured pool size $N$; active downstream concurrency climbs past capacity limits, causing connection exhaustion and tail-latency collapse.
- **Production practice and trade-off:** Use a bounded semaphore (`BoundedSemaphore` / throwing `over-release` check) or RAII/try-finally scoped guards tied to acquisition tokens, trading an explicit runtime error on double-release bugs for hard enforcement of the $0 \le \text{permits} \le N$ pool bound.

**Case 2: Global lock-ordering gap producing rare three-thread circular deadlocks in production**

- **Naive assumption / failure mode:** Enforcing lock ordering on primary code paths `(lock1, lock2)` while leaving a secondary admin/reconciliation path acquiring `[3, 2, 1]` under rare load.
- **Mechanism and observable signal:** Under low traffic threads finish sequentially, but under concurrent overlap the wait-for graph forms a directed cycle (`T1 -> T2 -> T1`); request threads hang indefinitely at 0% CPU while pool utilization saturates at 100%.
- **Production practice and trade-off:** Assign a canonical global lock ID order across every path (including cleanup and self-reentry checks) and enforce it via static review/linting plus lock timeouts with jittered backoff, trading minor refactor discipline for structural elimination of circular wait.

## Expert and Niche Boundary Cases

- **Non-owner mutex release and lost-update read-modify-write interleaving — Trigger:** Two threads concurrently reading `counter = 5`, adding `1`, and storing `6`, or a non-owner thread calling `mutex.release(other)` to forcibly unlock a held critical section. **Observable signal:** Unsynchronized read-modify-write drops one increment (`6` instead of `7`), and foreign `release` throws matching `/does not own/` without clearing `heldBy`. **Blast radius:** Silent financial/counter drift or corrupted shared invariants when critical sections overlap. **Decision/containment rule:** Guard every reader and writer under the exact same mutex and verify ownership on release so only the acquiring thread can unlock. Proof: [`../examples/concurrency-and-interview.test.ts`](../examples/concurrency-and-interview.test.ts) › `"Module 14: lost-update race and mutual exclusion with ownership"` — asserts naive interleaving loses one increment (`6`), mutex serializes increments (`7`), `tryAcquire` refuses a second entrant, and foreign `release` throws `/does not own/`.
- **Binary signalling semaphore pre-wait credit vs double-signal over-post — Trigger:** Initializing a signalling semaphore to `(initial = 0, max = 1)` and posting a signal before any waiter calls `tryAcquire()`, followed by a second unmatched signal. **Observable signal:** The first signal is retained (`permits === 1`) so the waiter consumes it immediately, whereas a second unmatched signal throws `/over-release/` while keeping `permits === 1`. **Blast radius:** Either lost-signal hangs (if reset to 0) or broken mutual exclusion (if allowed to grow to 2). **Decision/containment rule:** Distinguish pool semaphores (`P0 = M = N`) from signalling semaphores (`P0 = 0, M = 1`) and enforce upper-bound checks on every `release()`. Proof: [`../examples/concurrency-and-interview.test.ts`](../examples/concurrency-and-interview.test.ts) › `"Module 14: counting semaphore conserves permits and enforces pool bound"` — verifies pre-wait credit retention, rejects second unmatched signal with `/over-release/`, rejects invalid constructor bounds, and property-tests `permits + active === 2`.
- **Non-recursive self-deadlock and inverted lock-acquisition orders — Trigger:** A single thread acquiring the same non-recursive lock twice (`[[1, 1], []]`), or two threads holding overlapping lock subsets in reversed order (`[[1, 2], [3, 2, 1]]`). **Observable signal:** `lockOrderCanDeadlock` returns `true` even though thread 2 starts with an uncontested lock `3`, whereas ascending sorted lock lists always return `false`. **Blast radius:** Complete process freeze with zero progress until watchdog termination. **Decision/containment rule:** Sort lock acquisition lists globally in ascending order across all threads (no duplicate non-recursive IDs), keeping `hasWaitCycle` as a diagnostic detector. Proof: [`../examples/concurrency-and-interview.test.ts`](../examples/concurrency-and-interview.test.ts) › `"Module 14: wait-for graph detects Coffman circular wait and lock ordering prevents it"` — proves cycle detection, flags `[1,2]` vs `[3,2,1]` and self-deadlock `[1,1]`, and property-tests ascending lock orders never deadlock.
- **ABA recycling under real multi-threaded CAS interleavings — Trigger:** Thread 1 pauses after reading `oldTop = A`, Thread 2 pops `A`, frees/reuses address `A`, pushes `B`, and pushes `A` back, after which Thread 1 resumes `CAS(top, A, next)`. **Observable signal:** Raw pointer equality matches even though `A.next` now points to freed or unrelated memory, corrupting the stack list silently. **Blast radius:** Use-after-free crashes or lost concurrent pushes in native lock-free runtimes. **Decision/containment rule:** Never deploy raw single-word pointer CAS with manual node reuse; pair pointers with monotonic version tags or protect nodes with hazard pointers / epoch-based reclamation. Proof: non-executable — the TypeScript `TreiberStack` executes on single-threaded JS and cannot interleave real CPU threads; see [§2.3](#3-the-aba-problem-and-remediation).

## Continuity

- **Previous module:** [Module 13: Probabilistic Data Structures, Caches, and Randomized Algorithms](13-probabilistic-data-structures-and-randomized-algorithms.md) covers probabilistic summaries, $O(1)$ caches, consistent hashing, and network flow.
- **Next module:** [Module 15: AI Search Problems, Informed Search & Adversarial Search](15-ai-search-and-adversarial-search.md) adapts formal implicit search, A* admissibility/consistency, minimax, and alpha-beta pruning.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 14 at stop 14 of the ordered curriculum route (parallel Work-Span, concurrency primitives, and interview execution).
- **Bounded model checks:** `examples/tla/14-counting-semaphore.tla.ts`, `14-mutex.tla.ts`, and `14-treiber-stack.tla.ts` bound-check safety invariants within 4 operations (paired with seeded-bug mutants under `examples/tla/negative/`).
- **Cross-track ownership:** [javascript · Module 11 §6: The memory model](../../../languages/javascript/modules/11-binary-data-memory-model.md#6-the-memory-model) owns JS `SharedArrayBuffer`/`Atomics`; [python · Module 09 §2: Free-Threaded CPython (PEP 703 / PEP 779)](../../../languages/python/modules/09-concurrency-gil-threads-and-subinterpreters.md#2-free-threaded-cpython-pep-703--pep-779) owns Python GIL/free-threading; [distributed-systems · Module 08 §4: Fencing Tokens: Storage-Level Mutual Exclusion](../../../architecture/distributed-systems/modules/08-distributed-coordination-and-locks.md#4-fencing-tokens-storage-level-mutual-exclusion) owns distributed locks/leases; [distributed-systems · Module 12 §4: Formal Methods: TLA+ and PlusCal](../../../architecture/distributed-systems/modules/12-verification-testing-and-fault-injection.md#4-formal-methods-tla-and-pluscal) owns formal verification theory. This module owns language-neutral Work-Span, locks, semaphores, deadlocks, and lock-free foundations.

## Interview Drill

<details><summary>1. In the Work-Span model, what does it mean if an algorithm has Work T_1 = O(n log n) and Span T_infinity = O(log n)?</summary>

It means that running on a single processor, the algorithm performs $O(n \log n)$ total operations. On an idealized machine with infinite processors, the longest chain of dependent operations can be finished in $O(\log n)$ parallel steps. The parallelism is: $$P = \frac{T_1}{T_\infty} = \frac{O(n \log n)}{O(\log n)} = O(n)$$ According to Brent's Theorem, on $p$ cores, it achieves near-linear speedup as long as $p \ll n$.
</details>

<details><summary>2. How does the ABA problem occur in lock-free concurrent programming, and how is it resolved?</summary>

Thread 1 reads pointer $A$ and is preempted. Thread 2 pops $A$, pushes $B$, and pushes $A$ back onto the stack. When Thread 1 wakes up, it runs CAS comparing current pointer with $A$. The comparison succeeds, but internal data structures referenced by $A$ may have been freed, reused, or modified. It is resolved using **tagged/versioned pointers** where each pointer is paired with a monotonically incrementing counter `(ptr, counter)`. Double-width CAS fails because the version number changed from $v \to v + 2$.
</details>

<details><summary>3. Why is queue.shift() in JavaScript an anti-pattern during a technical coding interview?</summary>

In JavaScript, standard arrays are backed by contiguous memory vectors. `array.shift()` removes the first element and shifts all remaining $n - 1$ elements one index to the left in memory, taking $O(n)$ time. In a BFS traversal visiting $V$ vertices and $E$ edges, using `queue.shift()` degrades total running time from $O(V + E)$ to quadratic $O(V^2 + E)$, causing large test cases to time out. Candidates must use an index pointer (`let head = 0`) or a circular ring buffer deque.
</details>

<details><summary>4. What are the five boundary edge cases every candidate should test during the Review phase of UMPIRE?</summary>

1. **Empty input / Zero bounds**: `nums = []`, `k = 0`, `root = null`.
2. **Single element**: `nums = [1]`, single-node tree or graph.
3. **All identical / high duplicate density**: `nums = [5, 5, 5, 5]`.
4. **Sorted or reverse-sorted input**: Triggers worst-case behavior in naive Quicksort or unpruned recursions.
5. **Integer extremes / negative values**: Max/min 32-bit integers (`-2^31`, `2^31 - 1`) checking for overflow and modulo remainder sign bugs.

</details>

<details><summary>5. When should you use a Python tuple vs a JavaScript string when storing coordinates in a Set or Map?</summary>

In Python, tuples `(r, c)` are immutable and natively hashable by value, allowing direct usage in `set()` or `dict()`. In JavaScript, objects and arrays are compared strictly by reference identity (`[1, 2] !== [1, 2]`), so `set.has([1, 2])` is always `false`. In JavaScript, coordinates must either be encoded as strings (`` `${r},${c}` ``) or packed into a single numeric index (`r * numCols + c`), which avoids string allocation overhead.
</details>

<details><summary>6. What is the difference between a mutex and a counting semaphore, and how do the Coffman conditions explain deadlock?</summary>

A **mutex** is a binary lock with ownership: only the acquiring thread may release it, and it protects a critical section so at most one thread enters at a time. A **counting semaphore** holds $0 \\le \\text{permits} \\le N$ without ownership and admits up to $N$ concurrent holders of a resource pool; a binary semaphore has the same state space as a mutex but is normally used for signalling. Deadlock requires all four Coffman conditions—mutual exclusion, hold-and-wait, no preemption, and circular wait—so breaking any one (for example, acquiring locks in a global order to remove circular wait, or using `tryLock`/timeout to remove hold-and-wait) prevents it. For single-instance resources, a cycle in the wait-for graph is necessary and sufficient for deadlock.
</details>

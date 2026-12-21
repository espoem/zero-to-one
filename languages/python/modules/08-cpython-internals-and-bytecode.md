# Module 08: CPython Internals, Bytecode & Garbage Collection

CPython is an optimizing, stack-based bytecode virtual machine implemented in C. While high-level application developers interact with Python through syntax, data structures, and functions, production reliability and performance engineering demand an understanding of what occurs beneath the abstraction layer: how the CPython compiler generates bytecode, how the **Specializing Adaptive Interpreter (PEP 659)** optimizes instruction dispatch at runtime, how the runtime manages execution frames, and how the **Dual Memory Management Engine** (Reference Counting + Cyclic Generational Garbage Collection) reclaims heap memory.

---

## 1. The CPython Virtual Machine & Bytecode Architecture

CPython implements a stack-based virtual machine where instructions operate on an evaluation stack within execution frames. Starting in Python 3.11, the Faster CPython initiative restructured this pipeline into a high-performance interpreter loop.

```mermaid
flowchart TD
    Compile["Compilation: Source -> Bytecode"] --> Quickening["Opcode Warmup (Counter = 8)"]
    Quickening -->|"Type Stability Observed"| Specialize["PEP 659 Specialization\n(e.g., BINARY_OP -> BINARY_OP_ADD_INT)"]
    Specialize --> FastExec["Fast Path (Direct C primitive execution in 1 RTT)"]
    FastExec -->|"Type De-optimization (Operand type changed)"| Deopt["De-optimize back to Generic Opcode"]
    Deopt --> Quickening
```

### 1.1 Specializing Adaptive Interpreter (PEP 659)

Historically, every Python bytecode instruction (such as `BINARY_OP` or `LOAD_ATTR`) was strictly generic: on every single execution, it had to check operand types, inspect type dictionaries, traverse MROs, and invoke dunder methods.

PEP 659 introduced runtime bytecode specialization:

1. When a code object is executed, its instructions start with a counter.
2. If an instruction executes repeatedly with identical operand types (e.g. `a + b` where both `a` and `b` are always `int`), CPython rewrites the instruction in-place to an optimized, specialized opcode:
   - `BINARY_OP` $\to$ `BINARY_OP_ADD_INT` or `BINARY_OP_ADD_FLOAT`
   - `LOAD_ATTR` $\to$ `LOAD_ATTR_MODULE`, `LOAD_ATTR_SLOT`, or `LOAD_ATTR_INSTANCE_VALUE`
   - `LOAD_GLOBAL` $\to$ `LOAD_GLOBAL_MODULE` or `LOAD_GLOBAL_BUILTIN`
3. If an unexpected type arrives later (e.g. passing a `str` to a path specialized for `int`), the specialized instruction fails its guard check, safely de-optimizes back to the generic opcode, and resets the adaptation counter.

---

## 2. Zero-Cost Exception Handling

In legacy Python (prior to 3.11), setting up a `try/except` block required executing `SETUP_FINALLY` and pushing a block context onto a runtime block stack on every entry. This imposed a measurable performance penalty on every function that used `try/except`, even when no exception occurred.

Modern CPython uses **Zero-Cost Exception Tables**:

- Entering a `try` block emits **zero** runtime bytecode instructions.
- Instead, the compiler generates a separate static **Exception Table** mapping bytecode instruction offset ranges `[start, end]` to their target exception handler offset.
- If no exception occurs, the code runs at maximum speed with zero overhead.
- Only when an exception is raised does CPython look up the current instruction pointer (`f_lasti`) in the exception table to find the appropriate `except` or `finally` target handler.

---

## 3. Reference Counting & Immortal Objects (PEP 683)

CPython uses two complementary memory management engines: **Reference Counting** (the primary, deterministic engine) and the **Cyclic Garbage Collector** (the secondary engine for reference cycles).

### 3.1 Reference Counting Mechanics

Every `PyObject` contains an `ob_refcnt` field.

- When an object reference is copied, passed to a function, or assigned to a variable, `ob_refcnt` increments (`Py_INCREF`).
- When a reference goes out of scope, is reassigned, or deleted via `del`, `ob_refcnt` decrements (`Py_DECREF`).
- When `ob_refcnt` reaches zero, the memory for that object is deallocated immediately.

```python
import sys

x = [1, 2, 3]
# sys.getrefcount() takes a reference as an argument, incrementing count by 1 temporarily
initial_count = sys.getrefcount(x)
y = x
assert sys.getrefcount(x) == initial_count + 1
del y
assert sys.getrefcount(x) == initial_count
```

### 3.2 Immortal Objects (PEP 683)

Historically, even immutable singletons like `None`, `True`, `False`, small integers, and core built-in functions had active reference counters. Every time a thread accessed `None`, it wrote to `None->ob_refcnt`. In multi-core systems, this caused severe **cache line bouncing** (false sharing): CPU cores continuously invalidated each other's L1/L2 caches simply by reading shared immutable singletons.

**PEP 683** introduced **Immortal Objects**:

- A special bit flag sets `ob_refcnt` to a fixed sentinel value (`_Py_IMMORTAL_REFCNT`).
- `Py_INCREF` and `Py_DECREF` become no-ops for immortal objects: they are never modified in memory.
- Immortal objects can be shared safely across CPU cores, subinterpreters, and processes via shared memory without dirtying memory pages or triggering copy-on-write (COW).

---

## 4. The Cyclic Garbage Collector

Reference counting has one fatal blind spot: **Reference Cycles**. If object $A$ holds a reference to object $B$, and object $B$ holds a reference to object $A$, their reference counts will never drop to zero, even if both objects become completely unreachable from root pointers.

```mermaid
flowchart LR
    Root["Active Scope Root\n(Local Frame / Global Dict)"] -.->|"Scope Exits (Link Severed)"| NodeA
    subgraph IsolatedCycle["Unreachable Reference Cycle"]
        NodeA["Object A\n(refcnt = 1)"] -->|"A.child"| NodeB["Object B\n(refcnt = 1)"]
        NodeB -->|"B.parent"| NodeA
    end
```

### 4.1 The Tri-Color Mark-and-Sweep Cycle Detection Algorithm

To reclaim cyclic garbage, CPython runs a cyclic garbage collector (`gc` module) that tracks all container objects (lists, dictionaries, custom class instances, tuples containing containers).

1. **Trial Deletion**: For every container in a generation, CPython copies `ob_refcnt` to a temporary field `gc_refs`.
2. It then traverses all pointers reachable from that container, decrementing `gc_refs` for each referenced child.
3. If an object's `gc_refs` reaches zero, its references come _entirely from within the isolated cluster itself_!
4. Any object whose `gc_refs > 0` is reachable from an external root: the collector marks it and all objects reachable from it as **live**.
5. The remaining objects whose `gc_refs == 0` are confirmed garbage and deallocated.

![CPython Generational Cyclic GC Trial-Deletion Animation](../assets/08-cpython-tricolor-cyclic-gc-animated.svg)

_Step-by-step mechanics:_ For containers in a generation, CPython copies `ob_refcnt` to `gc_refs`, trial-decrements internal container edges, rescues any component reachable from a node with `gc_refs > 0` (promoting survivors to Gen 1), and calls `tp_clear()` to break and free isolated `gc_refs == 0` reference cycles.

<!-- algorithm: TRIAL_DELETION_GC lib=../examples/lib/cyclic_gc.py#trial_deletion_garbage -->

```text
TRIAL_DELETION_GC(nodes)
1  gc_refs ← {id: node.refcount for id, node in nodes}
2  for each node in nodes
3      // invariant: every internal edge is subtracted once, so gc_refs counts only references outside the tracked subgraph
4      for each child in node.children
5          if child ∈ gc_refs
6              gc_refs[child] ← gc_refs[child] - 1
7  reachable ← ∅
8  stack ← [id for id, refs in gc_refs if refs > 0]
9  while stack is not empty
10     // invariant: every id on stack or in reachable is live because an external root reaches it
11     current ← stack.pop()
12     if current ∈ reachable or current ∉ nodes
13         continue
14     add current to reachable
15     push nodes[current].children onto stack
16 return sorted(id ∈ nodes such that id ∉ reachable)
```

**Complexity:** $O(V + E)$ time and $O(V)$ auxiliary space for $V$ tracked containers and $E$ internal container edges.

**Optimizations:** Copying `ob_refcnt` into a single temporary `gc_refs` field avoids mutating real reference counts during trial deletion, and a worklist rescue pass visits each reachable node once; the trade-off is that generation-0 scans are cheap while long-lived cycles promoted to generation 2 wait for a rarer collection, trading pause frequency against memory residency. The pure implementation lives in [examples/lib/cyclic_gc.py](../examples/lib/cyclic_gc.py).

### 4.2 Generational Garbage Collection

CPython organizes trackable objects into three generations based on the weak generational hypothesis ("most objects die young"):

- **Generation 0**: Newly allocated container objects. Collected frequently.
- **Generation 1**: Objects that have survived one Gen 0 collection.
- **Generation 2**: Long-lived objects (survived Gen 1 collection). Collected least frequently.

```python
import gc

# Inspect collection thresholds: (threshold0, threshold1, threshold2)
# Gen 0 is collected when allocations exceed threshold0.
# Gen 1 is collected when Gen 0 has been collected threshold1 times.
print(gc.get_threshold())  # Typically (700, 10, 10)
```

> [!NOTE]
> In Python 3.14.0–3.14.4, an experimental incremental GC was tested. However, due to severe memory-pressure regressions on long-running workloads, Python 3.14.5 and Python 3.15 reverted the collector back to the proven generational GC engine.

---

## 5. Memory Allocator Architecture: `pymalloc` & `mimalloc`

CPython manages operating system memory through a layered hierarchy:

```mermaid
flowchart TD
    App["Python Application Code (e.g. [1, 2, 3])"] --> PyMem["Layer 2: PyObject_Malloc / pymalloc (Small object allocator <= 512 bytes)"]
    PyMem -->|"Allocations > 512 bytes"| SysMem["Layer 1: PyMem_RawMalloc / mimalloc / malloc (System OS Allocator)"]
    SysMem --> OS["Layer 0: OS Kernel (mmap / brk / Virtual Memory)"]
```

1. **`pymalloc` (Small Object Allocator)**: Designed specifically for objects $\le 512$ bytes. Allocating small objects directly via OS `malloc()` causes severe memory fragmentation. `pymalloc` allocates large 256 KB **Arenas** from the OS, subdivides them into 4 KB **Pools**, and carves pools into uniform **Blocks** (e.g., 32-byte blocks, 64-byte blocks). Small allocations execute in $O(1)$ time by returning a pre-sized free block pointer without calling the kernel.
2. **`mimalloc` (Thread-Safe Allocator)**: In modern CPython builds (especially free-threaded builds without the GIL), Microsoft's `mimalloc` is embedded to provide scalable, multi-threaded heap allocations with thread-local free lists and rapid page re-use.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Exception tracebacks keep cycles alive until cyclic GC**

- **Naive assumption / failure mode:** A service stores caught exceptions or formatted traceback objects in long-lived log buffers, assuming reference counting frees the request's frames as soon as the request ends.
- **Mechanism and observable signal:** A traceback references frames, and each frame references its local variables, including exception variables and objects that reference the frame, forming cycles that reference counting cannot free; the observable signal is steadily rising RSS with sawtooth drops only when the cyclic collector runs, or memory retained after requests that handled many exceptions.
- **Production practice and trade-off:** Format exceptions immediately to structured strings, clear traceback frame references with `traceback.clear_frames`, and avoid storing raw exception objects in long-lived queues; the trade-off is losing lazy traceback introspection in exchange for bounded memory.

**Case 2: Type polymorphism at one shared hot bytecode site**

- **Naive assumption / failure mode:** A shared utility function is expected to stay optimized because each caller passes a simple value, without noticing that some callers pass integers and others pass floats or strings.
- **Mechanism and observable signal:** PEP 659 specializes bytecode instructions for observed operand types; when a previously monomorphic site receives a different type it guards, de-optimizes back to the generic opcode, and may re-specialize later, so throughput drops at that site even though every caller is individually valid; the observable signal is a CPU profile hotspot that is faster in isolated single-type microbenchmarks than in the combined workload.
- **Production practice and trade-off:** Separate hot paths by operand type or keep them homogeneous when profiling shows repeated de-optimization, and benchmark with the real mix of inputs; the trade-off is duplicated call sites in exchange for stable specialization.

## Expert and Niche Boundary Cases

- **Immortal object refcounts cannot be measured by deltas — Trigger:** A test or diagnostic compares `sys.getrefcount(None)` or `sys.getrefcount(True)` before and after binding a reference. **Observable signal:** The reported count is a huge fixed immortal sentinel that does not increase or decrease, so delta assertions fail or appear meaningless. **Blast radius:** Reference-count proofs and memory diagnostics mistakenly treat immortal singletons as ordinary tracked objects. **Decision/containment rule:** Measure reference counts on freshly allocated containers or custom objects, never on immortal singletons or interned literals. Proof: non-executable — the pytest suite has no test comparing `sys.getrefcount(None)` or `sys.getrefcount(True)` before and after binding to observe the immortal sentinel; see [§3.2](#32-immortal-objects-pep-683).
- **Generation-2 promotion delays cycle reclamation — Trigger:** Long-lived containers survive young collections and create cyclic garbage later under sustained load. **Observable signal:** Young generation collections ignore them and memory is reclaimed only on a rarer generation-2 collection, producing a rising memory plateau and long pauses at full collections. **Blast radius:** Long-running services with caches or registries that form reference cycles. **Decision/containment rule:** Avoid storing cyclic references in long-lived caches (use weak references or break links), and trigger bounded collections around batch boundaries when memory headroom is known. Proof: non-executable — the pytest suite has no generational-promotion test showing long-lived cycles survive young collections until generation 2; `test_gc_threshold_inspection` checks only default thresholds; see [§4.2](#42-generational-garbage-collection).
- **Disabling cyclic GC still frees acyclic garbage — Trigger:** A batch job calls `gc.disable()` for throughput and then forgets to re-enable collection after processing records that contain cycles. **Observable signal:** Acyclic temporaries disappear immediately through reference counting while cyclic garbage accumulates until the process is restarted or collection is re-enabled. **Blast radius:** Memory growth observed only in workloads that allocate cycles, hiding the leak in short tests. **Decision/containment rule:** Re-enable cyclic collection in a `finally` or explicitly call `gc.collect()` at safe boundaries, and test with cyclic object workloads. Proof: [`../examples/test_08_cpython_internals_and_bytecode.py`](../examples/test_08_cpython_internals_and_bytecode.py) › `"test_cyclic_reference_garbage_collection"` — asserts `gc.disable()` still frees an acyclic probe immediately via reference counting and isolates a cycle for explicit `gc.collect()` (`collected_count > 0`).

## Continuity

- **Previous module:** [Module 07: Imports, Modules & Packaging](07-imports-modules-and-packaging.md) loaded and cached code objects; this module explains bytecode execution, specialization, exception tables, and memory reclamation.
- **Next module:** [Module 09: Concurrency: GIL, Threads, Processes & Subinterpreters](09-concurrency-gil-threads-and-subinterpreters.md) examines how these runtime structures interact with native threads and subinterpreters.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — this is stop 08 of 15 on the ordered route, covering adaptive bytecode, zero-cost exception tables, reference counting, immortal objects, cyclic GC, and allocators.
- **Cross-track ownership:** CPython bytecode, adaptive specialization, reference counting, immortal objects, cyclic GC, and `pymalloc`/`mimalloc` are owned by `languages/python` end to end (registry: `.agents/OWNERSHIP.md`); no external owning module is required.

---

## Interview Drill

<details><summary>1. How does the Specializing Adaptive Interpreter (PEP 659) improve execution speed in Python 3.11+?</summary>

PEP 659 introduces runtime instruction specialization. Instead of executing generic, type-agnostic bytecode instructions that repeatedly inspect types and dictionary lookups on every loop iteration, CPython tracks execution counts. When an instruction (like `BINARY_OP` or `LOAD_ATTR`) executes repeatedly with the identical operand types, CPython rewrites the bytecode instruction in-place to a specialized variant (`BINARY_OP_ADD_INT`, `LOAD_ATTR_SLOT`). These specialized instructions skip MRO traversal and dynamic dispatch, executing direct C primitive operations in a single step. If an unexpected type arrives, a guard check triggers safe de-optimization back to the generic opcode.
</details>

<details><summary>2. Why can Reference Counting alone not manage all memory in CPython?</summary>

Reference counting cannot collect **isolated reference cycles**. If object $A$ holds a reference to object $B$, and object $B$ holds a reference to object $A$, both objects have an `ob_refcnt` of at least 1. If all external references to $A$ and $B$ from active frames, local variables, and global scopes are deleted, the objects become completely unreachable by application code. However, because their mutual references keep their reference counts at 1, reference counting alone will never deallocate them, causing a permanent memory leak. CPython requires a secondary Cyclic Garbage Collector to detect and destroy isolated cycles.
</details>

<details><summary>3. What is an Immortal Object (PEP 683), and what problem does it solve in multi-core systems?</summary>

An immortal object is an object whose reference count is set to a special sentinel bit pattern (`_Py_IMMORTAL_REFCNT`), instructing the runtime to bypass `Py_INCREF` and `Py_DECREF` operations entirely. In multi-core and multi-threaded systems (including subinterpreters and free-threaded Python), shared immutable singletons like `None`, `True`, `False`, and small integers were previously modified by every thread that accessed them. Writing to `ob_refcnt` dirtied the CPU cache line holding the object, causing continuous **cache line bouncing** and invalidations across CPU cores. Immortal objects make singletons truly read-only, allowing them to reside in shared CPU caches and copy-on-write memory pages without invalidation.
</details>

<details><summary>4. How does Python's Zero-Cost Exception Handling work compared to legacy Python?</summary>

Legacy Python required executing `SETUP_FINALLY` and `POP_BLOCK` instructions to push and pop handler contexts onto a runtime stack whenever a `try` block was entered and exited, adding CPU overhead to every executed `try` statement even when no error occurred. Zero-cost exception handling eliminates all runtime instructions when entering a `try` block. Instead, the compiler generates a static lookup table mapping bytecode offset ranges to exception handler targets. During normal execution, code runs with zero overhead. Only when an exception occurs does the VM inspect the exception table to find the handler corresponding to the current instruction offset (`f_lasti`).
</details>

<details><summary>5. How does `pymalloc` mitigate memory fragmentation in CPython?</summary>

CPython applications continuously allocate and deallocate millions of small, short-lived objects (integers, strings, tuples). Passing all these allocations directly to the OS `malloc()` creates severe memory fragmentation, as small allocations interleave with large ones, preventing the OS from reclaiming contiguous virtual memory. `pymalloc` handles all allocations $\le 512$ bytes. It requests large 256 KB memory Arenas from the OS, slices them into 4 KB Pools, and subdivides each pool into fixed-size Blocks (size classes in multiples of 16 bytes: 16, 32, 48 ... 512 bytes). Allocations and deallocations simply update a pool-local free list pointer in $O(1)$ time, completely shielding the operating system allocator from small object churn and preventing virtual memory fragmentation.
</details>

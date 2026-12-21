# Module 04 — Consistency Models, Linearizability, and Verification

The term "consistency" is one of the most overloaded words in computer science: it represents the "C" in ACID (application-defined integrity constraints) and the "C" in CAP (single-copy recency on read operations). In distributed systems, a **Consistency Model** is a formal contract between a storage system and its clients specifying which return values are legal when multiple concurrent processes read and write shared data across a network. This module establishes the formal definition of **Linearizability**, the complete **Consistency Hierarchy** (from Strict Serializability down to Eventual Consistency), **Session Guarantees**, and algorithmic verification via the **Wing-Gong (WGL)** linearizability checking algorithm.

---

## 1. Linearizability: Formal Herlihy-Wing Definition

Formulated by Maurice Herlihy and Jeannette Wing in 1990, **Linearizability** (also termed _Atomic Consistency_ or _External Consistency_) is the strongest consistency model for single-object operations.

```mermaid
flowchart TD
    subgraph LinearizabilityRules["Herlihy-Wing Linearizability Axioms"]
        direction TD
        A1["1. Legal Sequential History:\nThere exists a total sequential ordering of all completed operations\nthat satisfies the sequential specification of the object."]
        A2["2. Real-Time Precedence:\nIf operation op1 completes (response received) before operation op2 begins\n(invocation sent) in real physical time, then op1 MUST precede op2 in the sequential order."]
    end
```

### The Linearization Point

Under linearizability, every operation appears to take effect instantaneously at a specific **Linearization Point** strictly between its invocation timestamp $\text{inv}(op)$ and response timestamp $\text{res}(op)$.

```mermaid
sequenceDiagram
    autonumber
    participant C1 as Client 1
    participant S as Distributed Store
    participant C2 as Client 2

    Note over C1: inv: write(x, 1)
    C1->>S: write(x, 1)
    Note over S: [Linearization Point of Write]
    S-->>C1: res: OK (write completed)

    Note over C2: inv: read(x) (Invoked AFTER C1 completed!)
    C2->>S: read(x)
    S-->>C2: res: 1
    Note over C2: MUST return 1. Returning 0 violates Linearizability!
```

If Client 2 invokes `read(x)` after Client 1 has already received `OK` for `write(x, 1)`, Client 2 **must** observe `1`. Returning an older value (`0`) violates the real-time precedence axiom.

---

## 2. The Consistency Hierarchy

Consistency models exist along a spectrum trading off guarantees for availability and latency (Viotti & Vukolić, 2016):

```mermaid
flowchart TD
    subgraph SingleObject["Single-Object Consistency Hierarchy"]
        Lin["Linearizable (Strongest: Real-time order + single copy)"]
        Seq["Sequential Consistency (Program order + identical interleaving across all nodes)"]
        Causal["Causal Consistency (Preserves happens-before ->; concurrent writes can reorder)"]
        PRAM["PRAM / FIFO Consistency (Writes by the same process are seen in order)"]
        Eventual["Eventual Consistency (Weakest: Nodes converge only when all updates cease)"]

        Lin --> Seq
        Seq --> Causal
        Causal --> PRAM
        PRAM --> Eventual
    end
```

### Comparison Matrix

| Consistency Model | Real-Time Ordering? | Total Order Across All Nodes? | Available Under Partitions? | Canonical Realization |
| --- | --- | --- | --- | --- |
| **Linearizable** | **Yes** | **Yes** | **No (CP)** | etcd, ZooKeeper, Raft, Spanner |
| **Sequential** | No | **Yes** | No | Leslie Lamport (1979) multi-core memory |
| **Causal** | No | No (Partial causal order) | **Yes (Sticky AP)** | Bayou, COPS, Git branches |
| **PRAM / FIFO** | No | No | **Yes (AP)** | TCP streams |
| **Eventual** | No | No | **Yes (AP)** | DynamoDB, Cassandra, DNS |

---

## 3. Client Session Guarantees

In systems that relax linearizability for availability, clients require predictable guarantees within their own interactive session (Terry et al., 1994):

```mermaid
flowchart TD
    subgraph SessionGuarantees["The Four Canonical Session Guarantees"]
        RYW["1. Read-Your-Writes (RYW):\nA client's subsequent reads always reflect its own earlier writes."]
        MR["2. Monotonic Reads (MR):\nIf a client observes value v at time t, it will never observe an older value at t' > t\n(No time-travel backwards!)."]
        MW["3. Monotonic Writes (MW):\nA client's writes are serialized by the system in the exact order they were submitted."]
        WFR["4. Writes-Follow-Reads (Causal Delivery):\nIf a client reads value v1 and subsequently writes v2, then v2 causally succeeds v1\nfor all other observers."]
    end
```

### Implementation Mechanics

- **Sticky Routing**: Route all requests from a user session to the same replica.
- **Client-Side Version Tracking**: The client caches the highest version vector or transaction ID seen. Every read request includes `min_version = V`. Replicas whose local state is behind $V$ delay responding until they catch up (Read-Index / sync).

---

## 4. Transactional Isolation vs. Distributed Consistency

Engineers frequently confuse **Isolation Levels** (multi-operation atomicity and concurrency control inside a database) with **Distributed Consistency Models** (single-operation recency across networked replicas).

```mermaid
flowchart TD
    StrictSer["Strict Serializability (External Consistency)\n= Serializability (Multi-operation) + Linearizability (Real-time order)"]
    StrictSer --> Ser["Serializability (Executions equivalent to some serial order)"]
    StrictSer --> Lin["Linearizability (Single-operation real-time atomic recency)"]
    Ser --> SI["Snapshot Isolation (Repeatable Read - Vulnerable to Write Skew)"]
    SI --> RC["Read Committed (Prevents dirty reads)"]
```

- **Linearizability**: Governs **individual operations** on individual objects. An operation finishes at a real-time point.
- **Serializability**: Governs **multi-operation transactions**. Transactions appear to execute in _some_ serial order, but that order does not need to correspond to physical real-time!
- **Strict Serializability**: The union of both. Transactions are serializable, and their serial order respects the physical real-time order of their completions (e.g. Google Spanner).

---

## 5. Algorithmic Verification: The Wing-Gong (WGL) Algorithm

Testing whether an execution trace from a black-box distributed system is linearizable is **NP-complete** (Gibbons & Korach, 1997). In practice, systems like Jepsen, Knossos, and Porcupine use the **Wing-Gong (WGL)** algorithm with memoization:

```mermaid
flowchart TD
    History["Recorded History of Invocations and Responses"] --> WGL["WGL Branch-and-Bound Search"]
    WGL --> NextOp{"Is there an unlinearized operation op\nwhose invocation <= earliest pending response?"}
    NextOp -->|"Yes"| Linearize["Apply op to sequential state model S\nLinearize op at current step"]
    Linearize --> StateCheck{"Does state model accept op?"}
    StateCheck -->|"Valid"| Recurse["Memoize (remaining_ops, state)\nRecurse to next step"]
    StateCheck -->|"Invalid"| Backtrack["Backtrack and try alternative concurrent operation"]
    NextOp -->|"No & All ops linearized"| Success["History is PROVABLY LINEARIZABLE!"]
    NextOp -->|"No & Unlinearized ops remain"| Fail["LINEARIZABILITY VIOLATION DETECTED!\n(Bug caught!)"]
```

### Porcupine and P-Compositionality

Herlihy and Wing proved that linearizability is **composible** ($P$-compositionality): $$\text{History } H \text{ is linearizable} \iff \forall \text{ key } k, \ H|_k \text{ is linearizable}$$ A multi-key key-value store history can be verified by checking each key independently in parallel! Tools like **Porcupine** (Go) leverage $P$-compositionality to verify millions of operations in seconds. Sequential consistency lacks this property: two objects can each be sequentially consistent individually while their combined execution is not sequentially consistent.

![Wing-Gong-Lowe (WGL) Linearizability Verification Animation: Interval Search and Backtracking](../assets/04-wgl-linearizability-check-animated.svg)

_Step-by-step mechanics:_ (1) WGL considers unlinearized operations whose invocation precedes the earliest pending response. (2) Trying `op1: W(x,1)` first fails when `op2: R(x)->0` sees `x=1`, triggering backtracking to the root state. (3) Exploring the alternate branch yields a valid sequential witness `op2 -> op3 -> op1 -> op4` with memoized state keys and $P$-compositionality across keys.

---

<!-- algorithm: WGL_CHECK lib=../examples/lib/linearizability-checker.ts#checkLinearizability -->

```text
WGL_CHECK(history, initialState)
1  ops <- sort(history, by = inv)
2  memo <- empty set
3  define SEARCH(remaining, state)
4      if remaining is empty then return true
5      key <- (sorted ids of remaining, state)
6      if key in memo then return false
7      minRes <- min(op.res for op in remaining)
8      for each op in remaining
9          // invariant: only operations with op.inv <= minRes can be linearized next without violating real-time precedence
10         if op.inv <= minRes
11             (valid, nextState) <- RegisterModel.step(state, op)
12             if valid and SEARCH(remaining \ {op}, nextState) then return true
13     add key to memo
14     return false
15 return SEARCH(ops, initialState)
```

Restricting candidates to `op.inv <= minRes` guarantees that no unlinearized operation finished strictly before `op` began, preserving Herlihy-Wing real-time precedence at every step; memoizing `(remaining, state)` prunes duplicate subproblems that cannot reach an empty remaining set. Worst-case time complexity is $O(n \cdot 2^n \cdot |S|)$ (reflecting NP-completeness in general, Gibbons & Korach 1997) with $O(2^n \cdot |S|)$ memo space.

**Optimizations:** Partitioning the history by key ($P$-compositionality, as in Porcupine) turns one $N$-operation search into independent per-key searches, slashing exponential blowup to microseconds per key when operations touch disjoint objects; the trade-off is that multi-key transactions cannot be partitioned this way and require serializability checkers (e.g., Elle). Using a bitset instead of string-joined IDs eliminates heap allocation in the memo key.

Runnable implementations: TypeScript [`checkLinearizability`](../examples/lib/linearizability-checker.ts), Python [`check_linearizability`](../examples/python/lib/linearizability_checker.py), Scala [`checkLinearizability`](../examples/scala/lib/LinearizabilityChecker.scala).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Client-Side Sticky Routing Broken by Proxy Retry Failover**

- **Naive assumption / failure mode:** A system claims Read-Your-Writes (RYW) and Monotonic Reads (MR) by pinning each user session to a single read replica via sticky cookies.
- **Mechanism and observable signal:** A brief pod restart or load-balancer rebalance silently shifts the session onto a lagging replica; the client immediately fails to see its own just-committed write or sees an older version number (`observed_lsn < session_last_lsn`), breaking session guarantees with HTTP `200 OK` responses and no server errors.
- **Production practice and trade-off:** Propagate an explicit client-side version/LSN token (`min_version`) on reads and have behind replicas wait briefly or route to the leader; this preserves RYW/MR across failovers at the cost of extra client token state and tail latency during replica lag spikes.

**Case 2: Serializability Assumed to Imply Real-Time Recency**

- **Naive assumption / failure mode:** Engineers rely on a `SERIALIZABLE` database isolation setting to guarantee that out-of-band callers immediately observe a committed transaction when reading from another node.
- **Mechanism and observable signal:** Two independent clients communicate outside the database (`C1` commits write, messages `C2`, `C2` reads from a lagged replica); the execution remains serializable by placing `C2`'s read before `C1`'s write in the serial order, yet violates linearizability/strict serializability (`C2` reads pre-commit state after `C1`'s commit returned).
- **Production practice and trade-off:** Enforce Strict Serializability (consensus-backed leader/ReadIndex reads or TrueTime commit-wait) whenever external side-channels exist between clients; accept higher cross-node read latency relative to stale-snapshot serializable reads.

## Expert and Niche Boundary Cases

- **New-then-old anomaly between overlapping writer and sequential readers — Trigger:** A slow write `W(1)` spans `[1, 20]` while `R_A` (`[5, 10]`) observes `1` and a strictly later `R_B` (`[12, 15]`) observes `0`. **Observable signal:** WGL linearizability checker rejects the history despite `R_A` and `R_B` both overlapping `W(1)` individually, because placing `R_A` after `W(1)` forces `R_B` after `W(1)` too. **Blast radius:** Breaks monotonicity across clients and violates atomic register semantics even on single-key histories. **Decision/containment rule:** Require readers to perform ABD write-back (or leader ReadIndex confirmation) before returning any newly observed write value. Proof: [`../examples/linearizability-checker.test.ts`](../examples/linearizability-checker.test.ts) › `"Catches new-then-old anomaly across concurrent readers"` — asserts `checkLinearizability` returns `false` for `W(1)[1,20]`, `R(1)[5,10]`, `R(0)[12,15]`.
- **Single-key linearizability passes while cross-key invariants fail — Trigger:** A service checks linearizability independently per key via $P$-compositionality on a multi-key transfer/swap history. **Observable signal:** Each key's projected sub-history $H|_k$ passes WGL while cross-key totals momentarily double-count or lose value during concurrent transactions. **Blast radius:** Application-level invariants spanning two or more keys break silently despite green per-key linearizability tests. **Decision/containment rule:** Apply $P$-compositionality strictly to single-object operations; verify multi-key atomicity and anti-dependency cycles ($G_0/G_1/G_2$) with transactional checkers like Elle. Proof: non-executable — the repository's WGL harness models only a single register without multi-key transaction histories; see [§4](#4-transactional-isolation-vs-distributed-consistency).
- **WGL exponential blowup under high concurrency and stalled requests — Trigger:** Hundreds of concurrent operations overlap a long-stalled or never-returning request on a single hot key, preventing `minRes` from advancing. **Observable signal:** Verification latency and memo-table memory grow super-polynomially ($O(2^n)$) and exhaust checker heap before returning a verdict. **Blast radius:** Automated CI/Jepsen history checks time out and hide real anomalies on hot-key workloads. **Decision/containment rule:** Keep per-key test concurrency small, inject distinct values per write to collapse branching, and split histories at unambiguous quiescent points. Proof: non-executable — the checker verifies small 3-operation traces deterministically rather than benchmarking stalled-request state explosion; see [§5](#5-algorithmic-verification-the-wing-gong-wgl-algorithm).

## Continuity

- **Previous module:** [Module 03: Time, Physical Clocks & Ordering](03-time-clocks-and-ordering.md) establishes physical clock skew, happens-before ordering, and TrueTime intervals referenced in real-time precedence.
- **Next module:** [Module 05: Replication Protocols & Quorums](05-replication-protocols-and-quorums.md) implements Chain Replication, ABD read-repair, and ReadIndex to satisfy the linearizability contract formalized here.
- **Study path:** Stop 2 of 6 (Time & Consistency) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [data-systems · Module 05 §2: The Concurrency Anomaly Hierarchy: Berenson and Adya Frameworks](../../data-systems/modules/05-transactions-acid-and-isolation-levels.md#2-the-concurrency-anomaly-hierarchy-berenson-and-adya-frameworks) owns multi-operation isolation anomalies; this track owns linearizability, session guarantees, and WGL checking.
- **Cross-track ownership:** [dsa · Module 14 §2: Concurrency Primitives and Lock-Free Data Structures](../../../algorithms/dsa/modules/14-parallel-algorithms-concurrency-and-interview-execution.md#2-concurrency-primitives-and-lock-free-data-structures) owns shared-memory linearizability for lock-free structures; this track owns distributed register histories and black-box verification.

## Interview Drill

<details><summary>1. What is the fundamental difference between Linearizability and Sequential Consistency?</summary>

Both require that all nodes observe an identical, valid sequential interleaving of operations. However, **Linearizability** imposes a global real-time constraint: if operation $B$ is invoked after operation $A$ has completed in real time, $A$ must precede $B$ in the sequence. **Sequential Consistency** has no concept of physical real time; it only requires that operations within the same process respect program order. A sequentially consistent system is legally allowed to return days-old data, provided all nodes observe the updates in the identical order.
</details>

<details><summary>2. Why does a quorum system with R + W > N fail to guarantee linearizability by itself?</summary>

While $R + W > N$ ensures that the read quorum overlaps with the write quorum by at least one node (Pigeonhole Principle), overlapping is not sufficient for linearizability. Consider a write $W(x, 1)$ currently updating replicas: it has updated 1 node out of 3.

- Client 1 reads from a quorum including the updated node and observes $1$.
- Client 2 invokes a read _after_ Client 1 has finished. Client 2's quorum hits the 2 nodes that have not yet received the update, observing the old value $0$. Client 2 observed an older value than Client 1 in real time, violating linearizability. To guarantee linearizability, reads must execute an **ABD / Read-Repair** step, writing the newest observed value back to a write quorum before returning.

</details>

<details><summary>3. Can a system provide Causal Consistency during a total network partition?</summary>

Yes. Under the PACELC / availability taxonomy, Causal Consistency belongs to the **Sticky-Available** class. Because causal consistency only requires respecting the happens-before relationship ($\to$) and allows independent concurrent operations ($a \parallel b$) to be merged later, nodes on either side of a network partition can continue to accept reads and writes without coordinating, preserving causality locally.
</details>

<details><summary>4. What is Write Skew, and why does Snapshot Isolation allow it while Serializability prevents it?</summary>

Write Skew occurs when two concurrent transactions read overlapping datasets, verify a joint invariant (e.g. "at least one doctor must be on call"), and make disjoint updates (Doctor $A$ goes off call; Doctor $B$ goes off call). Under **Snapshot Isolation**, each transaction reads a consistent snapshot of the database taken before the transaction began. Because they modify different rows (Doctor $A$ vs Doctor $B$), there are no row-level write-write conflicts, and both commit successfully. However, the final state violates the invariant (zero doctors on call). **Serializability** prevents write skew by detecting read-write dependencies (via Two-Phase Locking or Serializable Snapshot Isolation SSI) and aborting one of the transactions.
</details>

<details><summary>5. Why is linearizability testing NP-complete, and how do verification tools make it practical?</summary>

When operations overlap concurrently in time, their linearization points can be assigned in any order. For $n$ concurrent operations, there are $n!$ potential sequential interleavings that must be searched. Verification tools make this tractable via two principles:

1. **Memoization & Pruning**: The Wing-Gong algorithm caches already-visited pairs of `(remaining_operations, model_state)`, pruning exponential duplicate search subtrees.
2. **P-Compositionality**: Because a system is linearizable if and only if each key is individually linearizable, verification is partitioned across independent keys, turning one intractable $N$-operation search into thousands of tiny, microsecond searches.

</details>

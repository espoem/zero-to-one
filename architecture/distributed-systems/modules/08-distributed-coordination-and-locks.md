# Module 08 — Distributed Coordination, Locks, and Service Primitives

Building distributed applications requires solving higher-level coordination challenges: electing a primary worker, acquiring exclusive access to a shared resource, discovering dynamic microservice instances, and synchronizing parallel processing stages. Because distributed locks and coordination services operate across lossy networks subject to process pauses and physical clock drift, naive lock implementations frequently cause split-brain data corruption. This module explores **Distributed Locks**, Martin Kleppmann's formal critique of **Redlock**, **Storage-Enforced Fencing Tokens**, and coordination primitives in **etcd** and **Apache ZooKeeper**.

---

## 1. The Distributed Lock Problem

In a single operating system, a mutex is backed by atomic CPU primitives (CAS) and kernel futexes: if a thread acquires a lock, memory hardware guarantees mutual exclusion. In a distributed system, a lock must be held by an independent node over a network.

```mermaid
flowchart TD
    subgraph LockPrerequisites["Distributed Lock Requirements"]
        direction TD
        MutualExclusion["1. Mutual Exclusion (Safety):\nAt most one client can hold the lock at any given time."]
        DeadlockFreedom["2. Deadlock Freedom (Liveness):\nIf a lock holder crashes or is partitioned, other clients\nmust eventually be able to acquire the lock (via Leases / TTL)."]
        FaultTolerance["3. Fault Tolerance:\nThe lock service itself must survive node crashes without losing lock state."]
    end
```

---

## 2. The Lease Mechanism and the GC Pause Trap

To guarantee Deadlock Freedom, distributed locks use **Leases** (time-bounded locks). The lock automatically expires after a Time-To-Live (TTL) unless the client sends periodic heartbeat renewals.

### The Stop-The-World GC Vulnerability

In managed runtimes (Java, Node.js, Python, Go), local lease timers cannot guarantee mutual exclusion:

```mermaid
sequenceDiagram
    autonumber
    participant C1 as Client 1 (Worker)
    participant Lock as Lock Service
    participant C2 as Client 2 (Worker)
    participant Store as Shared Storage / DB

    C1->>Lock: 1. Acquire Lock (TTL = 10 seconds)
    Lock-->>C1: 2. Lock Granted
    Note over C1: 3. Client 1 enters a 15-second GC Pause / VM Suspension!
    Note over Lock: 4. 10 seconds elapse -> Lease expires automatically!
    C2->>Lock: 5. Acquire Lock
    Lock-->>C2: 6. Lock Granted to Client 2
    C2->>Store: 7. Client 2 writes data to storage safely
    Note over C1: 8. Client 1 wakes up from GC pause!
    Note over C1: 9. Checks local variable: "I still hold the lock!"
    C1->>Store: 10. Client 1 executes write -> OVERWRITES Client 2!
    Note over Store: CORRUPTION: Split-Brain concurrent writes occurred!
```

---

## 3. The Redlock Critique: Kleppmann vs. Redis

Salvatore Sanfilippo (creator of Redis) proposed **Redlock**, an algorithm for acquiring locks across $N = 5$ independent Redis instances without consensus: a client queries each Redis node sequentially, and if it acquires a majority within a timeout, it assumes the lock is held.

In 2016, Martin Kleppmann published a comprehensive critique (_"How to do distributed locking"_), proving Redlock is unsafe for systems where correctness matters:

```mermaid
flowchart TD
    subgraph RedlockFlaws["Four Fatal Flaws in Redlock"]
        direction TD
        F1["1. Unsynchronized Clocks:\nRedlock assumes clock drift is bounded by small epsilon.\nNTP step adjustments can expire a lease prematurely on one node."]
        F2["2. Process Pauses:\nA client can be paused between acquiring the lock and executing the write,\ncausing concurrent execution after lease expiration."]
        F3["3. Asynchronous Disk Persistence:\nRedis default replication is asynchronous. A master crash-restart\ncan lose a lock key, allowing another client to acquire it immediately."]
        F4["4. Lack of Fencing:\nRedlock returns a random string token that cannot be ordered\nby downstream storage engines."]
    end
```

### Kleppmann's Verdict: What Locks Are For

- **For Efficiency (Optimization)**: If a duplicate execution only wastes CPU work (e.g. rendering an image twice, sending a duplicate email that is acceptable), lightweight Redis locks are sufficient.
- **For Correctness (Safety)**: If a duplicate execution corrupts financial ledgers, customer records, or shared files, **Redlock is unsafe**. You must use a **Consensus-backed coordination engine (etcd, ZooKeeper)** paired with **Fencing Tokens**.

---

## 4. Fencing Tokens: Storage-Level Mutual Exclusion

Because clients cannot prevent unexpected execution delays, safety **must be enforced by the storage layer** that holds the shared resource:

```mermaid
sequenceDiagram
    autonumber
    participant C1 as Client 1
    participant Coord as Consensus Engine (etcd / ZK)
    participant C2 as Client 2
    participant Store as Storage System

    C1->>Coord: Acquire Lock
    Coord-->>C1: Lock Granted with Monotonic Token = 33
    Note over C1: Client 1 pauses (GC / network freeze)
    Note over Coord: Lease expires
    C2->>Coord: Acquire Lock
    Coord-->>C2: Lock Granted with Monotonic Token = 34
    C2->>Store: Write(data, token=34)
    Note over Store: Store updates highestToken = 34. Write accepted!
    Note over C1: Client 1 wakes up and attempts write
    C1->>Store: Write(data, token=33)
    Note over Store: 33 < 34! REJECTED WITH 409 CONFLICT!
```

### Requirements for Fencing Tokens

1. **Monotonically Increasing**: Every successive lock grant must issue a strictly higher integer token ($33, 34, 35, \dots$). Consensus engines (etcd's `raft_index` / `mod_revision`, ZooKeeper's `zxid`) provide this natively.
2. **Storage Enforcement**: The storage service must record the highest token processed so far (`highestTokenSeen`), rejecting any write presenting a token $< \text{highestTokenSeen}$.

---

## 5. Coordination Primitives in etcd and ZooKeeper

Modern cloud architectures implement distributed coordination using consensus-backed key-value stores:

```mermaid
flowchart TD
    subgraph EngineComparison["etcd vs ZooKeeper Coordination Architecture"]
        direction TD
        ETCD["etcd (Raft Engine):\n- Flat key-value keyspace with revisions\n- Leases: Objects attached to time-bounded Lease ID\n- Atomic Transactions: IF (mod_revision == x) THEN (put) ELSE (fail)\n- Watches: Stream key mutation events in real time"]
        ZK["Apache ZooKeeper (ZAB Engine):\n- Hierarchical tree filesystem of znodes\n- Ephemeral znodes: Automatically deleted when client session disconnects\n- Sequential znodes: Appends auto-incrementing integer suffix (lock-000001)\n- Watchers: One-time notification triggers"]
    end
```

### Implementing Fair Distributed Locks without Thundering Herds

A naive distributed lock broadcasts an event to thousands of waiting nodes when a lock is released, causing a catastrophic **Thundering Herd** CPU spike.

- **The Solution (ZooKeeper Lock Queue)**:
  1. Each client creates an **Ephemeral Sequential** node: `/locks/resource-lock-000001`.
  2. The client lists all children of `/locks`.
  3. If its node has the smallest sequence number, it holds the lock!
  4. If not, the client **watches only the node with the immediately preceding sequence number** (Node 2 watches Node 1, Node 3 watches Node 2).
  5. When Node 1 releases, only Node 2 wakes up in $O(1)$ time!

```mermaid
flowchart LR
    direction LR
    subgraph LockQueue["ZooKeeper Fair Lock Queue"]
        N1["/lock-001\n(Active Lock Holder)"]
        N2["/lock-002\n(Watches lock-001)"]
        N3["/lock-003\n(Watches lock-002)"]
        N1 -.->|"When N1 deleted, only N2 wakes up"| N2
        N2 -.->|"When N2 deleted, only N3 wakes up"| N3
    end
```

![Fair Ephemeral Lock Queue and Monotonic Fencing Tokens Animation](../assets/08-fair-queue-lock-fencing-animated.svg)

_Step-by-step mechanics:_ (1) In a ZooKeeper/etcd fair lock queue, each waiter creates an ephemeral sequential node and watches only its immediate predecessor, eliminating thundering herds with $O(1)$ wakeups. (2) When Client 1 acquires `token=33` and enters a 15-second GC pause past the 10-second lease TTL, Client 2 acquires `token=34` and advances storage `highestTokenSeen = 34`. (3) When Client 1 resumes and submits a stale write with `token=33`, the storage layer rejects `33 < 34` with `409 Conflict`.

---

## 6. Distributed Barriers and Service Discovery

### Distributed Barrier

A coordination pattern where $N$ independent worker nodes must complete Phase 1 before any node is permitted to proceed to Phase 2:

- Workers register by creating an ephemeral child node under `/barrier/node_i`.
- Each worker sets a watch on `/barrier`.
- When the number of registered children reaches $N$, the coordinator creates `/barrier/ready`.
- The watch fires on all nodes simultaneously, allowing workers to proceed to Phase 2.

### Service Discovery

In dynamic container environments (Kubernetes), IP addresses churn constantly.

- Instances register by creating an ephemeral key (`/services/payment-service/<ip>:<port>`) with a 10-second lease renewal heartbeat.
- API Gateways watch the `/services/payment-service/` prefix.
- If an instance crashes, its lease expires, the key is removed, and the gateway automatically reroutes traffic away from the dead instance within seconds.

---

<!-- algorithm: FAIR_LOCK_ACQUIRE_RELEASE lib=../examples/lib/lock-queue.ts#DistributedLockQueue -->

```text
FAIR_LOCK_ACQUIRE_RELEASE(queue, notifications, clientId, op)
1  // invariant: queue is sorted by strictly increasing seq; at most one client (queue[0]) holds the lock
2  if op = ACQUIRE
3      seq <- queue.sequenceCounter + 1; queue.sequenceCounter <- seq
4      append (clientId, seq) to queue
5      return (queue[0].clientId = clientId, seq)
6  if op = WATCH_PREDECESSOR
7      idx <- index of clientId in queue
8      if idx <= 0 then return false
9      notifications[queue[idx - 1].clientId] <- wakeup(clientId)
10     return true
11 if op = RELEASE
12     if queue is empty or queue[0].clientId != clientId then return false
13     remove queue[0]
14     if clientId in notifications
15         invoke and delete notifications[clientId]
16     return true
```

Each waiter registers a one-shot watch exclusively on its immediate predecessor `queue[idx - 1]`. When `queue[0]` releases, removing the head and invoking only `notifications[clientId]` guarantees FIFO lock ownership with strictly $O(1)$ wakeups per release instead of $O(N)$ broadcast wakeups. Acquire and release run in $O(1)$ amortized time (with a deque/linked list; $O(N)$ on array `shift()` and `findIndex()`); space complexity is $O(W)$ for $W$ active waiters.

**Optimizations:** Replacing the array queue with an ordered map or doubly-linked list indexed by `clientId` turns `watchPredecessor` and `release` from $O(W)$ into $O(1)$, trading extra pointer memory per waiter. Deleting a middle waiter's crashed ephemeral node triggers only its single successor to re-watch `idx - 1`, preserving $O(1)$ notification fan-out.

Runnable implementations: TypeScript [`DistributedLockQueue`](../examples/lib/lock-queue.ts), Python [`DistributedLockQueue`](../examples/python/lib/lock_queue.py), Scala [`DistributedLockQueue`](../examples/scala/lib/LockQueue.scala).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Missing Predecessor Cleanup Creates Dead Watch Gap**

- **Naive assumption / failure mode:** A lock client assumes its `watchPredecessor` target remains alive until explicitly released and never retries lookup if the predecessor node vanishes between `listChildren()` and `watch()`.
- **Mechanism and observable signal:** If predecessor `lock-002` crashes and its ephemeral node disappears right before `lock-003` attaches a watch, the watch returns `NoNode` immediately; a client that ignores or swallows `NoNode` hangs forever holding zero active watches while `lock-003` never acquires the lock (`queue_wait_time` climbs unboundedly with idle lock holder).
- **Production practice and trade-off:** Always loop back to `listChildren()` whenever `watch()` reports `NoNode`, re-checking whether the client is now at `queue[0]` or attaching to the new predecessor; this closes the TOCTOU window at the cost of one extra read round-trip during concurrent crashes.

**Case 2: etcd Watch Compaction Breaking Long-Lived Lock Coordinators**

- **Naive assumption / failure mode:** A coordination client reconnects after a long partition and resumes watching from its last saved `mod_revision`, assuming etcd retains revision history indefinitely.
- **Mechanism and observable signal:** Periodic etcd compaction purges revisions older than the compaction watermark; the client's watch stream terminates immediately with `ErrCompacted` (`mvcc: required revision has been compacted`), stalling lock failover and service-discovery updates if unhandled.
- **Production practice and trade-off:** On `ErrCompacted`, perform a full snapshot `Get` of the lock/service prefix at the current cluster revision and restart the watch from `header.revision + 1`; this bounds etcd MVCC storage size while requiring idempotent reconciliation in every watcher.

## Expert and Niche Boundary Cases

- **Immediate-successor wakeup eliminates thundering herds on FIFO release — Trigger:** Three clients (`client_1`, `client_2`, `client_3`) enqueue sequentially, with `client_2` watching `client_1` and `client_3` watching `client_2`; `client_1` releases. **Observable signal:** `client2Woken` flips `true` and `currentHolder` becomes `'client_2'`, while `client3Woken` stays `false` until `client_2` releases. **Blast radius:** Broadcasting release notifications to all waiters causes $O(W^2)$ metadata read storms against ZooKeeper/etcd when $W$ is large. **Decision/containment rule:** Always watch only the immediately preceding sequential entry rather than the parent lock prefix. Proof: [`../examples/lock-queue.test.ts`](../examples/lock-queue.test.ts) › `"Sequential lock queue guarantees FIFO fairness without thundering herds"` — asserts `client2Woken === true`, `client3Woken === false`, and `currentHolder === 'client_2'` after `client_1` releases (companion bounded spec `08-lock-queue.tla.ts` checks FIFO wakeup safety across all phases).
- **Double-check omission lets non-owner release active lock — Trigger:** A paused former holder executes an unconditional `delete` after its lease expired and another client re-acquired the lock. **Observable signal:** `lock.currentHolder` drops to the wrong client or `null` while the new holder is still executing inside the critical section. **Blast radius:** Mutual exclusion breaks immediately across two live workers without even waiting for storage writes. **Decision/containment rule:** Guard every release with owner verification (`queue[0].clientId === clientId` or etcd `If(mod_revision == myRev) Delete`) plus downstream storage fencing tokens. Proof: non-executable — the lock-queue test exercises only owner-initiated releases without testing a non-owner release attempt; see [§5](#5-coordination-primitives-in-etcd-and-zookeeper).
- **Session keepalive skew under split brain deletes live ephemeral key — Trigger:** A healthy client can reach a Kubernetes API node or proxy, yet its heartbeat TCP stream to the ZooKeeper/etcd leader stalls beyond the session TTL. **Observable signal:** The coordination service expires the lease and deletes the ephemeral lock znode while the client process remains alive and reports healthy local metrics. **Blast radius:** Simultaneous lock ownership between old and new holders for the entire overlap window. **Decision/containment rule:** Combine monotonic client-side lease-expiration self-abort with storage-side fencing tokens derived from `mod_revision` or `zxid` so late writes always fail closed. Proof: non-executable — session-timeout expiration and TCP keepalive stalls are outside the in-memory lock queue suite; see [§2](#2-the-lease-mechanism-and-the-gc-pause-trap).

## Continuity

- **Previous module:** [Module 07: Raft Consensus Deep Dive](07-raft-consensus-deep-dive.md) supplies the replicated state machine behind etcd and Raft-based coordination services.
- **Next module:** [Module 09: Distributed Transactions & Atomic Commit](09-distributed-transactions-and-atomic-commit.md) extends coordination from single-resource exclusion to multi-resource atomic commit and sagas.
- **Study path:** Stop 4 of 6 (Consensus & Coordination) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [redis · Module 07 §2: Distributed locks](../../../technologies/redis/modules/07-coordination-rate-limits-locks-and-idempotency.md#2-distributed-locks) owns Redis Redlock/Lua lock commands; this track owns Kleppmann's safety critique, fencing tokens, and fair sequential lock queues.
- **Cross-track ownership:** [data-systems · Module 07 §5: Distributed Consensus: Paxos, Raft, and Distributed Lock Warnings](../../data-systems/modules/07-replication-mechanics-and-consensus.md#5-distributed-consensus-paxos-raft-and-distributed-lock-warnings) cross-links lock hazards from storage replication; this track owns the coordination protocols and proofs.

## Interview Drill

<details><summary>1. Why is Redlock insufficient for mission-critical storage writes where correctness is non-negotiable?</summary>

Redlock relies on two invalid assumptions: synchronized physical clocks and bounded execution times. If a process experiences a stop-the-world garbage collection pause or hypervisor CPU throttling after acquiring a lock, its lease can expire without the client's knowledge. Another client can acquire the lock and write to storage. When the first process resumes, it executes its write, corrupting data. Because Redlock tokens are opaque strings that cannot be ordered by storage engines, downstream storage cannot detect or reject stale writes.
</details>

<details><summary>2. How do fencing tokens guarantee safety even if a client holds a stale lock and attempts to write?</summary>

Fencing tokens move enforcement from the client to the storage service. The lock service issues a monotonically increasing integer token with every lease grant. Downstream storage tracks the highest token it has accepted. If a paused client resumes and submits a write with an older token, the storage engine detects that `token < highest_token` and immediately aborts the write with an error, preventing silent data corruption.
</details>

<details><summary>3. In ZooKeeper, how does watching the preceding sequential znode eliminate the Thundering Herd problem?</summary>

In a naive implementation, all waiting clients set a watch on the main lock znode. When the lock is released, all waiting nodes wake up simultaneously, overwhelming ZooKeeper with thousands of concurrent read requests. By using sequential znodes, each candidate watches only the znode immediately preceding its own number in the queue. When the active lock is deleted, exactly one client (the next in line) receives a notification, ensuring $O(1)$ network and CPU overhead.
</details>

<details><summary>4. What is the difference between an Ephemeral znode in ZooKeeper and a standard Persistent znode?</summary>

- **Persistent znode**: Remains in the ZooKeeper tree permanently until an explicit `delete` API call removes it.
- **Ephemeral znode**: Bound to the active client session that created it. If the client disconnects or fails to send heartbeats within the session timeout period, ZooKeeper automatically deletes the znode. This makes ephemeral znodes ideal for leader election, membership tracking, and distributed locks.

</details>

<details><summary>5. How does etcd implement distributed locks using its revision and transaction (Txn) APIs?</summary>

In etcd, every write operation increments a global 64-bit integer called `mod_revision`. A client creates a key with a time-bounded Lease. It then executes an atomic transaction: `IF (create_revision == 0) THEN (put key with lease) ELSE (get key)`. If successful, the client's key has the lowest `mod_revision`. The client uses `mod_revision` as its fencing token. Waiting clients set a watch on the key prefix to observe releases.
</details>

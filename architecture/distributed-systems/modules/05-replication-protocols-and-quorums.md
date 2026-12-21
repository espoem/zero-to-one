# Module 05 — Replication Protocols, Quorum Systems, and State Machine Replication

Replication copies data across multiple physical machines to provide fault tolerance, high availability, and geographic locality. However, keeping replicas synchronized in the presence of network partitions, hardware crashes, and concurrent updates is among the hardest challenges in computer systems. This module covers **Primary-Backup Replication**, **Chain Replication (CRAQ)**, **Quorum Systems**, why naive $R + W > N$ fails linearizability, the formal **ABD Register Protocol**, **State Machine Replication (SMR)**, and linearizable read strategies (**ReadIndex**, **Lease Reads**, and **Follower Reads**).

---

## 1. Primary-Backup Replication

In **Primary-Backup** (leader-follower) replication, a single designated node (the Primary) processes all write mutations, serializes them into an ordered log, and streams the updates to Backup replicas.

```mermaid
flowchart TD
    subgraph PrimaryBackup["Primary-Backup Variants"]
        direction TD
        Sync["Synchronous Replication:\nPrimary blocks until all backups acknowledge write.\n- RPO = 0 (Zero data loss on leader crash)\n- High write latency, vulnerable to slowest backup!"]
        Async["Asynchronous Replication:\nPrimary commits locally and replies to client immediately;\nstreams updates asynchronously.\n- Low latency, high throughput\n- RPO > 0 (Risk of data loss if leader crashes before replication)"]
        SemiSync["Semi-Synchronous Replication (Postgres/MySQL):\nPrimary waits for at least ONE backup to acknowledge\nbefore returning to client."]
    end
```

### The Failover Dilemma: Split-Brain

If the Primary experiences a network partition or a long GC pause, backups may declare the leader dead and promote a new Primary. If the old Primary recovers and continues accepting writes while the new Primary accepts conflicting writes, the system enters **Split-Brain**. Recovering requires consensus algorithms to enforce that at most one primary can hold authority in any epoch.

---

## 2. Chain Replication and CRAQ

Introduced by Robbert van Renesse and Fred B. Schneider in 2004, **Chain Replication** organizes replicas into a linear pipeline:

```mermaid
flowchart LR
    direction LR
    ClientWrite["Client Write Request"] --> Head["Head Node"]
    Head -->|"Replicate"| Mid1["Middle Node 1"]
    Mid1 -->|"Replicate"| Tail["Tail Node"]
    Tail -->|"ACK / Response"| ClientWrite

    ClientRead["Client Read Request"] --> Tail
    Tail -->|"Linearizable Result"| ClientRead
```

### Invariants of Chain Replication

1. **Writes**: Clients send all write requests to the **Head**. The Head executes the write, pushes it down the chain through middle nodes, and the **Tail** commits the write, sending the response to the client.
2. **Reads**: Clients send all read requests strictly to the **Tail**.
3. **Linearizability Guarantee**: Because the Tail processes all reads and is the final node to commit writes, any write acknowledged to a client has already reached the Tail. Therefore, all subsequent reads observed at the Tail are guaranteed to reflect that write in real time, achieving **Linearizability** with minimal coordination overhead.

### CRAQ: Chain Replication with Apportioned Queries

In standard Chain Replication, the Tail becomes a read bottleneck. **CRAQ** (Terrace & Freedman, 2009) allows **all nodes** (Head, Middle, Tail) to serve reads directly:

- Each node stores multiple object versions marked as **CLEAN** or **DIRTY**.
- When an update arrives: the node marks the new version as `DIRTY`.
- If a read arrives for an object with state `CLEAN`, the node serves it immediately.
- If a read arrives for an object with state `DIRTY`, the node queries the Tail for the latest committed version number, serving the linearizable response without routing the full payload through the Tail.

---

## 3. Quorum Systems and the ABD Protocol

A **Quorum System** replicates data across $N$ nodes without a designated primary, using subsets of nodes to coordinate reads and writes.

```mermaid
flowchart LR
    direction LR
    subgraph QuorumIntersection["Quorum Overlap (R + W > N)"]
        W["Write Quorum (W nodes)"]
        R["Read Quorum (R nodes)"]
        Overlap["Overlap: At least 1 node in common!\n(Pigeonhole Principle)"]
        W -.-> Overlap
        R -.-> Overlap
    end
```

### Why $R + W > N$ Fails Linearizability

It is widely believed that $R + W > N$ guarantees strong consistency. **This is false.** Quorum overlap guarantees that a read quorum observes the newest write, but it does _not_ guarantee Linearizability due to concurrent or partial writes:

```mermaid
sequenceDiagram
    autonumber
    participant C1 as Writer (Client 1)
    participant N1 as Node 1
    participant N2 as Node 2
    participant N3 as Node 3
    participant C2 as Reader A (Client 2)
    participant C3 as Reader B (Client 3)

    Note over C1: Write W(x, 1) with W=2, N=3
    C1->>N1: write(x, 1) -> OK
    Note over C1: Packet to N2 is delayed in flight!

    Note over C2: Reader A queries Quorum {N1, N3}
    C2->>N1: read() -> 1 (newer)
    C2->>N3: read() -> 0 (older)
    Note over C2: Reader A picks newest value: 1
    Note over C2: Reader A completes and returns 1!

    Note over C3: Reader B queries Quorum {N2, N3} AFTER Reader A completed!
    C3->>N2: read() -> 0 (older)
    C3->>N3: read() -> 0 (older)
    Note over C3: Reader B picks newest value: 0!
    Note over C3: VIOLATION: Reader B saw older data after Reader A saw newer data!
```

### The ABD Protocol (Attiya, Bar-Noy, Dolev 1995)

To fix this anomaly, the **ABD Protocol** introduces a mandatory **Read-Repair** phase during reads:

1. **Write Phase**:
   - Query a read quorum to discover the highest version number $v_{\max}$.
   - Send `write(val, v_max + 1)` to a write quorum $W$.
2. **Read Phase (Two Steps)**:
   - Query a read quorum $R$ to collect values and timestamps; identify the highest timestamped value $(v, \text{val})$.
   - **Crucial Step**: Write $(v, \text{val})$ back to a write quorum $W$ _before_ returning to the client!
   - Writing back guarantees that any subsequent reader will overlap with the newly repaired quorum, mathematically preserving Linearizability.

---

## 4. State Machine Replication (SMR)

Formulated by Leslie Lamport (1978) and generalized by Fred B. Schneider (1990), **State Machine Replication (SMR)** is the universal paradigm for building fault-tolerant distributed services (Raft, Paxos, Spanner).

```mermaid
flowchart TD
    subgraph SMR_Principle["State Machine Replication Axiom"]
        direction TD
        Deterministic["Deterministic State Machine:\nGiven initial state S_0 and input sequence e_1, e_2, ..., e_k,\nthe final state S_k is 100% deterministic."]
        ReplicatedLog["Distributed Replicated Log:\nConsensus protocol guarantees identical log entries\nin the exact identical sequence across all replicas."]
        Deterministic --> Engine["SMR Execution Engine"]
        ReplicatedLog --> Engine
        Engine --> Identity["All replicas transition to the identical final state S_k!"]
    end
```

If $N$ replicas apply the exact same sequence of transitions to a deterministic state machine, their internal states will remain identical forever. The entire problem of distributed fault tolerance reduces to: **how to maintain an identical replicated log of commands across all nodes**.

---

## 5. Linearizable Read Strategies in SMR

In a leader-based SMR system (e.g. Raft or etcd), processing reads through the full consensus log (writing a no-op log entry) consumes excessive disk I/O and network bandwidth. However, **serving reads locally from the leader's RAM is dangerous**: during a network partition, a deposed leader may continue serving stale reads before realizing it has been replaced.

```mermaid
flowchart TD
    subgraph ReadStrategies["Linearizable Read Strategies in Leader SMR"]
        direction TD
        ConsensusRead["1. Log Entry Consensus:\nLeader commits a read dummy entry through Raft log.\n- 100% linearizable, but heavy disk I/O & latency."]
        ReadIndex["2. ReadIndex Protocol:\nLeader records current commitIndex as readIndex;\nsends heartbeat to a quorum to verify it is still the legitimate leader.\nOnce quorum confirms, waits until state machine reaches readIndex,\nthen serves read from RAM in O(1)!"]
        LeaseRead["3. Lease Reads:\nLeader acquires a time-bounded physical clock lease from followers.\nServes reads from RAM without heartbeat if clock < leaseExpiry.\n(Requires bounded physical clock drift)."]
        FollowerRead["4. Follower Reads:\nFollower queries leader for latest readIndex;\nwaits for its local state machine to catch up to readIndex;\nserves read locally, offloading leader bandwidth."]
    end
```

![Chain Replication (CRAQ), ABD Register, and SMR ReadIndex / Lease Animation](../assets/05-chain-craq-abd-readindex-animated.svg)

_Step-by-step mechanics:_ (1) In Chain Replication and CRAQ, writes propagate from Head through Middle (`DIRTY`) to Tail (`CLEAN`), while `DIRTY` reads check Tail's committed version and `CLEAN` reads scale across all replicas. (2) In leaderless quorums ($R+W>N$), the ABD protocol repairs partial writes by writing the max observed `(v, val)` back to a write quorum $W$ before returning. (3) In leader SMR, `ReadIndex` verifies leadership via a heartbeat quorum before reading RAM at `applied >= readIndex`, whereas `Lease Reads` trade clock-drift sensitivity for 0-RTT reads.

---

<!-- algorithm: ABD_READ_WITH_REPAIR lib=../examples/lib/replication-quorums.ts#AbdRegister -->

```text
ABD_READ_WITH_REPAIR(replicas, readQuorum, repairQuorum)
1  maxVer <- -1; maxVal <- 0
2  for each idx in readQuorum
3      // invariant: (maxVer, maxVal) holds the highest version observed across visited indices of readQuorum
4      if replicas[idx].version > maxVer
5          maxVer <- replicas[idx].version; maxVal <- replicas[idx].val
6  for each idx in repairQuorum
7      // invariant: every visited replica in repairQuorum has version >= maxVer
8      if replicas[idx].version < maxVer
9          replicas[idx].version <- maxVer; replicas[idx].val <- maxVal
10 return maxVal
```

Because `readQuorum` and `repairQuorum` are majority sets ($R, W > N/2$), any subsequent reader's majority quorum intersects `repairQuorum` in at least one replica whose version is now $\ge \text{maxVer}$, preventing new-then-old regressions across completed reads. Time complexity is $O(R + W)$ messages ($2$ RTTs); space complexity is $O(1)$ auxiliary per read.

**Optimizations:** Skipping the write-back phase when all respondents in `readQuorum` already report the identical `maxVer` (the "fast read" path) reduces read latency from $2$ RTTs to $1$ RTT in the steady state, trading away nothing on safety because a unanimous majority already guarantees overlap with every future read quorum.

Runnable implementations: TypeScript [`AbdRegister`](../examples/lib/replication-quorums.ts), Python [`AbdRegister`](../examples/python/lib/replication_quorums.py), Scala [`AbdRegister`](../examples/scala/lib/ReplicationQuorums.scala).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: CRAQ Read Amplification Under Hot Writes**

- **Naive assumption / failure mode:** Operators switch from classic Chain Replication to CRAQ assuming every non-tail node will absorb hot-key reads locally with zero Tail traffic.
- **Mechanism and observable signal:** Under high write rates to a small set of keys, entries remain `DIRTY` while updates traverse the chain; every read hitting a `DIRTY` key triggers an extra version-check RPC to the Tail, raising Tail QPS and p99 read latency above single-hop Chain Replication (visible as elevated `dirty_read_tail_checks` metrics).
- **Production practice and trade-off:** Route hot frequently-mutated keys directly to the Tail (or use bounded-staleness reads where tolerable) while reserving CRAQ offloading for read-mostly keys; this protects the Tail from double-hop bursts while accepting slight read skew toward Tail capacity.

**Case 2: Lease Reads Serving Stale Data After Hypervisor Pause**

- **Naive assumption / failure mode:** A Raft cluster enables physical-clock Lease Reads to remove the heartbeat RTT on linearizable reads, assuming VM vCPU scheduling pauses stay shorter than the lease window.
- **Mechanism and observable signal:** A noisy neighbor or live-migration freeze suspends the old leader past its lease expiration; followers elect a new leader and commit newer writes, while the old leader briefly wakes up and serves pre-freeze RAM values (`last_applied < current_commit_index` relative to the new term) until it observes a higher-term RPC.
- **Production practice and trade-off:** Default to `ReadIndex` (majority heartbeat quorum confirmation) across virtualized clouds where pause bounds are unverified, enabling Lease Reads only with monotonic timers, Check-Quorum, and strict clock-drift guardrails; this trades 1 intra-region RTT of read latency for immunity to pause-induced stale reads.

## Expert and Niche Boundary Cases

- **Partial write plus naive quorum read causes new-then-old regression — Trigger:** Writer updates only node `0` (`N=3, R=W=2`), then Reader 1 queries `{0, 1}` (returning `1`) and a strictly later Reader 2 queries `{1, 2}` (returning `0`). **Observable signal:** Client-observed register values regress from `1` back to `0` despite $R + W = 4 > 3$. **Blast radius:** Breaks atomic/linearizable semantics for single-writer multi-reader stores even without node crashes. **Decision/containment rule:** Execute the ABD write-back phase to a write quorum before returning from any read (or adopt the unanimous-quorum fast-read optimization). Proof: [`../examples/replication-quorums.test.ts`](../examples/replication-quorums.test.ts) › `"Naive quorum without read-repair demonstrates new-then-old anomaly"` — asserts `readNaive([0, 1]) === 1` followed by `readNaive([1, 2]) === 0` (companion bounded spec `05-abd-register.tla.ts` checks no regression after repair).
- **Tail replacement race in Chain Replication drops acknowledged reads — Trigger:** The chain Tail crashes immediately after sending a write ACK or before confirming reconfiguration, and the coordinator promotes the penultimate node before confirming it holds the exact committed tail suffix. **Observable signal:** Clients briefly read pre-failover values or miss acknowledged tail writes immediately following chain reconfiguration. **Blast radius:** Silent read regression across all keys mapped to the recovering chain until the new Tail catches up. **Decision/containment rule:** Route chain membership transitions through a consensus-backed configuration manager that promotes only the penultimate node guaranteed to have seen every write forwarded to the old Tail. Proof: non-executable — the chain model in `../examples/` runs a static 3-node in-memory chain without Tail crash-failover; see [§2](#2-chain-replication-and-craq).
- **Follower ReadIndex lag stalls read latency during snapshot install — Trigger:** A client performs a Follower Read while the follower is installing a large snapshot or lagging behind the leader's `readIndex`. **Observable signal:** Follower-read latency spikes sharply while local `lastApplied < readIndex` waits block indefinitely or time out. **Blast radius:** Local-read offload turns into tail-latency amplification and connection-pool saturation on slow followers. **Decision/containment rule:** Bound the follower wait budget and redirect reads to the leader or another caught-up replica once lag exceeds the read timeout threshold. Proof: non-executable — follower catch-up and snapshot stalls are not modeled in the local register suite; see [§5](#5-linearizable-read-strategies-in-smr).

## Continuity

- **Previous module:** [Module 04: Consistency Models & Linearizability](04-consistency-models-and-linearizability.md) defines the Herlihy-Wing contract verified on replicated registers here.
- **Next module:** [Module 06: Consensus Foundations, Paxos & ZAB](06-consensus-foundations-and-paxos.md) replaces fixed-chain/single-writer replication with general fault-tolerant consensus over arbitrary failures.
- **Study path:** Stop 3 of 6 (Replication & Quorums) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [data-systems · Module 07 §2: Quorum Consensus Mathematics: $W + R > N$](../../data-systems/modules/07-replication-mechanics-and-consensus.md#2-quorum-consensus-mathematics-w--r--n) owns storage-level quorum configuration trade-offs; this track owns the formal ABD proof, Chain Replication/CRAQ, and SMR ReadIndex/Lease strategies.
- **Cross-track ownership:** [system-design · Module 16 §3: Tunable Quorums and Why W + R > N Is Not Linearizability](../../system-design/modules/16-distributed-key-value-store.md#3-tunable-quorums-and-why-w--r--n-is-not-linearizability) composes tunable quorums in KV system design; this track owns the protocol invariant and executable proof.

## Interview Drill

<details><summary>1. In Chain Replication, why does serving reads strictly from the Tail guarantee linearizability?</summary>

In Chain Replication, writes must flow through the entire chain (Head $\to$ Middle $\to$ Tail) before the client receives an acknowledgment. If a client has received confirmation that a write succeeded, that write has already been applied at the Tail. Because all subsequent reads are routed strictly to the Tail, the Tail will immediately return that write or a newer write, strictly satisfying the real-time precedence requirement of Linearizability.
</details>

<details><summary>2. Why does the ABD protocol require a two-phase read (read followed by write-back)?</summary>

In a quorum system without a single leader, a concurrent write might only have reached a minority of nodes when the writer pauses or crashes. If Client 1 reads from a quorum that hits one of these updated nodes, it learns the new value. If Client 1 simply returned that value, a subsequent Client 2 might query a different quorum that misses the updated node and returns the old value (time travel!). By forcing Client 1 to write the new value back to a full write quorum before returning, Client 1 guarantees that all future quorum reads will observe the new value.
</details>

<details><summary>3. What is the ReadIndex optimization in Raft, and what failure does it prevent?</summary>

The ReadIndex optimization allows a Raft leader to serve reads from RAM without writing entries to disk. It prevents stale reads caused by network partitions: if a leader is partitioned from the majority, a new leader may be elected elsewhere. If the old leader served reads directly from RAM, it would return stale data. With ReadIndex, the leader records its `commitIndex`, sends a round of heartbeat messages to a majority of nodes to confirm it is still the valid leader, waits for its local state machine to apply up to that `commitIndex`, and only then serves the read.
</details>

<details><summary>4. What are the operational trade-offs of Lease Reads compared to ReadIndex?</summary>

- **ReadIndex**: Requires a network roundtrip of heartbeats to a majority for every batch of read operations. It is completely safe under arbitrary clock drift or VM pauses, but adds network roundtrip latency.
- **Lease Reads**: Allows the leader to serve reads immediately from memory with zero network messages as long as its physical clock lease has not expired. It achieves ultra-low latency, but relies on bounded physical clock drift: if a leader experiences a severe clock jump or a long hypervisor pause, it may serve stale reads.

</details>

<details><summary>5. How does CRAQ allow non-tail nodes to serve linearizable reads without overloading the tail?</summary>

CRAQ assigns a status of `CLEAN` or `DIRTY` to object versions on each node. When an update is propagating down the chain, intermediate nodes mark the new version as `DIRTY`. If a node receives a read request for an object whose latest version is `CLEAN`, it can serve the read locally with zero network overhead. If the object is `DIRTY`, it sends a tiny lightweight version-query probe to the Tail to determine which version is officially committed, offloading payload bandwidth from the Tail.
</details>

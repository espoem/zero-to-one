# Module 07: Replication Topologies, Quorum Mechanics, and Distributed Consensus

Replication is the practice of maintaining copies of the same data across multiple distinct physical nodes connected via a network. Data systems replicate information for three primary architectural reasons: **high availability** (ensuring the system continues serving queries if one or more hardware machines fail), **latency reduction** (placing data geographically proximate to end users), and **read scale-out** (distributing query load across multiple replica nodes). However, because network links are fundamentally asynchronous and subject to variable delays, packet loss, and partitions, replication introduces profound consistency trade-offs.

---

## 1. Replication Architectures: Single-Leader, Multi-Leader, and Leaderless

```mermaid
graph TD
    subgraph ReplicationArchitectures["Replication Architectures"]
        subgraph SingleLeader["Single-Leader (Primary / Replica)"]
            L1["Primary (Write Leader)"] -->|"Replication Stream"| F1["Follower 1 (Read Only)"]
            L1 -->|"Replication Stream"| F2["Follower 2 (Read Only)"]
        end
        subgraph MultiLeader["Multi-Leader (Active-Active Multi-Datacenter)"]
            ML1["Leader DC East (Reads/Writes)"] <-->|"Cross-DC Async Sync"| ML2["Leader DC West (Reads/Writes)"]
        end
        subgraph Leaderless["Leaderless (Dynamo-Style Quorum)"]
            C["Client Coordinator"] --> N1["Node 1"]
            C --> N2["Node 2"]
            C --> N3["Node 3"]
        end
    end
```

### 1. Single-Leader Replication (Leader / Follower)

- **Role Separation**: All write mutations (`INSERT`, `UPDATE`, `DELETE`) are directed exclusively to a single designated node: the **Primary (Leader)**. The leader writes changes to its local storage and streams change records to **Followers (Replicas)**.
- **Read Distribution**: Read queries can be executed against any replica, providing horizontal read scalability.
- **Limitation**: The single leader is an architectural bottleneck for write throughput. If the leader fails, the cluster must execute a leader election before writes can resume.

### 2. Multi-Leader Replication (Active-Active)

- **Mechanics**: Multiple nodes concurrently accept client write operations, typically distributed across distinct geographical data centers to ensure sub-millisecond local write latencies.
- **The Conflict Resolution Dilemma**: If user Alice updates a profile on Leader US-East while user Bob updates the same profile on Leader EU-West concurrently, both writes succeed locally. When changes replicate asynchronously across the Atlantic, the cluster encounters a **write-write conflict**.
  - **Last-Write-Wins (LWW)**: Orders writes using physical wall-clock timestamps (NTP). High risk of silent data loss due to clock skew.
  - **Conflict-Free Replicated Data Types (CRDTs)**: Mathematically structured data types (e.g. PN-Counters, Observed-Removed Sets) whose merge operators are commutative, associative, and idempotent ($A \cup B = B \cup A$).

### 3. Leaderless Replication (Dynamo-Style Quorums)

- **Pioneered by Amazon Dynamo (2007)** (Apache Cassandra, ScyllaDB, Amazon DynamoDB).
- Clients write directly to multiple replica nodes in parallel without any centralized coordinator node acting as a single leader.

---

## 2. Quorum Consensus Mathematics: $W + R > N$

In a leaderless system configured with replication factor $N$ (the total number of replica nodes storing a given key), client operations specify write and read quorums:

```mermaid
graph TD
    subgraph QuorumOverlap["Quorum Overlap Guarantee (N = 5, W = 3, R = 3)"]
        subgraph TotalNodes["Total Replica Nodes (N = 5)"]
            N1["Node 1: Version 2 (Written)"]
            N2["Node 2: Version 2 (Written)"]
            N3["Node 3: Version 2 (Overlap!)"]
            N4["Node 4: Version 1 (Stale)"]
            N5["Node 5: Version 1 (Stale)"]
        end
        WriteSet["Write Quorum (W = 3): Nodes 1, 2, 3"]
        ReadSet["Read Quorum (R = 3): Nodes 3, 4, 5"]
    end
```

### The Strict Quorum Condition

To guarantee that every read operation observes the most recent committed write:

$$W + R > N$$

Where:

- $N$ is the replication factor.
- $W$ is the write quorum (the number of positive acknowledgments required for a write to be considered committed).
- $R$ is the read quorum (the number of replica nodes queried in parallel during a read).

By the **Pigeonhole Principle**, any subset of size $W$ and any subset of size $R$ must intersect in at least one node:

$$\text{Overlap} = (W + R) - N \ge 1$$

At least one node in the read set is guaranteed to possess the most up-to-date version of the record. The client compares timestamps or version vectors across the $R$ responses and selects the highest version.

### Read Repair and Anti-Entropy

Leaderless engines maintain replica consistency through two background mechanisms:

1. **Read Repair**: When a client issues a quorum read ($R = 3$) and observes that Node 1 and Node 2 return version 5 while Node 3 returns stale version 4, the client (or coordinator) serves version 5 to the application and asynchronously sends an update to Node 3 to write version 5.
2. **Sloppy Quorums and Hinted Handoff**: If a network partition isolates several primary replica nodes, the system accepts writes by storing temporary "hints" on reachable non-designated neighbor nodes. Once the network partition heals, the neighbor forwards the hinted writes back to the primary replicas.

<!-- algorithm: QUORUM_READ_REPAIR lib=../examples/lib/replication-quorum.ts#QuorumCluster -->

```text
QUORUM_READ_REPAIR(key, R, targets, enableRepair)
1  responses <- empty list
2  for each node in targets
3      // invariant: responses contains at most R (node, record) observations
4      append (node, node.read(key)) to responses
5      if length(responses) = R then break
6  if length(responses) < R then error "read quorum failed"
7  highest <- NIL
8  for each (_, rec) in responses
9      if rec != NIL and (highest = NIL or rec.version > highest.version)
10         highest <- rec
11 if enableRepair and highest != NIL
12     for each (node, rec) in responses
13         if rec = NIL or rec.version < highest.version
14             node.write(key, highest.value, highest.version)
15 return highest
```

**Complexity:** $O(R)$ network reads (executed in parallel for $O(1)$ round-trip tail latency of the $R$-th fastest responder) plus up to $R - 1$ asynchronous repair writes, using $O(R)$ response space. When $W + R > N$ over the same home replica set, the Pigeonhole Principle guarantees at least one sampled node holds the highest completed write version; repair writes converge lagging members monotonically because `node.write` ignores older versions.

**Optimizations:** Production Dynamo-style engines issue digest-only reads to non-primary replicas to save payload bandwidth (fetching full bytes only on mismatch) and pair synchronous/async Read Repair with background Merkle-tree anti-entropy to heal keys that are never read, trading extra checksum CPU for low steady-state divergence. See [`../examples/lib/replication-quorum.ts`](../examples/lib/replication-quorum.ts).

Runnable implementations: TypeScript [`QuorumCluster`](../examples/lib/replication-quorum.ts), Python [`QuorumCluster`](../examples/python/lib/replication_quorum.py), Scala [`QuorumCluster`](../examples/scala/lib/ReplicationQuorum.scala).

![Dynamo Leaderless Replication: Sloppy Quorum, Read Repair, and Merkle Tree Anti-Entropy](../assets/07-sloppy-quorum-read-repair-merkle-animated.svg)

_Step-by-step mechanics:_ (1) Under a partition isolating home replica `Node 3`, a sloppy quorum write stores a temporary hint on reachable neighbor `Node 4` so client writes remain available. (2) When the network link heals, `Node 4` replays the hinted `v5` payload back to `Node 3`. (3) During a quorum read ($R = 3$), the coordinator returns the freshest version (`v5`) and issues an asynchronous Read Repair update to reconcile stale `Node 3` (`v4`). (4) Background Merkle Tree anti-entropy compares hashes top-down, pruning matching subtrees and synchronizing only divergent key ranges.

---

## 3. Replication Lag Anomalies

Under asynchronous or semi-synchronous replication, replicas trail behind the primary. Applications reading from replicas encounter three canonical consistency anomalies:

```mermaid
sequenceDiagram
    autonumber
    participant Client as User Browser
    participant Leader as Primary Database Node
    participant Follower as Asynchronous Replica Node

    Client->>Leader: POST /comment ("Hello World")
    Leader->>Leader: Write to WAL & Commit
    Leader-->>Client: 200 OK (Comment Created)
    Note over Leader, Follower: Replication lag: change has NOT reached Follower yet!
    Client->>Follower: GET /comments
    Follower-->>Client: [] (Comment Missing! Read-Your-Writes Anomaly!)
```

### 1. Read-Your-Writes Consistency (Monotonic Write Consistency)

- **Anomaly**: A user updates their profile, reloads the page, and observes their old profile data because the read request was routed to a replica that has not yet replayed the replication stream.
- **Mitigation Techniques**:
  - Route read requests for recently updated entities to the **Primary** for a fixed window (e.g. 10 seconds).
  - Track the primary's commit Log Sequence Number ($LSN_{\text{commit}}$) in a client session cookie. Replicas evaluate `WAIT FOR LSN $LSN_{\text{commit}}$` before executing the query.

### 2. Monotonic Reads

- **Anomaly**: A user reads comments, seeing comment 5 from Replica A. The user refreshes the page; the load balancer routes the request to Replica B, which has greater replication lag. Comment 5 disappears! The user experiences time traveling backward.
- **Mitigation**: Bind each user session to a single replica using consistent hashing on user ID.

### 3. Consistent Prefix Reads

- **Anomaly**: In a sharded or distributed database, causal relationships between writes are broken. If Alice asks a question on Shard 1 and Bob answers on Shard 2, an observer reading from async replicas might observe Bob's answer _before_ Alice's question.
- **Mitigation**: Enforce global Lamport/HLC causal ordering timestamps or co-locate causally related entities within the same replication partition.

---

## 4. Physical versus Logical Replication and Change Data Capture (CDC)

```mermaid
graph TD
    subgraph PhysLogRepl["Physical vs Logical Replication"]
        subgraph PhysRepl["Physical Replication (Block Level)"]
            WAL1["Primary WAL Stream (Byte Offsets & Page LSNs)"]
            WAL1 -->|"Streaming Socket"| Standby["Standby Node: Byte-for-byte identical disk blocks"]
        end
        subgraph LogRepl["Logical Replication (Row Level)"]
            WAL2["Primary Logical Decoding (pgoutput / CDC)"]
            WAL2 -->|"Decoded Row Mutations"| Kafka["Event Stream (Kafka / Debezium)"]
            Kafka -->|"Consumer Ingestion"| Search["Elasticsearch / Data Warehouse"]
            Kafka -->|"Subscriber Apply"| Replica["Downstream PostgreSQL Subscriber"]
        end
    end
```

### Comparative Analysis

1. **Physical Streaming Replication**:
   - Replicates exact physical disk page mutations and byte-level WAL records.
   - _Advantages_: Extremely low CPU overhead; absolute binary consistency; zero schema translation.
   - _Disadvantages_: The standby must run the identical major database version, architecture, and operating system; standby nodes are strictly read-only; cannot replicate a single table or filter columns.
2. **Logical Replication & Change Data Capture (CDC)**:
   - Evaluates WAL records through a logical decoding plugin, converting internal physical storage structures into clean row modification events (`INSERT {id: 1, name: 'Alice'}`).
   - _Advantages_: Replicates across heterogeneous major versions; permits selective per-table subscriptions; drives real-time event streaming architectures (Debezium $\to$ Kafka).
   - _The Transactional Outbox Pattern_: Eliminates dual-write vulnerabilities between a database and message queues by writing events to an `outbox` database table within the local ACID transaction, relying on CDC to tail the WAL and publish to brokers.

---

## 5. Distributed Consensus: Paxos, Raft, and Distributed Lock Warnings

To manage leader election, automated failover, and membership changes in distributed databases without risking catastrophic split-brain state, systems rely on **Distributed Consensus Protocols**.

```mermaid
graph LR
    subgraph RaftSM["Raft Replicated State Machine"]
        Client["Client Command"] --> Leader["Raft Leader"]
        Leader -->|"AppendEntries RPC"| F1["Raft Follower 1"]
        Leader -->|"AppendEntries RPC"| F2["Raft Follower 2"]
        F1 -->|"Ack"| Leader
        F2 -->|"Ack"| Leader
        Leader -->|"Commit & Apply to State Machine"| SM["Local State Machine"]
    end
```

### Consensus Guarantees and Mechanics (Paxos / Raft)

- **The Quorum Invariant**: In an $N$-node cluster, progress requires a majority quorum of:

$$\text{Quorum} = \left\lfloor \frac{N}{2} \right\rfloor + 1$$

A 3-node cluster tolerates 1 node failure; a 5-node cluster tolerates 2 node failures.

- **Split-Brain Prevention**: Because two majorities in any cluster of size $N$ must share at least one node ($\lfloor N/2 \rfloor + 1 + \lfloor N/2 \rfloor + 1 > N$), a partitioned cluster can elect a leader in at most _one_ network component. The minority component cannot establish quorum and halts writes.

### Martin Kleppmann's Critique of Distributed Locks (The Redlock Flaw)

Many architectures attempt to coordinate distributed systems using simple locks in shared key-value stores (e.g. Redis Redlock). In 2016, Martin Kleppmann demonstrated why distributed locks without **fencing tokens** are mathematically unsafe:

```mermaid
sequenceDiagram
    autonumber
    participant C1 as Client 1 (Acquires Lock)
    participant LockService as Distributed Lock Service
    participant Storage as Shared Data Storage
    participant C2 as Client 2 (Acquires Lock)

    C1->>LockService: Acquire Lock (Lease = 10s)
    LockService-->>C1: Lock Granted!
    Note over C1: Client 1 enters Stop-The-World GC Pause (15s!)
    Note over LockService: Lease expires! Lock released automatically.
    C2->>LockService: Acquire Lock (Lease = 10s)
    LockService-->>C2: Lock Granted!
    C2->>Storage: Write Data (Valid Lock Holder)
    Storage-->>C2: Write Confirmed
    Note over C1: Client 1 awakens from GC pause! Assumes lock is still valid!
    C1->>Storage: Write Data (CORRUPTS STORAGE! Two concurrent writers!)
```

### The Solution: Monotonic Fencing Tokens

To ensure correctness, the lock service must return a strictly monotonically increasing **fencing token** (a counter incremented with each grant: e.g. Token 42, Token 43). The underlying storage system rejects any write presenting a fencing token lower than the highest token it has already processed. When Client 1 awakens from its GC pause and submits Token 42, the storage layer rejects the write because it has already accepted Token 43 from Client 2.

---

## 6. Then vs Now: Replication Evolution

| Dimension | Classical Paradigm (1980–1990s) | Modern Pre-Cloud (2000–2010s) | Modern Distributed State-of-the-Art (2020s–Present) |
| :-- | :-- | :-- | :-- |
| **Failover Control** | Manual operator intervention using VIPs | Heartbeat scripts (Keepalived, Corosync) prone to split-brain | Consensus-driven automated orchestrators (Patroni + etcd, Raft) |
| **Replication Stream** | Batch log shipping (copying 16MB WAL files) | Continuous network streaming of physical blocks | Native multi-Paxos/Raft log consensus baked directly into storage engines |
| **Multi-Master** | Fragile two-phase commit over synchronous 2PL | Unchecked async multi-master with high conflict rates | Spanner TrueTime synchronized commit timestamps and CRDTs |
| **Data Pipelines** | Heavy periodic ETL batch database dumps | Custom polling queries (`WHERE updated_at > ...`) | Zero-impact Change Data Capture (CDC via Debezium/Kafka) |

---

## 7. Production Failure Modes and Anti-Patterns

### 1. Split-Brain Write Corruption

- **Symptom**: Network between two data centers flaps; both instances assume they are Primary, accept distinct writes from local clients, and diverge permanently.
- **Root Cause**: Implementing automated failover without a strict distributed consensus quorum (e.g. running 2 nodes without an external tie-breaking witness/DCS).
- **Mitigation**: Deploy a minimum of 3 nodes across distinct failure domains governed by an odd-numbered consensus store (etcd/Consul via Patroni).

### 2. Cascading Failover Replication Lag Meltdown

- **Symptom**: Primary database crashes; automated failover promotes a replica. Within 60 seconds, the new primary crashes, followed by the remaining replica.
- **Root Cause**: The promoted replica was trailing behind the primary by 10 minutes of replication lag. Applications immediately saturated the new primary with missing-data error cascades and re-executed write storms, driving CPU and disk queues to exhaustion.
- **Mitigation**: Configure failover orchestrators to reject promoting replicas whose replication lag exceeds strict thresholds (`maximum_lag_on_failover`).

### 3. Unbounded WAL Disk Bloat via Inactive Replication Slots

- **Symptom**: Primary database disk usage reaches $100\%$, triggering an immediate crash.
- **Root Cause**: A logical replication slot or standby slot was created for a replica or CDC pipeline that subsequently disconnected or was decommissioned. PostgreSQL retains all WAL segments on the primary to prevent the slot from falling behind.
- **Mitigation**: Configure safety ceiling limits: `max_slot_wal_keep_size = 50GB`.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Sloppy quorum breaking strict `W + R > N` freshness during partial partitions**

- **Naive assumption / failure mode:** Operators enable sloppy quorums (`hinted handoff`) while keeping `W + R > N` tuned on paper, assuming client reads continue to observe every acknowledged write during a replica outage.
- **Mechanism and observable signal:** When writes spill onto temporary non-home neighbor nodes outside the canonical replica set, a read quorum targeting reachable home nodes misses the hint completely; clients observe temporary missing or reverted values until the partition heals and hinted-handoff replay finishes.
- **Production practice and trade-off:** Use strict quorums (accepting temporary write rejections during partitions) for data requiring linearizable or read-your-writes visibility, and enable sloppy quorums only for idempotent, conflict-mergeable workloads that tolerate bounded staleness.

**Case 2: Wall-clock Last-Write-Wins silently discarding newer writes under clock skew**

- **Naive assumption / failure mode:** Configuring multi-leader conflict resolution as Last-Write-Wins (`LWW`) using server wall-clock timestamps assumes NTP keeps node clocks monotonically aligned across data centers.
- **Mechanism and observable signal:** A node whose clock drifts ahead by a few hundred milliseconds stamps an earlier write higher than a causally subsequent write on a slower node; replication silently drops the newer update with no conflict counter or error log.
- **Production practice and trade-off:** Replace physical-clock LWW with Hybrid Logical Clocks (HLC), version vectors, or CRDT merge semantics when silent overwrite is unacceptable, trading extra per-key version metadata and sibling-resolution logic for causal safety.

## Expert and Niche Boundary Cases

- **Pigeonhole overlap guarantees freshest version under `W + R > N` — Trigger:** With `N = 5`, writing `v2` to `[0, 1, 2]` (`W = 3`) and reading from `[2, 3, 4]` (`R = 3`). **Observable signal:** Read quorum intersects write quorum at node `2` and returns `v2` (`version = 2`), even though nodes `3` and `4` still hold `v1`. **Blast radius:** Any replica set using `W + R > N` remains subject to sloppy-quorum bypasses or concurrent partial writes lacking atomic consensus. **Decision/containment rule:** Require strict home-node membership for `W + R > N` reads, and use Raft/Paxos linearizable reads when concurrent writes cannot tolerate non-linearizable quorum races. Proof: [`../examples/replication-quorum.test.ts`](../examples/replication-quorum.test.ts) › `"guarantees observing the latest write when W + R > N"` — asserts `readQuorum('x', 3, [2, 3, 4])` returns `v2` (`version: 2`) after writing `v2` to `[0, 1, 2]`.
- **Disjoint quorums yield silent stale reads when `W + R <= N` — Trigger:** With `N = 5`, writing `v2` to `[0, 1]` (`W = 2`) and reading from `[3, 4]` (`R = 2`) with Read Repair disabled. **Observable signal:** Read succeeds cleanly with `v1` (`version = 1`), showing zero error despite `v2` already returning write success. **Blast radius:** Stale inventory deductions, revoked permissions remaining active, or broken read-your-writes assumptions. **Decision/containment rule:** Never choose `W + R <= N` for workflows demanding read-after-write guarantees; explicitly document eventual-consistency tolerance on weak-quorum endpoints. Proof: [`../examples/replication-quorum.test.ts`](../examples/replication-quorum.test.ts) › `"negative test: permits stale reads when W + R <= N"` — asserts `readQuorum('stock', 2, [3, 4], false)` returns stale `v1` (`version: 1`) after `W = 2` committed `v2` to `[0, 1]`.
- **Read Repair converges lagging replicas during quorum reads — Trigger:** Node `2` remains at `version = 1` after a `W = 2` write (`N = 3`) commits `version = 2` to nodes `0` and `1`; a client reads `[1, 2]` with `enableReadRepair = true`. **Observable signal:** Query returns `updated`, and node `2` advances from `version = 1` to `version = 2` with value `updated`. **Blast radius:** Cold keys never read remain stale indefinitely unless paired with background anti-entropy. **Decision/containment rule:** Enable Read Repair for hot keys and schedule background Merkle-tree anti-entropy for cold-key convergence and node replacements. Proof: [`../examples/replication-quorum.test.ts`](../examples/replication-quorum.test.ts) › `"performs automatic Read Repair on stale replica nodes during read quorum"` — asserts node `2` holds `version === 1` before reading `[1, 2]` and `version === 2` (`'updated'`) after Read Repair executes.

## Continuity

- **Previous module:** [Module 06: Durability, Write-Ahead Logging, and the ARIES Recovery Algorithm](06-durability-wal-and-crash-recovery.md)
- **Next module:** [Module 08: Partitioning, Sharding, and Distributed Request Routing](08-partitioning-sharding-and-routing.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 7 of 12 on the ordered route; covers replication topologies, quorums, lag anomalies, and consensus boundaries.
- **Cross-track ownership:** [distributed-systems · Module 05 §3: Quorum Systems and the ABD Protocol](../../../architecture/distributed-systems/modules/05-replication-protocols-and-quorums.md#3-quorum-systems-and-the-abd-protocol) owns formal linearizable register/ABD quorum proofs; this track owns storage replication topologies, lag anomalies, and CDC.
- **Cross-track ownership:** [distributed-systems · Module 07 §1: Raft Roles and State Transition Machine](../../../architecture/distributed-systems/modules/07-raft-consensus-deep-dive.md#1-raft-roles-and-state-transition-machine) owns full Raft protocol mechanics; [distributed-systems · Module 08 §4: Fencing Tokens: Storage-Level Mutual Exclusion](../../../architecture/distributed-systems/modules/08-distributed-coordination-and-locks.md#4-fencing-tokens-storage-level-mutual-exclusion) owns fencing tokens and lease safety.

---

## Interview Drill

<details><summary>1. Prove mathematically why a leaderless quorum system with $W + R > N$ guarantees that a read operation observes the latest committed write.</summary>

Let $S_{\text{write}}$ be the set of nodes that acknowledge a successful write operation ($|S_{\text{write}}| = W$). Let $S_{\text{read}}$ be the set of nodes queried during a read operation ($|S_{\text{read}}| = R$). Both sets are subsets of the total replica set $S$ of size $N$.

According to the Pigeonhole Principle, if the sum of the cardinalities of two subsets of a universal set exceeds the cardinality of the universal set:

$$|S_{\text{write}}| + |S_{\text{read}}| > |S| \implies W + R > N$$

Then their intersection must contain at least one node:

$$S_{\text{write}} \cap S_{\text{read}} \ne \emptyset$$

Therefore, at least one node in the read set is guaranteed to belong to the write set that acknowledged the latest write. Because every write is tagged with a monotonically increasing version number or timestamp, the client evaluates all responses and selects the highest version, so a read that starts after a completed write sees it. This holds for a strict quorum and versions that follow the real order of the writes. It is not linearizability: reads during a running or partly failed write can return the old and the new value in any order.
</details>

<details><summary>2. Explain the Read-Your-Writes consistency anomaly and outline two production mitigations in a single-leader read-replica architecture.</summary>

The **Read-Your-Writes anomaly** occurs when a client writes data to the primary database, receives a commit acknowledgment, immediately issues a read query, and fails to observe its own write. This occurs because the read query was routed to an asynchronous read replica that is trailing behind the primary due to replication lag.

Two production mitigations:

1. **Time-Based Primary Routing**: When a client performs a write, the application session records the timestamp. For a bounded window (e.g. 5–10 seconds), all subsequent read queries from that specific user session are routed to the **Primary** database instead of read replicas.
2. **LSN-Based Replica Synchronization**: The primary returns its current Log Sequence Number ($LSN_{\text{commit}}$) to the client upon commit. When the client issues a read query to a replica, it passes this LSN. The client driver or database engine pauses execution until the replica has replayed the WAL up to that target LSN (e.g. PostgreSQL 19 `WAIT FOR LSN`).

</details>

<details><summary>3. Why are distributed locks implemented via Redis Redlock unsafe without fencing tokens, as demonstrated by Martin Kleppmann?</summary>

Redlock assumes that locks have physical expiration timeouts (leases, e.g. 10 seconds). In real-world computing environments, processes experience **asynchronous pauses** beyond application control: long garbage collection Stop-The-World pauses, page faults, CPU throttling, or network delays.

If Client 1 acquires a lock, pauses during a 15-second GC pause, its lock lease expires in Redis. Client 2 then acquires the exact same lock and begins writing to shared storage. When Client 1 awakens from its pause, it falsely assumes its lock is still valid and issues its write, corrupting data because two clients write concurrently without mutual exclusion.

A **fencing token** resolves this: the lock service returns a strictly monotonically increasing counter with every lock grant. Storage rejects any write carrying a token lower than the highest token it has already processed, safely blocking Client 1's stale write.
</details>

<details><summary>4. Contrast physical streaming replication with logical replication in terms of operational flexibility and performance.</summary>

- **Physical Streaming Replication**: Streams byte-for-byte binary WAL records to standbys, ensuring the replica's disk layout is an exact clone of the primary.
  - _Pros_: Extremely low CPU overhead; absolute fidelity; fast apply rates.
  - _Cons_: Standby must run the identical major version and OS architecture; standby is strictly read-only; cannot replicate a subset of tables.
- **Logical Replication**: Decodes WAL records into logical row mutations (`INSERT`, `UPDATE`, `DELETE`) and streams events via publish/subscribe.
  - _Pros_: Replicates across major versions (enabling zero-downtime upgrades); supports selective table replication; allows subscribers to maintain independent local indexes and write to local tables.
  - _Cons_: Higher CPU overhead for encoding/decoding; conflict management overhead; cannot replicate schema DDL changes natively.

</details>

<details><summary>5. What is the Transactional Outbox pattern, and why is it essential when microservices publish database changes to Kafka?</summary>

The Transactional Outbox pattern solves the **dual-write problem**: if an application attempts to write to a relational database and publish an event to a Kafka broker in two separate network calls, a crash between the two operations leaves the system in an inconsistent state (either the database committed but the event was lost, or the event was published but the database rolled back).

In the Outbox pattern:

1. The application writes both the business entity update AND an event message into an `outbox` table in the database **within the same atomic ACID transaction**.
2. A Change Data Capture (CDC) engine (such as Debezium) tails the database's Write-Ahead Log, reads the committed outbox events, and publishes them reliably to the message broker.

This guarantees that messages are published if and only if the database transaction commits, achieving at-least-once message delivery without distributed 2PC transactions.
</details>

<details><summary>6. How does Raft consensus prevent split-brain state during a network partition?</summary>

Raft prevents split-brain by requiring that any valid leader election and any log commitment must receive positive votes from a **strict majority quorum** of the total configured cluster nodes:

$$\text{Quorum} = \left\lfloor \frac{N}{2} \right\rfloor + 1$$

If a 5-node cluster is partitioned into a 3-node partition and a 2-node partition:

- In the 3-node partition, candidates can achieve a majority ($3 \ge 3$) and elect a single leader.
- In the 2-node partition, candidates can achieve at most 2 votes ($2 < 3$), failing to achieve quorum. No leader can be elected.

Because two majorities must always overlap by at least one node, it is mathematically impossible for two independent leaders to be elected simultaneously, preventing split-brain write divergence.
</details>

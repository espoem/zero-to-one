# Module 14 — Distributed Systems in Practice, Seminal Case Studies, and Capstone Architecture

The theoretical principles of distributed systems—consensus, linearizability, logical clocks, and failure detectors—converge in the industrial architectures that power the global Internet. Systems like **Google File System (GFS)**, **MapReduce**, **Amazon Dynamo**, **Google Spanner**, and **Amazon Aurora** transformed computer science from academic theory into petabyte-scale production engines. This concluding module dissects these seminal architectures, analyzes common catastrophic production failure modes, and establishes the blueprint for our Capstone: a **Sharded Linearizable Key-Value Store on Multi-Raft** (modeled after MIT 6.5840 Labs 4 and 5).

---

## 1. Seminal Real-World Architectural Case Studies

### 1. Google File System (GFS, 2003)

Built by Sanjay Ghemawat, Howard Gobioff, and Shun-Tak Leung, GFS was engineered to store petabytes of web crawler data on cheap, unreliable commodity disks.

- **Architectural Design**: A single **Master** node paired with thousands of **Chunkservers**.
- **Design Choices**: Files are partitioned into massive **64 MB chunks** (minimizing master metadata size and network overhead).
- **Mutations via Record Append**: GFS decoupled data flow from control flow: the master chooses a primary chunkserver for each chunk, but clients push data directly down a pipelined chain of chunkservers. GFS guaranteed _at-least-once record append_ (accepting occasional duplicate records to preserve high append throughput).

```mermaid
flowchart TD
    Client["Client Application"] -->|"1. Request chunk location"| Master["GFS Master (Metadata in RAM)"]
    Master -->|"2. Chunk handle & replica locations"| Client
    Client -->|"3. Stream raw payload data"| CS1["Chunkserver 1 (Primary)"]
    CS1 -->|"4. Pipeline data"| CS2["Chunkserver 2"]
    CS2 -->|"5. Pipeline data"| CS3["Chunkserver 3"]
    Client -->|"6. Send write instruction"| CS1
    CS1 -->|"7. Execute serial write"| CS2
    CS1 -->|"7. Execute serial write"| CS3
```

---

### 2. Amazon Dynamo (2007): The AP Masterpiece

Engineered by Giuseppe DeCandia et al. at Amazon, Dynamo was designed to guarantee that the shopping cart checkout never rejects a customer write, even during catastrophic datacenter failures:

- **Consistent Hashing with Virtual Nodes**: Distributes keys evenly across a ring topology with $O(1/N)$ reassignment upon node changes.
- **Sloppy Quorums and Hinted Handoff**: If designated primary replicas are down, writes are accepted by temporary healthy neighbor nodes (hinted handoff) and delivered once primary nodes recover.
- **Vector Clocks**: Retains concurrent conflict branches (siblings) to be resolved by the application during subsequent reads.
- **Merkle Trees**: Background anti-entropy synchronization using hash trees to quickly discover divergent ranges between replicas with minimal network transfer.

---

### 3. Google Spanner (2012): Globally Distributed Strict Serializability

Spanner proved that a globally distributed database could provide **Strict Serializability** (External Consistency) across continents without sacrificing SQL semantics:

- **Multi-Paxos Shards**: Data is partitioned into tablets; each tablet is replicated across a 3-way or 5-way Paxos group.
- **Two-Phase Commit (2PC) Across Paxos Groups**: Cross-shard transactions execute 2PC between Paxos group leaders, ensuring that individual node crashes do not block the commit.
- **TrueTime Hardware**: GPS receivers and atomic rubidium clocks bound clock uncertainty to $\epsilon \le 7\text{ms}$. The **Commit-Wait** rule enforces that transactions pause for $2\epsilon$ before releasing commit timestamps, guaranteeing that causal order matches physical real-time order globally.

---

### 4. Amazon Aurora (2017): "The Log Is the Database"

Traditional relational databases (PostgreSQL/MySQL) replicating over network storage suffer from extreme write amplification (writing full dirty buffer pages, WAL logs, and double-write buffers). Amazon Aurora fundamentally redesigned the storage engine:

- The database compute tier generates only **Redo Log Records** and streams them to a specialized, distributed storage tier.
- Storage is replicated across a **6-way quorum across 3 Availability Zones** ($4/6$ write quorum, $3/6$ read quorum).
- The storage nodes independently apply log records in the background, completely offloading checkpointing, background page flushing, and backup I/O from the database engine!

```mermaid
flowchart TD
    subgraph AuroraEngine["Aurora Compute Tier"]
        DB["PostgreSQL / MySQL Engine"]
    end
    subgraph AuroraStorage["Distributed Storage Fleet (6 Quorum across 3 AZs)"]
        direction LR
        AZ1["AZ 1: Node 1 & 2"]
        AZ2["AZ 2: Node 3 & 4"]
        AZ3["AZ 3: Node 5 & 6"]
    end
    DB -->|"Streams ONLY Redo Log records (No full pages!)"| AZ1
    DB -->|"Streams ONLY Redo Log records"| AZ2
    DB -->|"Streams ONLY Redo Log records"| AZ3
```

---

## 2. Production Failure Modes and Anti-Patterns

### 1. The Retry Amplification / Metastable Failure Cascade

When an upstream database slows down slightly, client timeouts fire and initiate retries.

- 3 layers of microservices, each with 3 retries, turn 1 request into $4 \times 4 \times 4 = 64$ database queries.
- The database collapses completely under 64x traffic.
- **Remediation**:
  1. Mandate **Retry Budgets** (clients may retry at most 10% of their requests).
  2. Implement **Circuit Breakers** (trip open immediately when error rate crosses 5%).
  3. Enforce **Full Jitter Exponential Backoff**.

### 2. The Un-Fenced Split-Brain Overwrite

Relying on local timers to verify lease ownership: a paused master wakes up from a 30-second garbage collection pause and overwrites data committed by the newly promoted primary.

- **Remediation**: Downstream storage must enforce **Fencing Tokens** on all writes!

### 3. Cascading Cache Stampedes

When a popular cache key expires or the cache cluster restarts, thousands of concurrent incoming requests miss simultaneously and hit the database tier directly.

- **Remediation**: Implement **Probabilistic Early Expiration (XFetch)** or mutual-exclusion mutex locks around cache misses so exactly one worker warms the cache.

---

## 3. Capstone Architecture: Sharded Key-Value Store on Multi-Raft

Modeled after MIT 6.5840 Labs 4 and 5, this architecture scales a fault-tolerant key-value store horizontally across multiple consensus replica groups:

```mermaid
flowchart TD
    subgraph ControlPlane["Control Plane: Shard Controller (Raft Group 0)"]
        Controller["Shard Controller:\nMaintains mapping from Shard ID to Replica Group ID\nConfig 1: Shard 0..49 -> Group 100, Shard 50..99 -> Group 101"]
    end

    subgraph DataPlane["Data Plane: Multi-Raft Groups"]
        subgraph Group100["Replica Group 100 (3 Raft Nodes)"]
            R1["Leader Node A"] <--> R2["Follower B"]
            R1 <--> R3["Follower C"]
        end
        subgraph Group101["Replica Group 101 (3 Raft Nodes)"]
            R4["Leader Node D"] <--> R5["Follower E"]
            R4 <--> R6["Follower F"]
        end
    end

    Client["Client Driver"] -->|"1. Query current shard config"| Controller
    Client -->|"2. key 'user_42' hashes to Shard 12 -> Route to Group 100"| R1
```

### The Shard Migration Hand-off Protocol

When a new replica group is added, the Shard Controller rebalances shard ownership:

1. **Reconfiguration Announcement**: The controller commits a new configuration $C_{k+1}$ via Raft.
2. **Freeze & Handoff**: Group 100 stops accepting writes for Shard 12, takes an atomic snapshot of Shard 12 data, and transmits the state to Group 101.
3. **Acknowledgment & Activation**: Group 101 installs the snapshot through its local Raft log, notifies the controller, and begins serving client writes for Shard 12.
4. **Safety Guarantee**: Throughout the migration, at most one group serves writes for Shard 12 at any point in logical time, guaranteeing unbroken **Linearizability**.

---

## Version History & Architectural Evolution

| Version / Milestone | Year | Architectural Shifts & Key Capabilities | Deprecations & Breaking Hazards |
| --- | :-: | --- | --- |
| **Viewstamped Replication & Classic Paxos** (Oki-Liskov / Lamport) | 1988–1998 | Foundational State Machine Replication (SMR); primary-backup view changes; Single-Decree Synod protocol; Multi-Paxos steady-state leader optimization. | Dueling proposers livelock in basic Paxos without randomized leader election; severe specification ambiguity regarding membership changes and log compaction. |
| **Google Chubby, Bigtable & GFS** | 2004–2006 | Industrialization of Paxos for coarse-grained distributed locking; relaxed consistency file systems with 64 MB append-only chunks; SSTables and distributed sparse multidimensional tables. | Single-master metadata bottleneck in GFS; master failover latency; non-linearizable record append duplicates under network partitions. |
| **CRDT Foundations & Strong Eventual Consistency** (Shapiro et al.) | 2011 | Formalization of Conflict-Free Replicated Data Types (CvRDT join-semilattices, CmRDT operation commutativity); guaranteed convergence without central consensus coordination. | Tombstone accumulation causing unbounded memory growth; inability to enforce global multi-key integrity constraints (such as uniqueness invariants) without coordination. |
| **Google Spanner & TrueTime** (Corbett et al.) | 2012 | Globally distributed transactions combining Multi-Paxos with Two-Phase Commit (2PC); atomic/GPS hardware clocks bounding clock skew ($\epsilon$); commit-wait ($2\epsilon$) achieving external consistency (strict serializability). | Transaction commit latency bounded below by $2\epsilon$; physical clock drift or GPS antenna failure stalls commits during uncertainty window spikes. |
| **Raft Consensus Protocol** (Ongaro & Ousterhout) | 2014 | Deconstructed consensus designed for understandability; randomized election timers; strong leader invariant; joint consensus cluster membership reconfiguration. | Figure 8 corner case: a leader cannot commit log entries from previous terms by counting replicas alone without committing an entry from its own current term. |
| **Flexible Paxos, EPaxos & Local-First CRDTs** | 2016–2026 | Asymmetric quorum intersection ($Q_{\text{write}} \cap Q_{\text{read}} \neq \emptyset$) enabling sub-majority write quorums; leaderless 1-RTT consensus for non-interfering commands; high-performance Local-First CRDT engines (Yjs, Automerge, Loro) with state compression. | High conflict rates in leaderless protocols (EPaxos) trigger fallback paths that degrade throughput below standard Multi-Paxos; split-brain hazards in uncoordinated peer-to-peer topologies. |

---

<!-- algorithm: SHARD_HANDOFF lib=../examples/lib/sharded-kv.ts#ReplicaGroup -->

```text
SHARD_HANDOFF(sourceGroup, targetGroup, shardId)
1  // invariant: at every step, shardId is in activeShards of at most one group (never both source and target simultaneously)
2  if shardId not in sourceGroup.activeShards then error("not owner")
3  remove shardId from sourceGroup.activeShards              // freeze writes on source
4  snapshot <- copy(sourceGroup.store)                       // atomic cut
5  add shardId to targetGroup.activeShards                   // activate target
6  for each (k, v) in snapshot
7      targetGroup.store[k] <- v
8  return snapshot
```

Removing `shardId` from `sourceGroup.activeShards` before activating `targetGroup` ensures that zero concurrent writes can be accepted by both groups during handoff, preserving linearizability across shard migration with zero lost updates. Freeze and cut run in $O(|S|)$ time and space for snapshot size $|S|$ (keys belonging to the shard).

**Optimizations:** Filtering `snapshot` strictly by `shard(k) == shardId` instead of copying the entire group store cuts network transfer and target install time proportionally to the number of shards per group. Streaming the snapshot as a non-voting Raft Learner before executing a Joint Consensus configuration change eliminates write freezes until the final catch-up cutover.

Runnable implementations: TypeScript [`ReplicaGroup`](../examples/lib/sharded-kv.ts), Python [`ReplicaGroup`](../examples/python/lib/sharded_kv.py), Scala [`ReplicaGroup`](../examples/scala/lib/ShardedKv.scala).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Split-Brain Routing During Stale Client Shard-Config Cache**

- **Naive assumption / failure mode:** Client drivers cache the Shard Controller's config map for minutes without validating ownership on the target replica group, assuming shard ownership changes rarely.
- **Mechanism and observable signal:** After Shard `12` migrates from Group `100` to Group `200`, a client using a stale config keeps sending `PUT` requests to Group `100`; if Group `100` serves from a lingering copy rather than rejecting with `ErrWrongGroup`, writes silently bifurcate across both groups (`wrong_group_rejects` stays 0 while keys diverge across groups).
- **Production practice and trade-off:** Gate every group `get`/`put` on live shard ownership (`activeShards.has(shardId)` committed in the group's Raft log) and return `ErrWrongGroup` so stale clients refresh their controller config and retry; this adds one extra retry hop during rare migrations while keeping single-owner linearizability airtight.

**Case 2: Aurora-Style Redo-Log Quorum Saturated by Cross-AZ Link Loss**

- **Naive assumption / failure mode:** An engineer designs a 6-way storage fleet across 3 AZs (`2` nodes per AZ, `W = 4`, `R = 3`) expecting both AZ outage tolerance and zero write-latency spikes under single-AZ network loss.
- **Mechanism and observable signal:** If one entire AZ drops offline (`2` storage nodes lost), `W = 4` still succeeds using the remaining `4` nodes — leaving zero spare write capacity; a single slow disk or transient GC pause on any remaining node stalls commits cluster-wide (observed as p99 commit latency cliffs correlating with a single storage node's I/O wait).
- **Production practice and trade-off:** Monitor per-node tail I/O latency alongside AZ health, trigger rapid replacement/re-replication onto healthy nodes during AZ loss, and pair quorum writes with storage-tier fast failover; this preserves `RPO = 0` durability across an AZ blackout while reducing write headroom temporarily during degraded operation.

## Expert and Niche Boundary Cases

- **Source group rejects writes immediately once frozen for shard handoff — Trigger:** Group `100` calls `freezeAndExtractShard(0)`, then receives a late write `put(0, 'user_profile', 'NewStaleData')` before or after Group `200` activates shard `0`. **Observable signal:** `group100.put(0, ...)` returns `false`, while `group200.get(0, 'user_profile')` serves `'ActiveProfileData'` and accepts subsequent updates. **Blast radius:** Allowing the source group to stay writable during transfer creates dual-owner split-brain updates that are silently lost when the target snapshot activates. **Decision/containment rule:** Commit the shard freeze state through the source group's Raft log before shipping the snapshot, and activate the target only after full snapshot install. Proof: [`../examples/sharded-kv.test.ts`](../examples/sharded-kv.test.ts) › `"Shard migration freezes source group and transfers snapshot preserving linearizability"` — asserts `group100.put(0, ...) === false` post-freeze and `group200.get(0, 'user_profile') === 'ActiveProfileData'` after install (companion bounded spec `14-sharded-kv-handoff.tla.ts` checks single-owner handoff; its negative mutant omits deleting the frozen shard).
- **Cross-shard controller routing rejects writes sent to non-owning group — Trigger:** Controller reassigns shard `1` to Group `200`, and a client attempts `put(1, 'order_456', 'DetailsB')` against Group `100` (which owns only shard `0`). **Observable signal:** Group `100` returns `false` while Group `200` returns `true` and serves `'DetailsB'`. **Blast radius:** Missing shard-ID membership guards let misrouted writes pollute unrelated replica groups' keyspaces. **Decision/containment rule:** Reject every operation whose key hashes to a shard absent from the group's active set, returning a retryable redirect signal. Proof: [`../examples/sharded-kv.test.ts`](../examples/sharded-kv.test.ts) › `"Routes keys to assigned replica group via shard controller"` — asserts `group100.put(1, ...) === false` and `group200.put(1, ...) === true`.
- **Snapshot scoping bug leaks non-owned keys during multi-shard migration — Trigger:** A replica group hosting shards `0` and `1` snapshots its entire internal key-value `store` map when migrating only shard `0` (as in the minimal single-shard example). **Observable signal:** Target Group `200` receives unrelated keys belonging to shard `1`, inflating snapshot bytes and risking stale-key retention after later migrations. **Blast radius:** Memory bloat and cross-shard data leakage if shard-to-key filtering is omitted during delete/GC cleanup. **Decision/containment rule:** Partition storage per shard (or filter strictly by `keyToShard(k) === shardId` during snapshot extraction) and delete migrated shard keys on source only after target ACK commits via Raft. Proof: non-executable — the local capstone example puts only shard `0` keys into Group `100` and copies `this.store` verbatim without testing multi-shard filtering; see [§3](#3-capstone-architecture-sharded-key-value-store-on-multi-raft).

## Continuity

- **Previous module:** [Module 13: Byzantine Fault Tolerance & Open Systems](13-byzantine-fault-tolerance-and-open-systems.md) completes the fault-model spectrum before this capstone synthesis.
- **Study path:** Stop 6 of 6 (Verification, BFT & Capstone) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [system-design · Module 24 §5: Multi-Raft Sharded Event Sourcing, Push-Based Reverse Proxy CQRS, and End-to-End Lifecycle](../../system-design/modules/24-digital-wallet.md#5-multi-raft-sharded-event-sourcing-push-based-reverse-proxy-cqrs-and-end-to-end-lifecycle) composes Multi-Raft in a wallet system design; this track owns Multi-Raft shard-migration correctness and foundational case studies.
- **Cross-track ownership:** [data-systems · Module 08 §3: Rebalancing Strategies and Partition Resizing](../../data-systems/modules/08-partitioning-sharding-and-routing.md#3-rebalancing-strategies-and-partition-resizing) owns storage partitioning and rebalancing mechanics; [data-systems · Module 09 §4: Cache Stampede (Thundering Herd) and the XFetch Algorithm](../../data-systems/modules/09-caching-theory-and-consistency.md#4-cache-stampede-thundering-herd-and-the-xfetch-algorithm) owns XFetch/stampede theory.

## Interview Drill

<details><summary>1. In Amazon Aurora, why does streaming only redo logs to storage achieve drastically higher throughput than standard PostgreSQL replication?</summary>

Standard PostgreSQL replication writes entire modified 8 KB buffer pool pages to disk during checkpoints, alongside write-ahead log (WAL) entries, generating massive disk I/O and network traffic (write amplification). Aurora offloads page reconstruction entirely to the storage layer: the database compute node sends only small, serialized redo log entries across the network. The distributed storage nodes independently apply these redo records in memory and flush pages in the background, reducing network packet volume by up to 9x and eliminating checkpointing I/O stalls on the database engine.
</details>

<details><summary>2. How does Google File System handle the failure of a primary chunkserver during a client append?</summary>

If a chunkserver fails or a disk write times out during an append, the client's operation fails. The client retries the append from the beginning. Because some chunkservers may have committed the record while others failed, GFS fills the failed region with padding and appends the record at a higher offset. This is why GFS provides **at-least-once append** rather than strictly unique append: application consumers must handle duplicate records or filter by unique transaction ID.
</details>

<details><summary>3. What is a Metastable Failure, and why does resolving the initial trigger fail to recover the system?</summary>

A metastable failure occurs when a transient trigger (such as a brief network partition or temporary traffic spike) pushes a system into an overloaded state that is sustained by internal feedback loops (such as aggressive client retries, expensive cache misses, or rebalance storms). Even after the original network trigger resolves, the traffic volume generated by retrying clients exceeds the system's capacity, keeping the system permanently broken until operators intervene by dropping traffic (load shedding) or restarting services.
</details>

<details><summary>4. In a Sharded Multi-Raft cluster, how is linearizability preserved when ownership of a shard moves from Group A to Group B?</summary>

Linearizability requires that Group A stops accepting writes for the migrating shard _before_ Group B begins accepting writes. Group A marks the shard as `TRANSFERRING` through its Raft log, freezing all client operations on that shard. Group A packages the shard's state machine snapshot and transmits it to Group B. Group B commits the received snapshot through its own Raft log, transitions the shard status to `ACTIVE`, and acknowledges the transfer. The Shard Controller then publishes the new configuration to clients.
</details>

<details><summary>5. How does Facebook's Memcached architecture prevent Cache Stampedes when hot keys expire?</summary>

Facebook utilizes **Leases**: when a cache miss occurs, Memcached returns a unique 64-bit lease token to the first querying client. Only the client holding the lease token is permitted to query the database and update the cache. All subsequent concurrent requests for the missing key receive a notification to wait or return stale data, guaranteeing that the database receives exactly one query rather than thousands of simultaneous hits.
</details>

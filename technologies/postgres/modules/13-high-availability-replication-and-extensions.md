# Module 13 — High Availability, Replication, CDC, Extensions & Observability

Welcome to **Module 13** of the PostgreSQL curriculum. This capstone module delivers complete, academically grounded, and staff-level expertise for distributed high availability, replication architectures, modern extension ecosystems, and production telemetry in PostgreSQL 19. We analyze physical streaming replication and quorum durability, dissect logical Change Data Capture (CDC) with PostgreSQL 17/18 synchronized failover slots, construct split-brain-free automated failover clusters with Patroni and Raft (`etcd`), evaluate AI vector similarity search using **`pgvector`** (HNSW vs IVFFlat), and navigate observability telemetry with `pg_stat_statements`, `pg_stat_io`, and wait events.

---

## 1. Core Terminology & Concept Definitions

- **Physical Streaming Replication**: A replication protocol where the primary server continuously transmits raw binary Write-Ahead Log (WAL) records over a network socket to standby instances, which replay them directly into their local storage.
- **Recovery Point Objective (RPO)**: The maximum acceptable data loss measured in time (e.g., zero seconds of lost transactions) in the event of an unplanned primary server failure.
- **Recovery Time Objective (RTO)**: The maximum acceptable duration of service downtime before a standby assumes primary leadership and resumes client application traffic.
- **Quorum Replication**: A synchronous replication topology where a transaction commits only after a defined quorum ($K$ of $N$) of standby replicas confirm receipt and flushing of WAL records.
- **Replication Slot**: A cluster state anchor that guarantees the primary server will not discard WAL segments or purge dead tuples needed by a standby or logical subscriber until that consumer confirms receipt.
- **Synchronized Failover Slots**: An enterprise replication capability introduced in **PostgreSQL 17** (and enhanced in PostgreSQL 18) that synchronizes logical replication slots to physical standbys (`sync_replication_slots`), so that CDC consumers (such as Debezium) can continue on a newly promoted primary. They may receive some changes twice.
- **Patroni**: An enterprise high-availability daemon that utilizes a Distributed Consensus Store (DCS, such as `etcd` or Consul) implementing Raft consensus to guarantee automated, split-brain-free leader election and failover.
- **Fencing (STONITH)**: "Shoot The Other Node In The Head" — the isolation mechanism that forcibly cuts power or network access to an unresponsive primary node to prevent split-brain dual-primary corruption.
- **Vector Similarity Search (`pgvector`)**: An extension providing dense high-dimensional vector embeddings and Approximate Nearest Neighbor (ANN) indexing (HNSW and IVFFlat) to execute semantic similarity searches for generative AI applications.

---

## 2. Physical Streaming Replication & Synchronous Commit Levels

Physical streaming replication replicates the exact binary state of the database cluster:

```mermaid
flowchart LR
    subgraph PrimaryNode["Primary Node (Read-Write)"]
        Backends["Backend Processes"] --> WALBuff["wal_buffers"]
        WALBuff --> WALSend["walsender Process"]
    end

    subgraph StandbyNode["Standby Replica (Read-Only)"]
        WALRecv["walreceiver Process"] --> Startup["Startup Process (WAL Replay Engine)"]
        Startup --> SharedBuf["Standby shared_buffers & Storage"]
    end

    WALSend -->|"TCP Streaming Socket"| WALRecv
```

### Synchronous Commit Modes (`synchronous_commit`)

Replication durability is controlled on the primary server per transaction or cluster-wide:

```mermaid
flowchart TD
    subgraph CommitModes["Durability vs. Latency Spectrum"]
        Off["synchronous_commit = off<br/>Returns immediately before local WAL flush<br/>(A crash can lose up to 3 × wal_writer_delay, 600 ms by default)"]
        Local["synchronous_commit = local<br/>Waits for local primary disk fsync<br/>(Survives local crash; RPO > 0 on standby failover)"]
        RemoteWrite["synchronous_commit = remote_write<br/>Waits until standby has written WAL to its OS cache<br/>(Survives a PostgreSQL crash on the standby, not an OS crash)"]
        On["synchronous_commit = on (Default)<br/>Waits until standby flushes WAL to disk with fsync<br/>(Zero RPO: survives primary destruction; equivalent to local if no sync standby is configured)"]
        RemoteApply["synchronous_commit = remote_apply<br/>Waits until standby actually replays WAL into memory<br/>(Zero read-after-write replication lag on standby!)"]

        Off --- Local --- RemoteWrite --- On --- RemoteApply
    end
```

> [!NOTE]
> `synchronous_commit = on` is the default setting in PostgreSQL. When no standby names are configured in `synchronous_standby_names`, `on` behaves identically to `local`, waiting only for the local WAL flush and not for a standby.

### Quorum Replication Syntax

To prevent a single slow or stalled standby from blocking all commits on the primary:

```ini
# Commit succeeds when ANY 2 out of 3 standbys flush WAL to disk:
synchronous_standby_names = 'ANY 2 (standby_us_east, standby_us_west, standby_eu_central)'
```

---

## 3. Replication Slots & The Inactive Slot Disk-Exhaustion Hazard

A replication slot ensures that the primary never deletes WAL files required by a downstream replica or CDC subscriber:

```mermaid
flowchart TD
    Slot["Active Replication Slot: repl_slot_standby1"] --> Pin["Pins Primary WAL Deletion at LSN 0/1600000"]
    Standby["Standby Crashes or Disconnects!"] --> Inactive["Slot Remains in Catalog (active = false)"]
    Inactive --> Retention["Primary Accumulates 100% of New WAL Segments!"]
    Retention --> DiskFull["DISK FULL! Primary Shuts Down! Outage!"]
```

### The Mandatory Production Defense: `max_slot_wal_keep_size`

Never create a replication slot without configuring WAL retention limits:

```ini
# postgresql.conf
# Maximum volume of WAL that replication slots can retain (default -1: no limit):
max_slot_wal_keep_size = 64GB
```

If any slot, inactive or only far behind, needs more than 64GB of WAL, PostgreSQL invalidates the slot and resumes normal WAL cleanup, preserving primary database availability at the expense of forcing the replica to rebuild.

---

## 4. Logical Replication, CDC & PostgreSQL 17+ Synchronized Failover Slots

Logical replication uses PostgreSQL's logical decoding engine (`pgoutput`) to stream decoded row modifications:

```sql
-- On Primary:
CREATE PUBLICATION customer_events FOR TABLE customers, orders;

-- On Subscriber:
CREATE SUBSCRIPTION customer_subscriber
    CONNECTION 'host=primary_host port=5432 user=replicator dbname=prod_db'
    PUBLICATION customer_events;
```

### The Failover Problem Solved in PostgreSQL 17/18

Historically, logical replication slots existed **only on the primary**. If the primary crashed and a physical standby was promoted, the logical replication slots were missing on the new primary, breaking Change Data Capture (Debezium/Kafka) pipelines and requiring full re-snapshots.

**The Solution**: PostgreSQL 17 introduced **synchronized failover slots**:

- Physical standbys continuously synchronize logical replication slot positions from the primary via `sync_replication_slots = true`. The standby also needs `hot_standby_feedback = on`, a physical slot in `primary_slot_name` and a `dbname` in `primary_conninfo`.
- The position on the standby can lag. Name the physical slots in `synchronized_standby_slots`, so that the primary sends changes to subscribers only after the standby has them. Otherwise a subscriber can be ahead of the new primary.
- After a promotion, subscriptions created with `failover = true` continue from the last synchronized position. Consumers outside PostgreSQL can receive some changes twice, so they must be idempotent.

### Changes in PostgreSQL 19

**Sequences can be synchronized.** Logical replication never copied sequence values, so after a switch-over the new primary could hand out numbers that already existed. A publication can now contain sequences:

```sql
-- publisher
CREATE PUBLICATION seqs FOR ALL SEQUENCES;
-- subscriber: copies the values once
CREATE SUBSCRIPTION seq_sub CONNECTION '...' PUBLICATION seqs;
-- subscriber: copy them again, for example right before a switch-over
ALTER SUBSCRIPTION seq_sub REFRESH SEQUENCES;
```

This is a copy on command, not continuous replication. Between two refreshes the values drift apart. A switch-over therefore needs this order: stop writes, refresh sequences, wait until the synchronization has finished, then send writes to the new server.

**Logical replication without a restart.** With `wal_level = replica` the server raises the WAL detail by itself when the first logical slot needs it. The read-only setting `effective_wal_level` shows the level in use. Before version 19 you had to set `wal_level = logical` and restart.

---

## 5. Automated High Availability with Patroni & Raft Consensus

Safe automatic failover requires a distributed consensus store (DCS) to prevent **Split-Brain** (where two servers believe they are the primary, accepting conflicting writes and corrupting data).

```mermaid
flowchart TD
    subgraph DCS["Distributed Consensus Store (etcd Cluster - Raft Protocol)"]
        LeaderKey["/service/batman/leader -> Node 1 (TTL 30s)"]
    end

    subgraph Cluster["PostgreSQL Cluster (Managed by Patroni)"]
        Node1["Node 1 (Active Primary)<br/>• Patroni holds leader key in etcd<br/>• Renews the key every 10s"]
        Node2["Node 2 (Streaming Standby)<br/>• Patroni streams WAL from Node 1<br/>• Watches leader key in etcd"]
    end

    Node1 <--> DCS
    Node2 <--> DCS

    Fail["Node 1 Network Partition / Crash!"] --> Lost["Node 1 cannot renew the key"]
    Lost --> Fencing["Patroni on Node 1 stops PostgreSQL before the TTL ends<br/>(a watchdog resets the host if Patroni itself hangs)"]
    Fencing --> Elect["The key expires, Node 2 takes it"]
    Elect --> Promote["Node 2 is Promoted to Primary!"]
```

The defaults are `ttl` 30, `loop_wait` 10 and `retry_timeout` 10 seconds, and `loop_wait + 2 * retry_timeout` must not exceed `ttl`. Patroni has no STONITH of its own. The watchdog is optional and covers the case in which Patroni cannot stop PostgreSQL.

### Application Connection Configuration for HA

Clients connect using comma-separated host connection strings with `target_session_attrs`:

```text
postgresql://node1:5432,node2:5432/production_db?target_session_attrs=read-write&connect_timeout=3
```

If Node 1 fails and Node 2 is promoted, client connection pools automatically cycle through the host list and discover the new read-write primary within seconds.

### Reading Your Own Writes From a Standby: `WAIT FOR LSN`

An asynchronous standby can lag, so a user may not see a change they have just saved. PostgreSQL 19 lets the reader wait for a position in the WAL:

```sql
-- 1. On the primary, after COMMIT:
SELECT pg_current_wal_insert_lsn();        -- 0/20349A0, keep it in the user session

-- 2. On the standby, before the query and outside a transaction:
WAIT FOR LSN '0/20349A0' WITH (TIMEOUT '500ms', NO_THROW);
-- status: success | timeout | not in recovery
SELECT * FROM user_orders WHERE id = 42;
```

- Take the position after the commit. An earlier one does not cover the commit record.
- With `NO_THROW` the application must check the status. `timeout` means the data may be old: read from the primary instead. `not in recovery` means the server is a primary or was promoted.
- Without `TIMEOUT` the command waits without limit.
- Run it as the first command, before the transaction takes a snapshot or a lock. It cannot run in a function or `DO` block.
- The command compares only the number and knows nothing about timelines. Do not keep a position across a failover.

---

## 6. Generative AI Vector Search: `pgvector` Architecture

The `pgvector` extension provides native storage and indexing for dense vector embeddings:

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE item_embeddings (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    embedding VECTOR(1536) -- 1536-dimensional OpenAI embeddings
);
```

### Vector Distance Metrics:

- **L2 Distance (`<->`)**: Euclidean distance ($\sqrt{\sum (u_i - v_i)^2}$).
- **Inner Product (`<#>`)**: Negative dot product ($-\sum u_i v_i$).
- **Cosine Distance (`<=>`)**: $1 - \frac{u \cdot v}{\|u\| \|v\|}$ (standard for normalized text embeddings).

```sql
-- Find top 5 most semantically similar items:
SELECT id, title, (embedding <=> $query_vector) AS cosine_distance
FROM item_embeddings
ORDER BY embedding <=> $query_vector
LIMIT 5;

-- The operator class must match the operator of the query:
CREATE INDEX ON item_embeddings USING hnsw (embedding vector_cosine_ops);
```

### Approximate Nearest Neighbor (ANN) Indexing: HNSW vs. IVFFlat

```mermaid
flowchart LR
    subgraph HNSW["HNSW (Hierarchical Navigable Small World)"]
        H1["Multi-layer graph structure"]
        H2["Better trade of speed for recall"]
        H3["Fast queries; larger memory footprint"]
    end

    subgraph IVFFlat["IVFFlat (Inverted File Flat)"]
        I1["Voronoi cell clustering"]
        I2["Fast index build time"]
        I3["Requires table to be pre-populated"]
    end
```

| Dimension | HNSW (`USING hnsw`) | IVFFlat (`USING ivfflat`) |
| :-- | :-- | :-- |
| **Index Structure** | Multi-layer proximity graph | Inverted list of Voronoi centroid clusters |
| **Build Time** | High CPU & memory during build | Fast, lightweight build |
| **Query Speed** | **Extremely Fast** ($O(\log N)$) | Moderate (depends on `probes`) |
| **Operator classes** | `vector_l2_ops`, `vector_ip_ops`, `vector_cosine_ops` | Same |
| **Recall Accuracy** | Better at the same speed; rises with `hnsw.ef_search` | Rises with `ivfflat.probes` |
| **Build Pre-requisite** | Can be built on empty table | **Must be built after data is loaded** for clustering |
| **Tuning Parameters** | `m`, `ef_construction`, `hnsw.ef_search` | `lists`, `ivfflat.probes` |

---

## 7. Production Observability: `pg_stat_statements`, `pg_stat_io` & Wait Events

### 1. Query Performance Profiling (`pg_stat_statements`)

Tracks normalized execution statistics across all SQL queries:

```sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;

-- Top 5 queries consuming the most total execution time:
SELECT
    queryid,
    substr(query, 1, 60) AS short_query,
    calls,
    round(total_exec_time::numeric, 2) AS total_ms,
    round(mean_exec_time::numeric, 2) AS mean_ms,
    round((100.0 * shared_blks_hit / nullif(shared_blks_hit + shared_blks_read, 0))::numeric, 2) AS cache_hit_pct
FROM pg_stat_statements
ORDER BY total_exec_time DESC
LIMIT 5;
```

### 2. Disk I/O Breakdown (`pg_stat_io`)

Introduced in PostgreSQL 16, `pg_stat_io` provides granular I/O telemetry partitioned by backend type, context, and target:

```sql
SELECT backend_type, context, object, reads, writes, writebacks, extends
FROM pg_stat_io
WHERE reads > 0 OR writes > 0;
```

### 3. Diagnosing Lock Bottlenecks in Real Time

`pg_blocking_pids()` gives the sessions that block another one, including those that only wait ahead of it in the queue:

```sql
SELECT pid, pg_blocking_pids(pid) AS blocked_by, wait_event_type, query
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

The join over `pg_locks` shows the locks themselves. It lists every other session with a lock on the same object, also those that do not conflict:

```sql
SELECT
    blocked_locks.pid     AS blocked_pid,
    blocked_activity.usename  AS blocked_user,
    blocking_locks.pid    AS blocking_pid,
    blocking_activity.usename AS blocking_user,
    blocked_activity.query    AS blocked_statement,
    blocking_activity.query   AS blocking_statement
FROM  pg_catalog.pg_locks         blocked_locks
JOIN pg_catalog.pg_stat_activity blocked_activity ON blocked_activity.pid = blocked_locks.pid
JOIN pg_catalog.pg_locks         blocking_locks
    ON blocking_locks.locktype = blocked_locks.locktype
    AND blocking_locks.database IS NOT DISTINCT FROM blocked_locks.database
    AND blocking_locks.relation IS NOT DISTINCT FROM blocked_locks.relation
    AND blocking_locks.page IS NOT DISTINCT FROM blocked_locks.page
    AND blocking_locks.tuple IS NOT DISTINCT FROM blocked_locks.tuple
    AND blocking_locks.virtualxid IS NOT DISTINCT FROM blocked_locks.virtualxid
    AND blocking_locks.transactionid IS NOT DISTINCT FROM blocked_locks.transactionid
    AND blocking_locks.classid IS NOT DISTINCT FROM blocked_locks.classid
    AND blocking_locks.objid IS NOT DISTINCT FROM blocked_locks.objid
    AND blocking_locks.objsubid IS NOT DISTINCT FROM blocked_locks.objsubid
    AND blocking_locks.pid != blocked_locks.pid
JOIN pg_catalog.pg_stat_activity blocking_activity ON blocking_activity.pid = blocking_locks.pid
WHERE NOT blocked_locks.granted;
```

---

## 8. Then vs. Now: Replication & Extensions

| Capability | PostgreSQL $\le$ 16 | PostgreSQL 17 | PostgreSQL 18 | PostgreSQL 19 |
| :-- | :-- | :-- | :-- | :-- |
| **Logical slots after failover** | Lost | `failover` slots, `sync_replication_slots` | Same | Statistics on skipped slot synchronization |
| **Sequences** | Copied by hand | Copied by hand | Copied by hand | `FOR ALL SEQUENCES`, `REFRESH SEQUENCES` |
| **Reading your writes on a standby** | Polling `pg_last_wal_replay_lsn()` or `remote_apply` | Same | Same | `WAIT FOR LSN` |
| **Turning on logical decoding** | `wal_level = logical` and a restart | Same | Same | Automatic with `wal_level = replica` |
| **Abandoned slots** | `max_slot_wal_keep_size` since 13 | Adds `inactive_since` | `idle_replication_slot_timeout` | Same |

---

## Version History & Architectural Evolution

| Version / Milestone | Year | Architectural Shifts & Key Capabilities | Deprecations & Breaking Hazards |
| --- | :-: | --- | --- |
| **PostgreSQL 14** | 2021 | Multirange types; LZ4 for TOAST; bottom-up index deletion against B-tree bloat; `SEARCH` and `CYCLE`; `jsonb` subscripts; `DETACH PARTITION CONCURRENTLY`; pipeline mode in `libpq`; `pg_amcheck`. | New passwords are hashed with SCRAM-SHA-256 by default. |
| **PostgreSQL 15** | 2022 | SQL-standard `MERGE` statement; Zstandard (`zstd`) compression for WAL and `pg_basebackup`; ICU collations as the default of a database; `jsonlog` structured logging; logical replication row-filtering predicates and column projection lists. | Public schema default `CREATE` privilege revoked from `PUBLIC` (`REVOKE CREATE ON SCHEMA public FROM PUBLIC`); Python 2 support permanently removed from PL/Python. |
| **PostgreSQL 16** | 2023 | Logical replication from standby nodes; bidirectional logical replication with origin filtering; SIMD-accelerated CPU operations; `pg_stat_io` fine-grained storage telemetry across backends, targets, and I/O contexts. | `promote_trigger_file` removed; use `pg_ctl promote` or `pg_promote()`. |
| **PostgreSQL 17** | 2024 | Radix tree memory structure for `VACUUM` (slashing index scan memory by up to 20×); native physical incremental backups (`pg_combinebackup`); SQL/JSON `JSON_TABLE` constructors; synchronized failover replication slots (`sync_replication_slots`). | `db_user_namespace` and `old_snapshot_threshold` removed. |
| **PostgreSQL 18** | 2025 | Native RFC 9562 `uuidv7()` generation; Virtual Generated Columns (`GENERATED ALWAYS AS (...) VIRTUAL`); asynchronous I/O (`io_method = worker \| io_uring`); unified `RETURNING OLD / NEW` mutation auditing; optimizer statistics kept by `pg_upgrade`; B-tree skip scans; temporal keys; OAuth sign-in. | `initdb` turns on data checksums; `pg_upgrade` needs the same setting in both clusters. MD5 passwords deprecated. |
| **PostgreSQL 19** | 2026 | `REPACK` with `CONCURRENTLY`; `pg_plan_advice`; `WAIT FOR LSN`; synchronization of sequences; logical decoding without a restart; `IGNORE NULLS`; `ON CONFLICT DO SELECT`; parallel autovacuum with scores. | `jit` off, `lz4` as the default for TOAST, `log_lock_waits` on; `io_workers` and RADIUS removed; `max_locks_per_transaction` is 128. Upgrade list: [Module 12 §7](12-durability-backup-and-pitr.md#before-an-upgrade-to-postgresql-19). |

---

## Quorum Commit and DCS Lease Procedures

<!-- algorithm: QUORUM_SATISFIED lib=../examples/lib/13-replication-quorum.ts#quorumSatisfied -->

```text
QUORUM_SATISFIED(commitLsn, requiredQuorum, standbys)
1   1. if requiredQuorum ≤ 0 then return true
2   2. acks ← 0
3   3. for each s in standbys
4   4.     // invariant: acks equals the count of standbys inspected so far with flushLsn ≥ commitLsn
5   5.     if s.flushLsn ≥ commitLsn then acks ← acks + 1
6   6. return acks ≥ requiredQuorum
```

The invariant mirrors PostgreSQL's `ANY K (...)` synchronous commit rule: commit waits until at least `K` distinct configured standbys confirm flushing through `commitLsn`. Time is $O(N)$ over standby count and space is $O(1)$. Implemented in [`../examples/lib/13-replication-quorum.ts`](../examples/lib/13-replication-quorum.ts).

**Optimizations:** Using `ANY K (s1, s2, s3)` instead of `FIRST K` avoids stalling all commits when a single priority standby restarts or lags (trade-off: losing $N - K + 1$ standbys simultaneously still blocks synchronous writers until `synchronous_standby_names` is adjusted or a standby recovers).

<!-- algorithm: PATRONI_LEASE_STEP lib=../examples/lib/13-replication-quorum.ts#PatroniLeaseCluster -->

```text
PATRONI_LEASE_STEP(cluster, action)
1   1. // invariant: at most one node holds role PRIMARY at every state transition
2   2. on renewLease(node):
3   3.     if node is partitioned or leaseOwner ≠ node then return false
4   4.     leaseTtl ← MAX_TTL; return true
5   5. on tick():
6   6.     if leaseTtl > 0 then leaseTtl ← leaseTtl − 1
7   7.     if leaseTtl = 0 then mark leaseOwner FENCED; leaseOwner ← null
8   8. on promoteStandby(node):
9   9.     if leaseOwner ≠ null or node is partitioned or other node is PRIMARY then return false
10   10.    node ← PRIMARY; leaseOwner ← node; leaseTtl ← MAX_TTL; return true
```

The invariant holds because promotion is gated on `leaseOwner = null`, and `tick()` demotes/fences the previous holder immediately when `leaseTtl` reaches `0`, preventing two concurrent writable primaries (split-brain) under clean fencing. Time and space are $O(1)$ per step. Implemented in [`../examples/lib/13-replication-quorum.ts`](../examples/lib/13-replication-quorum.ts) and bounded-checked in `../examples/tla/13-patroni-lease.tla.ts` (bounds: 2 nodes, TTL 0..2, 4 steps).

**Optimizations:** Heartbeats renew the DCS lease before TTL expiry so steady-state primaries never stall (trade-off: real networks require a watchdog to cover delayed packets or GC/VM pauses).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `pgvector` HNSW recall collapse under selective relational `WHERE` filters**

- **Naive assumption / failure mode:** Teams combine `ORDER BY embedding <=> $q LIMIT 10` with a selective tenant or category filter (`WHERE tenant_id = 42`) and expect HNSW to always return 10 relevant matches.
- **Mechanism and observable signal:** Post-filtering scans only the top `hnsw.ef_search` (default 40) graph candidates before applying `WHERE tenant_id = 42`; if only 2 of the top 40 global vectors belong to tenant 42, the query returns 2 rows (under-recall) or zero rows with no error, even when thousands of matching tenant rows exist.
- **Production practice and trade-off:** Enable iterative index scans (available in newer `pgvector` releases), raise `hnsw.ef_search`, or partition/partial-index hot large tenants; higher `ef_search` and iterative scans trade extra CPU/graph hops and latency for restored recall.

**Case 2: `pg_stat_statements` blind spots from eviction and normalization**

- **Naive assumption / failure mode:** Operators rely solely on `pg_stat_statements` defaults to diagnose sudden slowdowns during deployments.
- **Mechanism and observable signal:** Statements that differ in more than their constants, such as generated column lists or table names, each get their own `queryid`; above `pg_stat_statements.max` (default 5000) the least-executed entries are evicted (`pg_stat_statements_info.dealloc` climbs), and a statement that fails is not counted at all. Lists of constants no longer cause this since PostgreSQL 18, because they are squashed to one element.
- **Production practice and trade-off:** Keep the text of generated queries stable, monitor `dealloc` in `pg_stat_statements_info`, raise `pg_stat_statements.max`, find failed statements in the server log, and pair with wait-event snapshots; larger tracking tables consume modest extra shared memory in exchange for un-evicted query visibility.

## Expert and Niche Boundary Cases

- **Synchronous `ANY K` quorum stalls when fewer than `K` standbys meet `commitLsn` — Trigger:** `synchronous_standby_names = 'ANY 3 (...)'` names three standbys and only two have flushed to `commitLsn = 100` (`eu-central` lags at `80`). **Observable signal:** `quorumSatisfied(100, 3, standbys)` returns `false`, and commits on the primary wait on the `SyncRep` event. With `ANY 2` the same state returns `true`. **Blast radius:** Complete primary write stall if too many standbys disconnect simultaneously under strict sync replication. **Decision/containment rule:** Match `K` to tolerable failure count (`ANY 1` across 2 standbys for single-node tolerance; `ANY 2` across 3 for two copies and one tolerated failure) and monitor `sync_state` in `pg_stat_replication`. Proof: [`../examples/13-replication-quorum.test.ts`](../examples/13-replication-quorum.test.ts) › `"quorumSatisfied enforces ANY K of N synchronous standby flush LSN acknowledgments"` — asserts quorum `2` succeeds and quorum `3` fails when only 2 of 3 standbys reach `flushLsn = 100`.
- **Inactive replication slot invalidation stops `pg_wal` exhaustion — Trigger:** A standby disconnects and WAL generation pushes retained bytes past `max_slot_wal_keep_size` (`maxKeepWal = 2`); bounded-checked in `../examples/tla/13-slot-wal-guard.tla.ts`. **Observable signal:** At `2` units the slot remains intact; generating `1` more unit sets `slotInvalidated = true`, drops retained WAL to `0`, keeps `diskExhausted = false`, and prevents silent reactivation on `reconnect()`. **Blast radius:** Primary stays online, but the invalidated replica/CDC subscriber must be re-initialized from a fresh base backup or snapshot. **Decision/containment rule:** Always configure `max_slot_wal_keep_size` and alert when `pg_replication_slots.wal_status` moves from `reserved` to `extended` or `unreserved`/`lost`. Proof: [`../examples/13-replication-quorum.test.ts`](../examples/13-replication-quorum.test.ts) › `"ReplicationSlotGuard invalidates inactive slot exceeding maxKeepWal instead of exhausting disk"` — asserts invalidation triggers above `maxKeepWal`, `diskExhausted` stays `false`, and `reconnect()` cannot reactivate the slot.
- **Patroni DCS lease fences old primary before standby promotion — Trigger:** Primary `n1` becomes partitioned and stops renewing its Raft/DCS lease while `n2` waits to promote; bounded-checked in `../examples/tla/13-patroni-lease.tla.ts`. **Observable signal:** `promoteStandby('n2')` returns `false` while `leaseTtl > 0`; once `tick()` expires the lease, `n1` transitions to `'FENCED'`, `n2` promotes to `'PRIMARY'`, and `hasSplitBrain()` stays `false`. **Blast radius:** Unfenced promotion risks irreversible divergent writes across two active primaries. **Decision/containment rule:** Require DCS lease expiry before automated promotion, turn on the watchdog and validate failover under partition drills. Proof: [`../examples/13-replication-quorum.test.ts`](../examples/13-replication-quorum.test.ts) › `"PatroniLeaseCluster fences old primary on lease expiry before allowing standby promotion"` — asserts promotion fails until TTL hits `0`, `n1` becomes `FENCED`, `n2` becomes `PRIMARY`, and `hasSplitBrain()` is `false`.
- **PG17/18 logical publication catalog vs. failover slot state — Trigger:** Creating a publication on a primary node without verifying standby `sync_replication_slots` and `failover = true` subscriptions. **Observable signal:** `pg_publication` confirms the publication exists, whereas logical slot sync onto physical standbys requires explicit standby configuration and monitoring in `pg_replication_slots`. **Blast radius:** Silent CDC break on primary failover when teams assume `CREATE PUBLICATION` implies failover-safe slots. **Decision/containment rule:** Verify `pg_replication_slots.failover = true` and `synced = true` on standbys separately from publication existence. Proof: non-executable — synchronized failover slots across a primary/standby pair require a two-node cluster outside the single-process PGlite harness in `../examples/`; see [§4 Logical Replication, CDC & PostgreSQL 17+ Synchronized Failover Slots](#4-logical-replication-cdc--postgresql-17-synchronized-failover-slots).

## Continuity

- **Previous module:** [Module 12: Durability, Write-Ahead Logging, Backup & Point-In-Time Recovery](12-durability-backup-and-pitr.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 13 (streaming/logical replication, failover slots, Patroni, `pgvector`, observability).
- **More about the theory,** optional reading: [data-systems · Module 07 §4: Physical versus Logical Replication and Change Data Capture (CDC)](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md#4-physical-versus-logical-replication-and-change-data-capture-cdc), about replication/CDC theory. This track adds PostgreSQL's `walsender`, `sync_replication_slots`, `pgoutput`, and `max_slot_wal_keep_size`.
- **More about the theory,** optional reading: [distributed-systems · Module 07 §1: Raft Roles and State Transition Machine](../../../architecture/distributed-systems/modules/07-raft-consensus-deep-dive.md#1-raft-roles-and-state-transition-machine) and [distributed-systems · Module 08 §2: The Lease Mechanism and the GC Pause Trap](../../../architecture/distributed-systems/modules/08-distributed-coordination-and-locks.md#2-the-lease-mechanism-and-the-gc-pause-trap), about Raft and lease/fencing theory. This track adds Patroni's DCS integration and `target_session_attrs=read-write`.
- **More about the theory,** optional reading: [data-systems · Module 03 §4: Vector Search and Approximate Nearest Neighbors (ANN)](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#4-vector-search-and-approximate-nearest-neighbors-ann), about HNSW/IVFFlat theory. This track adds `pgvector` operators and tuning deltas.

---

## Interview Drill

<details><summary>1. How do Synchronized Failover Slots in PostgreSQL 17+ solve the historical problem of running Change Data Capture (CDC) across high-availability failovers?</summary>

Historically, logical replication slots existed only on the primary (as files in `pg_replslot`). If the primary failed and a physical standby was promoted to primary, the logical replication slots did not exist on the promoted node. Downstream CDC pipelines (such as Debezium or Kafka Connect) could not resume streaming and were forced to perform full, expensive re-snapshots of the entire database. PostgreSQL 17 introduced `sync_replication_slots = true` and failover slots (`ALTER SUBSCRIPTION ... SET (failover = true)`). The standby continuously synchronizes the LSN commit positions of logical replication slots from the primary. After a promotion, consumers continue from the last synchronized position. They can see some changes twice, and with `synchronized_standby_slots` on the primary they cannot get ahead of the standby and miss some.

More in [4. Logical Replication, CDC & PostgreSQL 17+ Synchronized Failover Slots](#4-logical-replication-cdc--postgresql-17-synchronized-failover-slots).

</details>

<details><summary>2. Why can an abandoned or disconnected replication slot cause a total database cluster outage, and how do you prevent it?</summary>

A replication slot guarantees that the primary server will not remove any WAL segment that has not yet been acknowledged by the replica or subscriber. If a replica crashes, is decommissioned, or loses network connectivity while its replication slot remains registered in the primary's catalog, the primary stops deleting WAL files. WAL segments accumulate in `pg_wal` until the physical storage volume is 100% full. At that point, PostgreSQL cannot write new WAL records and initiates an emergency shutdown, causing a cluster-wide outage. The mandatory prevention is configuring `max_slot_wal_keep_size` (e.g. `64GB`) in `postgresql.conf`. If a slot falls further behind than this threshold, PostgreSQL invalidates the slot and resumes WAL deletion, preserving primary availability.

More in [3. Replication Slots & The Inactive Slot Disk-Exhaustion Hazard](#3-replication-slots--the-inactive-slot-disk-exhaustion-hazard).

</details>

<details><summary>3. Explain the difference between `synchronous_commit = on`, `remote_write`, and `remote_apply` in streaming replication.</summary>

- `remote_write`: The primary transaction commit waits until the standby has received the WAL bytes over the network socket and written them into the standby's operating system page cache. The transaction is durable against a primary crash and a crash of PostgreSQL on the standby, but not if the standby's operating system crashes or loses power as well.
- `on`: The primary commit waits until the standby has written the WAL records to non-volatile disk storage using an `fsync` system call. Guarantees zero data loss (RPO = 0) even if the primary is destroyed.
- `remote_apply`: The primary commit waits until the standby has not only flushed the WAL to disk, but the standby's startup process has physically replayed the WAL into the standby's `shared_buffers` and storage. This guarantees **read-your-writes consistency**: a query sent to a standby that confirmed the commit observes the changes. Standbys outside the quorum can still lag.

More in [2. Physical Streaming Replication & Synchronous Commit Levels](#2-physical-streaming-replication--synchronous-commit-levels).

</details>

<details><summary>4. Compare HNSW and IVFFlat index architectures in `pgvector`.</summary>

- **IVFFlat** partitions vector space into Voronoi cells using k-means clustering. At query time, only vectors in the centroids closest to the query vector are probed (`ivfflat.probes`). It builds quickly and consumes modest memory, but gives less recall at the same speed and **should be built only after data is loaded** into the table, because training clusters on an empty table produces skewed, ineffective centroids.
- **HNSW** builds a multi-layer hierarchical proximity graph where higher layers have long-range skips and lower layers have dense local connections. It gives a better trade between speed and recall, and can be built on an empty table with incremental inserts. However, it requires significantly more memory to hold graph pointers and takes substantially longer to build.

More in [6. Generative AI Vector Search: `pgvector` Architecture](#6-generative-ai-vector-search-pgvector-architecture).

</details>

<details><summary>5. How does Patroni prevent "Split-Brain" scenarios during an automated failover event?</summary>

Patroni uses a Distributed Consensus Store (DCS, e.g. `etcd` or Consul) backed by the Raft consensus algorithm. The primary Patroni node acquires a leader key in the DCS with a time-to-live (TTL, 30 seconds by default) and renews it every 10 seconds. If network partition separates the primary:

1. The primary fails to renew its lease; Patroni stops PostgreSQL on it before the TTL ends.
2. The remaining nodes elect a new leader only if they represent a consensus quorum in the DCS.
3. The standby with the highest WAL LSN is promoted.
4. If Patroni hangs and cannot stop the old primary, a configured watchdog resets the host. Patroni does not cut power to other nodes (STONITH).

More in [5. Automated High Availability with Patroni & Raft Consensus](#5-automated-high-availability-with-patroni--raft-consensus).

</details>

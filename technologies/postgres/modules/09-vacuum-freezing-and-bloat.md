# Module 09 — Vacuum Internals, Freezing, Bloat Mitigation & Storage Reclamation

Welcome to **Module 09** of the PostgreSQL curriculum. This module provides complete, academically grounded, and staff-level operational knowledge for managing MVCC storage reclamation and transaction horizon health in PostgreSQL 18. We dissect the internal mechanics of MVCC table and index bloat, evaluate Heap-Only Tuple (HOT) optimizations, formulate autovacuum tuning algorithms, analyze the mathematical hazard of 32-bit Transaction ID (XID) wraparound, unmask the three critical vacuum horizon blockers, clarify PostgreSQL 18's partitioned maintenance semantics, and examine PostgreSQL 19's native `REPACK` revolution.

---

## 1. Core Terminology & Concept Definitions

- **Table & Index Bloat**: Physical disk space allocated inside 8KB pages containing dead tuple versions or unused line pointers that have not been reclaimed or reused, inflating cache footprint and degrading I/O throughput.
- **Autovacuum Daemon**: A multi-process background automation subsystem that periodically scans relations to remove dead tuple versions, update the Visibility Map (`_vm`) and Free Space Map (`_fsm`), freeze transaction IDs to prevent wraparound, and update optimizer statistics via `ANALYZE`.
- **Heap-Only Tuples (HOT)**: An engine optimization where an `UPDATE` places a new tuple version onto the exact same 8KB disk page without creating new index entries across secondary indexes, chaining line pointers internally.
- **Fillfactor**: A table storage parameter (default: 100 for tables, 90 for B-Tree indexes) specifying the percentage of an 8KB page packed during `INSERT`, reserving the remaining space for future in-page HOT updates.
- **Transaction ID (XID) Wraparound**: The mathematical threshold where the 32-bit transaction counter exhausts its $2^{31}$ comparison horizon, threatening total data invisibility and forcing the cluster into emergency read-only shutdown unless past tuples are frozen.
- **`FrozenTransactionId` (`= 2`)**: A special sentinel transaction identifier defined as mathematically older than every valid transaction ID, permanently establishing a tuple as visible to all current and future transactions.
- **Oldest Active `xmin` Horizon**: The lowest transaction ID of any active transaction, prepared transaction, or inactive replication slot in the cluster. Autovacuum cannot reclaim any dead tuple version deleted by a transaction newer than this horizon.
- **PostgreSQL 19 `REPACK`**: A native engine command introduced in PostgreSQL 19 that rebuilds bloated tables and indexes online without acquiring an exclusive table lock, replacing `VACUUM FULL` and third-party tools like `pg_repack`.

---

## 2. MVCC Storage Lifecycle & Bloat Dynamics

Because PostgreSQL updates and deletes do not overwrite data in place, every modification creates dead tuple versions:

```mermaid
flowchart TD
    subgraph PageBloat["MVCC Bloat and Cleanup Lifecycle"]
        Page1["8KB Block: 4 Active Tuples, 6 Dead Tuples<br/>(Disk Footprint Inflated)"]
        Vacuum["VACUUM / Autovacuum Scan<br/>• Scans 8KB pages<br/>• Clears dead ItemPointers<br/>• Registers free space in _fsm fork"]
        Page2["Clean 8KB Block:<br/>Free space available for new INSERTS!<br/>Visibility Map (_vm) marked clean."]
    end
    Page1 --> Vacuum --> Page2
```

### The Three Costs of Bloat:

1. **Buffer Cache Degradation**: An 8KB block containing 1 active tuple and 99 dead tuples consumes 8KB of `shared_buffers` to cache a single active row.
2. **I/O Inflation**: Sequential scans and index scans must read bloated pages from storage, driving up random I/O and latency.
3. **Index Bloat**: Unlike tables, index pages cannot reclaim space without page rebalancing or deduplication, leading to sparse index trees.

---

## 3. Heap-Only Tuples (HOT) & Fillfactor Optimization

Heap-Only Tuples (HOT) is PostgreSQL's primary defense against write amplification on tables with secondary indexes.

```mermaid
flowchart LR
    subgraph WithoutHOT["Standard Update (No HOT): Index Bloat"]
        IndexEntry1["Index: points to (0, 1)"]
        IndexEntry2["Index: points to (0, 2) [NEW ENTRY ADDED]"]
        T1["Tuple V1 (0, 1)"]
        T2["Tuple V2 (0, 2)"]
    end

    subgraph WithHOT["HOT Update: Zero Index Overhead"]
        IndexEntry["Index: points to (0, 1) only"]
        LP1["Line Pointer 1 (REDIRECT to LP 2)"]
        LP2["Line Pointer 2 (Normal)"]
        Tuple2["New Tuple V2 (on same page!)"]

        IndexEntry --> LP1 --> LP2 --> Tuple2
    end
```

### The Two Mandatory Prerequisites for HOT:

1. The new tuple version must physically fit onto the **exact same 8KB page** as the previous version.
2. The `UPDATE` statement **must not modify any column referenced by any index** on the table.

### Tuning `fillfactor` for HOT

By default, `fillfactor = 100`, meaning `INSERT` fills pages completely, leaving zero room for HOT updates. On high-churn transactional tables:

```sql
-- Reserve 15% of each page for in-page HOT updates:
ALTER TABLE user_sessions SET (fillfactor = 85);
VACUUM FULL user_sessions; -- Or REINDEX / pg_repack to apply
```

Now, subsequent `UPDATE`s place new versions on the same page, chaining line pointers without adding entries to secondary indexes.

---

## 4. Autovacuum Daemon Mechanics & Mathematical Tuning

Autovacuum launches a worker process on a table when the count of dead tuples exceeds: $$\text{Threshold} = \text{autovacuum-vacuum-threshold} + (\text{autovacuum-vacuum-scale-factor} \times \text{reltuples})$$

### The Default Scale Factor Failure

Default parameters (`threshold = 50`, `scale_factor = 0.2`):

- A table with 1,000 rows triggers vacuum after: $50 + (0.2 \times 1,000) = 250$ dead tuples.
- A table with 100,000,000 rows triggers vacuum only after **20,000,050 dead tuples**!

On large relations, 20 million dead rows represent tens of gigabytes of accumulated bloat before autovacuum even awakens.

### Production Per-Table Tuning

Configure aggressive thresholds on large transactional tables:

```sql
ALTER TABLE transactions SET (
    autovacuum_vacuum_scale_factor = 0.02,   -- Trigger after 2% churn
    autovacuum_vacuum_threshold = 5000,
    autovacuum_vacuum_cost_limit = 2000,     -- Allocate larger I/O budget
    autovacuum_vacuum_cost_delay = 2         -- Minimal throttling delay
);
```

### Global Configuration (`postgresql.conf`)

```ini
autovacuum = on
autovacuum_max_workers = 6               # Scale with CPU core count
autovacuum_vacuum_cost_limit = 2000      # Increase global I/O credit pool (default: 200)
autovacuum_vacuum_cost_delay = 2         # Delay in ms when cost limit reached
```

---

## 5. Transaction ID (XID) Wraparound & Emergency Freezing

PostgreSQL transaction IDs are 32-bit unsigned integers, providing $2^{32} \approx 4.29 \text{ billion}$ distinct values. Because XIDs use modulo-$2^{31}$ arithmetic to compare transaction age:

- An XID can only be compared to transactions up to $2^{31}$ (2.1 billion) transactions in the past.
- If past transactions are not frozen, the counter "wraps around," causing past committed transactions to appear to be in the future, rendering data **permanently invisible**!

```mermaid
flowchart TD
    XID["Transaction Counter Advances"] --> Warn["autovacuum_freeze_max_age (Default: 200M)<br/>PostgreSQL triggers Aggressive Freeze Scan"]
    Warn --> Crit["xidWarnLimit (3 Million Transactions before wraparound)<br/>PostgreSQL begins issuing server error warnings in logs"]
    Crit --> Stop["xidStopLimit (1 Million Transactions before wraparound)<br/>SAFETY STOP: Stops assigning new transaction IDs<br/>PostgreSQL halts write transactions to protect data integrity!"]
```

### The Freezing Mechanism

During an aggressive freeze vacuum:

1. Autovacuum inspects tuples where `t_xmin < vacuum_freeze_min_age`.
2. It sets the `HEAP_XMIN_FROZEN` hint bit in `t_infomask` (or replaces `t_xmin` with `FrozenTransactionId = 2`).
3. Once frozen, the tuple is mathematically defined as older than all possible current and future transactions, immunizing it against wraparound.

---

## 6. The Three Critical Vacuum Horizon Blockers

Autovacuum cannot reclaim dead tuples deleted after the **Oldest Active `xmin` Horizon**. Three common production conditions pin this horizon, causing unbounded cluster-wide bloat:

```mermaid
flowchart TD
    Horizon["Oldest Active xmin Horizon Pinned!"] --> B1["1. Long-Running Transaction<br/>(e.g., an uncommitted pg_dump or abandoned query)"]
    Horizon --> B2["2. Inactive / Abandoned Replication Slot<br/>(Retains WAL and pins xmin for replica)"]
    Horizon --> B3["3. Orphaned Prepared Transaction<br/>(Two-Phase Commit PREPARE without COMMIT)"]

    B1 --> Catastrophe["AUTOVACUUM STALLED CLUSTER-WIDE!<br/>Dead tuples accumulate across ALL tables.<br/>Disk space exhausts -> Crash!"]
    B2 --> Catastrophe
    B3 --> Catastrophe
```

### Diagnostic Query for Horizon Blockers:

```sql
-- 1. Identify long-running transactions:
SELECT pid, usename, now() - xact_start AS duration, query, backend_xmin
FROM pg_stat_activity
WHERE backend_xmin IS NOT NULL
ORDER BY duration DESC;

-- 2. Identify inactive replication slots:
SELECT slot_name, plugin, active, xmin, catalog_xmin
FROM pg_replication_slots
WHERE active = FALSE;

-- 3. Identify orphaned prepared transactions:
SELECT gid, prepared, owner, database
FROM pg_prepared_xacts;
```

---

## 7. PostgreSQL 18 & 19 Maintenance Evolution

### PostgreSQL 18 Partitioned Table Maintenance

In earlier versions, running `VACUUM` on a partitioned parent table always cascaded down to all child partitions.

- **Clarification**: In PostgreSQL 18, running `VACUUM ONLY partitioned_table;` or `ANALYZE ONLY partitioned_table;` vacuums and analyzes **only the parent partitioned table catalog entry** without recursing down through child partitions (note: `ONLY` has no parentheses in PostgreSQL 18 SQL syntax). This enables rapid statistics updates on partitioned parents without incurring child I/O overhead.

### PostgreSQL 19: The Native `REPACK` Revolution

Reclaiming physical disk space from bloated tables historically required:

- `VACUUM FULL`: Reclaims space by rewriting the table, but acquires an **`ACCESS EXCLUSIVE`** lock, taking the table offline.
- `pg_repack`: A third-party C extension that builds a new table online via triggers, but carries installation and operational overhead.

PostgreSQL 19 introduces native **`REPACK`** and **`REPACK CONCURRENTLY`**:

```sql
-- PostgreSQL 19 Online Table & Index Rebuild (Zero Application Downtime):
REPACK CONCURRENTLY orders;
```

It rebuilds the relation and its indexes in the background using logical decoding diffs, switching pointers seamlessly without exclusive locking.

---

## 8. Then vs. Now: Vacuum & Maintenance

| Dimension | PostgreSQL $\le$ 14 | PostgreSQL 15–17 | PostgreSQL 18 & 19 (Current) |
| :-- | :-- | :-- | :-- |
| **Online Bloat Rebuild** | Third-party `pg_repack` required | Third-party `pg_repack` required | Native **`REPACK CONCURRENTLY`** (PG19) |
| **Partition Maintenance** | Parent vacuum always cascaded | Parent vacuum always cascaded | **`VACUUM ONLY`** maintenance on parent without child recursion (PG18) |
| **Autovacuum Prioritization** | Round-robin / random order | Basic FIFO scheduling | **Autovacuum priority scoring** (`pg_stat_autovacuum_scores` in PG19) |
| **Index Vacuuming** | Single-threaded per index | Multi-index parallel vacuuming in manual VACUUM | Parallel index vacuuming in **autovacuum** (PG19) |

---

## XID Comparison and Oldest-Horizon Procedures

<!-- algorithm: XID_PRECEDES lib=../examples/lib/09-vacuum-horizon.ts#xidPrecedes -->

```text
XID_PRECEDES(a, b)
1   1. if a = b then return false
2   2. if a = FROZEN_TRANSACTION_ID (2) and b ≥ 3 then return true
3   3. if b = FROZEN_TRANSACTION_ID (2) and a ≥ 3 then return false
4   4. // invariant: signed 32-bit two's-complement difference maps the cyclic 2^32 ring
5   5. //            into (−2^31, +2^31 − 1] so a precedes b iff (a − b) mod 2^32 is negative
6   6. diff ← int32(a − b)
7   7. return diff < 0
```

The invariant holds strictly as long as all live unfrozen XIDs stay within $2^{31}$ transactions of `nextXid`; `xidStopLimit` halts new allocations before that half-ring bound can be violated. Time and space are $O(1)$. Implemented in [`../examples/lib/09-vacuum-horizon.ts`](../examples/lib/09-vacuum-horizon.ts) and the stop-limit state machine is bounded-checked in `../examples/tla/09-xid-wraparound.tla.ts` (bounds: `maxAge = 4`, `warnLimitAge = 2`, `stopLimitAge = 3`, 5 steps).

**Optimizations:** Replacing `t_xmin` with `FrozenTransactionId = 2` (or setting `HEAP_XMIN_FROZEN` in `t_infomask`) avoids future page re-scans once the Visibility Map records `all-frozen` (trade-off: setting the freeze bit dirties otherwise read-only historical pages once during aggressive vacuum).

<!-- algorithm: OLDEST_XMIN_HORIZON lib=../examples/lib/09-vacuum-horizon.ts#computeOldestXminHorizon -->

```text
OLDEST_XMIN_HORIZON(nextXid, activeBackends, slots, prepared)
1   1. oldest ← nextXid
2   2. for each xid in activeBackends ∪ slots ∪ prepared
3   3.     // invariant: oldest precedes or equals every xid inspected so far under XID_PRECEDES
4   4.     if XID_PRECEDES(xid, oldest) then oldest ← xid
5   5. return oldest
```

The invariant holds by transitivity of `XID_PRECEDES` over the finite active horizon ($< 2^{31}$ span). Complexity is $O(|B| + |S| + |P|)$ time and $O(1)$ space. Implemented in [`../examples/lib/09-vacuum-horizon.ts`](../examples/lib/09-vacuum-horizon.ts).

**Optimizations:** PostgreSQL caches per-table `relfrozenxid` and per-database `datfrozenxid` plus Visibility Map `all-frozen` bits so normal vacuum skips already-frozen pages entirely (trade-off: a single abandoned slot or prepared xact still pins `oldest` globally across all relations).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Autovacuum worker I/O starvation from shared global cost pool**

- **Naive assumption / failure mode:** Operators raise `autovacuum_max_workers` from `3` to `12` expecting four times faster dead-tuple cleanup across busy tables.
- **Mechanism and observable signal:** All autovacuum workers share a **single** global `autovacuum_vacuum_cost_limit` budget (default `200`, divided across active workers); quadrupling workers leaves each worker with one quarter of the I/O credits, so `pg_stat_progress_vacuum` crawls while `n_dead_tup` rises across every hot table simultaneously.
- **Production practice and trade-off:** Raise `autovacuum_vacuum_cost_limit` proportionally (or lower `autovacuum_vacuum_cost_delay`) and give urgent high-churn tables dedicated per-table overrides; higher limits risk brief background read/write pressure on under-provisioned storage volumes in exchange for keeping bloat and wraparound age flat.

**Case 2: MultiXact ID wraparound triggered by heavy `FOR KEY SHARE` / `FOR SHARE` locking**

- **Naive assumption / failure mode:** Monitoring tracks only `age(datfrozenxid)` for 32-bit transaction ID wraparound and ignores MultiXact counters.
- **Mechanism and observable signal:** Concurrent foreign-key checks or `FOR SHARE` row locks mint 32-bit `MultiXactId` entries inside `pg_multixact`; exhausting `autovacuum_multixact_freeze_max_age` triggers emergency anti-wraparound scans just like XID wraparound, visible via rising `mxid_age(datminmxid)` and `pg_multixact` disk growth.
- **Production practice and trade-off:** Alert on both `age(datfrozenxid)` and `mxid_age(datminmxid)` and minimize unnecessary `FOR SHARE` locks in application queries; periodic MultiXact freezing trades extra background vacuum I/O for avoiding sudden read-only wraparound outages.

## Expert and Niche Boundary Cases

- **32-bit XID wraparound seam and `FrozenTransactionId` dominance — Trigger:** Transaction IDs cross `0xFFFFFFFF → 0x00000003` while older tuples carry `FrozenTransactionId = 2`. **Observable signal:** Naive unsigned `<` declares `0xFFFFFFF0 > 0x00000010`, inverting visibility; signed 32-bit modular arithmetic yields `xidPrecedes(0xFFFFFFF0, 0x00000010) === true` and `xidPrecedes(2, 3) === true`. **Blast radius:** Total data invisibility if `oldestUnfrozenXid` falls more than $2^{31}$ transactions behind `nextXid`. **Decision/containment rule:** Monitor `age(datfrozenxid)` continuously and trigger manual vacuum/remediation well below `xidStopLimit`. Proof: [`../examples/09-vacuum-horizon.test.ts`](../examples/09-vacuum-horizon.test.ts) › `"xidPrecedes handles 32-bit wraparound seam and treats FrozenTransactionId as older than normal XIDs"` — asserts modular wraparound ordering and `FrozenTransactionId` dominance.
- **Single horizon blocker pins cluster-wide cleanup — Trigger:** One idle replication slot (`slotXmins = [400]`) or orphaned prepared transaction lingers while active backends advance to `900+`. **Observable signal:** `computeOldestXminHorizon` stays stuck at `400` instead of `900` or `nextXid = 1000`, halting dead-tuple pruning across all tables. **Blast radius:** Unbounded table/index bloat and rising wraparound risk even on unrelated tables with no active readers. **Decision/containment rule:** Enforce `idle_in_transaction_session_timeout`, `max_slot_wal_keep_size`, and alerts on `pg_prepared_xacts` age. Proof: [`../examples/09-vacuum-horizon.test.ts`](../examples/09-vacuum-horizon.test.ts) › `"computeOldestXminHorizon is pinned by the minimum across backends, slots, and prepared xacts"` — asserts horizon returns `400` when slot lags behind backends and prepared xacts, and `1000` once cleared.
- **`xidStopLimit` halts writes until aggressive freeze advances horizon — Trigger:** Unfrozen transaction age reaches `stopLimitAge` without vacuum freezing older tuples; bounded-checked in `../examples/tla/09-xid-wraparound.tla.ts`. **Observable signal:** `warningActive` turns `true` at `warnLimitAge`, then `allocateWrite()` returns `false` with `writesHalted = true` while `wrappedAround` remains `false`, resuming only after `freezeUpTo` advances `oldestUnfrozenXid`. **Blast radius:** Complete write outage requiring maintenance or single-user `VACUUM FREEZE` recovery. **Decision/containment rule:** Never ignore anti-wraparound alerts; prioritize freezing tables with highest `age(relfrozenxid)` immediately. Proof: [`../examples/09-vacuum-horizon.test.ts`](../examples/09-vacuum-horizon.test.ts) › `"XidWraparoundGuard halts writes at stopLimitAge and resumes after freezeUpTo advances horizon"` — asserts write halt at `stopLimitAge`, `wrappedAround === false`, and resumption after `freezeUpTo(5)`.
- **PostgreSQL 18 `VACUUM ONLY` rejects parenthesized `(ONLY)` syntax — Trigger:** Maintenance scripts invoke `VACUUM (ONLY) partitioned_table;` instead of `VACUUM ONLY partitioned_table;`. **Observable signal:** PostgreSQL 18 raises `syntax error at or near "ONLY"` (`SQLSTATE 42601`) when wrapped in parentheses, whereas unparenthesized `VACUUM ONLY` succeeds cleanly. **Blast radius:** Failed automated vacuum cron jobs on partitioned tables after copying inaccurate examples. **Decision/containment rule:** Use unparenthesized `VACUUM ONLY` / `ANALYZE ONLY` and test maintenance SQL against the target PostgreSQL 18 runtime. Proof: [`../examples/09-vacuum-horizon.test.ts`](../examples/09-vacuum-horizon.test.ts) › `"VACUUM ONLY on partitioned parent succeeds in PostgreSQL 18 without error"` — asserts `VACUUM ONLY vac_parent;` completes cleanly in PostgreSQL 18.6.

## Continuity

- **Previous module:** [Module 08: Concurrency Control, MVCC Internals, Isolation & Locking](08-concurrency-mvcc-and-isolation.md)
- **Next module:** [Module 10: Server Programming, Functions, Procedures & Security Architecture](10-server-programming-and-security.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 9 (HOT/`fillfactor`, autovacuum math, XID wraparound, horizon blockers, PG18 `VACUUM ONLY`).
- **Cross-track ownership:** [data-systems · Module 02 §4: The Fundamental Amplification Trilemma (RUM Conjecture)](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md#4-the-fundamental-amplification-trilemma-rum-conjecture) owns general write/space amplification theory; this track adds PostgreSQL's HOT updates, autovacuum formulas, 32-bit XID/MultiXact wraparound, and `REPACK`.

---

## Interview Drill

<details><summary>1. Explain the Heap-Only Tuple (HOT) optimization. What are its two requirements, and how do you configure a table to maximize HOT?</summary>

HOT eliminates write amplification caused by `UPDATE`s on tables with secondary indexes. Normally, every update creates a new tuple and adds a new entry pointing to it across every index on the table. With HOT:

1. The new tuple version is placed on the **exact same 8KB page** as the previous version.
2. The line pointer (`ItemIdData`) of the old version is converted into an intra-page redirect pointer pointing to the new version.
3. Secondary indexes do not need updates; they continue pointing to the original line pointer. Requirements: (1) The new tuple must fit on the same page, and (2) No column referenced by any index on the table can be modified. Configuration: Reduce table `fillfactor` (e.g. `ALTER TABLE t SET (fillfactor = 80);`), leaving 20% of every page free for future in-page updates.

</details>

<details><summary>2. Why does default autovacuum configuration fail on tables with tens of millions of rows?</summary>

The autovacuum activation threshold is: `threshold + (scale_factor * reltuples)`. With defaults (`threshold = 50, scale_factor = 0.2`), autovacuum triggers only after 20% of the table's rows have been deleted or updated. On a 100-million-row table, autovacuum will not wake up until **20 million rows** have died. This allows gigabytes of dead tuples to accumulate, causing severe cache dilution and table bloat. The fix is setting aggressive per-table thresholds: `ALTER TABLE t SET (autovacuum_vacuum_scale_factor = 0.01, autovacuum_vacuum_threshold = 5000);`.
</details>

<details><summary>3. What is Transaction ID (XID) wraparound, and what happens if a database cluster reaches the critical wraparound threshold?</summary>

PostgreSQL uses 32-bit unsigned transaction IDs compared modulo-$2^{31}$. A transaction ID can only be safely compared against past transactions up to 2.1 billion transactions ago. If older transactions are not "frozen" (marked with `HEAP_XMIN_FROZEN` or `FrozenTransactionId = 2`), the transaction counter wraps around, making ancient committed tuples appear to be in the future, rendering data completely invisible. If the system approaches 3 million transactions remaining before wraparound (`xidWarnLimit`), PostgreSQL emits continuous server log warnings. If it reaches 1 million transactions remaining (`xidStopLimit`), PostgreSQL halts the assignment of new transaction IDs, refusing all write commands and queries consuming an XID. Existing connections remain active and read-only queries continue to function. Recovery requires starting single-user standalone mode (`postgres --single`) and executing a manual vacuum freeze.
</details>

<details><summary>4. Name three things that can block autovacuum from freeing dead tuples across an entire PostgreSQL database.</summary>

1. **Long-running transactions**: Any open transaction (including an idle read-only transaction or an uncommitted `pg_dump`) pins the `backend_xmin` horizon. Autovacuum cannot reclaim any tuple version deleted after that transaction started.
2. **Abandoned or inactive replication slots**: If a logical or physical replication slot is disconnected, PostgreSQL retains all WAL and pins the database `xmin` horizon to prevent the replica from losing required data.
3. **Orphaned prepared transactions**: A two-phase commit transaction (`PREPARE TRANSACTION`) that was never followed by `COMMIT PREPARED` or `ROLLBACK PREPARED` remains active indefinitely across server restarts, holding the `xmin` horizon open.

</details>

<details><summary>5. How does PostgreSQL 19's `REPACK` change table maintenance compared to `VACUUM FULL`?</summary>

`VACUUM FULL` rewrites a table to eliminate bloat and return space to the operating system filesystem, but it acquires an **`ACCESS EXCLUSIVE`** lock on the table. This lock blocks all concurrent `SELECT`, `INSERT`, `UPDATE`, and `DELETE` operations, taking the table offline for the duration of the rebuild. PostgreSQL 19's native `REPACK` / `REPACK CONCURRENTLY` rebuilds the table and indexes online in the background using logical change tracking, acquiring only brief locks at the start and completion of the rebuild, allowing production application queries to proceed uninterrupted.
</details>

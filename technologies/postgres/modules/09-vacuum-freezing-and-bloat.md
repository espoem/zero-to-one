# Module 09 — Vacuum Internals, Freezing, Bloat Mitigation & Storage Reclamation

Welcome to **Module 09** of the PostgreSQL curriculum. This module provides complete, academically grounded, and staff-level operational knowledge for managing MVCC storage reclamation and transaction horizon health in PostgreSQL 19. We dissect the internal mechanics of MVCC table and index bloat, evaluate Heap-Only Tuple (HOT) optimizations, formulate autovacuum tuning algorithms, analyze the mathematical hazard of 32-bit Transaction ID (XID) wraparound, unmask the three critical vacuum horizon blockers, clarify how `VACUUM` and `ANALYZE` treat partitioned tables, and rebuild bloated tables with the `REPACK` command of PostgreSQL 19.

---

## 1. Core Terminology & Concept Definitions

- **Table & Index Bloat**: Physical disk space allocated inside 8KB pages containing dead tuple versions or unused line pointers that have not been reclaimed or reused, inflating cache footprint and degrading I/O throughput.
- **Autovacuum Daemon**: A multi-process background automation subsystem that periodically scans relations to remove dead tuple versions, update the Visibility Map (`_vm`) and Free Space Map (`_fsm`), freeze transaction IDs to prevent wraparound, and update optimizer statistics via `ANALYZE`.
- **Heap-Only Tuples (HOT)**: An engine optimization where an `UPDATE` places a new tuple version onto the exact same 8KB disk page without creating new index entries across secondary indexes, chaining line pointers internally.
- **Fillfactor**: A table storage parameter (default: 100 for tables, 90 for B-Tree indexes) specifying the percentage of an 8KB page packed during `INSERT`, reserving the remaining space for future in-page HOT updates.
- **Transaction ID (XID) Wraparound**: The mathematical threshold where the 32-bit transaction counter exhausts its $2^{31}$ comparison horizon, threatening total data invisibility and forcing the cluster into emergency read-only shutdown unless past tuples are frozen.
- **`FrozenTransactionId` (`= 2`)**: A special transaction identifier that counts as older than every normal one. Before PostgreSQL 9.4, freezing wrote it into `t_xmin`. Now freezing sets bits in `t_infomask` and `t_xmin` keeps its value.
- **Oldest Active `xmin` Horizon**: The oldest transaction ID that some snapshot, running or prepared transaction, or replication slot may still need. Vacuum cannot remove a dead tuple version whose deleting transaction is not older than this horizon. [§6](#6-the-three-critical-vacuum-horizon-blockers) shows which tables each blocker affects.
- **`REPACK`**: A command added in PostgreSQL 19 that rewrites a table and its indexes without dead rows. It replaces `VACUUM FULL` and `CLUSTER`, which remain for compatibility. With `(CONCURRENTLY)` it blocks reads and writes only for the final file swap.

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
3. **Index Bloat**: Vacuum reuses the free space inside an index page only for keys that belong there, and frees a B-tree page only when it is completely empty. Scattered deletions therefore leave a sparse tree.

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
2. The `UPDATE` statement **must not modify any column referenced by an index** on the table. Summarizing indexes are an exception since PostgreSQL 16; in core this is only BRIN.

### Tuning `fillfactor` for HOT

By default, `fillfactor = 100`, meaning `INSERT` fills pages completely, leaving zero room for HOT updates. On high-churn transactional tables:

```sql
-- Reserve 15% of each page for in-page HOT updates:
ALTER TABLE user_sessions SET (fillfactor = 85);
REPACK user_sessions; -- PostgreSQL 19; VACUUM FULL before
```

Now, subsequent `UPDATE`s place new versions on the same page, chaining line pointers without adding entries to secondary indexes.

---

## 4. Autovacuum Daemon Mechanics & Mathematical Tuning

Autovacuum launches a worker process on a table when the count of dead tuples exceeds: $$\text{Threshold} = \text{autovacuum-vacuum-threshold} + (\text{autovacuum-vacuum-scale-factor} \times \text{reltuples})$$ Since PostgreSQL 18 the result is capped by `autovacuum_vacuum_max_threshold` (100,000,000 by default), which matters above 500 million rows.

### The Default Scale Factor Failure

Default parameters (`threshold = 50`, `scale_factor = 0.2`):

- A table with 1,000 rows triggers vacuum after: $50 + (0.2 \times 1,000) = 250$ dead tuples.
- A table with 100,000,000 rows triggers vacuum only after **20,000,050 dead tuples**!

At 200 bytes per row, 20 million dead rows are about 4 GB of bloat before autovacuum starts.

### Production Per-Table Tuning

Configure aggressive thresholds on large transactional tables:

```sql
ALTER TABLE transactions SET (
    autovacuum_vacuum_scale_factor = 0.02,   -- Trigger after 2% churn
    autovacuum_vacuum_threshold = 5000,
    autovacuum_vacuum_cost_limit = 2000,     -- Allocate larger I/O budget
    autovacuum_vacuum_cost_delay = 2         -- Milliseconds, the default since 12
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

PostgreSQL transaction IDs are 32-bit unsigned integers, providing $2^{32} \approx 4.29 \text{ billion}$ distinct values. The counter wraps modulo $2^{32}$, and a comparison sees half of the circle as past and half as future:

- An XID can only be compared to transactions up to $2^{31}$ (2.1 billion) transactions in the past.
- If past transactions are not frozen, the counter "wraps around," causing past committed transactions to appear to be in the future, rendering data **permanently invisible**!

```mermaid
flowchart TD
    XID["Transaction Counter Advances"] --> Warn["autovacuum_freeze_max_age (Default: 200M)<br/>PostgreSQL triggers Aggressive Freeze Scan"]
    Warn --> Crit["xidWarnLimit (100 million transactions left, 40 million before PostgreSQL 19)<br/>Every new transaction ID logs a warning"]
    Crit --> Stop["xidStopLimit (3 million transactions left)<br/>SAFETY STOP: Stops assigning new transaction IDs<br/>PostgreSQL halts write transactions to protect data integrity!"]
```

### The Freezing Mechanism

During an aggressive freeze vacuum:

1. Vacuum looks at tuples whose `t_xmin` is more than `vacuum_freeze_min_age` transactions old (50 million by default).
2. It sets the `HEAP_XMIN_FROZEN` bits in `t_infomask`.
3. Once frozen, the tuple is mathematically defined as older than all possible current and future transactions, so wraparound cannot affect it.

### Recovery After the Stop Limit

Reads still work. Commit or roll back old prepared transactions, end long transactions, drop unused replication slots, then run plain `VACUUM` in the database with the highest `age(datfrozenxid)`. Do not use `VACUUM FULL`, which needs a transaction ID, or `VACUUM FREEZE`, which does more work than necessary. Single-user mode is no longer needed, and the documentation advises against it, because it means downtime and switches the safety checks off.

---

## 6. The Three Critical Vacuum Horizon Blockers

Autovacuum cannot reclaim dead tuples deleted after the **Oldest Active `xmin` Horizon**. Three common production conditions pin this horizon and cause unbounded bloat:

```mermaid
flowchart TD
    Horizon["Oldest Active xmin Horizon Pinned!"] --> B1["1. Long-Running Transaction<br/>(Holds a snapshot or a transaction ID)"]
    Horizon --> B2["2. Inactive / Abandoned Replication Slot<br/>(Retains WAL, pins xmin or catalog_xmin)"]
    Horizon --> B3["3. Orphaned Prepared Transaction<br/>(Two-Phase Commit PREPARE without COMMIT)"]

    B1 --> Catastrophe["CLEANUP STALLS!<br/>Dead tuples accumulate in every affected table.<br/>Disk space exhausts -> Crash!"]
    B2 --> Catastrophe
    B3 --> Catastrophe
```

### How Far Each Blocker Reaches

PostgreSQL computes separate horizons for ordinary tables, system catalogs and shared catalogs. The effect on ordinary tables in the first four rows was tested on PostgreSQL 18.6 and 19.0; the rest follows from `procarray.c`.

| Blocker | Ordinary tables it affects |
| :-- | :-- |
| Session with a snapshot or transaction ID | Only in its own database |
| Prepared transaction | Only in the database where it was prepared |
| Logical replication slot (`catalog_xmin`) | None; it holds back system catalogs |
| Session or prepared transaction in another database | None; it still holds back shared catalogs |
| Physical slot whose standby sends `hot_standby_feedback` (`xmin`) | In every database of the cluster |

An inactive slot of either kind also retains WAL, which can fill the disk before bloat does.

### Diagnostic Query for Horizon Blockers:

```sql
-- 1. Identify long-running transactions:
SELECT pid, datname, usename, now() - xact_start AS duration, query, backend_xmin, backend_xid
FROM pg_stat_activity
WHERE backend_xmin IS NOT NULL OR backend_xid IS NOT NULL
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

### Partitioned Tables: `ONLY`

A partitioned table has no storage of its own, so there is nothing to vacuum in the parent. Its statistics are a different matter: autovacuum does not analyze the parent, so queries over the whole table depend on a manual `ANALYZE`.

- `VACUUM parent` and `ANALYZE parent` process the partitions too.
- `ANALYZE ONLY parent` (PostgreSQL 18) samples rows from the partitions but updates only the statistics of the parent. Use it when the partitions are already analyzed by autovacuum.
- `VACUUM ONLY parent` does nothing on a partitioned table and says so: `VACUUM ONLY of partitioned table "orders" has no effect`.
- `ONLY` is a keyword before the table name. `VACUUM (ONLY) parent` is a syntax error.

### `REPACK`: Rebuilding a Bloated Table

Plain `VACUUM` makes space reusable inside the table file and cuts off only empty pages at its end. To give the rest back to the operating system, the table must be rewritten.

| Tool | Lock during the copy | Lock at the end | Needs |
| :-- | :-- | :-- | :-- |
| `VACUUM FULL`, `CLUSTER` | `ACCESS EXCLUSIVE` | `ACCESS EXCLUSIVE` | Free disk space for a full copy |
| `REPACK` (PostgreSQL 19) | `ACCESS EXCLUSIVE` | `ACCESS EXCLUSIVE` | Free disk space for a full copy |
| `REPACK (CONCURRENTLY)` (PostgreSQL 19) | `SHARE UPDATE EXCLUSIVE`: reads and writes continue | `ACCESS EXCLUSIVE`, usually short | Primary key or index-based replica identity, disk space for the copy and for changes made meanwhile, a free slot in `max_repack_replication_slots` |
| `pg_repack` extension | `ACCESS SHARE`, after a short exclusive lock; triggers record changes | `ACCESS EXCLUSIVE`, usually short | Extension on the server, primary key or unique index |

```sql
REPACK orders;                                   -- blocks everything
REPACK (CONCURRENTLY, VERBOSE) orders;           -- blocks only the final swap
REPACK orders USING INDEX orders_customer_idx;   -- also sorts the rows, like CLUSTER
SELECT * FROM pg_stat_progress_repack;           -- progress
```

The parentheses are required: `REPACK CONCURRENTLY orders` is a syntax error. Logical decoding collects the changes made during the copy, and `REPACK` applies them before the swap.

Plan for these limits before you run it on a large table:

- **It is one long transaction.** Until it ends, vacuum cannot remove dead rows in other tables. A queue table suffers most; see [§9](#9-queue-tables-under-mixed-workloads).
- **The final lock waits in line.** A long query on the table delays the swap, and everything that arrives later queues behind it. Set `lock_timeout` and run it when no long query is open.
- **It is not MVCC-safe.** A transaction whose snapshot is older than the swap sees the table as empty. Long `REPEATABLE READ` reports can silently return nothing.
- **Some tables are excluded.** `CONCURRENTLY` does not work for partitioned tables (run it on each partition), `UNLOGGED` tables, materialized views, catalogs, or inside a transaction block.
- **It is not a tool against wraparound.** Use `VACUUM` for that; it is faster and does not have to finish a full copy.

---

## 8. Then vs. Now: Vacuum & Maintenance

| Dimension | PostgreSQL $\le$ 14 | PostgreSQL 15–17 | PostgreSQL 18 | PostgreSQL 19 |
| :-- | :-- | :-- | :-- | :-- |
| **Rebuild without blocking** | Extension `pg_repack` | Same | Same | `REPACK (CONCURRENTLY)` |
| **`ANALYZE` of a parent only** | Not possible, partitions are always included | Same | `ANALYZE ONLY parent` | Same |
| **Order of autovacuum work** | Not configurable | Same | Same | Score per table (`pg_stat_autovacuum_scores`, `autovacuum_*_score_weight`) |
| **Parallel index vacuum** | Manual `VACUUM` since 13 | Same | Same | Also autovacuum, but `autovacuum_max_parallel_workers` is 0 by default |
| **Memory for dead row identifiers** | At most 1 GB used | Limit gone and far less memory needed since 17 | Same | Same |
| **Upper limit for the vacuum threshold** | None | None | `autovacuum_vacuum_max_threshold`, 100 million rows | Same |
| **Wraparound warning** | 40 million transactions before the limit | Same | Same | 100 million before the limit |

---

## 9. Queue Tables Under Mixed Workloads

A queue table stays small while its turnover is huge: each job is inserted, claimed once and deleted. Every completed job leaves a dead heap tuple and dead index entries. The queue stays fast only while vacuum can remove them, and that depends on other transactions in the same database. Claiming and lease patterns are in [Module 08 §6](08-concurrency-mvcc-and-isolation.md#6-row-level-locking--non-blocking-work-queues).

```mermaid
flowchart LR
    Jobs["Workers delete finished jobs"] --> Dead["Dead tuples and index entries"]
    Reports["Reports hold old snapshots"] --> Horizon["Removal horizon lags"]
    Horizon -->|"blocks removal"| Dead
    Dead --> Claim["Claim query walks dead entries first"]
    Claim -->|"slower claims, longer transactions"| Jobs
```

### Which Transactions Hold Vacuum Back

An open transaction is not enough to block cleanup. What counts is whether it holds a snapshot (`backend_xmin`) or has a transaction ID (`backend_xid`). The table was measured on PostgreSQL 18.6.

| Session state | `backend_xid` | `backend_xmin` | Blocks removal? |
| :-- | :-- | :-- | :-- |
| Idle in a `READ COMMITTED` transaction after a plain `SELECT` | null | null | No |
| Running a `SELECT` in `READ COMMITTED` | null | set | Yes, until the statement ends |
| Idle in a `REPEATABLE READ` transaction after a query | null | set | Yes, until the transaction ends |
| Idle in `READ COMMITTED` after `SELECT ... FOR UPDATE` locked a row | set | null | Yes, until the transaction ends |

The last row applies to the queue's own workers. A worker that keeps its claim transaction open during a slow job holds back cleanup of the queue it is draining. The monitoring query must check both columns; filtering on `backend_xmin IS NOT NULL` alone misses that worker.

### Overlapping Reports Bound the Lag, One Open Transaction Does Not

Suppose 40-second reports start every 20 seconds. Some report is always running, so the horizon never catches up with the present. It still moves: when the oldest report ends, the horizon jumps to the start of the next one. The lag therefore never exceeds 40 seconds, the length of the longest report. A single transaction that keeps its snapshot open has a lag that grows until it ends.

$$\text{dead rows} \lesssim \text{deletes per second} \times (\text{horizon lag} + \text{time between vacuum passes})$$

At 800 deletes per second, a 120-second lag and one vacuum pass per minute allow about 144,000 dead rows. That can be enough to slow claims and start a backlog, even though the count is bounded.

<!-- algorithm: HORIZON_PROFILE lib=../examples/lib/09-queue-health.ts#horizonProfile -->

```text
HORIZON_PROFILE(spans)
1   1. sort spans by start; maxLag ← 0; longestPinned ← 0; clusterEnd ← −∞
2   2. for each [start, end) in spans
3   3.     if start > clusterEnd then clusterStart ← start
4   4.     clusterEnd ← max(clusterEnd, end)
5   5.     // invariant: [clusterStart, clusterEnd) is covered by the spans seen so far
6   6.     maxLag ← max(maxLag, end − start)
7   7.     longestPinned ← max(longestPinned, clusterEnd − clusterStart)
8   8. return (maxLag, longestPinned)
```

The horizon's age peaks when the oldest snapshot ends, so its maximum is the longest single span. The implementation is in [`../examples/lib/09-queue-health.ts`](../examples/lib/09-queue-health.ts), and [`../examples/09-queue-health.test.ts`](../examples/09-queue-health.test.ts) compares it with a unit-by-unit scan.

**Optimizations:** Sorting once and sweeping takes $O(n \log n)$ time instead of scanning every time unit against every span (trade-off: all spans must be known, so this suits log analysis rather than live monitoring).

### Why Newer B-Tree Cleanup Does Not Solve It

- **Bottom-up deletion** (PostgreSQL 14) runs when a leaf page is about to split. Non-HOT `UPDATE`s trigger it, and so do repeated inserts and deletes of the same key in a unique index. A queue index on ever-increasing `run_at` values gives it little to work with, and it cannot remove entries that a snapshot may still need.
- **Dead-entry marking** lets an index scan flag an entry so later scans skip it, but only when the tuple is dead to every snapshot. A lagging horizon disables this too.
- **`SKIP LOCKED` and batching** remove lock waits and spread the scan cost over several jobs. They do not remove dead entries.

### Controls

| Control | What it limits | What it misses |
| :-- | :-- | :-- |
| `statement_timeout` | One long statement | Many short statements in one transaction |
| `idle_in_transaction_session_timeout` | Sessions idle inside a transaction | Transactions that are busy |
| `transaction_timeout` (PostgreSQL 17+) | Total transaction length, and so the horizon lag | Continuous overlap of shorter transactions |
| Small connection pool or role `CONNECTION LIMIT` for reports | How many reports run at once | The length of each report |
| Advisory-lock gate | Reports admitted at once; others retry later | Reports that skip the gate |
| Reports on a replica | Load on the primary | With `hot_standby_feedback = on`, replica queries still hold back the primary |
| Per-table autovacuum settings | Time between vacuum passes | Rows newer than the horizon |

Shorter reports lower the peak. Fewer simultaneous reports create gaps in which the horizon catches up. A healthy mixed workload usually needs both, plus retries with backoff for the reports that are refused.

```sql
-- A small table with high turnover: ignore its size and vacuum by a fixed count.
ALTER TABLE jobs SET (
    autovacuum_vacuum_scale_factor = 0,
    autovacuum_vacuum_threshold = 1000,
    autovacuum_vacuum_cost_delay = 0
);

-- Cap reports by role. The limit belongs to the role, not to one query.
ALTER ROLE reporting CONNECTION LIMIT 2;
ALTER ROLE reporting SET transaction_timeout = '60s';
```

`autovacuum_naptime` defaults to one minute and is a server setting, so a lower threshold cannot make autovacuum check the table more often than that.

### Measured Example

`npm run demo:queue` runs the same workload four times for nine seconds, with two-second reports and a vacuum pass about every 250 ms. One local run on PostgreSQL 19.0 gave (18.6 behaved the same way):

| Reporting traffic | Jobs done | Peak unremovable rows | Rows at the end |
| :-- | --: | --: | --: |
| None | 38,700 | 100 | 0 |
| Three clients, one admitted at a time | 40,100 | 8,700 | 800 |
| Three clients, overlapping | 39,200 | 8,400 | 5,900 |
| One `REPEATABLE READ` transaction left open | 40,100 | 39,700 | 39,700 |

The two report cases peak at about the same level, because the peak follows report length. Gating helps between reports, when the count drops. The open transaction retains almost every deleted job. Absolute numbers depend on the machine. Nine seconds is too short to show a slowdown reliably, so the demo does not report latency. The evidence for slower claims is the live test `"claim query reads fewer buffers once the horizon is released"`, which compares the pages one claim reads.

### What to Watch

```sql
-- Sessions that hold back removal in this database, oldest first. Both columns matter.
SELECT pid, usename, state, now() - xact_start AS open_for,
       greatest(age(backend_xmin), age(backend_xid)) AS horizon_age
FROM pg_stat_activity
WHERE (backend_xmin IS NOT NULL OR backend_xid IS NOT NULL)
  AND datname = current_database() AND pid <> pg_backend_pid()
ORDER BY horizon_age DESC;

-- Dead rows compared with live rows on the queue.
SELECT n_live_tup, n_dead_tup, last_autovacuum
FROM pg_stat_user_tables WHERE relname = 'jobs';
```

Alert on the age of the oldest pending job, on `n_dead_tup` and on the horizon age. Claim latency creeps up before anything fails. `VACUUM (VERBOSE) jobs` confirms the cause: a high "dead but not yet removable" count means that tuning autovacuum will not help until the blocking session ends.

> [!NOTE]
> This section was prompted by [Keeping a Postgres queue healthy](https://planetscale.com/blog/keeping-a-postgres-queue-healthy) (PlanetScale, 2026-04-10), which revisits [Brandur Leach's 2015 analysis](https://brandur.org/postgres-queues). In the vendor's own test at 800 jobs per second, three overlapping 120-second reports led to a backlog of 155,000 jobs, and limiting reports to one at a time kept the backlog at zero. Its Traffic Control feature is available only on PlanetScale; the controls above use standard PostgreSQL. The article says overlapping queries affect vacuum like a transaction that never ends. The tests here show the narrower rule: the lag is bounded by the longest query.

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

**Optimizations:** Setting `HEAP_XMIN_FROZEN` in `t_infomask` avoids future page re-scans once the Visibility Map records `all-frozen` (trade-off: setting the freeze bit dirties otherwise read-only historical pages once during aggressive vacuum).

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

**Optimizations:** PostgreSQL caches per-table `relfrozenxid` and per-database `datfrozenxid` plus Visibility Map `all-frozen` bits so normal vacuum skips already-frozen pages entirely (trade-off: an abandoned blocker still pins `oldest` for every table it reaches, see §6).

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

**Case 3: Reports that never exceed their timeout still slow the queue**

- **Naive assumption / failure mode:** A team sets `statement_timeout = '60s'` for reports and assumes that no report can now affect the job queue in the same database.
- **Mechanism and observable signal:** Staggered 40-second reports keep the horizon up to 40 seconds behind, so the claim query walks up to 40 seconds of deleted jobs; `VACUUM (VERBOSE)` shows a high "dead but not yet removable" count, and live test `"overlapping snapshots move the horizon in steps instead of freezing it"` reproduces the stepwise release.
- **Production practice and trade-off:** Shorten reports to lower the peak and cap how many run at once to create cleanup gaps; reports then finish later and need retry logic, while claims stay fast.

## Expert and Niche Boundary Cases

- **32-bit XID wraparound seam and `FrozenTransactionId` dominance — Trigger:** Transaction IDs cross `0xFFFFFFFF → 0x00000003` while older tuples carry `FrozenTransactionId = 2`. **Observable signal:** Naive unsigned `<` declares `0xFFFFFFF0 > 0x00000010`, inverting visibility; signed 32-bit modular arithmetic yields `xidPrecedes(0xFFFFFFF0, 0x00000010) === true` and `xidPrecedes(2, 3) === true`. **Blast radius:** Total data invisibility if `oldestUnfrozenXid` falls more than $2^{31}$ transactions behind `nextXid`. **Decision/containment rule:** Monitor `age(datfrozenxid)` continuously and trigger manual vacuum/remediation well below `xidStopLimit`. Proof: [`../examples/09-vacuum-horizon.test.ts`](../examples/09-vacuum-horizon.test.ts) › `"xidPrecedes handles 32-bit wraparound seam and treats FrozenTransactionId as older than normal XIDs"` — asserts modular wraparound ordering and `FrozenTransactionId` dominance.
- **Single horizon blocker pins cleanup in unrelated tables — Trigger:** One idle physical replication slot with `xmin` set (`slotXmins = [400]`) or orphaned prepared transaction lingers while active backends advance to `900+`. **Observable signal:** `computeOldestXminHorizon` stays stuck at `400` instead of `900` or `nextXid = 1000`, halting dead-tuple pruning in every table the blocker reaches. **Blast radius:** Unbounded table/index bloat and rising wraparound risk even on unrelated tables with no active readers. **Decision/containment rule:** Enforce `idle_in_transaction_session_timeout`, `max_slot_wal_keep_size`, and alerts on `pg_prepared_xacts` age. Proof: [`../examples/09-vacuum-horizon.test.ts`](../examples/09-vacuum-horizon.test.ts) › `"computeOldestXminHorizon is pinned by the minimum across backends, slots, and prepared xacts"` — asserts horizon returns `400` when slot lags behind backends and prepared xacts, and `1000` once cleared.
- **`xidStopLimit` halts writes until aggressive freeze advances horizon — Trigger:** Unfrozen transaction age reaches `stopLimitAge` without vacuum freezing older tuples; bounded-checked in `../examples/tla/09-xid-wraparound.tla.ts`. **Observable signal:** `warningActive` turns `true` at `warnLimitAge`, then `allocateWrite()` returns `false` with `writesHalted = true` while `wrappedAround` remains `false`, resuming only after `freezeUpTo` advances `oldestUnfrozenXid`. **Blast radius:** Complete write outage until the blockers are gone and a plain `VACUUM` has frozen the oldest tables. **Decision/containment rule:** Never ignore anti-wraparound alerts; prioritize freezing tables with highest `age(relfrozenxid)` immediately. Proof: [`../examples/09-vacuum-horizon.test.ts`](../examples/09-vacuum-horizon.test.ts) › `"XidWraparoundGuard halts writes at stopLimitAge and resumes after freezeUpTo advances horizon"` — asserts write halt at `stopLimitAge`, `wrappedAround === false`, and resumption after `freezeUpTo(5)`.
- **`VACUUM ONLY` on a partitioned parent does nothing — Trigger:** A maintenance job runs `VACUUM ONLY orders` on a partitioned table to save time. **Observable signal:** The command succeeds with the warning `VACUUM ONLY of partitioned table "orders" has no effect`; the parenthesised form `VACUUM (ONLY) orders` fails with SQLSTATE `42601`. **Blast radius:** The job reports success while dead rows in the partitions stay. **Decision/containment rule:** Vacuum the partitions, and use `ANALYZE ONLY parent` for the statistics of the parent. Proof: [`../examples/09-vacuum-horizon.test.ts`](../examples/09-vacuum-horizon.test.ts) › `"VACUUM ONLY on a partitioned parent only warns, ANALYZE ONLY fills the parent statistics"` — asserts the warning, the syntax error, and statistics on the parent but not on the partition.

## Continuity

- **Previous module:** [Module 08: Concurrency Control, MVCC Internals, Isolation & Locking](08-concurrency-mvcc-and-isolation.md)
- **Next module:** [Module 10: Server Programming, Functions, Procedures & Security Architecture](10-server-programming-and-security.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 9 (HOT/`fillfactor`, autovacuum math, XID wraparound, horizon blockers, queue tables, `ANALYZE ONLY`, `REPACK`).
- **More about the theory,** optional reading: [data-systems · Module 02 §4: The Fundamental Amplification Trilemma (RUM Conjecture)](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md#4-the-fundamental-amplification-trilemma-rum-conjecture), about general write/space amplification theory. This track adds PostgreSQL's HOT updates, autovacuum formulas, 32-bit XID/MultiXact wraparound, and `REPACK`.

---

## Interview Drill

<details><summary>1. Explain the Heap-Only Tuple (HOT) optimization. What are its two requirements, and how do you configure a table to maximize HOT?</summary>

HOT eliminates write amplification caused by `UPDATE`s on tables with secondary indexes. Normally, every update creates a new tuple and adds a new entry pointing to it across every index on the table. With HOT:

1. The new tuple version is placed on the **exact same 8KB page** as the previous version.
2. The old version points to the new one. When the old version is dead to everyone, pruning turns its line pointer (`ItemIdData`) into a redirect to the new version.
3. Secondary indexes do not need updates; they continue pointing to the original line pointer. Requirements: (1) The new tuple must fit on the same page, and (2) No indexed column may change, except columns that only BRIN indexes use. Configuration: Reduce table `fillfactor` (e.g. `ALTER TABLE t SET (fillfactor = 80);`), leaving 20% of every newly written page free for future in-page updates.

More in [3. Heap-Only Tuples (HOT) & Fillfactor Optimization](#3-heap-only-tuples-hot--fillfactor-optimization).

</details>

<details><summary>2. Why does default autovacuum configuration fail on tables with tens of millions of rows?</summary>

The autovacuum activation threshold is `threshold + (scale_factor * reltuples)`, capped at 100 million since PostgreSQL 18. With defaults (`threshold = 50, scale_factor = 0.2`), autovacuum triggers only after 20% of the table's rows have been deleted or updated. On a 100-million-row table, autovacuum will not wake up until **20 million rows** have died. This allows gigabytes of dead tuples to accumulate, causing severe cache dilution and table bloat. The fix is setting aggressive per-table thresholds: `ALTER TABLE t SET (autovacuum_vacuum_scale_factor = 0.01, autovacuum_vacuum_threshold = 5000);`.

More in [4. Autovacuum Daemon Mechanics & Mathematical Tuning](#4-autovacuum-daemon-mechanics--mathematical-tuning).

</details>

<details><summary>3. What is Transaction ID (XID) wraparound, and what happens if a database cluster reaches the critical wraparound threshold?</summary>

PostgreSQL uses 32-bit unsigned transaction IDs that wrap modulo $2^{32}$. A transaction ID can only be safely compared against past transactions up to 2.1 billion transactions ago. If older transactions are not "frozen" (marked with `HEAP_XMIN_FROZEN`), the transaction counter wraps around, making ancient committed tuples appear to be in the future, rendering data completely invisible. With 100 million transactions left (40 million before PostgreSQL 19), PostgreSQL warns on every new transaction ID. With 3 million left (`xidStopLimit`), PostgreSQL halts the assignment of new transaction IDs, refusing all write commands and queries consuming an XID. Existing connections remain active and read-only queries continue to function. To recover, remove what holds the horizon back (old prepared transactions, long sessions, unused slots) and run plain `VACUUM` in the affected database, without single-user mode.

More in [5. Transaction ID (XID) Wraparound & Emergency Freezing](#5-transaction-id-xid-wraparound--emergency-freezing).

</details>

<details><summary>4. Name three things that can block autovacuum from freeing dead tuples across an entire PostgreSQL database.</summary>

1. **Long-running transactions**: A transaction pins the horizon while it holds a snapshot (`backend_xmin`) or a transaction ID (`backend_xid`), as a running `pg_dump` or a `REPEATABLE READ` transaction does after its first query. An idle `READ COMMITTED` transaction that has only read holds neither and does not block cleanup. Autovacuum cannot reclaim tuple versions deleted at or after that horizon.
2. **Abandoned or inactive replication slots**: A disconnected slot retains WAL. A physical slot whose standby used `hot_standby_feedback` also pins `xmin` for every database. A logical slot pins only `catalog_xmin`, so it holds back system catalogs but not ordinary tables.
3. **Orphaned prepared transactions**: A two-phase commit transaction (`PREPARE TRANSACTION`) that was never followed by `COMMIT PREPARED` or `ROLLBACK PREPARED` remains active indefinitely across server restarts and holds back cleanup in its database.

More in [6. The Three Critical Vacuum Horizon Blockers](#6-the-three-critical-vacuum-horizon-blockers).

</details>

<details><summary>5. How does PostgreSQL 19's `REPACK` change table maintenance compared to `VACUUM FULL`?</summary>

`VACUUM FULL` rewrites a table to eliminate bloat and return space to the operating system filesystem, but it acquires an **`ACCESS EXCLUSIVE`** lock on the table. This lock blocks all concurrent `SELECT`, `INSERT`, `UPDATE`, and `DELETE` operations, taking the table offline for the duration of the rebuild. `REPACK` in PostgreSQL 19 does the same work under a clearer name. `REPACK (CONCURRENTLY)` copies the table under a `SHARE UPDATE EXCLUSIVE` lock, so reads and writes continue, and takes `ACCESS EXCLUSIVE` only to swap the files. It has a price: it needs a primary key or a replica identity index, runs as one long transaction that holds back vacuum in other tables, and a transaction with an older snapshot sees the table as empty. See [§7](#7-postgresql-18--19-maintenance-evolution).
</details>

<details><summary>6. A job queue slows down although autovacuum runs every minute and no query exceeds its timeout. What do you check?</summary>

Run `VACUUM (VERBOSE)` on the queue table and read the "dead but not yet removable" count. If it is high, autovacuum is running but the horizon is lagging, so more aggressive autovacuum settings will not help. Find the holders in `pg_stat_activity` through both `backend_xmin` and `backend_xid`, then check replication slots, prepared transactions and `hot_standby_feedback`. Common causes are overlapping reports and workers that keep their claim transaction open during the job. Shorten those transactions, limit how many reports run at once, and move slow jobs to a lease.

More in [9. Queue Tables Under Mixed Workloads](#9-queue-tables-under-mixed-workloads).

</details>

<details><summary>7. Do overlapping 40-second queries hold back vacuum as badly as one transaction that never ends?</summary>

No. In both cases some snapshot is always live, but the horizon follows the oldest one. With overlapping queries it moves forward each time the oldest ends, so its lag never exceeds the longest query. With one endless transaction the lag grows without limit. The bounded case can still hurt: retained rows are roughly the delete rate multiplied by the lag, plus the rows deleted since the last vacuum pass.

More in [9. Queue Tables Under Mixed Workloads](#9-queue-tables-under-mixed-workloads).

</details>

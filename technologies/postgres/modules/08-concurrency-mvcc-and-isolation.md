# Module 08 — Concurrency Control, MVCC Internals, Isolation & Locking

Welcome to **Module 08** of the PostgreSQL curriculum. This module provides a rigorous, academically grounded, and production-tested exploration of database concurrency control and transactional isolation in PostgreSQL 19. We examine the physical 23-byte `HeapTupleHeaderData` and Hint Bit dynamics, trace version chains with `pageinspect`, evaluate transaction snapshots across the ANSI isolation spectrum, dissect the mathematics of Serializable Snapshot Isolation (SSI), evaluate the exhaustive 8x8 table lock conflict matrix, diagnose catastrophic DDL lock-queue pileups, and implement non-blocking worker queues using `FOR UPDATE SKIP LOCKED`.

> [!NOTE]
> For abstract isolation anomaly taxonomies (Berenson et al., 1995), dependency graphs, and mathematical serializability theory (Adya, 1999), there is optional reading: [architecture/data-systems](../../../architecture/data-systems/modules/05-transactions-acid-and-isolation-levels.md). This module focuses on PostgreSQL's concrete physical implementation, tuple versioning, and locking mechanics.

---

## 1. Core Terminology & Concept Definitions

- **Multi-Version Concurrency Control (MVCC)**: A concurrency control architecture where an update writes a new physical version of a tuple and a deletion only marks the old one. Plain reads never block row writes, and row writes never block plain reads.
- **Transaction ID (`xid`)**: A monotonic 32-bit integer assigned to every transaction that modifies data. In memory and WAL, this is extended by a 32-bit epoch counter to form an internal 64-bit transaction identifier (`FullTransactionId`).
- **Tuple Header (`HeapTupleHeaderData`)**: A 23-byte binary metadata structure prefixing every physical row on an 8KB disk block, containing transaction visibility boundaries (`t_xmin`, `t_xmax`), version chain pointers (`t_ctid`), and status bitmasks (`t_infomask`).
- **Hint Bits**: Status flags inside `t_infomask` (`HEAP_XMIN_COMMITTED`, `HEAP_XMAX_INVALID`) written onto the tuple by the first reader that confirms transaction commit status in `pg_xact`, eliminating CLOG lookups for subsequent queries.
- **Commit Log (`pg_xact`)**: An array of files in `pg_xact`, cached in shared memory, that stores a 2-bit status commit status records (`IN_PROGRESS`, `COMMITTED`, `ABORTED`, `SUB_COMMITTED`) for every transaction ID.
- **Serializable Snapshot Isolation (SSI)**: The highest ANSI isolation level, which allows only results that some serial order could give. It tracks read-write anti-dependencies (`SIREAD` locks), blocks no reads or writes, and aborts transactions that could break the rule.
- **MultiXactId**: A composite transaction identifier used when multiple concurrent transactions acquire shared row-level locks (`FOR SHARE` or `FOR KEY SHARE`) on the exact same tuple.
- **Lock Queue Starvation**: A production failure mode where a transaction requesting an exclusive lock (`ACCESS EXCLUSIVE`) waits for a long-running reader, while the lock queue blocks all subsequent incoming read queries behind it.

---

## 2. Low-Level Tuple Anatomy & Hint Bit Dynamics

### Binary Layout of `HeapTupleHeaderData` (23 Bytes)

Every physical row stored on an 8KB page begins with a 23-byte header:

```mermaid
flowchart TD
    subgraph TupleHeaderLayout["HeapTupleHeaderData Layout (23 Bytes)"]
        xmin["t_xmin (4 bytes): XID of inserting transaction"]
        xmax["t_xmax (4 bytes): XID of deleting/updating transaction (or lock holder)"]
        cid["t_cid / t_xvac (4 bytes): Command ID or vacuum transaction ID"]
        ctid["t_ctid (6 bytes): ItemPointer to latest tuple version (or self-pointer)"]
        infomask2["t_infomask2 (2 bytes): Number of attributes + HOT & indexing flags"]
        infomask["t_infomask (2 bytes): Status bitmask (Hint bits, NULL-bitmap presence)"]
        hoff["t_hoff (1 byte): Offset to user data (a multiple of 8, at least 24)"]

        xmin --- xmax --- cid --- ctid --- infomask2 --- infomask --- hoff
    end
```

### The MVCC Version Chain

In PostgreSQL:

- An **`INSERT`** allocates a line pointer and writes a tuple with `t_xmin = current_xid` and `t_xmax = 0`.
- A **`DELETE`** does not erase bytes; it sets `t_xmax = current_xid` on the target tuple.
- An **`UPDATE`** executes an atomic delete of the old version and insert of the new version:
  1. Old tuple: `t_xmax` is set to `current_xid`.
  2. Old tuple: `t_ctid` is updated from pointing to itself to point to the `(block, offset)` of the new tuple.
  3. New tuple: `t_xmin = current_xid`, `t_xmax = 0`, and `t_ctid` points to itself.

```mermaid
flowchart LR
    subgraph V1["Tuple Version 1 (Block 0, Offset 1)"]
        H1["t_xmin: 501<br/>t_xmax: 508<br/>t_ctid: (0, 2)"]
        D1["balance: $100.00"]
    end

    subgraph V2["Tuple Version 2 (Block 0, Offset 2)"]
        H2["t_xmin: 508<br/>t_xmax: 520<br/>t_ctid: (1, 4)"]
        D2["balance: $150.00"]
    end

    subgraph V3["Tuple Version 3 (Block 1, Offset 4)"]
        H3["t_xmin: 520<br/>t_xmax: 0 (Active)<br/>t_ctid: (1, 4) [Self]"]
        D3["balance: $220.00"]
    end

    V1 -->|"t_ctid pointer"| V2
    V2 -->|"t_ctid pointer"| V3
```

### Why a Read-Only `SELECT` Writes Dirty Pages (Hint Bits)

Checking whether transaction `t_xmin` committed requires accessing the Commit Log (`pg_xact`). Because accessing `pg_xact` involves shared memory lookups and potential disk I/O:

1. The first backend process that inspects a tuple queries `pg_xact` to determine if `t_xmin` committed.
2. Upon confirming commit, the backend sets the hint bit `HEAP_XMIN_COMMITTED` directly in the tuple's `t_infomask`.
3. Subsequent queries reading that tuple immediately observe the hint bit and bypass `pg_xact` entirely.
4. **Architectural Consequence**: Setting hint bits modifies bytes on the 8KB page. Therefore, **a purely read-only `SELECT` query can mark pages as dirty in `shared_buffers`**, requiring the background writer or checkpointer to write them back to disk!

---

## 3. Snapshot Isolation & ANSI Isolation Levels

A PostgreSQL transaction snapshot determines which tuple versions are visible to active queries: $$\text{Snapshot} = (XMIN, XMAX, \{xid_1, xid_2, \dots, xid_k\})$$

- **$XMIN$**: Lowest transaction ID that was still active when the snapshot was taken. A transaction with a lower ID has finished: its tuples are visible if it committed and invisible if it aborted.
- **$XMAX$**: First unassigned transaction ID when the snapshot was taken. All tuples with $t\_xmin \ge XMAX$ are invisible.
- **$\{xid_1, \dots, xid_k\}$**: The array of active, uncommitted transaction IDs between $XMIN$ and $XMAX$ at the snapshot moment.

### The Isolation Spectrum in PostgreSQL

| Isolation Level | Dirty Read | Non-Repeatable Read | Phantom Read | Serialization Anomaly (Write Skew) |
| :-- | :-- | :-- | :-- | :-- |
| **Read Uncommitted** | Prevented (Treated as Read Committed) | Allowed | Allowed | Allowed |
| **Read Committed** (Default) | Prevented | Allowed | Allowed | Allowed |
| **Repeatable Read** | Prevented | Prevented | Prevented | Allowed |
| **Serializable** (SSI) | Prevented | Prevented | Prevented | **Prevented** |

### Mechanical Distinctions:

1. **Read Committed**: Each statement takes a fresh snapshot at statement start. If another transaction commits an update halfway through a multi-statement transaction, subsequent statements see the updated rows.
2. **Repeatable Read**: Takes a single snapshot at the first statement after `BEGIN`, not at `BEGIN` itself. All subsequent queries see the identical frozen point in time. If a concurrent transaction commits an update to a row that this transaction attempts to update, the statement fails with: `ERROR: could not serialize access due to concurrent update (SQLSTATE 40001)`.
3. **Serializable (SSI)**: Tracks read-write anti-dependencies ($rw$-edges) in shared memory using non-blocking `SIREAD` locks. It does not search for full cycles. Two edges in a row between concurrent transactions ($T_1 \xrightarrow{rw} T_2 \xrightarrow{rw} T_3$, where $T_1$ and $T_3$ may be the same) are a dangerous structure, and one transaction is aborted with `40001`. This prevents write skew, but some aborts are false alarms.

---

## 4. The 8-Level Table Lock Conflict Matrix

PostgreSQL manages concurrent DDL and DML operations using an 8-level table lock hierarchy:

|  | Lock Mode | Common SQL Trigger Statements |
| :-: | :-- | :-- |
| **1** | `ACCESS SHARE` | `SELECT` |
| **2** | `ROW SHARE` | `SELECT FOR UPDATE`, `SELECT FOR SHARE` |
| **3** | `ROW EXCLUSIVE` | `INSERT`, `UPDATE`, `DELETE` |
| **4** | `SHARE UPDATE EXCLUSIVE` | `VACUUM` (standard), `ANALYZE`, `CREATE INDEX CONCURRENTLY` |
| **5** | `SHARE` | `CREATE INDEX` (standard) |
| **6** | `SHARE ROW EXCLUSIVE` | `CREATE TRIGGER`, `ADD FOREIGN KEY` (both tables) |
| **7** | `EXCLUSIVE` | `REFRESH MATERIALIZED VIEW CONCURRENTLY` |
| **8** | `ACCESS EXCLUSIVE` | Most forms of `ALTER TABLE`, `DROP TABLE`, `TRUNCATE`, `VACUUM FULL`, `REPACK` |

### The 8x8 Lock Conflict Matrix

A cross ($\times$) indicates that the two lock modes **conflict** and cannot be held simultaneously on the same table by different sessions:

| Requested Lock $\downarrow$ \ Existing $\rightarrow$ | Access Share (1) | Row Share (2) | Row Exclusive (3) | Share Update Excl (4) | Share (5) | Share Row Excl (6) | Exclusive (7) | Access Exclusive (8) |
| :-- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: |
| **Access Share (1)** |  |  |  |  |  |  |  | $\times$ |
| **Row Share (2)** |  |  |  |  |  |  | $\times$ | $\times$ |
| **Row Exclusive (3)** |  |  |  |  | $\times$ | $\times$ | $\times$ | $\times$ |
| **Share Update Excl (4)** |  |  |  | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ |
| **Share (5)** |  |  | $\times$ | $\times$ |  | $\times$ | $\times$ | $\times$ |
| **Share Row Excl (6)** |  |  | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ |
| **Exclusive (7)** |  | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ |
| **Access Exclusive (8)** | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ | $\times$ |

---

## 5. The Lock Queue Hazard & Production DDL Pileups

The most prevalent production database outage pattern stems from the interaction between the lock conflict matrix and PostgreSQL's FIFO lock queue:

```mermaid
sequenceDiagram
    autonumber
    participant AppRead1 as App Client 1 (Reader)
    participant Migration as Migration Script (DDL)
    participant LockQueue as PostgreSQL Lock Queue
    participant AppRead2 as App Client 2..500 (Readers)

    AppRead1->>LockQueue: SELECT * FROM users (Running 10s slow query)
    Note over LockQueue: Holds ACCESS SHARE Lock

    Migration->>LockQueue: ALTER TABLE users ADD COLUMN bio TEXT;
    Note over LockQueue: Requests ACCESS EXCLUSIVE Lock.<br/>Blocked behind App Client 1! Enqueued at head of queue.

    AppRead2->>LockQueue: SELECT * FROM users WHERE id = 42;
    Note over LockQueue: Requests ACCESS SHARE Lock.<br/>CONFLICT with enqueued ACCESS EXCLUSIVE lock!<br/>ALL subsequent readers BLOCKED in queue!

    Note over AppRead2: Connection Pool Exhaustion -> OUTAGE!
```

### The Mandatory Production Defense

Never execute migrations or DDL without configuring `lock_timeout`:

```sql
-- Production Migration Script Standard:
BEGIN;
  -- If lock cannot be acquired within 2 seconds, ABORT immediately!
  SET LOCAL lock_timeout = '2s';
  SET LOCAL statement_timeout = '10s';

  ALTER TABLE users ADD COLUMN bio TEXT;
COMMIT;
```

If a long query blocks the `ALTER TABLE`, the script times out after 2 seconds, releases its position in the lock queue, and lets the waiting application traffic proceed.

---

## 6. Row-Level Locking & Non-Blocking Work Queues

### Row Lock Strength Hierarchy

1. **`FOR KEY SHARE`**: Weakest lock. Acquired automatically by foreign key checks. Does not block `UPDATE`s on non-key columns.
2. **`FOR SHARE`**: Shared read lock. Blocks `FOR UPDATE` and `FOR NO KEY UPDATE`.
3. **`FOR NO KEY UPDATE`**: Acquired by `UPDATE`s that do not alter unique index columns. Allows concurrent foreign key checks.
4. **`FOR UPDATE`**: Strongest lock. Acquired by `DELETE` and `UPDATE` on primary/unique keys. Blocks all other row lockers.

### Non-Blocking Work Queues with `FOR UPDATE SKIP LOCKED`

Implementing job queues in databases historically suffered from locking contention when multiple workers attempted to lock the next available job.

```sql
-- High-throughput, non-blocking worker queue query:
WITH next_job AS (
    SELECT id
    FROM job_queue
    WHERE status = 'pending'
    ORDER BY priority DESC, id ASC
    LIMIT 1
    FOR UPDATE SKIP LOCKED -- Skips any row currently locked by another worker!
)
UPDATE job_queue
SET status = 'processing', started_at = NOW(), worker_id = 'worker_42'
FROM next_job
WHERE job_queue.id = next_job.id
RETURNING job_queue.*;
```

With `SKIP LOCKED`, concurrent worker processes never block each other: they instantly skip locked rows and claim the next available job in parallel.

### Holding the Lock or Taking a Lease

There are two ways to own a job while working on it.

**Hold the lock.** Claim, work and delete in one transaction. If the worker crashes, the rollback returns the job at once. The transaction has an ID from the moment it locks the row, so it holds back vacuum for as long as the job runs. Use this only for jobs that finish in milliseconds and whose effects stay in the same database.

```sql
BEGIN;
SELECT id, payload FROM jobs
WHERE status = 'pending'
ORDER BY run_at, id
LIMIT 1
FOR UPDATE SKIP LOCKED;
-- short work in this database
DELETE FROM jobs WHERE id = $1;
COMMIT;
```

**Take a lease.** Commit the claim first, work outside any transaction, then finish with a second short statement. Use this for network calls and slow jobs.

```sql
-- 1. Claim and commit. The attempt number identifies this claim.
UPDATE jobs
SET status = 'running', attempt = attempt + 1, lease_until = clock_timestamp() + interval '1 minute'
WHERE id = (
    SELECT id FROM jobs WHERE status = 'pending'
    ORDER BY run_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
)
RETURNING id, attempt, payload;

-- 2. Finish only if this claim is still the current one.
DELETE FROM jobs WHERE id = $1 AND attempt = $2;

-- 3. Run periodically: return jobs whose worker disappeared.
UPDATE jobs SET status = 'pending', lease_until = NULL
WHERE status = 'running' AND lease_until < clock_timestamp();
```

A lease costs one extra row version per job and delays recovery until it expires. A job can run twice, so its external effects must be idempotent. The attempt check stops a late worker from deleting a job that another worker has taken over. Expiry alone is not enough, because a paused worker can wake up after its lease has ended (optional reading: [distributed-systems · Module 08 §2](../../../architecture/distributed-systems/modules/08-distributed-coordination-and-locks.md#2-the-lease-mechanism-and-the-gc-pause-trap)). Both patterns are tested in [`../examples/queue-health.itest.ts`](../examples/queue-health.itest.ts). [Module 09 §9](09-vacuum-freezing-and-bloat.md#9-queue-tables-under-mixed-workloads) explains how the queue's health depends on other transactions.

---

## 7. Advisory Locks

PostgreSQL provides application-level mutexes independent of table data:

```sql
-- Transaction-level advisory lock (released automatically on COMMIT/ROLLBACK):
SELECT pg_advisory_xact_lock(42);

-- Try to acquire without blocking:
SELECT pg_try_advisory_xact_lock(42); -- Returns true if acquired, false if held by another session

-- Session-level advisory lock (must be explicitly unlocked):
SELECT pg_advisory_lock(1001);
-- ... critical section ...
SELECT pg_advisory_unlock(1001);
```

---

## 8. Then vs. Now: Concurrency & Locking

| Capability | PostgreSQL $\le$ 11 | PostgreSQL 12–17 | PostgreSQL 18 | PostgreSQL 19 |
| :-- | :-- | :-- | :-- | :-- |
| **Work queues** | `SKIP LOCKED` since 9.5; advisory locks before | `transaction_timeout` since 17 | Same | Same |
| **Finding the blocker** | `pg_blocking_pids()` since 9.6 | `pg_locks.waitstart` since 14 | `log_lock_failures` logs failed `NOWAIT` locks | `pg_stat_lock` counts waits per lock type |
| **`log_lock_waits`** | `off` | `off` | `off` | `on`: waits longer than `deadlock_timeout` are logged |
| **`max_locks_per_transaction`** | 64 | 64 | 64 | 128 |

---

## MVCC Visibility and FIFO Table Lock-Queue Procedures

<!-- algorithm: IS_TUPLE_VISIBLE lib=../examples/lib/08-mvcc-locking.ts#isTupleVisible -->

```text
IS_TUPLE_VISIBLE(tuple, snap)
1   1. inSnap(x) ← (x ≥ snap.xmin) and (x ≥ snap.xmax or x ∈ snap.activeXids)
2   2. // invariant: a tuple is visible iff its creating xid committed before snap
3   3. //            and its deleting xid (if any) has not committed prior to snap
4   4. if tuple.xmin = 0 or inSnap(tuple.xmin) or tuple.xmin ∉ tuple.committedXids
5   5.     return false
6   6. if tuple.xmax = 0 then return true
7   7. if inSnap(tuple.xmax) or tuple.xmax ∉ tuple.committedXids then return true
8   8. return false
```

The invariant mirrors PostgreSQL's `HeapTupleSatisfiesMVCC` rule for committed/in-progress transactions (omitting subtransactions, hint bits, and current-command visibility `cmin`/`cmax`). Time is $O(|\text{activeXids}|)$ per tuple check (or $O(1)$ once hint bits cache commit state) with $O(1)$ extra space. Implemented in [`../examples/lib/08-mvcc-locking.ts`](../examples/lib/08-mvcc-locking.ts).

**Optimizations:** Hint bits (`HEAP_XMIN_COMMITTED`, `HEAP_XMAX_INVALID`) cache commit checks on the 8 KB page to skip repeated `pg_xact` lookups (trade-off: read-only `SELECT`s dirty buffer pages on first scan).

<!-- algorithm: LOCK_QUEUE_REQUEST lib=../examples/lib/08-mvcc-locking.ts#TableLockQueue -->

```text
LOCK_QUEUE_REQUEST(queue, owner, mode)
1   1. if owner already in queue then return existing status
2   2. for each e in queue
3   3.     // invariant: no waiter is granted ahead of any earlier conflicting lock
4   4.     if CONFLICT_MATRIX[mode][e.mode] = 1
5   5.         append (owner, mode, WAITING) to queue; return WAITING
6   6. append (owner, mode, GRANTED) to queue; return GRANTED
```

The invariant ensures strict FIFO ordering against head-of-line starvation of exclusive writers while guaranteeing no two conflicting lock modes are granted simultaneously. Release/timeout removes an entry and walks waiters in arrival order, promoting only waiters that conflict with zero earlier entries. A request costs $O(|Q|)$, a release $O(|Q|^2)$ because each waiter is compared with all earlier entries, and the space is $O(|Q|)$. Implemented in [`../examples/lib/08-mvcc-locking.ts`](../examples/lib/08-mvcc-locking.ts) and bounded-checked in `../examples/tla/08-lock-queue.tla.ts` (bounds: 3 owners, 3 lock modes, 3 steps; full 8×8 symmetry checked in unit tests).

**Optimizations:** PostgreSQL hashes lock tags into partitioned `LWLock` slots to reduce contention across independent relations (trade-off: single hot tables still funnel onto one queue, requiring `lock_timeout` and short transactions).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `FOR UPDATE` silently serializing child-table foreign-key inserts**

- **Naive assumption / failure mode:** Developers write `SELECT ... FROM parents WHERE id = $1 FOR UPDATE` solely to lock a status column update, unaware of its conflict with foreign-key checks.
- **Mechanism and observable signal:** Child-table `INSERT`s acquire `FOR KEY SHARE` on the referenced parent row; `FOR UPDATE` conflicts with `FOR KEY SHARE` (whereas `FOR NO KEY UPDATE` does not), so `pg_stat_activity` shows child inserts stuck on `wait_event_type = 'Lock'`, `wait_event = 'transactionid'` (the first waiter; later ones can show `'tuple'`) behind unrelated parent status updates.
- **Production practice and trade-off:** Let ordinary non-key `UPDATE`s take `FOR NO KEY UPDATE` automatically (or specify `FOR NO KEY UPDATE` explicitly when selecting rows for update), reserving `FOR UPDATE` strictly for deletes and key modifications; this increases concurrency at the cost of checking whether a subsequent query actually alters indexed key columns.

**Case 2: SSI false-positive serialization aborts under coarse predicate locking**

- **Naive assumption / failure mode:** A team switches a hot OLTP table to `SERIALIZABLE` assuming PostgreSQL only aborts true write-skew conflicts between overlapping rows.
- **Mechanism and observable signal:** When a `SERIALIZABLE` transaction reads many tuples on one page (or performs a sequential scan), PostgreSQL promotes tuple-level `SIREAD` predicate locks to page-level or relation-level locks to bound shared memory (`max_pred_locks_per_transaction`); concurrent disjoint updates then trigger spurious `ERROR: could not serialize access due to read/write dependencies` (`SQLSTATE 40001`).
- **Production practice and trade-off:** Add targeted indexes so `SERIALIZABLE` scans touch minimal leaf pages, raise `max_pred_locks_per_transaction` where needed, and wrap transactions in bounded idempotent retry loops on `40001`; retries trade extra CPU/latency during contention spikes for strict serializability without blocking readers.

**Case 3: A worker holds its claim lock during a slow HTTP call**

- **Naive assumption / failure mode:** A worker runs `SELECT ... FOR UPDATE SKIP LOCKED`, calls a payment API for 20 seconds, then deletes the job and commits, because rollback makes retries simple.
- **Mechanism and observable signal:** Locking the row assigns a transaction ID, so vacuum cannot remove jobs finished since then; `pg_stat_activity` shows `idle in transaction` with `backend_xid` set and `backend_xmin` null, as live test `"worker holding FOR UPDATE during its job holds back vacuum"` reproduces.
- **Production practice and trade-off:** Commit a lease before the call and finish with an attempt-checked delete; the job may run twice, so the API call needs an idempotency key.

## Expert and Niche Boundary Cases

- **Full 8×8 table lock matrix asymmetry traps — Trigger:** Mixing DDL or maintenance commands (for example `SHARE UPDATE EXCLUSIVE` from `VACUUM` or `CREATE INDEX CONCURRENTLY` alongside `SHARE` from `CREATE INDEX`). **Observable signal:** Operations that appear read-only or concurrent serialize on the symmetric conflict matrix (`SHARE_UPDATE_EXCLUSIVE` conflicts with itself and `SHARE`, while `SHARE` conflicts with `ROW_EXCLUSIVE` DML writes). **Blast radius:** Concurrent index builds and vacuum runs on one table queue unexpectedly behind one another. **Decision/containment rule:** Consult the 8×8 matrix before scheduling concurrent DDL/maintenance windows and enforce `lock_timeout`. Proof: [`../examples/08-mvcc-locking.test.ts`](../examples/08-mvcc-locking.test.ts) › `"8x8 table lock conflict matrix matches PostgreSQL symmetry and ACCESS_SHARE vs ACCESS_EXCLUSIVE rules"` — asserts symmetry across all 64 pairs and key conflict entries.
- **Head-of-line lock pileup cleared only when timed-out waiter leaves queue — Trigger:** A slow reader holds `ACCESS SHARE`, a migration queues `ACCESS EXCLUSIVE`, and incoming readers request `ACCESS SHARE`. **Observable signal:** `reader2` enters `WAITING` despite conflicting only with the ungranted `ddl` waiter; removing `ddl` (simulating `lock_timeout`) immediately promotes `reader2` to `GRANTED` with zero conflicting grants; bounded-checked in `../examples/tla/08-lock-queue.tla.ts`. **Blast radius:** Rapid connection-pool saturation during schema migrations on hot tables. **Decision/containment rule:** Always set `SET LOCAL lock_timeout = '2s'` inside migration transactions and retry with backoff. Proof: [`../examples/08-mvcc-locking.test.ts`](../examples/08-mvcc-locking.test.ts) › `"FIFO lock queue blocks incoming ACCESS_SHARE behind queued ACCESS_EXCLUSIVE until timeout releases waiter"` — asserts `reader2` stays `WAITING` behind queued `ddl` and becomes `GRANTED` once `ddl` is removed.
- **Snapshot visibility hides in-progress `xmax` deletes — Trigger:** Transaction B deletes a row created by committed transaction A (`xmin = 95`), while transaction C holds a snapshot where B (`xmax = 101`) is in `activeXids` or uncommitted. **Observable signal:** Tuple remains visible to C (`isTupleVisible` returns `true`) while committed `xmax = 98` hides it (`false`) and uncommitted `xmin = 96` stays hidden. **Blast radius:** Incorrect visibility assumptions if custom audit/replication logic inspects raw `t_xmin`/`t_xmax` without snapshot `activeXids`. **Decision/containment rule:** Always evaluate visibility against the full `(xmin, xmax, activeXids)` snapshot triple and commit log status. Proof: [`../examples/08-mvcc-locking.test.ts`](../examples/08-mvcc-locking.test.ts) › `"isTupleVisible hides uncommitted and snapshot-active xmin rows while keeping in-progress deletes visible"` — asserts visibility across committed, snapshot-active, uncommitted `xmin`, and in-progress vs. committed `xmax` cases.
- **Transaction-scoped advisory lock and `SKIP LOCKED` queue safety — Trigger:** Multiple queue workers claim pending jobs inside transactions that also coordinate work via `pg_try_advisory_xact_lock`. **Observable signal:** `pg_try_advisory_xact_lock(777)` returns `true` for the winner (auto-released at `COMMIT`), and `FOR UPDATE SKIP LOCKED` claims row `1` without blocking peers. **Blast radius:** Switching to session-level `pg_advisory_lock` behind transaction pooling leaks locks across clients indefinitely. **Decision/containment rule:** Pair `SKIP LOCKED` with `pg_try_advisory_xact_lock` only inside explicit `BEGIN ... COMMIT` blocks, and stop when it returns `false`. Proof: [`../examples/08-mvcc-locking.test.ts`](../examples/08-mvcc-locking.test.ts) › `"FOR UPDATE SKIP LOCKED and pg_try_advisory_xact_lock behave deterministically inside transaction"` — asserts `pg_try_advisory_xact_lock` succeeds and `SKIP LOCKED` returns pending row `1`.

## Continuity

- **Previous module:** [Module 07: Query Optimization, Cost Model, EXPLAIN & Tuning](07-query-planning-cost-model-and-tuning.md)
- **Next module:** [Module 09: Vacuum Internals, Freezing, Bloat Mitigation & Storage Reclamation](09-vacuum-freezing-and-bloat.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 8 (MVCC tuple headers, hint bits, snapshots, SSI, 8×8 lock matrix, `SKIP LOCKED`, job leases).
- **More about the theory,** optional reading: [data-systems · Module 05 §2: The Concurrency Anomaly Hierarchy: Berenson and Adya Frameworks](../../../architecture/data-systems/modules/05-transactions-acid-and-isolation-levels.md#2-the-concurrency-anomaly-hierarchy-berenson-and-adya-frameworks), about formal isolation anomaly theory. This track adds PostgreSQL's 23-byte `HeapTupleHeaderData`, hint bits, 8×8 lock matrix, FIFO queue, and `SKIP LOCKED`.
- **More about the theory,** optional reading: [data-systems · Module 05 §4: Concurrency Control Mechanisms](../../../architecture/data-systems/modules/05-transactions-acid-and-isolation-levels.md#4-concurrency-control-mechanisms), about abstract MVCC/SSI/2PL theory. This track adds `pg_xact`, `SIREAD`, and `pg_advisory_xact_lock`.

---

## Interview Drill

<details><summary>1. Explain the "Lock Queue Pileup" phenomenon and why a simple `ALTER TABLE` can bring down a production web application.</summary>

PostgreSQL uses a FIFO queue for lock acquisition. When a statement requests a lock that conflicts with an active lock (e.g. an `ALTER TABLE` requesting `ACCESS EXCLUSIVE` while a slow `SELECT` holds `ACCESS SHARE`), the requesting transaction is enqueued. Critically, **any subsequent incoming transaction requesting a lock that conflicts with the enqueued transaction must also wait behind it in the queue**. Because `ACCESS EXCLUSIVE` conflicts with `ACCESS SHARE`, every subsequent `SELECT` query is blocked. Within seconds, all application connection pool slots fill up waiting on the lock queue, causing a complete application outage. The fix is setting a strict `lock_timeout` (e.g. `2s`) before running DDL.

More in [5. The Lock Queue Hazard & Production DDL Pileups](#5-the-lock-queue-hazard--production-ddl-pileups).

</details>

<details><summary>2. Why does a purely read-only `SELECT` statement sometimes mark 8KB pages as dirty and cause disk I/O?</summary>

PostgreSQL uses "Hint Bits" inside each tuple's header (`HeapTupleHeaderData.t_infomask`). When a tuple is first inserted or modified, its commit status is unknown on the page itself; determining whether the tuple committed requires querying the Commit Log (`pg_xact`). The first reader transaction that inspects the tuple checks `pg_xact` and immediately writes hint bits (e.g., `HEAP_XMIN_COMMITTED`) directly onto the tuple header on the 8KB page so future queries avoid the `pg_xact` lookup. Modifying these bits modifies the page bytes in `shared_buffers`, marking the page as dirty and requiring the checkpointer or background writer to flush it to disk.

More in [2. Low-Level Tuple Anatomy & Hint Bit Dynamics](#2-low-level-tuple-anatomy--hint-bit-dynamics).

</details>

<details><summary>3. Which dangerous structure does every snapshot anomaly contain, and how does PostgreSQL implement Serializable Snapshot Isolation (SSI)?</summary>

Fekete et al. (2005) proved that any non-serializable execution under Snapshot Isolation must contain a cycle in the Serialization Graph containing two consecutive read-write anti-dependency edges ($T_1 \xrightarrow{rw} T_2 \xrightarrow{rw} T_3$). Transaction $T_2$ is termed a "pivot". PostgreSQL implements SSI by tracking read access in shared memory using non-blocking `SIREAD` locks (kept in shared memory until all overlapping transactions have ended). When a transaction modifies a tuple previously read by a concurrent transaction, an $rw$-edge is recorded. If a transaction becomes a pivot with both incoming and outgoing $rw$-edges, and $T_3$ would commit first, the engine aborts one of the transactions with `40001`. This is the method of Cahill, Röhm and Fekete (2008). It guarantees serializable results without blocking, at the price of some unnecessary aborts, so clients must retry.

More in [3. Snapshot Isolation & ANSI Isolation Levels](#3-snapshot-isolation--ansi-isolation-levels).

</details>

<details><summary>4. How does `SELECT ... FOR UPDATE SKIP LOCKED` prevent worker contention in message processing architectures?</summary>

In standard `SELECT ... FOR UPDATE`, if Worker 1 locks Row 1, a concurrent Worker 2 attempting to lock Row 1 will block and wait until Worker 1 commits or aborts. With `SKIP LOCKED`, Worker 2 checks whether candidate rows are currently locked by other sessions; if a row is locked, Worker 2 immediately ignores it and moves to the next eligible row in the index or table. Workers therefore do not wait or deadlock on the claim itself, enabling horizontal scaling of queue consumers directly in PostgreSQL.

More in [6. Row-Level Locking & Non-Blocking Work Queues](#6-row-level-locking--non-blocking-work-queues).

</details>

<details><summary>5. What is the difference between `FOR UPDATE` and `FOR NO KEY UPDATE`?</summary>

`FOR UPDATE` acquires the strongest row-level lock on the tuple, conflicting with all other row-level locks (`FOR UPDATE`, `FOR NO KEY UPDATE`, `FOR SHARE`, `FOR KEY SHARE`). It is acquired automatically by `DELETE` and `UPDATE` operations that modify columns with unique or primary key constraints. `FOR NO KEY UPDATE` is a weaker lock acquired by `UPDATE` operations that do not modify any unique index columns. Crucially, `FOR NO KEY UPDATE` does not conflict with `FOR KEY SHARE` (which is acquired by foreign key integrity checks on child tables), allowing concurrent inserts into child tables without blocking updates to non-key attributes on parent rows.

More in [6. Row-Level Locking & Non-Blocking Work Queues](#6-row-level-locking--non-blocking-work-queues).

</details>

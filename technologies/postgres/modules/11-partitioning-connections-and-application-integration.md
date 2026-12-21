# Module 11 — Partitioning, Connection Architecture, Drivers & Zero-Downtime Migrations

Welcome to **Module 11** of the PostgreSQL curriculum. This module provides a production-hardened examination of database scaling, connection pooling, client driver integration, and zero-downtime schema evolution in PostgreSQL 18. We dissect declarative partitioning strategies (Range, List, Hash) and dynamic partition pruning, analyze the memory cost of the process-per-connection model, configure enterprise connection pooling with PgBouncer, evaluate transaction-pooling caveats, navigate client driver protocols (Node.js and Python), and implement the Expand-Contract schema migration pattern.

---

## 1. Core Terminology & Concept Definitions

- **Declarative Partitioning**: A native table partitioning framework where a logical parent relation divides rows into physical child tables based on boundary rules (Range, List, or Hash) defined on partition keys.
- **Partition Pruning**: An optimizer and executor optimization that inspects query predicates and eliminates non-matching child partition tables from the query execution tree.
  - **Plan-Time Pruning**: Pruning executed by the planner when query predicates contain static constants.
  - **Run-Time Pruning**: Pruning executed dynamically by the executor when predicates involve parameterized prepared statements or join inputs.
- **Process-per-Connection Model**: PostgreSQL's concurrency architecture where every client TCP connection is handled by a distinct operating system process, consuming 5MB to 10MB of baseline private memory plus dynamic query memory (`work_mem`).
- **PgBouncer**: A lightweight, multi-threaded connection pooler that terminates thousands of client connections and multiplexes them onto a small pool of active PostgreSQL backend server connections.
- **Transaction Pooling**: A PgBouncer pooling mode where a PostgreSQL server connection is assigned to a client only for the duration of a single transaction (`BEGIN` ... `COMMIT`), returning the connection to the pool immediately upon commit.
- **`idle_in_transaction_session_timeout`**: A critical server parameter that automatically terminates any client session that remains idle inside an open transaction block for longer than a specified duration, protecting the cluster-wide `xmin` horizon.
- **Expand-Contract Pattern**: A phased continuous delivery pattern for zero-downtime database migrations that decouples schema changes from application deployments using backward-compatible transition phases.

---

## 2. Declarative Partitioning & Dynamic Pruning

Partitioning splits large relational tables into smaller physical tables while maintaining a single unified logical interface for queries:

```mermaid
flowchart TD
    Logical["Logical Parent Table: sales_ledger (Range Partitioned on order_date)"]

    subgraph Partitions["Physical Partition Tables"]
        P2024["sales_2024 (order_date: 2024-01-01 .. 2024-12-31)"]
        P2025["sales_2025 (order_date: 2025-01-01 .. 2025-12-31)"]
        P2026["sales_2026 (order_date: 2026-01-01 .. 2026-12-31)"]
    end

    Logical --> P2024
    Logical --> P2025
    Logical --> P2026

    Query["Query: WHERE order_date >= '2026-06-01'"] --> PlanTimePruning["Partition Pruning Engine"]
    PlanTimePruning -->|Bypasses sales_2024 and sales_2025!| P2026
```

### Implementing Range Partitioning

```sql
CREATE TABLE sales_ledger (
    id BIGINT GENERATED ALWAYS AS IDENTITY,
    order_date DATE NOT NULL,
    customer_id INT NOT NULL,
    amount NUMERIC(10,2) NOT NULL,
    PRIMARY KEY (order_date, id) -- Partition key MUST be included in the primary key!
) PARTITION BY RANGE (order_date);

-- Create individual partitions:
CREATE TABLE sales_2025 PARTITION OF sales_ledger
    FOR VALUES FROM ('2025-01-01') TO ('2026-01-01');

CREATE TABLE sales_2026 PARTITION OF sales_ledger
    FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');
```

### Advanced Operations: Zero-Downtime Detach

Detaching a partition to archive or drop it historically required an `ACCESS EXCLUSIVE` lock on the entire partitioned table. In modern PostgreSQL:

```sql
-- Detach partition concurrently without locking parent table:
ALTER TABLE sales_ledger DETACH PARTITION sales_2025 CONCURRENTLY;

-- Now sales_2025 is an independent standalone table that can be dropped or archived:
DROP TABLE sales_2025; -- O(1) instantaneous metadata drop!
```

### The Three Critical Partitioning Constraints:

1. **Global Uniqueness Impossibility**: PostgreSQL cannot enforce unique or primary key constraints across partitions unless the partition key is included in the unique index definition.
2. **Default Partition Hazard**: If a `DEFAULT` partition exists, attaching a new partition whose range overlaps data currently residing in the default partition will fail until the default partition is scanned and cleaned.
3. **Time-Series Drop vs. `DELETE`**: Purging 100 million expired rows via `DELETE FROM sales WHERE date < '2025-01-01'` creates 100 million dead tuples, generates gigabytes of WAL, and induces severe bloat. Dropping the partition (`DROP TABLE sales_2024;`) is an instantaneous $O(1)$ filesystem unlink operation generating zero bloat.

---

## 3. Connection Architecture & Scaling: The PgBouncer Tier

PostgreSQL allocates a dedicated OS backend process per connection. Setting `max_connections = 5000` is an operational anti-pattern:

```mermaid
flowchart LR
    subgraph BadArchitecture["Direct Connections (Anti-Pattern)"]
        Clients1["5,000 Application Threads"] -->|5,000 Dedicated Backends| PG1["PostgreSQL Server (16 CPU Cores)<br/>• 50GB RAM consumed by process stacks alone!<br/>• Extreme CPU Context-Switch Thrashing<br/>• OOM Killer Kills Backends!"]
    end
```

```mermaid
flowchart LR
    subgraph ScaledArchitecture["Multiplexed Pooling with PgBouncer"]
        Clients2["5,000 Application Threads"] -->|TCP 6432| PGB["PgBouncer Pooler (Event-driven, < 50MB RAM)"]
        PGB -->|"Pool of 64 Active Backends (TCP 5432)"| PG2["PostgreSQL Server (16 CPU Cores)<br/>• 100% CPU spent executing queries!<br/>• Zero Context-Switching Thrashing<br/>• Stable Buffer Pool"]
    end
```

### Sizing PostgreSQL Backend Connections

Optimal database throughput occurs when the active connection count approximates: $$\text{Optimal Connections} \approx (\text{CPU Cores} \times 2) + \text{Effective Spindle Count}$$ On a 16-core cloud instance, a pool of **32 to 64 active backend connections** sustains maximum throughput, even when handling tens of thousands of client connections at the PgBouncer tier.

### PgBouncer Pooling Modes & Hazards

| Pooling Mode | Connection Lifetime | Session State Allowed? | Prepared Statements | Best Use Case |
| :-- | :-- | :-- | :-- | :-- |
| **Session** | Assigned on connect; held until client disconnects | Yes (`SET`, temp tables, advisory locks) | Yes | Drop-in proxy; modest connection savings |
| **Transaction** | Assigned on `BEGIN`; returned to pool on `COMMIT`/`ROLLBACK` | **No** (Session state discarded between transactions) | Supported in PgBouncer $\ge$ 1.21 via prepared statement tracking | **Standard High-Concurrency Production Architecture** |
| **Statement** | Assigned per SQL statement | **No multi-statement transactions allowed** | No | Read-only analytics; logging pipelines |

> [!CAUTION]
> In **Transaction Pooling**, any session-level configuration (`SET search_path`, `LISTEN/NOTIFY`, temporary tables, or session-level `pg_advisory_lock()`) will either break or leak across unrelated client transactions! Use `SET LOCAL` within transaction blocks, transaction-scoped advisory locks (`pg_advisory_xact_lock()`), and dedicated session-pooled connections for `LISTEN`.

---

## 4. Connection Protection Timeouts

Prevent rogue clients and network partitions from holding transactions open:

```ini
# postgresql.conf

# 1. Kill any query running longer than 30 seconds:
statement_timeout = 30000

# 2. Kill any transaction blocked waiting for a lock after 2 seconds:
lock_timeout = 2000

# 3. Kill any session left idle inside a transaction for > 60 seconds (PROTECTS XMIN HORIZON!):
idle_in_transaction_session_timeout = 60000

# 4. Terminate TCP connections when client silently disconnects:
tcp_keepalives_idle = 60
tcp_keepalives_interval = 10
tcp_keepalives_count = 3
```

---

## 5. Application Integration & Driver Mechanics

PostgreSQL client drivers communicate using the **Extended Query Protocol**, divided into three discrete phases:

```mermaid
sequenceDiagram
    autonumber
    participant App as Client Driver (Node.js / Python)
    participant PG as PostgreSQL Backend

    App->>PG: Parse (SQL statement string + parameter types)
    PG-->>App: ParseComplete (Prepared Statement created in backend memory)

    App->>PG: Bind (Statement name + binary parameter values)
    PG-->>App: BindComplete (Portal created with concrete values)

    App->>PG: Execute (Portal name + fetch row limit)
    PG-->>App: DataRow (Binary / text data stream)
    PG-->>App: CommandComplete (Execution finished)

    App->>PG: Sync (End of batch, commit pipeline)
    PG-->>App: ReadyForQuery (Transaction state confirmed)
```

### Node.js Integration Gotchas:

1. **Duplicate Column Name Collapse**:

   ```typescript
   // DANGEROUS: JavaScript objects overwrite identical keys:
   const res = await client.query(
     'UPDATE accounts SET balance = 200 RETURNING old.balance, new.balance',
   );
   // Output object: { balance: 200 } -> old.balance was silently lost!

   // SAFE: Explicit aliases:
   const res = await client.query(
     'UPDATE accounts SET balance = 200 RETURNING old.balance AS old_balance, new.balance AS new_balance',
   );
   // Output object: { old_balance: 100, new_balance: 200 }
   ```

2. **The $N+1$ Query Problem in ORMs (Prisma, Drizzle, TypeORM)**:
   - An application fetches 100 users, then executes 100 individual queries in a loop to fetch each user's orders ($1 + 100 = 101$ network round-trips).
   - **Remediation**: Use SQL joins, subquery array aggregation (`json_agg()`), or application-level dataloaders that batch lookups into `WHERE id IN (...)`.

---

## 6. Zero-Downtime Schema Evolution: The Expand-Contract Pattern

Modifying columns or constraints on live production databases with terabytes of data must never break older versions of application microservices during rolling deployments. The cross-cutting expand-and-contract DDL sequence is owned by [system-design · Module 11 §7.2: Expand-and-Contract Schema Migration Sequence](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md#72-expand-and-contract-schema-migration-sequence); this section adds only the PostgreSQL-specific DDL details.

```mermaid
flowchart TD
    subgraph ExpandContract["Phased Zero-Downtime Migration Lifecycle"]
        Phase1["1. Expand Phase<br/>• Add new nullable column or table in database<br/>• DDL only; no application writes yet"]
        Phase2["2. Dual-Write and Backfill Phase<br/>• Deploy App v1: writes both old and new columns, still reads old<br/>• Batched background backfill migrates historical rows"]
        Phase3["3. Switch Reads Phase<br/>• Deploy App v2: reads from new column while still dual-writing<br/>• Old binary remains safe to roll back to"]
        Phase4["4. Contract Phase<br/>• After rollback window closes, stop old-column writes<br/>• Drop old column or constraints safely"]

        Phase1 --> Phase2 --> Phase3 --> Phase4
    end
```

### Safe vs. Unsafe DDL Practices

| Operation | Unsafe / Naive Approach | Safe Production Approach |
| :-- | :-- | :-- |
| **Add Column with Default** | Pre-PG11: full table rewrite | Modern PG: `ALTER TABLE tbl ADD COLUMN col INT DEFAULT 0;` (Instant catalog metadata update) |
| **Add `NOT NULL` Constraint** | `ALTER TABLE tbl ALTER COLUMN col SET NOT NULL;` (Scans table with `ACCESS EXCLUSIVE` lock) | Add `CHECK (col IS NOT NULL) NOT VALID;` then `VALIDATE CONSTRAINT` (Online validation) |
| **Create Index** | `CREATE INDEX idx ON tbl (col);` (Locks table against writes) | `CREATE INDEX CONCURRENTLY idx ON tbl (col);` (Builds index online without write blocking) |
| **Column Renaming** | `ALTER TABLE tbl RENAME COLUMN old TO new;` (Breaks old running application containers) | Expand-Contract: Add new column, dual-write, backfill, cut over reads, drop old |

---

## 7. Then vs. Now: Partitioning & Application Integration

| Feature | PostgreSQL $\le$ 11 | PostgreSQL 12–17 | PostgreSQL 18 & 19 (Current) |
| :-- | :-- | :-- | :-- |
| **Partition Detach** | Exclusive table lock on parent | `DETACH PARTITION CONCURRENTLY` (PG14+) | Concurrently detaches with zero lock queue impact |
| **Partition Pruning** | Static plan-time pruning only | Run-time pruning for joins & prepared statements | Parallel worker partition pruning optimizations |
| **PgBouncer Prepared Stmts** | Broken in Transaction Mode | Broken unless session mode used | Native support via prepared statement tracking (PgBouncer $\ge$ 1.21) |
| **Adding Columns with Default** | Full table rewrite | Instant catalog update (PG11+) | Instant catalog update for constant and volatile defaults |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `plan_cache_mode` disabling run-time partition pruning or failing `PREPARE` across PgBouncer**

- **Naive assumption / failure mode:** Teams place PgBouncer in transaction pooling mode in front of a partitioned table and assume server-side prepared statements prune identically on every request.
- **Mechanism and observable signal:** Older poolers (< 1.21) raise `ERROR: prepared statement ... does not exist` or collide names across pooled backends; even with PgBouncer ≥ 1.21 protocol tracking, generic plans rely on **run-time** pruning (`Subplans Removed: N` in `EXPLAIN (ANALYZE)`), and large partition counts (thousands) inflate planning lock/CPU overhead when `enable_partition_pruning` cannot eliminate partitions at plan time.
- **Production practice and trade-off:** Keep partition counts reasonable (hundreds rather than tens of thousands), confirm PgBouncer ≥ 1.21 with `max_prepared_statements > 0` (or disable unnamed/named caching when unneeded), and inspect `Subplans Removed` in `EXPLAIN (ANALYZE)`; limiting partition count trades slightly larger individual partitions for lower planner memory and locking latency.

**Case 2: `DETACH PARTITION CONCURRENTLY` left pending after interruption**

- **Naive assumption / failure mode:** Operators cancel a slow `ALTER TABLE ... DETACH PARTITION ... CONCURRENTLY` assuming the parent and child table cleanly roll back to their prior attached state.
- **Mechanism and observable signal:** Because concurrent detach runs across two transactions, interrupting the second step leaves the partition marked as **pending detach** (`pg_inherits.inhdetachpending = true`); queries still exclude/scan inconsistently and subsequent `DROP TABLE` or re-detach fails until `ALTER TABLE ... DETACH PARTITION ... FINALIZE` completes.
- **Production practice and trade-off:** Alert on `pg_inherits WHERE inhdetachpending = true` and finish interrupted detaches with `FINALIZE` after clearing long-running readers; two-phase detach avoids prolonged `ACCESS EXCLUSIVE` locks at the cost of explicit pending-state recovery.

## Expert and Niche Boundary Cases

- **Global `PRIMARY KEY` / `UNIQUE` omission of partition key fails DDL — Trigger:** DDL defines `PRIMARY KEY (id)` on a table declared `PARTITION BY RANGE (event_date)`. **Observable signal:** PostgreSQL rejects table creation immediately with `must include all partitioning columns`. **Blast radius:** Blocks naive sharding/partitioning migrations of existing tables with single-column UUID/bigint primary keys. **Decision/containment rule:** Include the partition key in every unique/primary key (`PRIMARY KEY (event_date, id)`) or enforce global uniqueness via a separate lookup table if strictly required. Proof: [`../examples/11-partitioning-connections.test.ts`](../examples/11-partitioning-connections.test.ts) › `"partitioned table rejects PRIMARY KEY or UNIQUE constraint that omits the partition key"` — asserts `CREATE TABLE` rejects with `/must include all partitioning columns/i`.
- **Overlapping `DEFAULT` partition blocks attaching new child partitions — Trigger:** Rows matching `2026-05-10` already live in `logs_p_default` when DDL tries to create `logs_p_2026` covering `['2026-01-01', '2027-01-01')`. **Observable signal:** Partition creation/attach fails because the default partition contains rows violating the new negated constraint, scanning the default partition while holding locks. **Blast radius:** Blocks automated rolling partition creation jobs and causes incoming writes to spill silently into `DEFAULT` after midnight/month rollover. **Decision/containment rule:** Pre-create future partitions well ahead of time via cron/automation and avoid relying on `DEFAULT` partitions on high-write time-series tables (or drain `DEFAULT` rows into staging before attaching). Proof: [`../examples/11-partitioning-connections.test.ts`](../examples/11-partitioning-connections.test.ts) › `"attaching a range partition fails when DEFAULT partition already holds overlapping rows"` — asserts creating the overlapping 2026 partition rejects because `logs_p_default` holds `2026-05-10`.
- **`SET LOCAL` isolation boundary under transaction pooling — Trigger:** A transaction sets `SET LOCAL app.tx_scope = 'tenant_42'` instead of session-scoped `SET` prior to `COMMIT`. **Observable signal:** Inside the transaction `current_setting('app.tx_scope', true)` returns `'tenant_42'`; immediately after `COMMIT` on the same backend it resets to `null` / `''`. **Blast radius:** Using session `SET` instead leaks tenant scope to the next unrelated client borrowing the pooled backend under PgBouncer transaction pooling. **Decision/containment rule:** Restrict per-request GUCs strictly to `SET LOCAL` inside explicit `BEGIN ... COMMIT` blocks and reject bare `SET` in application pooling helpers. Proof: [`../examples/11-partitioning-connections.test.ts`](../examples/11-partitioning-connections.test.ts) › `"SET LOCAL resets session GUC at transaction boundary matching safe PgBouncer transaction pooling"` — asserts value is `'tenant_42'` inside the transaction and `null`/empty after `COMMIT`.

## Continuity

- **Previous module:** [Module 10: Server Programming, Functions, Procedures & Security Architecture](10-server-programming-and-security.md)
- **Next module:** [Module 12: Durability, Write-Ahead Logging, Backup & Point-In-Time Recovery](12-durability-backup-and-pitr.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 11 (declarative partitioning, PgBouncer, Extended Query Protocol, Expand-Contract DDL).
- **Cross-track ownership:** [system-design · Module 11 §7.2: Expand-and-Contract Schema Migration Sequence](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md#72-expand-and-contract-schema-migration-sequence) owns the cross-cutting expand-and-contract rollout sequence; this track adds PostgreSQL's `NOT VALID`/`VALIDATE`, `CONCURRENTLY`, and instant default-column DDL details.
- **Cross-track ownership:** [data-systems · Module 08 §2: Secondary Indexes in Partitioned Databases: Local versus Global](../../../architecture/data-systems/modules/08-partitioning-sharding-and-routing.md#2-secondary-indexes-in-partitioned-databases-local-versus-global) owns local-vs-global index theory; this track explains why PostgreSQL partitions lack global unique indexes.

---

## Interview Drill

<details><summary>1. Why can PostgreSQL not enforce a global unique constraint across child partitions in declarative partitioning?</summary>

In PostgreSQL declarative partitioning, child partitions are distinct physical relations (`pg_class` entries) with their own independent B-tree index files. A B-tree index is physically local to its partition. Because there are no cross-table "global" index structures in PostgreSQL, verifying uniqueness for a newly inserted tuple would require probing the B-tree indexes of every existing partition, converting single-row $O(\log N)$ inserts into expensive cross-table distributed checks. Therefore, PostgreSQL mandates that any unique or primary key constraint on a partitioned table must include all columns of the partition key, guaranteeing that uniqueness can be validated strictly within a single partition's local index.
</details>

<details><summary>2. Why does setting `max_connections = 5000` severely degrade PostgreSQL server throughput compared to using a connection pooler like PgBouncer?</summary>

PostgreSQL uses a process-per-connection architecture. 5,000 direct connections create 5,000 distinct operating system processes. Each process consumes 5MB to 10MB of baseline RAM (totalling 25GB to 50GB before query execution) and allocates per-operation `work_mem`. When thousands of processes actively compete for CPU cores, the operating system kernel spends the vast majority of CPU cycles performing process context-switching, TLB cache invalidation, and shared memory lock arbitration (`LWLock`) rather than executing SQL. PgBouncer terminates client TCP sockets in an event-driven loop and multiplexes queries into a pool of 32 to 64 backend processes, matching CPU core capacity and maximizing execution throughput.
</details>

<details><summary>3. What hazards occur when using PgBouncer in Transaction Pooling mode, and how do you prevent them?</summary>

In Transaction Pooling mode, a PostgreSQL backend connection is released back to the pool immediately upon `COMMIT` or `ROLLBACK`. Any session-level state modified during the transaction is either lost for subsequent queries or leaks to another client that acquires the same backend. Specific hazards:

1. `SET search_path` or `SET TimeZone` are discarded or leak across sessions (fix: use `SET LOCAL` inside transaction blocks).
2. Temporary tables (`CREATE TEMP TABLE`) are tied to backend process lifetime and become inaccessible or leak.
3. `LISTEN/NOTIFY` fails because notification channels require a persistent connection (fix: dedicate a small session-pooled connection group for listeners).
4. Session-level advisory locks (`pg_advisory_lock`) remain held on the backend after the client disconnects (fix: strictly use `pg_advisory_xact_lock()`).

</details>

<details><summary>4. Why is `idle_in_transaction_session_timeout` considered one of the most critical availability parameters in PostgreSQL?</summary>

When an application opens a transaction (`BEGIN`), performs a query or write, and then leaves the connection idle without issuing `COMMIT` or `ROLLBACK` (often due to application crashes, network timeouts, or slow external API calls), that session holds open an active transaction ID (`backend_xmin`). This pins the cluster-wide oldest active `xmin` horizon. Autovacuum cannot reclaim any dead tuple versions deleted after that transaction started across **any table in the entire database**. Within hours, tables and indexes bloat catastrophically, and the cluster risks Transaction ID wraparound. Setting `idle_in_transaction_session_timeout = '60s'` forcibly terminates orphaned sessions, protecting cluster health.
</details>

<details><summary>5. Describe the Expand-Contract pattern for safely migrating a column from `VARCHAR(36)` to `UUID` on a live production table without downtime.</summary>

1. **Expand**: Add a new nullable column with the target type: `ALTER TABLE t ADD COLUMN id_v2 UUID;`, and set a tight `lock_timeout` on the migration session.
2. **Dual-Write and Backfill**: Deploy application code (v1) that writes both `id` and `id_v2` while continuing to read from `id`; run an idempotent, throttled background backfill in small batches (`UPDATE t SET id_v2 = id::uuid WHERE ctid = ANY (ARRAY(SELECT ctid FROM t WHERE id_v2 IS NULL LIMIT 1000)); COMMIT;`) committing incrementally, and add any new index with `CONCURRENTLY`.
3. **Switch Reads**: Deploy application code (v2) that reads from `id_v2` while still dual-writing to both columns, so the previous binary remains safe during the rollback window.
4. **Contract**: Only after the rollback window closes and v1 is decommissioned, deploy code that stops writing `id` and drop the old column: `ALTER TABLE t DROP COLUMN id;`.

</details>

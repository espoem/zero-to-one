# Question Bank: EDB Essentials and Advanced for PostgreSQL

This preparation bank contains 65 rigorous, original practice questions for the exams EDB Essentials for PostgreSQL and EDB Advanced for PostgreSQL (version 18), as well as for staff-level PostgreSQL DBA / database reliability engineering interview loops.

---

## Domain 1: Architecture, Process Engine & Shared Memory

### Q-EDB-001 · Architecture · difficulty 1 · single

What process model does PostgreSQL utilize to handle concurrent client connections?

- A) A single-threaded event loop with non-blocking asynchronous socket multiplexing
- B) A dedicated multi-threaded pool where worker threads share a common heap address space
- C) A process-per-connection model where the Postmaster forks an independent OS backend process for each connection
- D) An actor model executing lightweight virtual threads on a managed runtime

<details><summary>Answer</summary>

**C.** PostgreSQL employs a multi-process architecture. When a client initiates a connection, the supervisor daemon (`postmaster`) forks a dedicated operating system process that inherits the socket, authenticates the client and runs its queries.

- Why not A: Single-threaded event loops are characteristic of systems like Node.js or Redis, not PostgreSQL.
- Why not B: Multi-threaded architectures are used by MySQL/InnoDB and SQL Server. PostgreSQL backends do not share private process heaps.
- Why not D: PostgreSQL does not use virtual thread runtimes.
- Ref: [modules/01-architecture-process-memory-and-storage.md](../modules/01-architecture-process-memory-and-storage.md#2-process-architecture--the-multi-process-model), https://www.postgresql.org/docs/19/overview.html

</details>

### Q-EDB-002 · Architecture · difficulty 2 · scenario

A database administrator provisions a dedicated PostgreSQL 18 server with 128GB of physical RAM on an NVMe SSD storage array. An engineer recommends setting `shared_buffers = 115GB` (90% of RAM) to "maximize cache hits". What operational consequence will occur under heavy concurrent workload?

- A) Memory utilization will be optimized because PostgreSQL bypasses the operating system page cache entirely using Direct I/O
- B) System performance degrades due to double-buffering cache waste, and the server risks kernel Out-Of-Memory (OOM) killer terminating backend processes
- C) Checkpoint duration will decrease to zero because all modified pages are permanently pinned in SRAM
- D) The server will fail to start because PostgreSQL enforces an absolute maximum `shared_buffers` ceiling of 32GB

<details><summary>Answer</summary>

**B.** PostgreSQL relies on standard buffered operating system I/O, resulting in double buffering between `shared_buffers` and the Linux kernel page cache. Allocating 90% of RAM to `shared_buffers` leaves almost no physical memory for backend private allocations (`work_mem`, connection stacks, maintenance memory) and OS filesystem cache, precipitating Linux OOM killer invocation. The standard recommended allocation is 25% to 40% of physical RAM.

- Why not A: Standard PostgreSQL uses buffered read/write calls and does not bypass the kernel page cache.
- Why not C: Dirty pages must still be flushed by checkpointer; a massive buffer pool increases checkpoint flush volume.
- Why not D: There is no arbitrary 32GB engine ceiling, though sizing beyond 32–64GB yields diminishing returns.
- Ref: [modules/01-architecture-process-memory-and-storage.md](../modules/01-architecture-process-memory-and-storage.md#3-shared-memory--double-buffering-mechanics), https://www.postgresql.org/docs/19/runtime-config-resource.html

</details>

### Q-EDB-003 · Architecture · difficulty 2 · multi

Which of the following background auxiliary processes are managed directly by the Postmaster supervisor? (Select THREE)

- A) Checkpointer
- B) Query Rewriter Daemon
- C) Background Writer (`bgwriter`)
- D) Autovacuum Launcher
- E) PL/pgSQL JIT Compiler Daemon

<details><summary>Answer</summary>

**A, C, D.**

- **A (Checkpointer)**: Asynchronously flushes dirty shared buffer pages and writes checkpoint records to WAL.
- **C (`bgwriter`)**: Continuously flushes dirty pages using clock sweep to ensure backends readily find clean buffers.
- **D (Autovacuum Launcher)**: Supervises autovacuum worker processes to reclaim dead tuples and freeze XIDs.
- Why not B: Query rewriting is a step between parsing and planning inside each backend process, not an independent background daemon.
- Why not E: JIT compilation is performed in-process by the backend via LLVM libraries.
- Ref: [modules/01-architecture-process-memory-and-storage.md](../modules/01-architecture-process-memory-and-storage.md#2-process-architecture--the-multi-process-model), https://www.postgresql.org/docs/19/

</details>

### Q-EDB-004 · Architecture · difficulty 3 · single

In an 8192-byte storage page, what is the role of the Line Pointer (`ItemIdData`) array?

- A) It stores the cryptographic SHA-256 block hash for data integrity validation
- B) It maps index tuples to raw hardware SSD sector addresses
- C) It provides an indirect byte-offset pointer to physical tuple locations, allowing tuples to be defragmented without invalidating secondary indexes
- D) It maintains the Free Space Map (`_fsm`) tree inside the page header

<details><summary>Answer</summary>

**C.** Line pointers (`ItemIdData`, 4 bytes each) decouple logical row addressing from physical byte offsets on disk. External index pointers store an ItemPointer (`ctid = (block, offset)`), where `offset` indexes into the Line Pointer array. When the page is defragmented or a HOT chain is pruned, only the line pointers change; the external index pointers remain untouched.

- Why not A: Page checksums are stored in `pd_checksum` in the 24-byte page header.
- Why not B: Indexes reference logical block and offset numbers, not physical NVMe storage sectors.
- Why not D: The FSM is stored in an entirely separate fork (`_fsm`), not inside the page header.
- Ref: [modules/01-architecture-process-memory-and-storage.md](../modules/01-architecture-process-memory-and-storage.md#5-physical-anatomy-of-an-8kb-storage-page), https://www.postgresql.org/docs/19/storage-page-layout.html

</details>

### Q-EDB-005 · Architecture · difficulty 2 · single

What fundamental architectural change occurred in PostgreSQL 18 regarding cluster initialization and data block corruption detection?

- A) SHA-512 block signatures replaced 16-bit CRC checksums
- B) Cluster data block checksums (`data_checksums`) are now enabled by default during `initdb`
- C) All database relations are encrypted at rest using AES-GCM by default
- D) The default database block size (`BLCKSZ`) was increased from 8KB to 16KB

<details><summary>Answer</summary>

**B.** PostgreSQL 18 enables data checksums by default during `initdb`. Every 8KB block calculates an internal checksum stored in `pd_checksum`. If silent disk bit-rot alters bytes, the engine raises an error (`XX001`) upon reading rather than silently returning corrupted data.

- Why not A: Page checksums are still 16 bits long and use an algorithm based on FNV-1a. CRC-32C protects WAL records.
- Why not C: Transparent Data Encryption (TDE) is not enabled by default in standard PostgreSQL.
- Why not D: Default block size remains 8192 bytes (8KB).
- Ref: [modules/01-architecture-process-memory-and-storage.md](../modules/01-architecture-process-memory-and-storage.md#6-postgresql-18--19-io-evolution), https://www.postgresql.org/docs/18/release-18.html

</details>

---

## Domain 2: Relational Modeling, Types & Constraints

### Q-EDB-006 · Data Types · difficulty 1 · single

Which data type must strictly be selected when storing financial ledger amounts, account balances, and monetary transactions?

- A) `REAL` (`FLOAT4`)
- B) `DOUBLE PRECISION` (`FLOAT8`)
- C) `NUMERIC` (or `DECIMAL`)
- D) `MONEY` (PostgreSQL legacy type)

<details><summary>Answer</summary>

**C.** `NUMERIC` stores exact arbitrary-precision Base-10,000 numbers with up to 131,072 digits before the decimal point, completely eliminating binary rounding errors inherent in IEEE 754 floating-point representations (`float4`/`float8`).

- Why not A & B: Binary floating-point cannot accurately represent decimal fractions (e.g., $0.1 + 0.2 \ne 0.3$), causing rounding drift.
- Why not D: The `money` type is locale-dependent, formatted poorly across international currencies, and historically discouraged.
- Ref: [modules/02-relational-modeling-types-and-constraints.md](../modules/02-relational-modeling-types-and-constraints.md#2-advanced-data-types-representation--storage-mechanics), https://www.postgresql.org/docs/19/datatype-numeric.html

</details>

### Q-EDB-007 · Constraints · difficulty 3 · scenario

A DBA needs to add a foreign key constraint referencing `parent(id)` onto a high-traffic table with 80 million rows. Executing `ALTER TABLE child ADD CONSTRAINT fk_parent FOREIGN KEY (parent_id) REFERENCES parent(id);` would block all writes to both tables for minutes. What is the correct zero-downtime procedure?

- A) `ALTER TABLE child ADD CONSTRAINT fk_parent FOREIGN KEY (parent_id) REFERENCES parent(id) NOT VALID;` followed by `ALTER TABLE child VALIDATE CONSTRAINT fk_parent;`
- B) `CREATE INDEX CONCURRENTLY idx_child_parent ON child (parent_id);` which automatically creates the foreign key constraint
- C) `ALTER TABLE child ADD CONSTRAINT fk_parent FOREIGN KEY (parent_id) REFERENCES parent(id) CONCURRENTLY;`
- D) Temporarily disable Row-Level Security, run the standard DDL command, and re-enable RLS

<details><summary>Answer</summary>

**A.** Adding a foreign key with `NOT VALID` takes a `SHARE ROW EXCLUSIVE` lock on both tables, but only for the change of the catalog, because it does not scan existing rows. Subsequently running `VALIDATE CONSTRAINT` acquires only a `SHARE UPDATE EXCLUSIVE` lock, scanning existing rows to verify referential integrity while permitting concurrent `SELECT`, `INSERT`, `UPDATE`, and `DELETE` queries.

- Why not B: Creating an index does not establish a foreign key constraint.
- Why not C: `CONCURRENTLY` is valid for `CREATE/DROP INDEX` and `REINDEX`, not `ADD CONSTRAINT`.
- Why not D: Row-Level Security has no influence on the lock or on the scan.
- Ref: [modules/02-relational-modeling-types-and-constraints.md](../modules/02-relational-modeling-types-and-constraints.md#5-constraint-architecture--production-safety), https://www.postgresql.org/docs/19/sql-altertable.html

</details>

### Q-EDB-008 · Types · difficulty 2 · single

Why does UUIDv7 (native in PostgreSQL 18) avoid most of the B-tree index bloat and write amplification caused by random UUIDv4 identifiers?

- A) UUIDv7 compresses from 128 bits down to 64 bits using Brotli compression
- B) UUIDv7 encodes a 48-bit millisecond Unix timestamp prefix, guaranteeing monotonic sortability and append-only B-tree leaf page locality
- C) UUIDv7 values are stored out-of-line in the TOAST table rather than on the primary page
- D) UUIDv7 forces PostgreSQL to use BRIN indexes instead of B-tree indexes

<details><summary>Answer</summary>

**B.** UUIDv4 generates uniformly distributed random 128-bit values, causing inserts to scatter randomly across all B-tree leaf pages and triggering frequent page splits. UUIDv7 prefixes a 48-bit timestamp, making new keys monotonically increasing. New inserts consistently append to the rightmost leaf node of the B-tree, preserving cache locality. Pages still split, but only at the right edge and when they are full.

- Why not A: UUIDv7 is 128 bits, identical in size to UUIDv4.
- Why not C: UUIDs are 16 bytes and never moved to TOAST tables.
- Why not D: UUIDv7 can be indexed using standard B-tree indexes.
- Ref: [modules/02-relational-modeling-types-and-constraints.md](../modules/02-relational-modeling-types-and-constraints.md#2-advanced-data-types-representation--storage-mechanics), https://www.postgresql.org/docs/19/functions-uuid.html

</details>

### Q-EDB-009 · TOAST · difficulty 2 · multi

Which of the following statements accurately describe PostgreSQL's TOAST storage mechanism? (Select TWO)

- A) Rows smaller than 512 bytes are moved to the TOAST table to optimize sequential scans
- B) The `EXTERNAL` storage strategy allows out-of-line storage in the TOAST table but disables compression
- C) TOAST chunks are stored in a dedicated auxiliary table in the schema `pg_toast`, named after the OID of the main table
- D) Columns with the `PLAIN` strategy are compressed using LZ4 inline on the main heap page
- E) Setting `default_toast_compression = 'lz4'` requires restarting the database cluster

<details><summary>Answer</summary>

**B, C.**

- **B**: `EXTERNAL` moves values exceeding the threshold out-of-line without attempting compression, ideal for pre-compressed media.
- **C**: The chunks of table 16422 are in `pg_toast.pg_toast_16422`. The number is the OID and stays the same when a rewrite changes the `relfilenode`.
- Why not A: TOAST is triggered only when tuples exceed approximately 2KB (`TOAST_TUPLE_THRESHOLD`, 2032 bytes).
- Why not D: `PLAIN` completely disables compression and out-of-line storage.
- Why not E: `default_toast_compression` can be reloaded without server restart or set per session.
- Ref: [modules/02-relational-modeling-types-and-constraints.md](../modules/02-relational-modeling-types-and-constraints.md#3-toast-physical-storage--compression-strategies), https://www.postgresql.org/docs/19/storage-toast.html

</details>

### Q-EDB-010 · Constraints · difficulty 3 · single

What capability was introduced in PostgreSQL 18 for temporal primary and unique constraints?

- A) Automatic TTL expiration of rows using `EXPIRES AFTER`
- B) The SQL:2011 standard `WITHOUT OVERLAPS` clause on composite primary/unique keys with range types
- C) Mandatory system-versioned temporal tables using Git commit hashes
- D) Partitioning tables automatically by nanosecond intervals

<details><summary>Answer</summary>

**B.** PostgreSQL 18 implements the SQL:2011 temporal constraint standard via `WITHOUT OVERLAPS`. When creating a primary or unique key on a composite key containing an identifier and a range (`tsrange`), `WITHOUT OVERLAPS` ensures no two records share an overlapping time range for that identifier.

- Why not A: PostgreSQL does not use `EXPIRES AFTER` table syntax.
- Why not C: System-versioned temporal tables are an SQL standard, but PostgreSQL 18 implements the `WITHOUT OVERLAPS` constraint.
- Why not D: Range partitioning does not use nanosecond automated intervals.
- Ref: [modules/02-relational-modeling-types-and-constraints.md](../modules/02-relational-modeling-types-and-constraints.md#6-exclusion--temporal-constraints-without-overlaps), https://www.postgresql.org/docs/18/release-18.html

</details>

---

## Domain 3: SQL Querying, Joins, 3VL & Mutations

### Q-EDB-011 · Querying · difficulty 2 · single

Why does the query `SELECT * FROM users WHERE status NOT IN (SELECT status FROM blacklisted_statuses);` return zero rows if `blacklisted_statuses` contains even a single `NULL` value?

- A) The PostgreSQL optimizer aborts queries that compare against non-indexed subqueries
- B) In SQL Three-Valued Logic, `val <> NULL` evaluates to `UNKNOWN`; chaining inequalities with `AND` causes the entire condition to evaluate to `UNKNOWN` or `FALSE`
- C) The `NOT IN` clause automatically invokes a `TRUNCATE` trigger on the outer table
- D) PostgreSQL treats `NULL` as a wildcard matching every string value

<details><summary>Answer</summary>

**B.** `NOT IN` expands to `status <> s1 AND status <> s2 AND status <> NULL`. Because any comparison against `NULL` yields `UNKNOWN`, and `TRUE AND UNKNOWN` yields `UNKNOWN`, the `WHERE` clause is never `TRUE`: it is `UNKNOWN`, or `FALSE` for a listed status. The engine only returns rows where the condition evaluates strictly to `TRUE`. The safe alternative is `WHERE NOT EXISTS (...)`.

- Why not A: The optimizer evaluates the query; it does not abort.
- Why not C: Queries do not invoke DDL truncate triggers.
- Why not D: `NULL` represents missing or unknown data, not a regex wildcard.
- Ref: [modules/03-sql-querying-filtering-and-joins.md](../modules/03-sql-querying-filtering-and-joins.md#2-three-valued-logic-3vl--the-null-pitfall), https://www.postgresql.org/docs/19/functions-subquery.html

</details>

### Q-EDB-012 · Joins · difficulty 2 · single

Which join algorithm is selected by the cost-based optimizer when joining a small, filtered outer relation against a large inner relation with a B-tree index on the join key?

- A) Hash Join
- B) Merge Join
- C) Nested Loop Join with Index Scan
- D) Bitmap Full Scan Join

<details><summary>Answer</summary>

**C.** When the outer relation is small (or filtered to few rows) and the inner relation possesses an index on the join condition, a Nested Loop Join seeks the index for each outer row in $O(N \log M)$ time, avoiding the startup cost and memory overhead of building an in-memory hash table or sorting relations.

- Why not A: Hash joins require scanning the inner relation to build a hash table in `work_mem`, which is wasteful for small outer sets.
- Why not B: Merge join requires both inputs to be sorted.
- Why not D: Bitmap scans are access methods, not relational join algorithms.
- Ref: [modules/03-sql-querying-filtering-and-joins.md](../modules/03-sql-querying-filtering-and-joins.md#3-physical-join-algorithms), https://www.postgresql.org/docs/19/

</details>

### Q-EDB-013 · Pagination · difficulty 2 · scenario

An engineer implements web API pagination using `SELECT * FROM events ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 5000000;`. Why is this an anti-pattern, and what is the optimal solution?

- A) `OFFSET` causes index page splits; the fix is using `LIMIT` without ordering
- B) The database must read and discard 5,000,000 rows; the fix is Keyset Pagination (`WHERE (created_at, id) < ($last_ts, $last_id)`)
- C) `OFFSET` locks the entire table in `EXCLUSIVE` mode; the fix is running `ANALYZE`
- D) PostgreSQL restricts `OFFSET` values to a maximum integer threshold of 32,767

<details><summary>Answer</summary>

**B.** `OFFSET 5000000` requires the database engine to perform $O(N)$ work: reading and evaluating 5,000,020 rows through the index or heap, discarding 5,000,000, and returning 20. Keyset pagination (seek method) filters directly against indexed values, seeking to the target leaf node in $O(\log N)$ time and reading only 20 rows.

- Why not A: `OFFSET` does not cause index splits; reads do not split pages.
- Why not C: `OFFSET` does not take exclusive table locks.
- Why not D: `OFFSET` accepts 64-bit integers (`int8`).
- Ref: [modules/03-sql-querying-filtering-and-joins.md](../modules/03-sql-querying-filtering-and-joins.md#5-keyset-pagination-vs-offset-pagination), https://use-the-index-luke.com/sql/partial-results/fetch-next-page

</details>

### Q-EDB-014 · Mutations · difficulty 3 · single

In PostgreSQL 18, what capability does the `RETURNING OLD / NEW` clause provide during an `UPDATE` statement?

- A) It rolls back the transaction if the `OLD` and `NEW` values match
- B) It allows simultaneous inspection of both pre-mutation (`OLD`) and post-mutation (`NEW`) column values in the returned result set
- C) It replicates old and new tuples directly into an external Kafka broker
- D) It creates an automatic historical audit table in the `archive` schema

<details><summary>Answer</summary>

**B.** PostgreSQL 18 introduces `RETURNING old.col, new.col` for `INSERT`, `UPDATE`, `DELETE` and `MERGE`, allowing client applications to capture exact before-and-after values in a single atomic SQL command without writing triggers or executing pre-update `SELECT` queries.

- Why not A: Matching values do not trigger rollback; standard updates complete normally.
- Why not C: Kafka replication requires logical decoding or CDC plugins like Debezium.
- Why not D: It does not create tables; it emits rows to the client result stream.
- Ref: [modules/03-sql-querying-filtering-and-joins.md](../modules/03-sql-querying-filtering-and-joins.md#7-postgresql-18-returning-oldnew-mechanics), https://www.postgresql.org/docs/18/release-18.html

</details>

### Q-EDB-015 · Querying · difficulty 2 · single

When using a `LATERAL` join in PostgreSQL, what syntactic capability is unlocked compared to a standard `JOIN`?

- A) The joined subquery can reference attributes from tables appearing before it in the `FROM` list
- B) The joined table is stored exclusively in GPU video memory
- C) It guarantees that all joins are executed using parallel SIMD instructions
- D) It automatically converts inner joins into full outer anti-joins

<details><summary>Answer</summary>

**A.** `LATERAL` joins act like correlated subqueries in the `FROM` clause: the right-hand relation or function subquery can reference columns emitted by preceding relations in the `FROM` list, evaluated dynamically for each row.

- Why not B & C: PostgreSQL executes on standard CPU architecture; GPU memory is not used.
- Why not D: `LATERAL` does not convert joins to outer anti-joins.
- Ref: [modules/03-sql-querying-filtering-and-joins.md](../modules/03-sql-querying-filtering-and-joins.md#4-lateral-joins--correlated-subqueries), https://www.postgresql.org/docs/19/queries-table-expressions.html#QUERIES-LATERAL

</details>

---

## Domain 4: Advanced SQL, CTEs, Window Functions & Analytics

### Q-EDB-016 · Advanced SQL · difficulty 2 · single

How does PostgreSQL 12+ optimize Common Table Expressions (CTEs) declared using `WITH ... AS (...)`, and how can a developer override this behavior?

- A) CTEs are always materialized to disk; override with `AS VIRTUAL`
- B) Non-recursive, side-effect-free CTEs that are referenced once are inlined into the outer query; override with `AS MATERIALIZED`
- C) CTEs are compiled into temporary tables with indexes; override with `AS TEMP`
- D) CTEs are cached across separate database connections; override with `AS LOCAL`

<details><summary>Answer</summary>

**B.** In PostgreSQL 12+, the optimizer automatically inlines such CTEs into the parent query, allowing joint join reordering and predicate pushdown. Specifying `AS MATERIALIZED` acts as an optimization fence, forcing PostgreSQL to evaluate the CTE independently once and materialize its result.

- Why not A: Pre-PG12 materialized by default; modern PostgreSQL inlines by default.
- Why not C: CTEs are not created as temporary tables in `temp_buffers`.
- Why not D: CTEs cannot cross session boundaries.
- Ref: [modules/04-advanced-sql-ctes-and-window-functions.md](../modules/04-advanced-sql-ctes-and-window-functions.md#2-common-table-expressions-inlining-vs-as-materialized), https://www.postgresql.org/docs/19/queries-with.html

</details>

### Q-EDB-017 · Advanced SQL · difficulty 3 · single

What is the purpose of the `CYCLE` clause when executing recursive CTEs in PostgreSQL?

- A) It schedules the recursive query to execute periodically using `cron`
- B) It prevents infinite recursion in cyclic graphs by tracking visited identifiers and setting a boolean termination flag
- C) It converts recursive graph traversals into breadth-first search on GPU tensors
- D) It limits recursion depth strictly to 10 iterations

<details><summary>Answer</summary>

**B.** The declarative `CYCLE col SET is_cycle USING path` clause tracks visited node keys in an internal array. If a newly computed row contains an identifier already present in `path`, the query engine sets `is_cycle = true` and halts recursion on that branch, preventing infinite loops.

- Why not A: In-database scheduling is managed by extensions like `pg_cron`.
- Why not C: Recursive execution uses CPU heap memory.
- Why not D: Depth is not statically limited to 10; it terminates dynamically upon cycle detection.
- Ref: [modules/04-advanced-sql-ctes-and-window-functions.md](../modules/04-advanced-sql-ctes-and-window-functions.md#4-recursive-ctes--cycle-detection), https://www.postgresql.org/docs/19/queries-with.html#QUERIES-WITH-CYCLE

</details>

### Q-EDB-018 · Window Functions · difficulty 2 · scenario

Consider the following window query: `SELECT id, amount, SUM(amount) OVER (ORDER BY created_at) AS total FROM transactions;` Multiple transactions share the exact same `created_at` timestamp. What subtle result occurs?

- A) PostgreSQL raises an error: `duplicate sort key in window frame`
- B) The default frame `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` treats identical timestamps as peers, yielding the identical cumulative sum across all peer rows
- C) The window function skips duplicate timestamp rows completely
- D) The transaction aborts with a serialization failure

<details><summary>Answer</summary>

**B.** When `ORDER BY` is present in an `OVER ()` clause without explicit frame bounds, SQL defaults to `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`. Under `RANGE`, rows with identical sort key values are treated as peers; the frame encompasses the entire peer group, producing an identical cumulative total across all matching rows rather than a step-by-step running balance. Specifying `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` enforces row-by-row accumulation.

- Why not A: Duplicate timestamps are valid in window ordering.
- Why not C: Window functions never skip partition rows.
- Why not D: Window evaluation does not trigger serialization aborts.
- Ref: [modules/04-advanced-sql-ctes-and-window-functions.md](../modules/04-advanced-sql-ctes-and-window-functions.md#5-window-frames-in-depth-rows-range--groups), https://www.postgresql.org/docs/19/tutorial-window.html

</details>

### Q-EDB-019 · Aggregation · difficulty 2 · single

What is the functional difference between `GROUP BY ROLLUP (year, quarter, month)` and `GROUP BY CUBE (year, quarter, month)`?

- A) `ROLLUP` produces hierarchical subtotals ($N+1$ combinations), while `CUBE` generates all possible combinatorial groupings ($2^N$ combinations)
- B) `ROLLUP` generates all permutations, while `CUBE` only calculates the grand total
- C) `ROLLUP` requires an OLAP columnar index; `CUBE` operates on row storage
- D) `ROLLUP` is evaluated in parallel; `CUBE` is evaluated sequentially

<details><summary>Answer</summary>

**A.** For 3 attributes, `ROLLUP` generates 4 hierarchical groupings: `(year, quarter, month)`, `(year, quarter)`, `(year)`, and `()`. `CUBE` generates all $2^3 = 8$ mathematical subsets: `(y, q, m)`, `(y, q)`, `(y, m)`, `(q, m)`, `(y)`, `(q)`, `(m)`, and `()`.

- Why not B: This reverses the definitions of ROLLUP and CUBE.
- Why not C: Both are standard SQL grouping constructs operating on row storage.
- Why not D: Parallel aggregation capabilities apply to both grouping styles.
- Ref: [modules/04-advanced-sql-ctes-and-window-functions.md](../modules/04-advanced-sql-ctes-and-window-functions.md#7-multi-dimensional-aggregation-grouping-sets-rollup--cube), https://www.postgresql.org/docs/19/queries-table-expressions.html#QUERIES-GROUPING-SETS

</details>

### Q-EDB-020 · Advanced SQL · difficulty 1 · single

What is the syntax for filtering rows inside an aggregate function without using a `CASE WHEN` expression?

- A) `COUNT(*) WHERE (status = 'active')`
- B) `COUNT(*) FILTER (WHERE status = 'active')`
- C) `COUNT(*) HAVING (status = 'active')`
- D) `COUNT(*) QUALIFY (status = 'active')`

<details><summary>Answer</summary>

**B.** The SQL standard `FILTER (WHERE predicate)` clause applies directly to aggregate function calls, evaluating the condition and passing only matching tuples to the accumulator.

- Why not A: `WHERE` belongs to the query table expression, not aggregate calls.
- Why not C: `HAVING` filters result groups after aggregation.
- Why not D: `QUALIFY` filters window function results in some analytical databases (Snowflake/BigQuery), not aggregate calls in PostgreSQL.
- Ref: [modules/04-advanced-sql-ctes-and-window-functions.md](../modules/04-advanced-sql-ctes-and-window-functions.md#7-multi-dimensional-aggregation-grouping-sets-rollup--cube), https://www.postgresql.org/docs/19/sql-expressions.html#SYNTAX-AGGREGATES

</details>

---

## Domain 5: Semi-Structured Data, JSONB & Full-Text Search

### Q-EDB-021 · JSONB · difficulty 2 · single

What operator class should be chosen when creating a GIN index on a JSONB column if the application queries exclusively using the containment operator (`@>`) and wants the smallest possible index footprint?

- A) `jsonb_ops`
- B) `jsonb_path_ops`
- C) `btree_jsonb_ops`
- D) `hash_jsonb_ops`

<details><summary>Answer</summary>

**B.** `jsonb_path_ops` hashes entire path-value pairs into 32-bit values, supporting `@>`, `@?` and `@@`. The index is usually much smaller and more specific than one with the default `jsonb_ops`, which has a separate entry for every key and every value.

- Why not A: `jsonb_ops` supports key-existence operators (`?`, `?|`, `?&`), but produces significantly larger indexes.
- Why not C: B-tree indexes cannot index internal sub-document paths for containment queries.
- Why not D: Hash indexes do not index internal JSONB elements.
- Ref: [modules/05-json-jsonb-and-full-text-search.md](../modules/05-json-jsonb-and-full-text-search.md#4-gin-indexing-for-jsonb-jsonb_ops-vs-jsonb_path_ops), https://www.postgresql.org/docs/19/datatype-json.html#JSON-INDEXING

</details>

### Q-EDB-022 · SQL/JSON · difficulty 2 · single

What standard SQL/JSON function transforms a nested JSON document array into a structured relational virtual table with typed SQL columns?

- A) `jsonb_each_text()`
- B) `jsonb_to_recordset()`
- C) `JSON_TABLE()`
- D) `json_populate_record()`

<details><summary>Answer</summary>

**C.** `JSON_TABLE` is the SQL:2016 standard function in modern PostgreSQL that evaluates a JSONPath expression across a JSON document and maps extracted values into relational columns with explicit SQL data types.

- Why not A & B: These are PostgreSQL functions, not the standard one, and take no JSONPath.
- Why not D: `json_populate_record` is also a PostgreSQL function and turns one object into one row.
- Ref: [modules/05-json-jsonb-and-full-text-search.md](../modules/05-json-jsonb-and-full-text-search.md#3-sqljson-standard-functions--jsonpath), https://www.postgresql.org/docs/19/functions-json.html#FUNCTIONS-SQLJSON-TABLE

</details>

### Q-EDB-023 · Search · difficulty 2 · multi

Which components are extracted and stored inside a PostgreSQL `tsvector` data type? (Select TWO)

- A) Normalized distinct lexemes stripped of suffixes and punctuation
- B) The full, uncompressed raw HTML document text
- C) Arrays of integer word position pointers for each lexeme
- D) The original uppercase and lowercase capitalization formatting
- E) Stop words like "the", "and", "is"

<details><summary>Answer</summary>

**A, C.**

- **A**: `tsvector` normalizes words into distinct lexemes using dictionary stemmers (e.g., "jumping" $\rightarrow$ "jump").
- **C**: Integer position pointers record where each lexeme occurred in the document, enabling proximity phrase searching (`<->`).
- Why not B: Raw document text is not stored in `tsvector`.
- Why not D: Words are normalized to lowercase lexemes.
- Why not E: Dictionaries discard stop words during vector generation.
- Ref: [modules/05-json-jsonb-and-full-text-search.md](../modules/05-json-jsonb-and-full-text-search.md#5-full-text-search-tsvector-tsquery--relevance-ranking), https://www.postgresql.org/docs/19/datatype-textsearch.html

</details>

### Q-EDB-024 · Search · difficulty 3 · scenario

A web application executes `SELECT * FROM items WHERE sku ILIKE '%ABC%';`. A standard B-tree index on `sku` is ignored, resulting in a full table scan. How can this query be indexed in PostgreSQL?

- A) Create a BRIN index on `sku`
- B) Enable `pg_trgm` and create a GIN index using `sku gin_trgm_ops`
- C) Set `enable_seqscan = off` to force the B-tree index
- D) Convert the column to naive `json`

<details><summary>Answer</summary>

**B.** A standard B-tree cannot optimize queries with leading wildcards (`%ABC%`) because the prefix is unknown. The `pg_trgm` extension breaks strings into 3-character trigrams. A GIN index using `gin_trgm_ops` indexes individual trigrams, allowing PostgreSQL to satisfy arbitrary substring queries using an index scan.

- Why not A: BRIN indexes ranges of physical blocks; it cannot accelerate substring searches.
- Why not C: Forcing a B-tree on a leading wildcard forces an inefficient index scan that reads every leaf page.
- Why not D: Converting to `json` does not solve string search indexing.
- Ref: [modules/05-json-jsonb-and-full-text-search.md](../modules/05-json-jsonb-and-full-text-search.md#6-fuzzy-substring-matching-with-pg_trgm), https://www.postgresql.org/docs/19/pgtrgm.html

</details>

### Q-EDB-025 · Architecture · difficulty 2 · single

When is an engineering team advised to graduate from PostgreSQL Full-Text Search (`tsvector`) to a dedicated search cluster like Elasticsearch?

- A) As soon as the table exceeds 1,000 rows
- B) When search requires ACID transactions and immediate consistency with relational data
- C) When search index size exceeds RAM, requiring distributed multi-shard inverted indexes and complex BM25 scoring at scale
- D) When searching across integer primary keys

<details><summary>Answer</summary>

**C.** Graduate to Elasticsearch/OpenSearch when search volume or document corpus exceeds PostgreSQL's RAM cache, when distributed sharding across nodes is required, or when advanced natural language processing (complex morphology, phonetic matching) is necessary. Keep search in PostgreSQL when ACID transactional consistency and zero dual-write lag are required.

- Why not A: PostgreSQL FTS comfortably manages millions of documents on standard hardware.
- Why not B: Elasticsearch does not provide relational ACID transactions.
- Why not D: Integer primary keys are indexed with B-trees in PostgreSQL.
- Ref: [modules/05-json-jsonb-and-full-text-search.md](../modules/05-json-jsonb-and-full-text-search.md#7-architectural-seam-postgresql-fts-vs-elasticsearch), https://www.postgresql.org/docs/19/textsearch.html

</details>

---

## Domain 6: Indexing Strategies, Access Methods & Storage

### Q-EDB-026 · Indexing · difficulty 3 · single

How does PostgreSQL's Lehman-Yao B-link tree implementation maintain high concurrency during page splits?

- A) It acquires an exclusive lock on the entire table during splits
- B) Every node contains a "high key" and a "right-link" pointer to its sibling, allowing readers to traverse concurrent splits without locking parent nodes
- C) It converts overflowing nodes into unlogged hash tables
- D) It defers page splits to a background worker process executing once per hour

<details><summary>Answer</summary>

**B.** In the Lehman-Yao B-link tree algorithm, each page stores a high key (the upper bound of its keys) and a right-link pointer to its right sibling. When a page splits, a reader looking for a key higher than the high key simply follows the right-link to the new sibling page without needing to acquire locks on parent nodes.

- Why not A: Locking the whole table would destroy concurrency.
- Why not C: Nodes remain B-tree pages; they are not converted to hash tables.
- Why not D: Page splits must occur synchronously during insertion.
- Ref: [modules/06-indexing-in-depth.md](../modules/06-indexing-in-depth.md#2-b-tree-internals-the-lehman-yao-concurrency-architecture), Lehman & Yao (1981), https://www.postgresql.org/docs/19/btree.html

</details>

### Q-EDB-027 · Indexing · difficulty 2 · scenario

A table has a composite B-tree index on `(status, created_at)`, where `status` has only three distinct values ('pending', 'running', 'done'). In PostgreSQL 18, what execution optimization allows the query `SELECT * FROM tasks WHERE created_at > NOW();` to utilize this index despite omitting `status`?

- A) B-Tree Skip Scan
- B) Bitmap Index Join
- C) Parallel Sequential Heap Fetch
- D) Automatic GiST Conversion

<details><summary>Answer</summary>

**A.** PostgreSQL 18 introduces B-Tree Skip Scans. When a composite index has a low-cardinality leading column that is omitted in the query predicate, the engine hops across each distinct value of the prefix, executing binary search probes on the trailing column (`created_at`) within each prefix.

- Why not B: Bitmap joins do not perform skip scanning.
- Why not C: Sequential heap fetch is an unindexed table scan.
- Why not D: B-tree indexes are not converted into GiST indexes.
- Ref: [modules/06-indexing-in-depth.md](../modules/06-indexing-in-depth.md#3-postgresql-18-b-tree-skip-scans), https://www.postgresql.org/docs/18/release-18.html

</details>

### Q-EDB-028 · Indexing · difficulty 2 · single

Under what conditions can a query execute an **Index-Only Scan** without performing any heap page fetches?

- A) Only when the table is smaller than 10MB
- B) When all requested columns exist in the index AND the corresponding 8KB heap pages are marked as "all-visible" in the Visibility Map (`_vm`)
- C) Whenever a B-tree index has a `UNIQUE` constraint
- D) Only when running inside a `SERIALIZABLE` transaction

<details><summary>Answer</summary>

**B.** An Index-Only Scan satisfies all column data from the index. However, because indexes do not store MVCC transaction visibility metadata (`xmin`/`xmax`), the engine checks the Visibility Map (`_vm`). If the heap page has its all-visible bit set (guaranteeing all tuples are committed and visible to all transactions), the heap fetch is skipped. If not, the engine must fetch the heap page to verify visibility.

- Why not A: Index-Only Scans operate on tables of any size.
- Why not C: Uniqueness does not guarantee that tuples are visible to the active snapshot.
- Why not D: Index-Only Scans operate in all isolation levels.
- Ref: [modules/06-indexing-in-depth.md](../modules/06-indexing-in-depth.md#5-strategic-index-features-partial-expression--covering-include), https://www.postgresql.org/docs/19/indexes-index-only-scans.html

</details>

### Q-EDB-029 · Indexing · difficulty 3 · scenario

A `CREATE INDEX CONCURRENTLY` command on a production table is cancelled by a client statement timeout. What state is the index left in, and what operational impact does it have?

- A) The index is automatically rolled back and deleted from the database catalog
- B) The index remains in the catalog marked `INVALID` (`indisvalid = false`); it is never used for queries, but once it is ready for inserts, writes keep maintaining it, consuming disk I/O and space
- C) The table is converted to read-only mode until a superuser runs `REPAIR INDEX`
- D) The table becomes corrupted and must be restored from base backup

<details><summary>Answer</summary>

**B.** When `CREATE INDEX CONCURRENTLY` fails or is cancelled, PostgreSQL does not automatically drop the partially built index. It remains in `pg_index` marked with `indisvalid = false`. The planner ignores it for queries, but once `indisready` is true, every `INSERT` and non-HOT `UPDATE` must maintain it, causing write amplification until an administrator manually drops it (`DROP INDEX CONCURRENTLY`).

- Why not A: `CREATE INDEX CONCURRENTLY` operates outside a standard transaction block and does not automatically clean up failed attempts.
- Why not C & D: The table is not locked read-only or corrupted.
- Ref: [modules/06-indexing-in-depth.md](../modules/06-indexing-in-depth.md#6-operational-index-management-concurrency-failures--amcheck), https://www.postgresql.org/docs/19/sql-createindex.html#SQL-CREATEINDEX-CONCURRENTLY

</details>

### Q-EDB-030 · Indexing · difficulty 2 · single

What built-in extension allows database administrators to verify the physical and logical structural integrity of B-tree indexes?

- A) `pg_stat_statements`
- B) `amcheck`
- C) `pageinspect`
- D) `pg_buffercache`

<details><summary>Answer</summary>

**B.** `amcheck` provides functions like `bt_index_check()` and `bt_index_parent_check()` to detect structural index corruption, invariant violations, and broken Lehman-Yao link pointers. `bt_index_check()` blocks no writes; `bt_index_parent_check()` checks more but takes a `SHARE` lock, which does.

- Why not A: `pg_stat_statements` profiles query execution metrics.
- Why not C: `pageinspect` dumps raw byte contents of storage pages.
- Why not D: `pg_buffercache` inspects memory pages in `shared_buffers`.
- Ref: [modules/06-indexing-in-depth.md](../modules/06-indexing-in-depth.md#6-operational-index-management-concurrency-failures--amcheck), https://www.postgresql.org/docs/19/amcheck.html

</details>

---

## Domain 7: Query Planning, Cost Model & Tuning

### Q-EDB-031 · Cost Model · difficulty 2 · single

Why should administrators on modern NVMe SSD storage adjust `random_page_cost` from its default value of 4.0 down to approximately 1.1?

- A) Because setting it to 1.1 enables hardware compression on NVMe controllers
- B) Because 4.0 is a compromise for mechanical disks with a warm cache; on NVMe SSDs, a random read costs little more than a sequential one, and 4.0 biases the planner against index scans
- C) Because NVMe drives cannot execute sequential reads
- D) Because `random_page_cost` controls the memory size allocated to hash tables

<details><summary>Answer</summary>

**B.** `random_page_cost` measures the estimated cost of reading an arbitrary 8KB disk page relative to a sequential page read (`seq_page_cost = 1.0`). On a mechanical disk a random read costs much more than 4 sequential ones; the default is lower because most random reads are assumed to be in cache. An SSD has no seek, so 4.0 overestimates index scans and the planner may choose a sequential scan where the index is faster.

- Why not A: It does not affect hardware controller compression.
- Why not C: NVMe drives execute sequential reads exceptionally fast.
- Why not D: Hash memory is governed by `work_mem`.
- Ref: [modules/07-query-planning-cost-model-and-tuning.md](../modules/07-query-planning-cost-model-and-tuning.md#2-mathematical-foundations-the-postgresql-cost-model), https://www.postgresql.org/docs/19/runtime-config-query.html#GUC-RANDOM-PAGE-COST

</details>

### Q-EDB-032 · Extended Statistics · difficulty 3 · scenario

A table contains 10,000,000 car records with columns `make` and `model`. A query filters `WHERE make = 'Porsche' AND model = '911'`. The planner estimates 250 rows, but the actual result is 50,000 rows. The planner selects an inappropriate Nested Loop join, causing the query to run for 30 seconds. What is the root cause and the fix?

- A) Table bloat; the fix is running `VACUUM FULL`
- B) Attribute value independence assumption underestimating correlated column selectivity; the fix is `CREATE STATISTICS stats_cars (dependencies, mcv) ON make, model FROM cars; ANALYZE cars;`
- C) Missing primary key constraint; the fix is adding an identity column
- D) `shared_buffers` exhaustion; the fix is restarting the database

<details><summary>Answer</summary>

**B.** By default, the optimizer assumes columns are statistically independent: $P(A \land B) = P(A) \times P(B)$. For correlated attributes (almost all 911s have make Porsche), multiplying single-column probabilities severely underestimates matching rows (estimating 250 instead of 50,000). The planner chooses a nested loop join that loops 50,000 times. `CREATE STATISTICS` captures joint multivariate dependencies and MCVs, correcting the estimate.

- Why not A: Bloat affects I/O volume, but does not cause planner probability multiplication errors.
- Why not C: Primary keys do not supply multivariate column distribution data.
- Why not D: Memory sizing does not alter optimizer selectivity formulas.
- Ref: [modules/07-query-planning-cost-model-and-tuning.md](../modules/07-query-planning-cost-model-and-tuning.md#4-the-correlated-column-trap--extended-statistics), https://www.postgresql.org/docs/19/planner-stats.html#PLANNER-STATS-EXTENDED

</details>

### Q-EDB-033 · Prepared Statements · difficulty 2 · single

When does PostgreSQL switch a prepared statement from executing custom plans to a frozen generic plan?

- A) Immediately on the second execution
- B) From the sixth execution on, if the generic plan's estimated cost is not much higher than the average cost of the custom plans
- C) Only when an explicit `REINDEX` command is executed
- D) Never; prepared statements always regenerate custom plans

<details><summary>Answer</summary>

**B.** For the first five executions of a prepared statement, PostgreSQL generates custom plans specific to parameter values. From execution 6 on, it compares the cost of a generic plan (parameter-agnostic) with their average, which includes the effort of planning. If the generic plan is not much more expensive, it is used. If parameter values are heavily skewed, this can trigger a sudden latency cliff. Setting `plan_cache_mode = 'force_custom_plan'` forces custom planning.

- Why not A: The threshold is 5 custom plan executions, not 1.
- Why not C: Reindexing does not affect prepared statement cache logic.
- Why not D: PostgreSQL explicitly caches generic plans to avoid repetitive planning overhead.
- Ref: [modules/07-query-planning-cost-model-and-tuning.md](../modules/07-query-planning-cost-model-and-tuning.md#6-prepared-statements-generic-vs-custom-plan-flips), https://www.postgresql.org/docs/19/sql-prepare.html

</details>

### Q-EDB-034 · JIT · difficulty 2 · single

Why was the default setting of Just-In-Time (JIT) compilation changed to `off` in PostgreSQL 19?

- A) LLVM support was removed from the PostgreSQL source tree
- B) The cost estimates that decided when to compile were unreliable, so short transactional queries could spend more time on compilation than on execution
- C) JIT compilation causes unrecoverable memory leaks in `shared_buffers`
- D) JIT compilation prevents the use of B-tree indexes

<details><summary>Answer</summary>

**B.** JIT helps long analytical queries, but compilation takes time before the first row. The cost thresholds should have kept it away from short queries, and the release notes call this costing unreliable. PostgreSQL 19 therefore sets `jit = off`; analytical systems turn it on themselves.

- Why not A: LLVM JIT remains fully supported and can be enabled when needed.
- Why not C: JIT does not corrupt or leak `shared_buffers`.
- Why not D: JIT optimizes expression evaluation and tuple deforming; it does not block index access.
- Ref: [modules/07-query-planning-cost-model-and-tuning.md](../modules/07-query-planning-cost-model-and-tuning.md#7-just-in-time-jit-compilation-benefits--oltp-hazard), https://www.postgresql.org/docs/19/release-19.html

</details>

### Q-EDB-035 · EXPLAIN · difficulty 2 · multi

In `EXPLAIN (ANALYZE, BUFFERS)` output, what do the metrics `shared hit` and `shared read` indicate? (Select TWO)

- A) `shared hit` indicates the count of 8KB pages retrieved directly from PostgreSQL `shared_buffers` memory
- B) `shared hit` indicates the number of cache hits in the client web browser
- C) `shared read` indicates 8KB pages that were not present in `shared_buffers` and had to be fetched from operating system cache or disk
- D) `shared read` indicates pages read exclusively from standby streaming replicas
- E) `shared hit` indicates rows that matched an index condition

<details><summary>Answer</summary>

**A, C.**

- **A**: `shared hit` records pages found in PostgreSQL's shared memory buffer pool (no system call needed).
- **C**: `shared read` records buffer cache misses that had to be read from the OS kernel page cache or physical disk.
- Why not B: PostgreSQL server telemetry has no visibility into web browser caches.
- Why not D: It measures local buffer access, not streaming replica network reads.
- Why not E: `shared hit` counts 8KB pages, not logical rows.
- Ref: [modules/07-query-planning-cost-model-and-tuning.md](../modules/07-query-planning-cost-model-and-tuning.md#5-reading-explain-analyze-buffers-execution-plans), https://www.postgresql.org/docs/19/using-explain.html

</details>

---

## Domain 8: Concurrency Control, MVCC Internals & Locking

### Q-EDB-036 · Locking · difficulty 3 · scenario

A long-running analytical query runs `SELECT * FROM orders` for 20 seconds. 5 seconds into the query, a developer runs `ALTER TABLE orders ADD COLUMN notes TEXT;`. Immediately, hundreds of incoming customer checkout `SELECT * FROM orders WHERE id = ?` queries stall, and the application crashes with connection pool exhaustion. What occurred?

- A) The `ALTER TABLE` aborted the analytical query due to deadlock detection
- B) `ALTER TABLE` requests an `ACCESS EXCLUSIVE` lock and queues behind the analytical reader; because the lock queue is FIFO, all subsequent `ACCESS SHARE` readers queue behind `ALTER TABLE`, blocking all traffic
- C) PostgreSQL ran out of Transaction IDs and entered emergency read-only shutdown
- D) The analytical query locked the operating system network interface

<details><summary>Answer</summary>

**B.** This is the classic "Lock Queue Pileup". The analytical query holds `ACCESS SHARE`. `ALTER TABLE` requires `ACCESS EXCLUSIVE`. Because `ACCESS EXCLUSIVE` conflicts with `ACCESS SHARE`, the DDL waits at the head of the lock queue. Any subsequent query requesting `ACCESS SHARE` conflicts with the pending `ACCESS EXCLUSIVE` lock and must wait behind it in the queue. The defense is `SET LOCAL lock_timeout = '2s';` in the transaction that runs the DDL.

- Why not A: `ALTER TABLE` does not abort active readers; it waits in the queue.
- Why not C: Wraparound shutdown does not occur due to an ALTER TABLE.
- Why not D: Database processes do not lock physical network cards.
- Ref: [modules/08-concurrency-mvcc-and-isolation.md](../modules/08-concurrency-mvcc-and-isolation.md#5-the-lock-queue-hazard--production-ddl-pileups), https://www.postgresql.org/docs/19/explicit-locking.html

</details>

### Q-EDB-037 · MVCC · difficulty 2 · single

Why can a purely read-only `SELECT` query in PostgreSQL dirty pages in `shared_buffers` and cause physical disk writes?

- A) Because `SELECT` updates the `last_read_timestamp` column on every row
- B) Because the first reader that verifies transaction commit status in the Commit Log (`pg_xact`) writes "Hint Bits" directly into the tuple header on the 8KB page in memory
- C) Because PostgreSQL encrypts every page during reads
- D) Because `SELECT` executes a background `VACUUM` on every scanned page

<details><summary>Answer</summary>

**B.** When tuples are inserted or updated, their commit status is unconfirmed on the page itself. The first reader transaction that inspects a tuple queries the Commit Log (`pg_xact`) and writes Hint Bits (e.g., `HEAP_XMIN_COMMITTED`) directly onto the tuple's `t_infomask` inside the 8KB page in `shared_buffers`. Subsequent readers bypass `pg_xact`. Writing these hint bits modifies page bytes, which can mark the page dirty and cause a write.

- Why not A: PostgreSQL does not maintain automatic row-level read timestamps.
- Why not C: Reading does not encrypt pages.
- Why not D: `SELECT` does not invoke vacuuming.
- Ref: [modules/08-concurrency-mvcc-and-isolation.md](../modules/08-concurrency-mvcc-and-isolation.md#2-low-level-tuple-anatomy--hint-bit-dynamics), https://www.interdb.jp/pg/

</details>

### Q-EDB-038 · Work Queues · difficulty 2 · single

How does `SELECT ... FOR UPDATE SKIP LOCKED` help several background workers to share one queue?

- A) It deletes the rows immediately upon read
- B) It allows concurrent workers to immediately skip rows currently locked by other sessions without waiting or blocking
- C) It moves locked rows into an in-memory Redis cluster
- D) It grants workers superuser privileges during query execution

<details><summary>Answer</summary>

**B.** In standard `FOR UPDATE`, concurrent workers attempting to lock candidate rows block and wait until the locking transaction finishes. With `SKIP LOCKED`, workers check row lock state; if a row is locked by another session, the engine ignores it and streams the next available unlocked row, eliminating lock waits and contention.

- Why not A: Rows are locked, not deleted; deletion occurs only upon explicit `DELETE`.
- Why not C: PostgreSQL operates independently of Redis.
- Why not D: It does not alter user privileges.
- Ref: [modules/08-concurrency-mvcc-and-isolation.md](../modules/08-concurrency-mvcc-and-isolation.md#6-row-level-locking--non-blocking-work-queues), https://www.postgresql.org/docs/19/sql-select.html#SQL-FOR-UPDATE-SHARE

</details>

### Q-EDB-039 · Isolation · difficulty 3 · single

What anomaly is prevented by `SERIALIZABLE` isolation in PostgreSQL that is permitted under `REPEATABLE READ`?

- A) Dirty Reads
- B) Non-Repeatable Reads
- C) Write Skew
- D) Lost Updates

<details><summary>Answer</summary>

**C.** Write Skew occurs when two concurrent transactions read overlapping state, make independent updates based on that state, and violate a global business invariant that neither transaction violated individually (e.g., medical on-call rotation where at least one doctor must remain on call). Repeatable Read allows Write Skew; Serializable Snapshot Isolation (SSI) tracks read-write anti-dependencies and aborts one transaction with error `40001`.

- Why not A & B: Both Dirty Reads and Non-Repeatable Reads are already prevented by Repeatable Read.
- Why not D: Lost Updates are prevented under Repeatable Read via first-updater-wins row locking.
- Ref: [modules/08-concurrency-mvcc-and-isolation.md](../modules/08-concurrency-mvcc-and-isolation.md#3-snapshot-isolation--ansi-isolation-levels), Berenson et al. (1995), https://www.postgresql.org/docs/19/transaction-iso.html

</details>

### Q-EDB-040 · Locks · difficulty 2 · multi

Which of the following table lock modes conflict with `ROW EXCLUSIVE` (the lock acquired by `INSERT`, `UPDATE`, and `DELETE`)? (Select THREE)

- A) `ACCESS SHARE`
- B) `SHARE`
- C) `SHARE ROW EXCLUSIVE`
- D) `ACCESS EXCLUSIVE`
- E) `ROW SHARE`

<details><summary>Answer</summary>

**B, C, D.**

- `ROW EXCLUSIVE` conflicts with `SHARE`, `SHARE ROW EXCLUSIVE`, `EXCLUSIVE`, and `ACCESS EXCLUSIVE`.
- Why not A: `ROW EXCLUSIVE` does NOT conflict with `ACCESS SHARE` (`SELECT`). Readers never block writers.
- Why not E: `ROW EXCLUSIVE` does NOT conflict with `ROW SHARE` (`SELECT FOR UPDATE`).
- Ref: [modules/08-concurrency-mvcc-and-isolation.md](../modules/08-concurrency-mvcc-and-isolation.md#4-the-8-level-table-lock-conflict-matrix), https://www.postgresql.org/docs/19/explicit-locking.html

</details>

---

## Domain 9: Vacuum Internals, Freezing & Bloat Mitigation

### Q-EDB-041 · Vacuum · difficulty 2 · single

What are the two mandatory prerequisites for an `UPDATE` to utilize the Heap-Only Tuple (HOT) optimization?

- A) The table must be partitioned, and the update must run inside a transaction
- B) The new tuple must physically fit on the exact same 8KB page as the old tuple, and no column referenced by an index may be modified (except by summarizing indexes such as BRIN)
- C) The table must have zero foreign keys, and `shared_buffers` must be at least 16GB
- D) The update must modify an indexed column using an `IMMUTABLE` function

<details><summary>Answer</summary>

**B.** HOT requires: (1) free space on the current 8KB page to place the new tuple version, and (2) no change to an indexed column, apart from columns that only BRIN indexes use (since PostgreSQL 16). This allows the engine to create an intra-page line pointer redirect chain without generating new index entries across secondary indexes.

- Why not A: HOT operates on standard heap tables; partitioning is not required.
- Why not C: Foreign keys and memory size do not dictate HOT eligibility.
- Why not D: Modifying a column of a B-tree index prevents HOT, whatever the function.
- Ref: [modules/09-vacuum-freezing-and-bloat.md](../modules/09-vacuum-freezing-and-bloat.md#3-heap-only-tuples-hot--fillfactor-optimization), https://www.postgresql.org/docs/19/storage-hot.html

</details>

### Q-EDB-042 · Wraparound · difficulty 3 · scenario

A cluster monitoring alert triggers: `database age is 2,050,000,000 transactions`. Autovacuum fails to freeze transaction IDs because a developer left a `REPEATABLE READ` transaction open 3 weeks ago. What emergency consequence will occur if the transaction count reaches the critical threshold (3 million transactions left before $2^{31}$)?

- A) Autovacuum will automatically kill the developer's session and resume normal operation
- B) The database cluster will halt assignment of new transaction IDs, refusing all write commands to prevent data loss, requiring manual freezing to recover
- C) Transaction IDs will wrap around to 0 silently without service interruption
- D) The database drops un-frozen tables to preserve the catalog

<details><summary>Answer</summary>

**B.** To prevent Transaction ID wraparound (where ancient committed data becomes invisible because it is more than $2^{31}$ transactions old), PostgreSQL warns when 100 million transactions remain (`xidWarnLimit`, 40 million before PostgreSQL 19). When 3 million remain (`xidStopLimit`), PostgreSQL halts the assignment of new transaction IDs, refusing all write transactions and commands that consume an XID. Existing connections remain active and read-only queries continue to function, but writes fail until old tuples are frozen. To recover, end the open session and run plain `VACUUM` in the affected database. Single-user mode is not needed, and the documentation advises against it.

- Why not A: PostgreSQL will not automatically terminate open client sessions unless `idle_in_transaction_session_timeout` is configured.
- Why not C: Wraparound without freezing causes catastrophic data invisibility.
- Why not D: PostgreSQL never drops user tables automatically.
- Ref: [modules/09-vacuum-freezing-and-bloat.md](../modules/09-vacuum-freezing-and-bloat.md#5-transaction-id-xid-wraparound--emergency-freezing), https://www.postgresql.org/docs/19/routine-vacuuming.html#VACUUM-FOR-WRAPAROUND

</details>

### Q-EDB-043 · Horizon Blockers · difficulty 2 · multi

Which of the following conditions can prevent autovacuum from removing dead tuple versions from ordinary tables? (Select THREE)

- A) An open, idle transaction holding `backend_xmin` (e.g. an uncommitted `psql` session)
- B) An inactive physical replication slot whose standby used `hot_standby_feedback` (`xmin` is set)
- C) An orphaned two-phase commit prepared transaction (`pg_prepared_xacts`)
- D) Running `EXPLAIN ANALYZE` on a read-only query
- E) A table having `fillfactor = 85`

<details><summary>Answer</summary>

**A, B, C.**

- **A**: While a session holds `backend_xmin`, autovacuum cannot remove tuples in its database that the snapshot may still see. An idle `READ COMMITTED` transaction that has only read holds no `backend_xmin` and does not block.
- **B**: The slot keeps the standby's last reported `xmin` after it disconnects, in every database. A logical slot would pin only `catalog_xmin`, which holds back system catalogs.
- **C**: Orphaned prepared transactions persist across restarts and pin the horizon of their database.
- Why not D: Executing EXPLAIN ANALYZE does not hold long-lived transactions open after completion.
- Why not E: `fillfactor = 85` reserves space for HOT; it does not block vacuum.
- Ref: [modules/09-vacuum-freezing-and-bloat.md](../modules/09-vacuum-freezing-and-bloat.md#6-the-three-critical-vacuum-horizon-blockers), https://www.postgresql.org/docs/19/routine-vacuuming.html

</details>

### Q-EDB-044 · Vacuum · difficulty 2 · single

Which formula, up to a maximum added in PostgreSQL 18, dictates when the autovacuum daemon launches a vacuum worker on table $R$?

- A) $\text{Dead Tuples} > 1,000,000$
- B) $\text{Dead Tuples} > \text{autovacuum-vacuum-threshold} + (\text{autovacuum-vacuum-scale-factor} \times \text{reltuples})$
- C) $\text{Heap Size} > \text{shared-buffers} / 2$
- D) $\text{Time Elapsed} > \text{checkpoint-timeout} \times 2$

<details><summary>Answer</summary>

**B.** Autovacuum wakes up when dead tuples exceed the static threshold (default 50) plus the dynamic scale factor (default 0.2, or 20%) multiplied by estimated table row count (`reltuples`). Since PostgreSQL 18 the sum is capped at `autovacuum_vacuum_max_threshold` (100 million).

- Why not A: Thresholds are dynamic, not static 1 million rows.
- Why not C & D: Buffer sizing and checkpoint timeouts do not govern autovacuum worker triggers.
- Ref: [modules/09-vacuum-freezing-and-bloat.md](../modules/09-vacuum-freezing-and-bloat.md#4-autovacuum-daemon-mechanics--mathematical-tuning), https://www.postgresql.org/docs/19/routine-vacuuming.html#AUTOVACUUM

</details>

### Q-EDB-045 · Upgrades · difficulty 3 · single

Which PostgreSQL 19 command rebuilds a bloated table while reads and writes continue for most of the run?

- A) `OPTIMIZE TABLE CONCURRENTLY`
- B) `REPACK (CONCURRENTLY) tbl`
- C) `ALTER TABLE REBUILD`
- D) `VACUUM FULL tbl`

<details><summary>Answer</summary>

**B.** `REPACK (CONCURRENTLY)` copies the table under a `SHARE UPDATE EXCLUSIVE` lock and takes `ACCESS EXCLUSIVE` only for the final swap. The table needs a primary key or an index-based replica identity.

- Why not A: `OPTIMIZE TABLE` is MySQL syntax.
- Why not C: This command does not exist.
- Why not D: `VACUUM FULL` holds `ACCESS EXCLUSIVE` during the whole copy. In a version 18 exam it is the only built-in answer, and it blocks the table.
- Ref: [modules/09-vacuum-freezing-and-bloat.md](../modules/09-vacuum-freezing-and-bloat.md#7-postgresql-18--19-maintenance-evolution), https://www.postgresql.org/docs/19/release-19.html

</details>

---

## Domain 10: Server Programming, RBAC & Security Architecture

### Q-EDB-046 · Security · difficulty 3 · scenario

A DBA creates a maintenance function: `CREATE FUNCTION fix_perms() RETURNS VOID SECURITY DEFINER LANGUAGE plpgsql AS ...`. The function does not specify a `search_path`. What severe vulnerability is introduced?

- A) Buffer overflow in the PL/pgSQL bytecode virtual machine
- B) Search-Path Hijacking: an unprivileged user can put a schema with a function of the same name first in `search_path` and call the function, which then executes the attacker's code with the owner's privileges
- C) The function will lock all tables in the database exclusively
- D) PostgreSQL will automatically drop all user accounts

<details><summary>Answer</summary>

**B.** `SECURITY DEFINER` functions execute with the privileges of the function's owner (often a superuser). If unqualified objects are referenced without an explicit `search_path`, PostgreSQL searches schemas in the caller's session `search_path`. The caller controls that setting, so an attacker can place an object of their own first in the path, and the function uses it with the owner's privileges. `PUBLIC` may execute new functions by default, so anyone can make the call. The defense is: `ALTER FUNCTION fix_perms() SET search_path = pg_catalog, pg_temp;`.

- Why not A: It is an authorization and name resolution vulnerability, not a C-level buffer overflow.
- Why not C & D: It does not lock tables or drop accounts automatically.
- Ref: [modules/10-server-programming-and-security.md](../modules/10-server-programming-and-security.md#6-neutralizing-security-definer-search-path-hijacking), https://www.postgresql.org/docs/19/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY

</details>

### Q-EDB-047 · Volatility · difficulty 2 · single

Why must a user-defined function used in an expression index (`CREATE INDEX ON tbl (my_func(col))`) strictly be declared `IMMUTABLE`?

- A) Because `VOLATILE` functions require more disk storage
- B) Because the optimizer assumes the function's output will never change for given inputs, pre-computing index values; non-immutable functions cause stale, corrupted index lookups
- C) Because `IMMUTABLE` functions are compiled into GPU machine code
- D) Because PostgreSQL restricts index creation to functions written in C

<details><summary>Answer</summary>

**B.** The `IMMUTABLE` contract guarantees that a function produces identical outputs for identical inputs forever, with zero database side-effects. The engine evaluates the function once at write time and stores the result in the B-tree index. If a function is marked `IMMUTABLE` but depends on configuration, time, or table data, index entries will diverge from reality, corrupting query results.

- Why not A: Volatility categories do not dictate disk byte widths.
- Why not C: Functions execute on CPU.
- Why not D: PL/pgSQL, SQL, and internal functions can all be declared `IMMUTABLE`.
- Ref: [modules/10-server-programming-and-security.md](../modules/10-server-programming-and-security.md#3-function-volatility-categories-the-integrity-contract), https://www.postgresql.org/docs/19/xfunc-volatility.html

</details>

### Q-EDB-048 · RLS · difficulty 2 · single

What occurs when an application superuser account executes queries on a table with Row-Level Security (RLS) enabled?

- A) Superusers are restricted strictly to rows where `tenant_id = 0`
- B) Superusers bypass Row-Level Security policies by default, observing all rows across all tenants
- C) The query fails with: `permission denied for relation`
- D) Superusers are automatically demoted to unprivileged roles

<details><summary>Answer</summary>

**B.** In PostgreSQL, superuser roles always bypass Row-Level Security, even with `FORCE ROW LEVEL SECURITY`. Even with strict tenant isolation policies in place, connecting an application as a superuser exposes all tenant data. Application connections must strictly connect as unprivileged database roles.

- Why not A, C, D: Superusers retain full, unrestricted access across all database relations.
- Ref: [modules/10-server-programming-and-security.md](../modules/10-server-programming-and-security.md#7-row-level-security-rls--multi-tenant-defense), https://www.postgresql.org/docs/19/ddl-rowsecurity.html

</details>

### Q-EDB-049 · Routines · difficulty 2 · single

What operational advantage do stored Procedures (`CREATE PROCEDURE`) possess over Functions (`CREATE FUNCTION`) in PostgreSQL?

- A) Procedures can execute transaction control statements (`COMMIT` and `ROLLBACK`) internally
- B) Procedures execute 100x faster than functions
- C) Procedures can be invoked from within a `SELECT` projection clause
- D) Procedures automatically cache query results in Redis

<details><summary>Answer</summary>

**A.** Functions execute atomically inside the caller's transaction and cannot commit or roll back. Procedures (invoked via `CALL`) can manage transaction boundaries internally, issuing `COMMIT` and `ROLLBACK` during batch data processing loops to free locks and allow vacuuming.

- Why not B: Both execute using the same procedural engine.
- Why not C: Procedures cannot be invoked inside `SELECT` expressions; they require `CALL`.
- Why not D: PostgreSQL does not interface natively with Redis.
- Ref: [modules/10-server-programming-and-security.md](../modules/10-server-programming-and-security.md#2-server-programming-functions-vs-procedures), https://www.postgresql.org/docs/19/sql-createprocedure.html

</details>

### Q-EDB-050 · Authentication · difficulty 2 · single

What authentication enhancement was introduced in PostgreSQL 18?

- A) Deprecation of MD5 passwords, and an `oauth` method for bearer tokens
- B) Mandatory biometric WebAuthn verification on all TCP connections
- C) Complete removal of SCRAM-SHA-256
- D) Elimination of the `pg_hba.conf` configuration file

<details><summary>Answer</summary>

**A.** PostgreSQL 18 deprecates MD5 passwords and warns when one is set. It also adds the `oauth` method, with which a client presents a bearer token. The server needs a validator module (`oauth_validator_libraries`) to check it.

- Why not B: WebAuthn is an application-layer standard; PostgreSQL TCP protocol does not require biometrics.
- Why not C: SCRAM-SHA-256 remains the recommended secure password standard.
- Why not D: `pg_hba.conf` remains the core client authentication configuration file.
- Ref: [modules/10-server-programming-and-security.md](../modules/10-server-programming-and-security.md#8-authentication--connection-security-postgresql-18-oauth), https://www.postgresql.org/docs/18/release-18.html

</details>

---

## Domain 11: Partitioning, Connection Architecture & Pooling

### Q-EDB-051 · Partitioning · difficulty 3 · single

Why can PostgreSQL not enforce a global unique constraint across child partitions in declarative partitioning unless the partition key is included in the unique index?

- A) Because the SQL standard prohibits unique constraints on partitioned tables
- B) Because child partitions are physically distinct relations (`pg_class`) with local B-tree index files; without a global index, validating uniqueness would require probing every partition index on every insert
- C) Because the checkpointer process cannot write to multiple partitions simultaneously
- D) Because unique constraints require Hash partitioning

<details><summary>Answer</summary>

**B.** PostgreSQL indexes are local to individual physical tables. There are no cross-table "global" index structures in PostgreSQL. If a unique constraint did not include the partition key, an insert into Partition 1 would require probing the indexes of Partition 2, Partition 3, ..., Partition $N$, transforming an $O(\log N)$ insert into a probe of every partition. Enforcing that the partition key is part of the constraint guarantees uniqueness can be validated strictly within a single local index.

- Why not A: The limit comes from the PostgreSQL implementation, not from the SQL standard.
- Why not C: The checkpointer flushes buffer pages independent of partitioning.
- Why not D: Unique constraints work across Range, List, and Hash partitioning.
- Ref: [modules/11-partitioning-connections-and-application-integration.md](../modules/11-partitioning-connections-and-application-integration.md#2-declarative-partitioning--dynamic-pruning), https://www.postgresql.org/docs/19/ddl-partitioning.html#DDL-PARTITIONING-DECLARATIVE-LIMITATIONS

</details>

### Q-EDB-052 · Pooling · difficulty 2 · scenario

An infrastructure team configures PgBouncer in **Transaction Pooling** mode to handle 10,000 microservice connections. Which of the following application patterns will BREAK or leak state across clients?

- A) Executing standard parameterized `SELECT` queries inside `BEGIN ... COMMIT`
- B) Using session-level `SET statement_timeout = '5s';`, temporary tables (`CREATE TEMP TABLE`), or session-level advisory locks
- C) Using `INSERT ... ON CONFLICT DO UPDATE`
- D) Querying views in the `public` schema

<details><summary>Answer</summary>

**B.** In Transaction Pooling mode, a backend connection is returned to the pool immediately upon `COMMIT` or `ROLLBACK`. Any session-level state (`SET`, temporary tables, `LISTEN`, or session advisory locks) either vanishes on the next transaction or leaks to another client that subsequently checks out the same backend. The fix is using `SET LOCAL`, transaction-level advisory locks (`pg_advisory_xact_lock()`), and dedicated session-pooled connections for `LISTEN`.

- Why not A, C, D: These are standard transactional operations that function properly in transaction pooling.
- Ref: [modules/11-partitioning-connections-and-application-integration.md](../modules/11-partitioning-connections-and-application-integration.md#3-connection-architecture--scaling-the-pgbouncer-tier), https://www.pgbouncer.org/features.html

</details>

### Q-EDB-053 · Partitioning · difficulty 2 · single

What command allows an administrator to detach an active partition from a parent partitioned table without acquiring an `ACCESS EXCLUSIVE` lock on the entire partitioned hierarchy?

- A) `DROP PARTITION partition_name;`
- B) `ALTER TABLE parent DETACH PARTITION child CONCURRENTLY;`
- C) `ALTER TABLE child RENAME TO standalone_table;`
- D) `TRUNCATE TABLE child;`

<details><summary>Answer</summary>

**B.** `ALTER TABLE ... DETACH PARTITION ... CONCURRENTLY` runs in two transactions and takes only `SHARE UPDATE EXCLUSIVE` on the parent, so queries continue. The second transaction takes `ACCESS EXCLUSIVE` on the partition itself. It is not allowed in a transaction block or with a default partition.

- Why not A: `DROP PARTITION` is non-standard syntax.
- Why not C: Renaming a child partition does not detach it from the parent.
- Why not D: `TRUNCATE` deletes data but does not detach the partition.
- Ref: [modules/11-partitioning-connections-and-application-integration.md](../modules/11-partitioning-connections-and-application-integration.md#2-declarative-partitioning--dynamic-pruning), https://www.postgresql.org/docs/19/sql-altertable.html

</details>

### Q-EDB-054 · Connection Tuning · difficulty 2 · single

What formula defines the optimal number of active PostgreSQL backend server connections for maximum throughput on a dedicated server?

- A) $\text{Connections} = \text{Client Application Threads} \times 10$
- B) $\text{Connections} \approx (\text{CPU Cores} \times 2) + \text{Effective Spindle / Storage Channel Count}$
- C) $\text{Connections} = \text{RAM in GB} \times 100$
- D) $\text{Connections} = 5000$

<details><summary>Answer</summary>

**B.** The PostgreSQL wiki gives this rule of thumb from benchmarks as a starting point for your own measurements. Beyond this threshold, CPU context-switching, cache invalidation, and shared memory lock contention degrade overall throughput. Thousands of clients should be multiplexed onto this small pool via PgBouncer.

- Why not A & D: Creating thousands of backend processes exhausts RAM and stalls CPUs in context switches.
- Why not C: Connection count should scale with CPU processing cores, not raw RAM capacity.
- Ref: [modules/11-partitioning-connections-and-application-integration.md](../modules/11-partitioning-connections-and-application-integration.md#3-connection-architecture--scaling-the-pgbouncer-tier), https://wiki.postgresql.org/wiki/Number_Of_Database_Connections

</details>

### Q-EDB-055 · Migration · difficulty 2 · multi

Which of the following DDL operations can be executed on a 50-million-row production table in PostgreSQL 18 without causing extended service downtime or full table rewrites? (Select TWO)

- A) `ALTER TABLE tbl ADD COLUMN col INT DEFAULT 0;`
- B) `ALTER TABLE tbl ALTER COLUMN col TYPE BIGINT;`
- C) `CREATE INDEX CONCURRENTLY idx ON tbl (col);`
- D) `VACUUM FULL tbl;`
- E) `ALTER TABLE tbl ADD CONSTRAINT fk FOREIGN KEY (ref_id) REFERENCES ref(id);` (without `NOT VALID`)

<details><summary>Answer</summary>

**A, C.**

- **A**: Since PostgreSQL 11, adding a column with a constant default changes only the catalog. A volatile default such as `gen_random_uuid()` still rewrites the table.
- **C**: `CREATE INDEX CONCURRENTLY` builds the index online without acquiring write-blocking exclusive locks.
- Why not B: Changing column data types (e.g. INT to BIGINT) requires rewriting every 8KB heap page, holding an `ACCESS EXCLUSIVE` lock.
- Why not D: `VACUUM FULL` acquires an `ACCESS EXCLUSIVE` lock, taking the table offline.
- Why not E: Without `NOT VALID` the command checks all rows while it holds `SHARE ROW EXCLUSIVE` on both tables, so writes wait.
- Ref: [modules/11-partitioning-connections-and-application-integration.md](../modules/11-partitioning-connections-and-application-integration.md#6-zero-downtime-schema-evolution-the-expand-contract-pattern), https://www.postgresql.org/docs/19/

</details>

---

## Domain 12: Durability, WAL, Backup & PITR

### Q-EDB-056 · WAL · difficulty 2 · single

What critical torn-page protection mechanism is enforced by PostgreSQL's `full_page_writes = on` parameter?

- A) It encrypts full disk pages with AES-256 before writing to WAL
- B) It writes a full 8KB image of each page to the WAL stream on its first modification after a checkpoint, allowing crash recovery to overwrite partially written OS blocks
- C) It flushes all memory pages to S3 cloud storage
- D) It prevents developers from dropping tables without superuser credentials

<details><summary>Answer</summary>

**B.** Operating systems write data in 4KB (or 512-byte) sectors, while PostgreSQL writes 8KB blocks. Power failure during a write can result in a "torn page" (one part new, the other part old). Standard WAL delta records cannot be applied to a torn page. `full_page_writes = on` writes the complete 8KB block image into WAL on the first modification after each checkpoint. Crash recovery overwrites any torn page on disk with the pristine 8KB image before applying deltas.

- Why not A: WAL is not encrypted by `full_page_writes`.
- Why not C: Cloud archiving is handled by `archive_command` or tools like `pgBackRest`.
- Why not D: It is an internal storage engine durability mechanism, not an authorization policy.
- Ref: [modules/12-durability-backup-and-pitr.md](../modules/12-durability-backup-and-pitr.md#2-write-ahead-log-wal-architecture--torn-page-protection), https://www.postgresql.org/docs/19/wal-reliability.html

</details>

### Q-EDB-057 · Checkpoints · difficulty 2 · single

To eliminate severe periodic disk I/O saturation spikes during checkpoints, how should `checkpoint_completion_target` be configured?

- A) Set `checkpoint_completion_target = 0.0` to flush pages as fast as possible
- B) Set `checkpoint_completion_target = 0.9` to spread checkpoint writes smoothly across 90% of the time between checkpoints
- C) Set `checkpoint_completion_target = 5.0` to delay checkpoints indefinitely
- D) Disable the checkpointer process entirely

<details><summary>Answer</summary>

**B.** `checkpoint_completion_target` specifies the fraction of the time between checkpoints over which the checkpointer should throttle and spread its disk write operations. Setting it to `0.9` smooths I/O across 90% of the checkpoint window, eliminating I/O storms and preserving disk bandwidth for client queries.

- Why not A: Setting it to 0.0 forces the checkpointer to write pages at maximum speed immediately, saturating disk controllers and stalling queries.
- Why not C: The parameter accepts values between 0.0 and 1.0.
- Why not D: Checkpointers cannot be disabled; without checkpoints, WAL would grow infinitely and crash recovery would take hours.
- Ref: [modules/12-durability-backup-and-pitr.md](../modules/12-durability-backup-and-pitr.md#3-checkpoint-tuning-eliminating-io-spikes), https://www.postgresql.org/docs/19/wal-configuration.html

</details>

### Q-EDB-058 · Backups · difficulty 2 · single

What command introduced in PostgreSQL 17 combines physical incremental backups with a base backup to produce a complete restorable cluster directory?

- A) `pg_restore`
- B) `pg_combinebackup`
- C) `pg_merge`
- D) `pg_assemble`

<details><summary>Answer</summary>

**B.** PostgreSQL 17 introduced native incremental physical backups via `pg_basebackup --incremental` and the corresponding synthesis utility `pg_combinebackup`, which merges a base backup and one or more incremental backups into a standalone restorable `$PGDATA` directory.

- Why not A: `pg_restore` restores logical custom/directory dumps generated by `pg_dump`.
- Why not C & D: These are non-existent PostgreSQL administrative utilities.
- Ref: [modules/12-durability-backup-and-pitr.md](../modules/12-durability-backup-and-pitr.md#4-physical-base-backups--incremental-backups-pg17), https://www.postgresql.org/docs/19/app-pgcombinebackup.html

</details>

### Q-EDB-059 · PITR · difficulty 3 · ordering

Place the following Point-In-Time Recovery (PITR) disaster recovery steps into the correct chronological order:

1. Create a `recovery.signal` file in `$PGDATA` and configure `restore_command` and `recovery_target_time` in `postgresql.conf`
2. Stop the PostgreSQL service and move corrupted data files to an archive location
3. Restore the physical base backup files into `$PGDATA`, clear `pg_wal/` and copy segments that were not archived from the old directory
4. Start the PostgreSQL server and verify that replay halts at the target timestamp and branches to a new Timeline

- A) 2 $\rightarrow$ 3 $\rightarrow$ 1 $\rightarrow$ 4
- B) 1 $\rightarrow$ 2 $\rightarrow$ 4 $\rightarrow$ 3
- C) 3 $\rightarrow$ 1 $\rightarrow$ 2 $\rightarrow$ 4
- D) 2 $\rightarrow$ 1 $\rightarrow$ 3 $\rightarrow$ 4

<details><summary>Answer</summary>

**A.** The correct operational sequence is:

1. Stop the corrupted server and clear/isolate the broken data directory (Step 2).
2. Restore the pristine physical base backup into `$PGDATA`, with the segments of the old `pg_wal` that the archive does not have (Step 3).
3. Place `recovery.signal` in `$PGDATA` and specify `restore_command` and `recovery_target_time` (Step 1).
4. Start the server; the startup process reads WAL from the archive, stops at the target time and pauses, because `recovery_target_action` is `pause` by default. After `pg_wal_replay_resume()`, or with `promote`, it changes to a new timeline, removes `recovery.signal`, and opens for client read-write traffic (Step 4).

- Ref: [modules/12-durability-backup-and-pitr.md](../modules/12-durability-backup-and-pitr.md#5-point-in-time-recovery-pitr-drill), https://www.postgresql.org/docs/19/continuous-archiving.html

</details>

### Q-EDB-060 · Upgrades · difficulty 2 · single

What major performance advantage does `pg_upgrade` in PostgreSQL 18 introduce over earlier major versions?

- A) It compresses all tables using gzip during the upgrade
- B) It automatically transfers optimizer statistics (`pg_statistic`), so the planner does not start without statistics
- C) It eliminates the need to verify catalog versions
- D) It upgrades from MySQL directly without schema translation

<details><summary>Answer</summary>

**B.** In previous versions, `pg_upgrade` completed with an empty `pg_statistic` catalog, forcing administrators to run `vacuumdb --all --analyze-in-stages` while the planner worked without statistics. PostgreSQL 18 transfers optimizer statistics directly to the new cluster during `pg_upgrade`, except extended statistics. `pg_upgrade` prints the commands that fill the gaps.

- Why not A: `pg_upgrade --link` hard-links existing storage files without recompressing.
- Why not C: Catalog version checks remain mandatory.
- Why not D: `pg_upgrade` upgrades between PostgreSQL major versions; it does not convert MySQL databases.
- Ref: [modules/12-durability-backup-and-pitr.md](../modules/12-durability-backup-and-pitr.md#7-major-upgrades-with-pg_upgrade-the-postgresql-18-advantage), https://www.postgresql.org/docs/18/release-18.html

</details>

---

## Domain 13: High Availability, Replication, Extensions & Telemetry

### Q-EDB-061 · CDC · difficulty 3 · single

How do Synchronized Failover Slots (introduced in PostgreSQL 17) prevent Change Data Capture (CDC) pipeline failures during primary database failovers?

- A) By replicating raw disk sectors directly to Kafka
- B) By continuously synchronizing logical replication slot LSN positions from the primary to physical standbys (`sync_replication_slots`), so that CDC subscribers can continue on the promoted primary
- C) By converting all logical subscriptions into physical streaming standbys
- D) By disabling logical replication completely during failover events

<details><summary>Answer</summary>

**B.** Historically, logical replication slots existed strictly on the primary. If the primary failed and a physical standby was promoted, the logical replication slots were absent on the new primary, breaking downstream CDC tools (e.g. Debezium) and requiring full re-snapshots. PostgreSQL 17 introduced `sync_replication_slots` and failover slots (`failover = true`). The standby synchronizes slot positions continuously. After a promotion consumers continue from the last synchronized position. Set `synchronized_standby_slots` so that no consumer gets ahead of the standby, and expect some repeated changes.

- Why not A: Logical decoding uses decoded tuple changes (`pgoutput`), not raw disk sectors.
- Why not C: Standbys remain physical; subscriptions remain logical.
- Why not D: Disabling replication during failover is the exact failure mode this feature eliminates.
- Ref: [modules/13-high-availability-replication-and-extensions.md](../modules/13-high-availability-replication-and-extensions.md#4-logical-replication-cdc--postgresql-17-synchronized-failover-slots), https://www.postgresql.org/docs/19/logical-replication-failover.html

</details>

### Q-EDB-062 · Replication · difficulty 2 · scenario

An inactive logical replication slot is left on a production primary server after an external analytics test concludes. 24 hours later, the primary server crashes due to 100% disk exhaustion. What caused this, and what setting prevents it?

- A) The slot leaked shared memory buffers; fix with `shared_buffers = 128MB`
- B) The replication slot prevented PostgreSQL from deleting unacknowledged WAL segments, accumulating WAL until disk filled; fix with `max_slot_wal_keep_size`
- C) The slot disabled autovacuum cluster-wide; fix with `autovacuum = on`
- D) The slot forced all transactions to run in `SERIALIZABLE` mode

<details><summary>Answer</summary>

**B.** A replication slot guarantees that the primary server will not purge any WAL segment needed by the replica. If the consumer disconnects or is abandoned, WAL segments accumulate indefinitely in `pg_wal` until the filesystem is 100% full, forcing database shutdown. Setting `max_slot_wal_keep_size` (e.g. `64GB`) establishes an upper ceiling: if a slot exceeds this limit, PostgreSQL invalidates the slot and resumes normal WAL cleanup, preserving primary availability.

- Why not A: WAL is stored on disk, not in shared buffers.
- Why not C: A slot can hold back vacuum (a logical one only for system catalogs), but autovacuum keeps running, and disk filling in `pg_wal` is caused by WAL retention.
- Why not D: Slots do not change transaction isolation levels.
- Ref: [modules/13-high-availability-replication-and-extensions.md](../modules/13-high-availability-replication-and-extensions.md#3-replication-slots--the-inactive-slot-disk-exhaustion-hazard), https://www.postgresql.org/docs/19/warm-standby.html#STREAMING-REPLICATION-SLOTS

</details>

### Q-EDB-063 · Vector Search · difficulty 2 · single

When comparing vector index access methods in `pgvector`, what is the primary operational tradeoff between HNSW and IVFFlat?

- A) IVFFlat is faster for queries but consumes 10x more memory than HNSW
- B) HNSW builds a multi-layer proximity graph delivering a better trade between query speed and recall, but requires more memory and build time; IVFFlat builds quickly and uses less memory, but requires data to be loaded before indexing and has lower recall
- C) HNSW operates only on 2-dimensional geometric points; IVFFlat operates on 1536-dimensional embeddings
- D) HNSW can only be searched using Euclidean L2 distance; IVFFlat supports only Cosine similarity

<details><summary>Answer</summary>

**B.** HNSW builds a hierarchical graph that supports incremental inserts on empty tables and delivers fast queries with high recall, but consumes significant RAM and build CPU. IVFFlat clusters data into Voronoi cells using k-means; it builds quickly with a small memory footprint, but must be built after data is populated (otherwise empty centroids form) and delivers lower query recall.

- Why not A: HNSW is faster for queries, not IVFFlat.
- Why not C: Both support high-dimensional vector embeddings (up to thousands of dimensions).
- Why not D: Both HNSW and IVFFlat support L2 (`<->`), Inner Product (`<#>`), and Cosine Distance (`<=>`).
- Ref: [modules/13-high-availability-replication-and-extensions.md](../modules/13-high-availability-replication-and-extensions.md#6-generative-ai-vector-search-pgvector-architecture), https://github.com/pgvector/pgvector

</details>

### Q-EDB-064 · High Availability · difficulty 2 · single

In an automated high-availability PostgreSQL cluster managed by Patroni and `etcd`, how is the "Split-Brain" hazard prevented when a primary node suffers network partitioning?

- A) By waiting 24 hours before promoting any node
- B) The primary must maintain an active lease heartbeat in `etcd`; if partitioned, Patroni stops the old primary before its lease expires, and the remaining nodes elect a new leader backed by Raft quorum
- C) By routing all writes to both nodes simultaneously using two-phase commit
- D) Split-brain cannot occur in PostgreSQL under any circumstances

<details><summary>Answer</summary>

**B.** Patroni uses a Distributed Consensus Store (`etcd`) implementing Raft consensus. The primary holds a leader lock with a time-to-live (TTL, 30 seconds by default) and must renew it via heartbeats. If a network partition isolates the primary, it fails to renew its lease and demotes itself. Standbys observe the expired lock, hold an election, and promote the standby with the highest WAL LSN. A watchdog can reset the old primary if Patroni itself hangs.

- Why not A: Failover occurs in seconds, not 24 hours.
- Why not C: Dual-writing to partitioned primaries is the exact definition of split-brain corruption.
- Why not D: Split-brain is a classic distributed systems failure mode that requires explicit consensus and fencing defenses.
- Ref: [modules/13-high-availability-replication-and-extensions.md](../modules/13-high-availability-replication-and-extensions.md#5-automated-high-availability-with-patroni--raft-consensus), https://patroni.readthedocs.io/en/latest/

</details>

### Q-EDB-065 · Telemetry · difficulty 2 · multi

Which PostgreSQL system catalogs or views are primary tools for diagnosing query performance degradation and lock contention in real time? (Select TWO)

- A) `pg_stat_statements`
- B) `pg_stat_activity`
- C) `pg_timezone_names`
- D) `pg_shdescription`
- E) `pg_collation`

<details><summary>Answer</summary>

**A, B.**

- **A (`pg_stat_statements`)**: Tracks normalized query execution metrics across all queries (calls, total/mean exec time, buffer hit ratios).
- **B (`pg_stat_activity`)**: Displays live active client sessions, current executing SQL statements, transaction durations, and wait event classifications (`Lock`, `IO`, `IPC`).
- Why not C: `pg_timezone_names` lists supported timezones.
- Why not D: `pg_shdescription` stores comments on shared objects such as databases and roles.
- Why not E: `pg_collation` lists language collation rules.
- Ref: [modules/13-high-availability-replication-and-extensions.md](../modules/13-high-availability-replication-and-extensions.md#7-production-observability-pg_stat_statements-pg_stat_io--wait-events), https://www.postgresql.org/docs/19/monitoring-stats.html

</details>

---

## More Questions on Domains 3, 4 and 7

These questions are not part of the mock examination.

### Q-EDB-066 · Mutations · difficulty 3 · scenario

`contacts` has several rows per `email`, and some rows without an `email`. An engineer runs `DELETE FROM contacts a USING contacts b WHERE a.email = b.email AND a.id < b.id`. What is left?

- A) One row per `email`, and one row without an `email`
- B) One row per `email`, and all rows without an `email`
- C) Only the rows without an `email`
- D) Nothing, because each row also matches itself

<details><summary>Answer</summary>

**B.** The row with the highest `id` of each `email` has no partner with a higher one and stays. `NULL = NULL` is not true, so rows without an `email` never match.

- Why not A: That is the result of `ROW_NUMBER() OVER (PARTITION BY email ...)`, which puts all `NULL` keys into one group.
- Why not C: The highest `id` of each `email` does not match the condition.
- Why not D: `a.id < b.id` excludes the row itself.
- Ref: [modules/03-sql-querying-filtering-and-joins.md](../modules/03-sql-querying-filtering-and-joins.md#deleting-duplicate-rows-and-keeping-one), https://www.postgresql.org/docs/19/sql-delete.html

</details>

### Q-EDB-067 · EXPLAIN · difficulty 3 · multi

`EXPLAIN (ANALYZE)` shows a `Bitmap Heap Scan` with `Heap Blocks: exact=764 lossy=596` above a `BitmapAnd` with `actual rows=0.00`. Which statements are true? (Select TWO)

- A) The query returned no rows
- B) The bitmap did not fit into `work_mem`, so rows on 596 pages were tested again
- C) The result can miss rows until `work_mem` is raised
- D) The rows come in the order of the first index
- E) The zero does not say how many rows matched

<details><summary>Answer</summary>

**B, E.**

- **B**: A lossy page is stored without its row positions. The `Recheck Cond` then tests every row on that page.
- **E**: `BitmapAnd` and `BitmapOr` always report zero actual rows.
- Why not A: The rows of the result are those of the `Bitmap Heap Scan`.
- Why not C: The recheck removes rows that do not match. A lossy page never loses a row that matches.
- Why not D: The table is read in physical order.
- Ref: [modules/07-query-planning-cost-model-and-tuning.md](../modules/07-query-planning-cost-model-and-tuning.md#how-a-table-is-read-scan-nodes), https://www.postgresql.org/docs/19/using-explain.html

</details>

### Q-EDB-068 · Advanced SQL · difficulty 2 · scenario

A dashboard reads a materialized view. During the hourly `REFRESH MATERIALIZED VIEW`, all its queries wait. `REFRESH MATERIALIZED VIEW CONCURRENTLY` fails with "cannot refresh materialized view concurrently". What is missing?

- A) A primary key on every source table
- B) A unique index on columns of the materialized view, without an expression or a `WHERE` clause
- C) The setting `wal_level = logical`
- D) `WITH NO DATA` in the definition

<details><summary>Answer</summary>

**B.** The concurrent form compares the old rows with the new ones and needs a unique index that covers all rows of the view.

- Why not A: The source tables do not matter for this option.
- Why not C: The refresh does not use logical decoding.
- Why not D: A view without data cannot be read, and the concurrent form refuses it.
- Ref: [modules/04-advanced-sql-ctes-and-window-functions.md](../modules/04-advanced-sql-ctes-and-window-functions.md#views-and-materialized-views), https://www.postgresql.org/docs/19/sql-refreshmaterializedview.html

</details>

### Q-EDB-069 · Aggregation · difficulty 3 · single

A query returns the candidates that have every skill in the table `required`, with two nested `NOT EXISTS`. What does it return when `required` is empty?

- A) No candidate
- B) Every candidate
- C) Only candidates without any skill
- D) An error, because the inner query has no rows

<details><summary>Answer</summary>

**B.** No required skill is missing for anybody, so the outer `NOT EXISTS` is true for each candidate.

- Why not A: That is the result of the form with a join, `GROUP BY` and `HAVING COUNT(DISTINCT ...)`, because the join leaves no group.
- Why not C: The skills of the candidate are never compared.
- Why not D: `EXISTS` over no rows is false and not an error.
- Ref: [modules/04-advanced-sql-ctes-and-window-functions.md](../modules/04-advanced-sql-ctes-and-window-functions.md#rows-that-match-every-item-of-a-list), https://www.postgresql.org/docs/19/functions-subquery.html

</details>

---

## 5. Full Mock Examination

### Exam Overview

- **Note**: EDB does not publish the number of questions, the time limit or the passing score. The values here are the choice of this track.
- **Total Questions**: 65 (Q-EDB-001 to Q-EDB-065)
- **Time Allowed**: 90 minutes
- **Passing Score**: 70% (46 / 65 correct)
- **Domain Distribution**:
  - Architecture & Storage (D01): Q1–Q5
  - Data Types & Modeling (D02): Q6–Q10
  - Querying & Joins (D03): Q11–Q15
  - Advanced SQL & CTEs (D04): Q16–Q20
  - Semi-Structured Data & FTS (D05): Q21–Q25
  - Indexing Strategies (D06): Q26–Q30
  - Query Optimization & Tuning (D07): Q31–Q35
  - Concurrency, MVCC & Locking (D08): Q36–Q40
  - Vacuum, Freezing & Bloat (D09): Q41–Q45
  - Server Programming & Security (D10): Q46–Q50
  - Partitioning & Connections (D11): Q51–Q55
  - Durability, WAL & PITR (D12): Q56–Q60
  - HA, Replication & Telemetry (D13): Q61–Q65

### Mock Exam Scoring Key

The questions after Q-EDB-065 are listed for checking the answers and do not count in the mock examination.

| Question ID | Domain              | Type     | Difficulty | Answer  | Module    |
| :---------- | :------------------ | :------- | :--------: | :------ | :-------- |
| Q-EDB-001   | Architecture        | single   |     1      | C       | Module 01 |
| Q-EDB-002   | Architecture        | scenario |     2      | B       | Module 01 |
| Q-EDB-003   | Architecture        | multi    |     2      | A, C, D | Module 01 |
| Q-EDB-004   | Architecture        | single   |     3      | C       | Module 01 |
| Q-EDB-005   | Architecture        | single   |     2      | B       | Module 01 |
| Q-EDB-006   | Data Types          | single   |     1      | C       | Module 02 |
| Q-EDB-007   | Constraints         | scenario |     3      | A       | Module 02 |
| Q-EDB-008   | Types               | single   |     2      | B       | Module 02 |
| Q-EDB-009   | TOAST               | multi    |     2      | B, C    | Module 02 |
| Q-EDB-010   | Constraints         | single   |     3      | B       | Module 02 |
| Q-EDB-011   | Querying            | single   |     2      | B       | Module 03 |
| Q-EDB-012   | Joins               | single   |     2      | C       | Module 03 |
| Q-EDB-013   | Pagination          | scenario |     2      | B       | Module 03 |
| Q-EDB-014   | Mutations           | single   |     3      | B       | Module 03 |
| Q-EDB-015   | Querying            | single   |     2      | A       | Module 03 |
| Q-EDB-016   | Advanced SQL        | single   |     2      | B       | Module 04 |
| Q-EDB-017   | Advanced SQL        | single   |     3      | B       | Module 04 |
| Q-EDB-018   | Window Functions    | scenario |     2      | B       | Module 04 |
| Q-EDB-019   | Aggregation         | single   |     2      | A       | Module 04 |
| Q-EDB-020   | Advanced SQL        | single   |     1      | B       | Module 04 |
| Q-EDB-021   | JSONB               | single   |     2      | B       | Module 05 |
| Q-EDB-022   | SQL/JSON            | single   |     2      | C       | Module 05 |
| Q-EDB-023   | Search              | multi    |     2      | A, C    | Module 05 |
| Q-EDB-024   | Search              | scenario |     3      | B       | Module 05 |
| Q-EDB-025   | Architecture        | single   |     2      | C       | Module 05 |
| Q-EDB-026   | Indexing            | single   |     3      | B       | Module 06 |
| Q-EDB-027   | Indexing            | scenario |     2      | A       | Module 06 |
| Q-EDB-028   | Indexing            | single   |     2      | B       | Module 06 |
| Q-EDB-029   | Indexing            | scenario |     3      | B       | Module 06 |
| Q-EDB-030   | Indexing            | single   |     2      | B       | Module 06 |
| Q-EDB-031   | Cost Model          | single   |     2      | B       | Module 07 |
| Q-EDB-032   | Extended Statistics | scenario |     3      | B       | Module 07 |
| Q-EDB-033   | Prepared Statements | single   |     2      | B       | Module 07 |
| Q-EDB-034   | JIT                 | single   |     2      | B       | Module 07 |
| Q-EDB-035   | EXPLAIN             | multi    |     2      | A, C    | Module 07 |
| Q-EDB-036   | Locking             | scenario |     3      | B       | Module 08 |
| Q-EDB-037   | MVCC                | single   |     2      | B       | Module 08 |
| Q-EDB-038   | Work Queues         | single   |     2      | B       | Module 08 |
| Q-EDB-039   | Isolation           | single   |     3      | C       | Module 08 |
| Q-EDB-040   | Locks               | multi    |     2      | B, C, D | Module 08 |
| Q-EDB-041   | Vacuum              | single   |     2      | B       | Module 09 |
| Q-EDB-042   | Wraparound          | scenario |     3      | B       | Module 09 |
| Q-EDB-043   | Horizon Blockers    | multi    |     2      | A, B, C | Module 09 |
| Q-EDB-044   | Vacuum              | single   |     2      | B       | Module 09 |
| Q-EDB-045   | Upgrades            | single   |     3      | B       | Module 09 |
| Q-EDB-046   | Security            | scenario |     3      | B       | Module 10 |
| Q-EDB-047   | Volatility          | single   |     2      | B       | Module 10 |
| Q-EDB-048   | RLS                 | single   |     2      | B       | Module 10 |
| Q-EDB-049   | Routines            | single   |     2      | A       | Module 10 |
| Q-EDB-050   | Authentication      | single   |     2      | A       | Module 10 |
| Q-EDB-051   | Partitioning        | single   |     3      | B       | Module 11 |
| Q-EDB-052   | Pooling             | scenario |     2      | B       | Module 11 |
| Q-EDB-053   | Partitioning        | single   |     2      | B       | Module 11 |
| Q-EDB-054   | Connection Tuning   | single   |     2      | B       | Module 11 |
| Q-EDB-055   | Migration           | multi    |     2      | A, C    | Module 11 |
| Q-EDB-056   | WAL                 | single   |     2      | B       | Module 12 |
| Q-EDB-057   | Checkpoints         | single   |     2      | B       | Module 12 |
| Q-EDB-058   | Backups             | single   |     2      | B       | Module 12 |
| Q-EDB-059   | PITR                | ordering |     3      | A       | Module 12 |
| Q-EDB-060   | Upgrades            | single   |     2      | B       | Module 12 |
| Q-EDB-061   | CDC                 | single   |     3      | B       | Module 13 |
| Q-EDB-062   | Replication         | scenario |     2      | B       | Module 13 |
| Q-EDB-063   | Vector Search       | single   |     2      | B       | Module 13 |
| Q-EDB-064   | High Availability   | single   |     2      | B       | Module 13 |
| Q-EDB-065   | Telemetry           | multi    |     2      | A, B    | Module 13 |
| Q-EDB-066   | Mutations           | scenario |     3      | B       | Module 03 |
| Q-EDB-067   | EXPLAIN             | multi    |     3      | B, E    | Module 07 |
| Q-EDB-068   | Advanced SQL        | scenario |     2      | B       | Module 04 |
| Q-EDB-069   | Aggregation         | single   |     3      | B       | Module 04 |

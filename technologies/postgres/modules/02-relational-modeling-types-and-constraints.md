# Module 02 — Relational Modeling, Data Types & Integrity Constraints

Welcome to **Module 02** of the PostgreSQL curriculum. This module provides an in-depth, production-hardened examination of physical schema design, relational data types, and declarative integrity constraints in PostgreSQL 19. We analyze numerical representation tradeoffs (`numeric` vs `float8`), timezone handling mechanics with `timestamptz`, native `uuidv7()` generation, TOAST internal storage strategies and compression algorithms, generated columns (`STORED` vs `VIRTUAL`), constraint lifecycle management (`NOT VALID` / `VALIDATE`), deferrable constraints, exclusion constraints with temporal `WITHOUT OVERLAPS`, and modern identity column semantics.

> [!NOTE]
> The proofs behind the normal forms are optional reading: [architecture/data-systems](../../../architecture/data-systems/modules/01-data-models-and-query-languages.md). This module teaches what you need to design a schema in PostgreSQL.

---

## 1. Core Terminology & Concept Definitions

- **Arbitrary-Precision Arithmetic (`numeric`)**: A variable-length numeric representation implemented using Base-10,000 arithmetic digits that guarantees exact decimal precision with no binary rounding errors, up to 131,072 digits before the decimal point.
- **`timestamptz` (`timestamp with time zone`)**: An 8-byte integer tracking microsecond elapsed time from the PostgreSQL epoch (`2000-01-01 00:00:00 UTC`). It stores all values normalized to UTC internally and converts to the client session's `TimeZone` during output formatting.
- **UUIDv7**: A 128-bit Universally Unique Identifier specified in RFC 9562, encoding a 48-bit millisecond Unix timestamp followed by random entropy, providing monotonic sortability and cache-friendly B-tree index locality.
- **TOAST (The Oversized-Attribute Storage Technique)**: An automatic storage subsystem that compresses large attribute values exceeding approximately 2KB and moves them into a dedicated auxiliary table (`pg_toast_<oid>`), slicing payloads into chunks to preserve the 8KB primary page constraint.
- **`VIRTUAL` Generated Column**: A generated column introduced in PostgreSQL 18 that computes its value on-the-fly during query evaluation without consuming physical disk storage, contrasted with `STORED` generated columns which persist on disk.
- **Unindexed Foreign Key Hazard**: A severe performance bottleneck where deleting or updating a parent primary key forces the database engine to scan the whole child table for every such parent row, while the parent row stays locked.
- **Exclusion Constraint (`EXCLUDE USING gist`)**: A generalized constraint enforcing that no two rows satisfy a given operator comparison across specified columns (e.g., preventing overlapping time intervals or intersecting bounding boxes).
- **`WITHOUT OVERLAPS`**: A native SQL:2011 temporal constraint clause introduced in PostgreSQL 18 enforcing non-overlapping time ranges within primary or unique keys when combined with the `btree_gist` extension.

---

## Keys and Normal Forms

A schema is good when every fact is stored once. Take one table for the lines of all orders:

```sql
CREATE TABLE order_lines (
  order_id int, product_id int, quantity int,
  product_name text,                -- a fact about the product
  customer_id int,                  -- a fact about the order
  customer_city text,               -- a fact about the customer
  PRIMARY KEY (order_id, product_id)
);
```

Three things go wrong. When a customer moves, many rows must change, and one missed row leaves two cities (**update anomaly**). A product that nobody has ordered cannot be stored (**insert anomaly**). Deleting the last order of a customer also deletes the city (**delete anomaly**).

The cause can be named. `A → B` is a **functional dependency**: two rows with the same `A` always have the same `B`. A **candidate key** is a smallest set of columns that determines all others. The normal forms ask on what each column depends:

| Normal form | Rule | Broken by |
| :-- | :-- | :-- |
| 1NF | Every column holds one value of its type | `'red,blue'` in a text column that queries must split |
| 2NF | No non-key column depends on a part of a candidate key | `product_id → product_name` |
| 3NF | No non-key column depends on another non-key column | `customer_id → customer_city` |
| BCNF | Whatever determines a column is a whole key | See below |

The repair is always the same: move the dependency into a table of its own, where the left side is the key.

```sql
CREATE TABLE customers (id int PRIMARY KEY, city text NOT NULL);
CREATE TABLE products (id int PRIMARY KEY, name text NOT NULL);
CREATE TABLE orders (id int PRIMARY KEY, customer_id int NOT NULL REFERENCES customers);
CREATE TABLE order_lines (
  order_id int REFERENCES orders, product_id int REFERENCES products,
  quantity int NOT NULL CHECK (quantity > 0),
  PRIMARY KEY (order_id, product_id)
);
```

A join over the new keys returns exactly the old rows. The test `"splitting a table by its dependencies loses no row and allows one place per fact"` checks this.

**Where 3NF and BCNF differ.** Students attend courses, and each teacher teaches one course: `(student, course) → teacher` and `teacher → course`. The table `(student, course, teacher)` is in 3NF, because `course` belongs to a key. It still repeats the course of a teacher in every row. The split into `(teacher, course)` and `(student, teacher)` is in BCNF, but no key can now stop a student from having two teachers for one course. Here you choose which rule the database checks.

**When to store a fact twice.** A copy is right when it is a different fact: the price on an invoice line is the price on that day, not the current price. A copy for speed, such as a stored balance or a counter, needs an owner. Change it in the same transaction as its source, or let the database compute it with a generated column (§ 4) or a materialized view. Data without a fixed shape can go into `jsonb` ([Module 05](05-json-jsonb-and-full-text-search.md)), but a value inside it cannot be a foreign key.

---

## 2. Advanced Data Types: Representation & Storage Mechanics

### Financial Accuracy: `numeric` vs. Floating Point (`float8` / `double precision`)

Binary floating point formats (IEEE 754) represent numbers as fractional powers of two ($2^{-1}, 2^{-2}, \dots$). Decimal fractions such as $0.1$ cannot be represented exactly in binary floating point, leading to silent rounding accumulation in financial calculations:

```sql
-- Inexact IEEE 754 floating point arithmetic:
SELECT (0.1::float8 + 0.2::float8) = 0.3::float8 AS is_equal;
-- Result: false (Actual value: 0.30000000000000004)

-- Exact arbitrary-precision numeric arithmetic:
SELECT (0.1::numeric + 0.2::numeric) = 0.3::numeric AS is_equal;
-- Result: true
```

#### Under the Hood: `numeric` Memory Layout

`numeric` stores values in an internal header followed by an array of 16-bit integers (`NumericDigit`), where each digit represents a base-10,000 value ($0000$ to $9999$). While `numeric` guarantees mathematical correctness, it is computed in software and is much slower than hardware floating point. Use `numeric` for monetary values, account balances, and legal metrics; use `float8` for scientific measurements, geospatial coordinates, and vector embeddings.

### Timezone Mechanics: `timestamptz` vs. Naive `timestamp`

A common production failure mode is storing datetime values in naive `timestamp without time zone`.

| Property | `timestamp` (without time zone) | `timestamptz` (with time zone) |
| :-- | :-- | :-- |
| **Storage Size** | 8 bytes | 8 bytes |
| **Internal Representation** | Microseconds since 2000-01-01 (naive) | Microseconds since 2000-01-01 **UTC** |
| **Timezone Preserved?** | No timezone stored | No timezone stored (normalized to UTC) |
| **Display Formatting** | Disregards client timezone | Formats string relative to client `SET TimeZone` |
| **Comparison Semantics** | Compares raw local clock values | Compares absolute points in global time |

```sql
-- Demonstrate timestamptz normalization
SET TimeZone = 'UTC';
SELECT '2026-10-30 14:00:00+02'::timestamptz;
-- Output: 2026-10-30 12:00:00+00

SET TimeZone = 'America/New_York';
SELECT '2026-10-30 14:00:00+02'::timestamptz;
-- Output: 2026-10-30 08:00:00-04
```

### Native UUIDv7 vs. UUIDv4

Random UUIDv4 identifiers cause catastrophic B-tree write amplification: because new IDs are distributed randomly across the key space, every `INSERT` touches a random 8KB B-tree leaf page. When index sizes exceed `shared_buffers`, this forces high random disk I/O.

PostgreSQL 18 introduces native RFC 9562 `uuidv7()`:

- **Timestamp Prefix (48 bits)**: Monotonically increasing milliseconds since Unix epoch.
- **Other 80 bits**: 4 bits of version, 12 bits with the fraction of the millisecond, 2 bits of variant and 62 random bits.
- **Index Impact**: New keys append sequentially to the rightmost leaf page of the B-tree, so the pages in use stay cached and leaf pages fill up before they split.

```sql
-- Generating UUIDv7 natively in PostgreSQL 18:
SELECT uuidv7();
-- Result: 0192e21b-87a4-7123-89b1-5d918237fa41
```

---

## 3. TOAST: Physical Storage & Compression Strategies

PostgreSQL uses a fixed 8KB page size and never allows a single row to span across multiple physical pages. If a row exceeds approximately 2KB (`TOAST_TUPLE_THRESHOLD`, 2032 bytes), the engine engages **TOAST**:

```mermaid
flowchart TD
    Row["Incoming Row Payload (> 2KB)"] --> Check{"Can compress inline?"}
    Check -->|Yes| Comp["Compress column using LZ4/PGLZ"]
    Comp --> CheckSize{"Payload < 2KB?"}
    CheckSize -->|Yes| StoreMain["Store Compressed on Main Page"]
    CheckSize -->|No| MoveOut["Move Out-Of-Line to TOAST Table"]
    Check -->|No / Failed| MoveOut

    subgraph ToastTable["Dedicated Aux Table: pg_toast_OID"]
        MoveOut --> Slice["Split into chunks of at most 1996 bytes"]
        Slice --> Chunk1["Chunk 0: 1996 bytes"]
        Slice --> Chunk2["Chunk 1: 1996 bytes"]
        Slice --> ChunkN["Chunk N: Remainder"]
    end

    MoveOut --> Pointer["Leave an 18-byte pointer in the row: (toast_relid, toast_chunk_id)"]
```

### Storage Strategies per Column

Columns can be configured with specific TOAST strategies via `ALTER TABLE ... ALTER COLUMN ... SET STORAGE`:

1. **`PLAIN`**: Disables compression and out-of-line storage. Used for fixed-width types (integers, booleans). If a row exceeds 8KB, `INSERT` fails.
2. **`EXTENDED` (Default for variable types)**: Allows both inline compression and out-of-line storage in the TOAST table.
3. **`EXTERNAL`**: Allows out-of-line storage but **disables compression**. Ideal for pre-compressed payloads (JPEG images, PDF files, encrypted strings) to save CPU cycles.
4. **`MAIN`**: Compresses the attribute inline, only moving it out-of-line if all other attributes have been moved and the row still exceeds the page threshold.

### Compression Algorithms: `lz4` vs `pglz`

- **`pglz`**: PostgreSQL's legacy internal LZ-variant algorithm. Often a slightly better ratio, but slow.
- **`lz4`**: A much faster algorithm for compression and decompression. Configured via `default_toast_compression = 'lz4'` or per-column via `COMPRESSION lz4`.
- **Default since PostgreSQL 19**: `default_toast_compression` is `lz4` (it was `pglz`). Values stored earlier keep their algorithm until they are rewritten; `pg_column_compression(col)` shows which one a value uses.

---

## 4. Generated Columns: `STORED` vs `VIRTUAL`

PostgreSQL 18 introduces `VIRTUAL` generated columns alongside traditional `STORED` generated columns:

```sql
CREATE TABLE inventory_items (
    id SERIAL PRIMARY KEY,
    unit_price NUMERIC(10,2) NOT NULL,
    quantity INT NOT NULL,
    discount_pct NUMERIC(4,2) DEFAULT 0.0,
    -- STORED: evaluated on INSERT/UPDATE, consumes disk storage
    total_stored NUMERIC(10,2) GENERATED ALWAYS AS (unit_price * quantity * (1 - discount_pct/100)) STORED,
    -- VIRTUAL (PG18): evaluated dynamically on query SELECT, zero disk footprint
    total_virtual NUMERIC(10,2) GENERATED ALWAYS AS (unit_price * quantity * (1 - discount_pct/100)) VIRTUAL
);
```

### Tradeoff Matrix

- **`STORED`**: Consumes storage on disk and in `shared_buffers`. Requires CPU on every `INSERT` or `UPDATE`. Can be indexed directly using standard B-tree indexes.
- **`VIRTUAL` (PG18+)**: Takes no space on disk or in the buffer cache and is computed when the column is read. It cannot be indexed: `CREATE INDEX` on it fails with `indexes on virtual generated columns are not supported`. Index the expression instead, with a cast to the type of the column, or the planner will not match it: `CREATE INDEX ON inventory_items (((unit_price * quantity * (1 - discount_pct/100))::numeric(10,2)));`. Or use `STORED`.

---

## 5. Constraint Architecture & Production Safety

### The Unindexed Foreign Key Trap

Foreign key constraints validate parent existence during child inserts. However, when a row in the **parent** table is deleted or its primary key updated, PostgreSQL must scan the **child** table to verify no referencing rows exist (or to apply `ON DELETE CASCADE` / `ON DELETE SET NULL`).

```mermaid
sequenceDiagram
    participant App as Application Client
    participant P as Parent Table (departments)
    participant C as Child Table (employees)

    App->>P: DELETE FROM departments WHERE id = 10;
    Note over P,C: Engine checks Foreign Key Constraint
    alt Child table has index on department_id
        P->>C: B-Tree Index Lookup (O(log N))
        C-->>P: No rows found / Rows cascaded
        P-->>App: DELETE Complete (Instant)
    else Child table lacks index on department_id
        P->>C: Full Table Sequential Scan (O(N)), once per deleted row
        Note over P: The deleted row stays locked, inserts that refer to it wait
        C-->>P: Scan complete
        P-->>App: DELETE Complete (High latency)
    end
```

> [!CAUTION]
> Creating a foreign key constraint does **not** automatically create an index on the child referencing column. Always index foreign key columns unless child table rows are strictly static and parent keys are never deleted or modified.

### Zero-Downtime Constraint Creation (`NOT VALID` & `VALIDATE`)

Executing `ALTER TABLE orders ADD CONSTRAINT fk_customer FOREIGN KEY (customer_id) REFERENCES customers(id);` takes a `SHARE ROW EXCLUSIVE` lock on `orders` and `customers` for the duration of a full validation scan. Reads go on, but all writes to both tables wait. For a `CHECK` constraint the lock is `ACCESS EXCLUSIVE`, which also stops reads.

To add constraints safely on production tables with millions of rows, execute the operation in two phases:

```sql
-- Phase 1: Catalog update only, so the same lock is held for a moment (enforces the rule on new writes)
ALTER TABLE orders
ADD CONSTRAINT fk_customer
FOREIGN KEY (customer_id) REFERENCES customers(id)
NOT VALID;

-- Phase 2: Online background validation (takes only a SHARE UPDATE EXCLUSIVE lock; allows concurrent reads and writes!)
ALTER TABLE orders
VALIDATE CONSTRAINT fk_customer;
```

### Deferrable Constraints

By default, constraints are checked immediately at statement execution. Circular relationships (e.g., a company requires a primary contact employee, and an employee belongs to a company) cannot be inserted with two statements unless one of the constraints is deferrable:

```sql
CREATE TABLE accounts (
    account_id INT PRIMARY KEY,
    owner_id INT NOT NULL
);

CREATE TABLE account_owners (
    owner_id INT PRIMARY KEY,
    account_id INT NOT NULL REFERENCES accounts(account_id)
);

ALTER TABLE accounts
ADD CONSTRAINT fk_owner
FOREIGN KEY (owner_id) REFERENCES account_owners(owner_id)
DEFERRABLE INITIALLY DEFERRED;

-- Both rows can now be inserted inside an atomic transaction:
BEGIN;
  INSERT INTO accounts VALUES (101, 501);
  INSERT INTO account_owners VALUES (501, 101);
COMMIT; -- fk_owner is checked here
```

---

## 6. Exclusion & Temporal Constraints (`WITHOUT OVERLAPS`)

Exclusion constraints generalize uniqueness to non-equality operators using GiST index structures:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Enforce no room booking overlaps for the same room
CREATE TABLE room_reservations (
    room_id INT NOT NULL,
    during TSRANGE NOT NULL,
    EXCLUDE USING gist (room_id WITH =, during WITH &&)
);
```

### PostgreSQL 18 Temporal Constraints: `WITHOUT OVERLAPS`

PostgreSQL 18 natively implements the SQL:2011 temporal constraint standard:

```sql
CREATE TABLE employee_contracts (
    employee_id INT NOT NULL,
    valid_period TSRANGE NOT NULL,
    role_title TEXT NOT NULL,
    CONSTRAINT pk_employee_contract PRIMARY KEY (employee_id, valid_period WITHOUT OVERLAPS)
);
```

Any attempt to insert a contract spanning a time range that intersects an existing contract for that `employee_id` is rejected at the storage layer.

---

## 7. Identity Columns vs. Sequences

PostgreSQL historically used pseudo-type sequences (`id SERIAL PRIMARY KEY`). Modern schema designs mandate SQL-standard identity columns:

```sql
-- Legacy: SERIAL
CREATE TABLE legacy_items (id SERIAL PRIMARY KEY);

-- Modern Standard: IDENTITY
CREATE TABLE modern_items (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY
);
```

### Sequence Gaps & Transaction Rollbacks

`nextval()` changes the sequence outside of the transaction and holds no lock until commit, so concurrent transactions do not wait for each other.

- **Sequence Gaps Are Inevitable**: If Transaction A requests `nextval()` (yielding `101`) and subsequently aborts, the value `101` is never reclaimed or reused.
- **Operational Rule**: Never rely on database sequences or auto-incrementing identity columns for strictly gapless numerical sequences (such as legal invoicing or accounting ledger sequences). Gapless sequences require explicit serialization locking (`UPDATE sequence_table SET next_val = next_val + 1 RETURNING next_val;` in the transaction that uses the number).

---

## 8. Then vs. Now: Data Types & Constraints

| Feature | PostgreSQL $\le$ 16 | PostgreSQL 17 | PostgreSQL 18 | PostgreSQL 19 |
| :-- | :-- | :-- | :-- | :-- |
| **UUID generation** | `gen_random_uuid()` (version 4) in core since 13 | Adds `uuid_extract_timestamp()` and `uuid_extract_version()` | Adds `uuidv7()` and the alias `uuidv4()` | Adds casts between `uuid` and `bytea` |
| **Generated columns** | `STORED` only | `STORED` only | `VIRTUAL`, which is now the default kind | Extended statistics on virtual columns |
| **Temporal keys** | `EXCLUDE USING gist` with range types | `EXCLUDE USING gist` | `WITHOUT OVERLAPS` and `PERIOD` | Same |
| **Constraint enforcement** | Always enforced | Always enforced | `NOT ENFORCED` for `CHECK` and foreign keys; `NOT NULL ... NOT VALID` | `ALTER CONSTRAINT ... [NOT] ENFORCED` also for `CHECK` |
| **Default TOAST compression** | `pglz` (`lz4` can be chosen since 14) | `pglz` | `pglz` | `lz4` |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `ALTER TABLE ... ADD CONSTRAINT ... NOT VALID` failing later during `VALIDATE CONSTRAINT` after backfill drift**

- **Naive assumption / failure mode:** A migration adds a `CHECK` or foreign-key constraint `NOT VALID`, assumes new writes cover all cases, and schedules `VALIDATE CONSTRAINT` inside an automated deploy gate without auditing legacy rows first.
- **Mechanism and observable signal:** New writes are enforced immediately, while historical violating rows stay hidden until `VALIDATE CONSTRAINT` runs its `SHARE UPDATE EXCLUSIVE` scan and aborts with `ERROR: check constraint ... is violated by some row` (or foreign-key violation), leaving `pg_constraint.convalidated = false` and keeping the planner from trusting the constraint for predicate pruning.
- **Production practice and trade-off:** Query for offending historical rows and repair them before invoking `VALIDATE CONSTRAINT`, and monitor `pg_constraint` for `convalidated = false`; two-phase validation avoids a long lock against writes at the cost of a brief window where legacy data does not yet satisfy the invariant.

**Case 2: `TOAST` amplification on wide `jsonb` or `text` columns updated repeatedly**

- **Naive assumption / failure mode:** Engineers keep a large `jsonb` document in one column and change a single key in it many times, expecting PostgreSQL to store only the difference.
- **Mechanism and observable signal:** An update that leaves the toasted column alone reuses its chunks, but any change inside the value writes the whole value again as new chunks in `pg_toast_<oid>`, inflating table total size (`pg_total_relation_size`) far past `pg_relation_size`, while `pglz` compression burns backend CPU on already compressed binaries.
- **Production practice and trade-off:** Move frequently changed fields out of the document into columns of their own, switch pre-compressed payloads to `SET STORAGE EXTERNAL`, and use `COMPRESSION lz4` for fast variable text; more columns make the schema less flexible, but save WAL volume and CPU time.

## Expert and Niche Boundary Cases

- **NaN and floating-point drift in financial columns — Trigger:** Binary `float8` stores base-10 decimals such as `0.1` and `0.2`, or `numeric` accepts `'NaN'::numeric` when unchecked. **Observable signal:** Equality assertions like `(0.1::float8 + 0.2::float8) = 0.3::float8` evaluate `false`; `'NaN'` silently sorts higher than all finite `numeric` values and breaks aggregates unless filtered. **Blast radius:** Silent ledger penny drift and misordered financial reports. **Decision/containment rule:** Store monetary amounts as `numeric(p, s)` with explicit `CHECK (amount <> 'NaN'::numeric AND amount >= 0)` constraints where appropriate. Proof: [`../examples/02-modeling-constraints.test.ts`](../examples/02-modeling-constraints.test.ts) › `"float8 0.1 + 0.2 diverges from 0.3 while numeric evaluates exact equality"` — asserts `(0.1::float8 + 0.2::float8) = 0.3::float8` is `false` while the `numeric` expression is `true`.
- **Unvalidated constraint blocks planner optimization — Trigger:** A constraint remains `NOT VALID` (`convalidated = false`) after creation because historical rows were not cleaned before validation. **Observable signal:** New violating inserts fail immediately, `pg_constraint.convalidated` reports `false`, and `VALIDATE CONSTRAINT` raises `violated by some row`. **Blast radius:** Constraint exclusion/pruning cannot rely on the rule, and legacy invalid data stays live in queries and replicas. **Decision/containment rule:** Treat `convalidated = false` as an incomplete migration alert and run cleanup + `VALIDATE CONSTRAINT` under `lock_timeout`. Proof: [`../examples/02-modeling-constraints.test.ts`](../examples/02-modeling-constraints.test.ts) › `"NOT VALID check constraint allows pre-existing violation while blocking new violating inserts"` — asserts `convalidated` is `false`, new negative inserts fail, and `VALIDATE CONSTRAINT` rejects the pre-existing violating row.
- **PostgreSQL 18 `VIRTUAL` generated column direct write rejection — Trigger:** Application ORMs send explicit values for columns declared `GENERATED ALWAYS AS (...) VIRTUAL` (or attempt to treat them as stored defaults). **Observable signal:** Writes fail with `cannot insert a non-DEFAULT value into column` and `pg_attribute.attgenerated = 'v'` reports virtual generation. **Blast radius:** Failed bulk inserts or migrations when mixed with ORM schemas that enumerate all table columns. **Decision/containment rule:** Explicitly project non-generated column lists on `INSERT`/`UPDATE` and use expression indexes when querying virtual columns selectively. Proof: [`../examples/02-modeling-constraints.test.ts`](../examples/02-modeling-constraints.test.ts) › `"PostgreSQL 18 virtual generated column computes on read and rejects direct inserts"` — asserts read-time calculation returns `50` and inserting an explicit value into `total` rejects with `/cannot insert a non-DEFAULT value/i`.
- **Rolled-back transactions leave permanent identity gaps — Trigger:** Concurrent or failing transactions call `nextval()` / insert into `GENERATED ALWAYS AS IDENTITY` and abort before commit. **Observable signal:** Subsequent committed rows skip numeric IDs (for example `1` followed by `3`) with no catalog error. **Blast radius:** Breaks legal invoice or audit regulations that erroneously assume contiguous database primary keys. **Decision/containment rule:** Use identity columns for surrogate uniqueness only; implement gapless numbering via a serialized counter table (`FOR UPDATE`) scoped to a narrow document-issuance transaction. Proof: [`../examples/02-modeling-constraints.test.ts`](../examples/02-modeling-constraints.test.ts) › `"aborted transaction does not recycle allocated sequence values leaving a permanent gap"` — asserts row IDs are `[1, 3]` after an aborted transaction between two committed inserts.

## Continuity

- **Previous module:** [Module 01: Architecture, Process Model, Memory & Storage Anatomy](01-architecture-process-memory-and-storage.md)
- **Next module:** [Module 03: SQL Querying, Filtering, Joins & Mutations](03-sql-querying-filtering-and-joins.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 2 (physical data types, TOAST, and integrity constraints).
- **More about the theory,** optional reading: [data-systems · Module 01 §2: Normalization Theory: Functional Dependencies to BCNF](../../../architecture/data-systems/modules/01-data-models-and-query-languages.md#2-normalization-theory-functional-dependencies-to-bcnf), about relational normalization theory. This track adds PostgreSQL's `numeric`, `timestamptz`, `uuidv7()`, TOAST, `VIRTUAL` generated columns, and `WITHOUT OVERLAPS`.

---

## Interview Drill

<details><summary>1. Why does an unindexed foreign key column represent a severe availability risk on high-throughput database clusters?</summary>

When a row in the parent table is deleted or has its primary key updated, PostgreSQL must ensure referential integrity by checking whether referencing child rows exist. Without an index on the child table's foreign key column, the planner must execute a full sequential scan over the entire child table. The scan runs once for every deleted parent row, so a `DELETE` of 1,000 parents reads the child table 1,000 times. The child table takes only a `ROW SHARE` lock (or `ROW EXCLUSIVE` with `CASCADE`), so other writes to it go on. What hurts is the time: the statement runs for minutes, keeps its parent rows locked, makes inserts that refer to them wait and holds a connection.

More in [5. Constraint Architecture & Production Safety](#5-constraint-architecture--production-safety).

</details>

<details><summary>2. Explain how UUIDv7 eliminates the index fragmentation and write amplification caused by UUIDv4.</summary>

UUIDv4 is 128 bits of pseudo-random data. In a B-tree index, randomly distributed keys are inserted uniformly across all existing leaf pages. Once an index exceeds `shared_buffers`, almost every insert requires loading a different 8KB leaf page from disk, causing massive random I/O and frequent B-tree page splits. In contrast, UUIDv7 encodes a 48-bit millisecond Unix timestamp in its most significant bits. New keys are monotonically increasing, meaning new index entries consistently append to the rightmost leaf page of the B-tree. This preserves spatial and temporal cache locality, eliminates random disk reads, and drastically reduces page splitting.

More in [2. Advanced Data Types: Representation & Storage Mechanics](#2-advanced-data-types-representation--storage-mechanics).

</details>

<details><summary>3. What is the two-step pattern for adding a foreign key or check constraint to a multi-million-row production table without downtime?</summary>

1. Execute `ALTER TABLE ... ADD CONSTRAINT ... NOT VALID;`. The lock (`SHARE ROW EXCLUSIVE` on both tables for a foreign key, `ACCESS EXCLUSIVE` for a check) is held only for the catalog change. The rule applies to all later writes, existing rows are not checked.
2. Execute `ALTER TABLE ... VALIDATE CONSTRAINT ...;`. This scans the table to verify existing rows against the constraint, but only acquires a `SHARE UPDATE EXCLUSIVE` lock. This lock allows concurrent `SELECT`, `INSERT`, `UPDATE`, and `DELETE` operations, preventing production service disruptions.

More in [5. Constraint Architecture & Production Safety](#5-constraint-architecture--production-safety).

</details>

<details><summary>4. What are the four TOAST storage strategies and how do you configure them?</summary>

1. `PLAIN`: Disables compression and out-of-line storage; data must fit on the 8KB page.
2. `EXTENDED`: Enables compression and out-of-line storage in the TOAST table (default for variable types like `text` and `jsonb`).
3. `EXTERNAL`: Enables out-of-line storage but disables compression (ideal for pre-compressed assets like images or encrypted blobs).
4. `MAIN`: Compresses inline, moving out-of-line only as a last resort. Strategies are configured per column via `ALTER TABLE tbl ALTER COLUMN col SET STORAGE <STRATEGY>;`.

More in [3. TOAST: Physical Storage & Compression Strategies](#3-toast-physical-storage--compression-strategies).

</details>

<details><summary>5. Why can you not guarantee a gapless sequence using PostgreSQL sequences or identity columns?</summary>

PostgreSQL sequences optimize for high concurrency because `nextval()` is not part of the transaction and holds no lock until commit. If Transaction A calls `nextval()`, receives ID `100`, and subsequently rolls back, that value is permanently discarded and cannot be recycled without blocking other transactions. With `CACHE`, each session reserves several values, and the unused ones are lost when the session ends. A crash can also skip values. True gapless sequences require explicit serialization locking via `UPDATE sequence_table SET current_number = current_number + 1 RETURNING current_number` in the same transaction, which forces serial single-threaded execution.

More in [7. Identity Columns vs. Sequences](#7-identity-columns-vs-sequences).

</details>

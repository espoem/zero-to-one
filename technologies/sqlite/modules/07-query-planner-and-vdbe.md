# Module 07: The Query Planner and the VDBE

Every SQL statement SQLite runs is first compiled into a **bytecode program** for the Virtual DataBase Engine (VDBE). The program is chosen by a cost-based **query planner**, the "Next-Generation Query Planner" (NGQP) since 3.8.0 (2013). Reading both outputs is a core skill: `EXPLAIN QUERY PLAN` says _which_ access paths were chosen, and `EXPLAIN` says _exactly what the engine will do_. This module teaches both, states the precise rules that decide whether an index can be used, and shows how statistics (`ANALYZE`, `sqlite_stat1`, `sqlite_stat4`, `PRAGMA optimize`) change the plan.

> **More about the theory,** optional reading. You do not need it for this track. Index theory (clustered vs secondary, composite ordering, skip-scan in general) is in [data-systems Module 03 § 1](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#1-classical-index-architecture-clustered-unclustered-and-composite). A full cost-model treatment for PostgreSQL is in [technologies/postgres Module 07](../../postgres/modules/07-query-planning-cost-model-and-tuning.md). Here: the SQLite realisation and its rules.

Proofs: [`examples/ts/07-query-planner-and-vdbe.test.ts`](../examples/ts/07-query-planner-and-vdbe.test.ts) (21 tests, most over a 5,000-row `orders` table).

---

## 1. From SQL to bytecode

The code generator walks the parse tree and emits VDBE instructions. For a `SELECT` with a `WHERE` clause, the critical step is **WHERE-clause analysis** (`where.c`):

1. Split the `WHERE` into AND-connected **terms**.
2. For each term, record which tables it constrains and whether it has an indexable form (`column op expression`).
3. For each table, enumerate candidate **access paths**: full scan, rowid lookup or range, each usable index (equality prefix plus at most one range), automatic indexes, OR-by-union.
4. Let the NGQP pick a **join order and an access path per table** that minimise estimated cost.
5. Emit nested loops, one per table, in that order, with the chosen cursor operations.

```mermaid
flowchart TD
    SQL["SQL Query Text"] --> Parser["Lemon Parser & AST"]
    Parser --> WhereAnalysis["WHERE-Clause Analyzer (where.c)"]
    Stats["Statistics (sqlite_stat1 / stat4)"] --> NGQP["Next Generation Query Planner (NGQP)"]
    WhereAnalysis --> NGQP
    NGQP -->|"Optimal Loop Order & Access Paths"| CodeGen["Code Generator"]
    CodeGen --> VDBE["VDBE Bytecode Array"]
    VDBE --> Execution["VDBE Engine (sqlite3_step)"]
    Execution -->|"Cursor Seeks & Scans"| BTree["B-Tree & Pager Layer"]
```

SQLite executes joins **only as nested loops**. There is no hash join and no merge join in the core. Fast joins therefore depend on a key or an index on the inner table's join column, or on an automatic index that SQLite builds for the duration of the statement (§ 5).

---

## 2. The VDBE

### 2.1 Model

The VDBE is a **register-based** virtual machine ([opcode.html](https://www.sqlite.org/opcode.html)). A program is an array of instructions, each with an opcode and up to five operands `P1`–`P5` (`P4` may be a string, a function pointer, a key description and so on). Registers hold SQL values. **Cursors** are open handles on B-trees: a table cursor iterates rowids, an index cursor iterates keys.

```sql
EXPLAIN SELECT a FROM t;
```

| addr | opcode | p1 | p2 | p3 | Meaning |
| --- | --- | --- | --- | --- | --- |
| 0 | `Init` | 0 | 7 | 0 | Jump to 7: the setup code is placed at the end |
| 1 | `OpenRead` | 0 | 2 | 0 | Cursor 0 on the B-tree rooted at page 2 (table `t`) |
| 2 | `Rewind` | 0 | 6 | 0 | Move to the first row; jump to 6 if the table is empty |
| 3 | `Column` | 0 | 0 | 1 | Register 1 ← column 0 of the current row |
| 4 | `ResultRow` | 1 | 1 | 0 | Return register 1 as a row: `sqlite3_step()` returns `SQLITE_ROW` here |
| 5 | `Next` | 0 | 3 | 0 | Advance; loop back to 3 while rows remain |
| 6 | `Halt` | 0 | 0 | 0 | End of program: `SQLITE_DONE` |
| 7 | `Transaction` | 0 | 0 | … | Start a read transaction (SHARED lock or WAL snapshot); check the schema cookie |
| 8 | `Goto` | 0 | 1 | 0 | Back to the loop |

(This listing is the exact output of better-sqlite3 13.2.0 and `node:sqlite`, both with SQLite 3.54.1. Addresses and `p4` details vary between versions, so the test asserts the presence of the opcodes, not their addresses.)

Several design points are visible in this listing:

- **`Transaction` checks the schema cookie** ([Module 04](./04-file-format-and-b-trees.md#2-the-100-byte-header)). If another connection changed the schema since the statement was prepared, the step fails with `SQLITE_SCHEMA` internally and `sqlite3_prepare_v2` statements are **re-prepared automatically**. That is why a prepared statement can suddenly use a new index.
- **`ResultRow` suspends the program.** `sqlite3_step()` returns to the caller in the middle of the loop, so rows are produced lazily: this is the iterator in `stmt.iterate()`.
- **`Column` decodes the record lazily**, walking serial types as described in [Module 04 § 5.2](./04-file-format-and-b-trees.md#52-records). Selecting fewer columns does less decoding.

### 2.2 Access patterns in bytecode

| Pattern | Characteristic opcodes | Proven |
| --- | --- | --- |
| Full table scan | `OpenRead` table, `Rewind` / `Next` | yes |
| Rowid lookup | `SeekRowid` (no loop) | yes |
| Index search, then table | two `OpenRead` (index and table), `SeekGE`/`SeekLE`, `IdxGT`/`IdxLT`, `DeferredSeek` | yes: 2 cursors |
| Covering index | one `OpenRead` on the index only; `Column` reads from the index cursor | yes: 1 cursor |
| Sorting | `SorterOpen`, `SorterInsert`, `SorterSort`, `SorterData` | – |
| Automatic index | `OpenAutoindex`, `IdxInsert` on the first pass of the outer loop (`Once`) | – |
| Bloom filter (3.38+) | `FilterAdd`, `Filter` | – |

better-sqlite3 13 adds `db.explain()` and `statement.toString()` helpers. With the `bytecode()` and `tables_used()` table-valued functions (compile option `SQLITE_ENABLE_BYTECODE_VTAB`), the program can be queried with SQL; neither Node binding enables that option.

---

## 3. Reading EXPLAIN QUERY PLAN

`EXPLAIN QUERY PLAN` ([eqp.html](https://www.sqlite.org/eqp.html)) returns a tree of `(id, parent, notused, detail)` rows. The `detail` vocabulary:

| Detail text | Meaning |
| --- | --- |
| `SCAN t` | Full scan of the table B-tree. |
| `SCAN t USING INDEX i` / `USING COVERING INDEX i` | Full scan in index order (for `ORDER BY`), possibly without touching the table. |
| `SEARCH t USING INDEX i (a=? AND b>?)` | Seek with an equality prefix and one range on the index. |
| `SEARCH t USING COVERING INDEX i (...)` | As above; the index contains every needed column, so the table is not read. |
| `SEARCH t USING INTEGER PRIMARY KEY (rowid=?)` | Direct B+tree lookup by rowid. |
| `SEARCH t USING INDEX i (ANY(a) AND b=?)` | **Skip-scan**: iterate the distinct values of `a`, seek `b` in each (§ 7.3). |
| `SEARCH t USING AUTOMATIC COVERING INDEX (c=?)` | An index built for this statement only (§ 5). |
| `USE TEMP B-TREE FOR ORDER BY` / `GROUP BY` / `DISTINCT` | An explicit sort; no index supplied the order. |
| `MULTI-INDEX OR` | Each OR branch uses its own index; the rowids are unioned. |
| `MATERIALIZE x` / `CO-ROUTINE x` | A subquery or CTE computed into a temp table, or run as a co-routine that yields rows on demand. |
| `CORRELATED SCALAR SUBQUERY` | A subquery re-evaluated per outer row. |
| `BLOOM FILTER ON t (c=?)` | A Bloom filter that skips inner-loop seeks that cannot match. |

The lines appear in **loop nesting order**: the first table listed is the outer loop. The CROSS JOIN test reads the join order straight from that list.

---

## What an index costs and saves

An index is a second, sorted copy of some columns, and each entry points to a row. In SQLite it is a B-tree whose entries end with the rowid ([Module 04](./04-file-format-and-b-trees.md#4-table-btrees-and-index-b-trees)). A phone book sorted by surname and first name shows what it can do:

- **Seek**: find all rows with one surname, because they stand together. A range works too: all names from "Ka" to "Kz".
- **No seek**: find all people with one first name. They are spread over the whole book, so you must read all of it (a **scan**).
- **Order**: read the entries in sorted order without a sort step.

The price has two parts. Every `INSERT` and `DELETE`, and every `UPDATE` of an indexed column, must also change the index. And a seek that finds many rows needs one more lookup in the table for each of them, on pages far apart. If a condition matches a large part of the table, a scan is faster. The share of rows that a condition keeps is its **selectivity**, and the planner estimates it from statistics (§ 7).

---

## 4. When can an index be used?

### 4.1 Indexable terms

A `WHERE` term can drive an index only if it has one of these forms, where _column_ is a column of the index (or the exact indexed expression), and _expr_ does not reference the same table ([optoverview § 2](https://www.sqlite.org/optoverview.html)):

```text
column = expr      column IS expr     column IN (list or subquery)
column > expr      column >= expr     column < expr     column <= expr
column BETWEEN expr AND expr          column IS NULL
column LIKE pattern / column GLOB pattern   (only under the § 6 conditions)
```

### 4.2 The prefix rule for composite indexes

For an index on `(c1, c2, …, cn)`, a single seek can use:

- **equality** (`=`, `IS`, `IN`) on a **leftmost prefix** `c1 … ck`, then
- **at most one range** (`<`, `>`, `BETWEEN`, prefix `LIKE`) on `ck+1`;

after the range, further columns cannot narrow the seek, although they can still be checked from the index without reading the table. The test shows `(customer, created)` used for `customer = ? AND created > ?`, used as a _covering_ index for `SELECT created … WHERE customer = ?`, and not used for `created > ?` alone, which is a scan. The only exception to the prefix rule is a skip-scan with statistics (§ 7.3).

<!-- algorithm: COMPOSITE-ACCESS-PATH lib=../examples/ts/lib/07-plan-tuning.ts#compositeAccessPath -->

```text
COMPOSITE-ACCESS-PATH(index, equalities, range)
  1  prefix ← ∅; i ← 1
  2  while i ≤ |index| and index[i] ∈ equalities
  3      // invariant: prefix is the longest leftmost equality prefix consumed so far
  4      prefix.append(index[i]); i ← i + 1
  5  if i ≤ |index| and range = index[i]: return (prefix, index[i])
  6  return (prefix, none)
```

**Optimizations:** scanning the index columns once takes O(k) time for a k-column index and O(k) output space, and yielding at most one range column after the equality prefix matches SQLite's single-range seek rule; the trade-off is that range predicates after the first range are only index filters, never seek bounds. Implemented in [`../examples/ts/lib/07-plan-tuning.ts`](../examples/ts/lib/07-plan-tuning.ts) and tested against the prefix-rule cases.

### 4.3 Conditions that silently disable an index

| Cause | Example | Fix | Proven |
| --- | --- | --- | --- |
| A function or arithmetic on the column | `lower(email) = ?`, `total + 0 = ?` | An **expression index** on exactly that expression | yes |
| Unary `+` | `+customer = ?` | Intentional: it is SQLite's documented way to _disqualify_ an index | yes |
| Collation mismatch | `name = ? COLLATE NOCASE` vs a BINARY index | Index with the same collation | via LIKE tests |
| Affinity mismatch the planner cannot resolve | TEXT column `s = CAST(? AS INTEGER)`, or a join of a TEXT column with an INTEGER column | Store both sides with the same type, or cast the other side to TEXT | yes |
| `OR` across columns without an index on each | `a = ? OR b = ?` with only `a` indexed | Index both (`MULTI-INDEX OR`, proven), or rewrite as `UNION` | yes |
| Partial index predicate not implied | index `WHERE status = 'open'`, query without that term | Repeat the predicate in the query, literally | yes |
| `NOT INDEXED` | `FROM orders NOT INDEXED` | Intentional | yes |

The partial-index rule deserves precision. The planner proves that the query's `WHERE` **implies** the index's `WHERE` using simple syntactic rules: the term must appear in the query as written (`status = 'open'`), or as a narrower form of `IS NOT NULL` and a few similar shapes. It does not do general theorem proving, so write the constant into the query. SQLite can also look at a bound value (`status = ?` bound to `'open'`), but then the plan changes with the value (proven), and it never does so with the QPSG option. In exchange, a partial index can be tiny: the test's index over 100 of 5,000 rows fits in at most two pages.

### 4.4 Covering indexes

When an index contains every column the query reads, the table B-tree is never opened (proven at the bytecode level: one cursor instead of two). SQLite has no `INCLUDE` clause; add the extra columns to the end of the index key instead (not in a `UNIQUE` index, where they would change the constraint). A rowid table's index always carries the rowid, so `SELECT id … WHERE indexed_col = ?` with `id INTEGER PRIMARY KEY` is always covering.

---

## 5. Joins, automatic indexes and Bloom filters

Because joins are nested loops, an inner table without a usable index would be scanned once per outer row, O(N·M). If the planner estimates that building a temporary index first is cheaper, it creates an **automatic index** on the join column for the duration of the statement, shown as `AUTOMATIC COVERING INDEX` or `AUTOMATIC PARTIAL COVERING INDEX` (proven). `PRAGMA automatic_index = OFF` disables them (proven). Seeing an automatic index in a frequent query is a strong hint that a permanent index is missing: you pay for the build on every execution.

Since 3.38.0 the planner may also build a **Bloom filter** on an inner table's join keys, so that the inner loop can skip seeks for outer rows that cannot match. It appears as `BLOOM FILTER ON` in the plan. It mostly helps star-schema queries with selective dimension filters.

**Join order.** The NGQP models join ordering as a shortest-path problem over a graph of partial plans and keeps only the best few partial paths at each step, a bounded search, rather than enumerating every permutation ([queryplanner-ng](https://www.sqlite.org/queryplanner-ng.html)). Two documented controls exist:

- `CROSS JOIN` is never reordered: the left table is always outside the right one (proven).
- `likelihood(expr, p)`, `unlikely(expr)` and `likely(expr)` tell the planner the selectivity of a term without changing its value.

---

## 6. The LIKE and GLOB optimisation

`name LIKE 'abc%'` can be rewritten into a range, `name >= 'abc' AND name < 'abd'`, and served by an index, but only when every one of these conditions holds ([optoverview § 5](https://www.sqlite.org/optoverview.html#the_like_optimization)):

1. The left-hand side is an indexed column with **TEXT affinity**.
2. The right-hand side is a string literal, or a parameter bound to a string, that **does not begin with a wildcard**. `'%abc'` always scans (proven).
3. The `ESCAPE` clause, if any, follows the documented restrictions.
4. **Collation matches the operator's case sensitivity**:
   - `LIKE` is case-insensitive by default, so the index must use `COLLATE NOCASE` (proven: `SEARCH q USING COVERING INDEX q_nocase (name>? AND name<?)`);
   - `GLOB` is case-sensitive, so it uses a `BINARY` index (proven);
   - with `PRAGMA case_sensitive_like = ON`, `LIKE` becomes case-sensitive and uses the `BINARY` index (proven), but that pragma is **deprecated** and changes semantics for the whole connection.
5. The `LIKE` operator has not been overridden by an application-defined `like()` function. ICU builds override it, which disables the optimisation.

The common bug: a `TEXT` column with the default BINARY index, queried with `LIKE 'prefix%'`, scans the whole table (proven: `SCAN p`). Either declare the column or the index `COLLATE NOCASE`, or query with `GLOB 'prefix*'` when case-sensitive matching is acceptable. For substring or word search, `LIKE '%term%'` cannot use any B-tree index; use FTS5 ([Module 08](./08-extensions-fts5-rtree-and-virtual-tables.md#2-fts5-full-text-search)).

---

## 7. Statistics

### 7.1 ANALYZE and `sqlite_stat1`

Without statistics, the NGQP uses built-in guesses (for example, that an equality on an indexed column matches about 10 rows). `ANALYZE` scans indexes and stores one row per index in `sqlite_stat1`:

```text
tbl     idx                      stat
orders  orders_status_customer   5000 2500 10
                                 │    │    └ average rows per distinct (status, customer)
                                 │    └ average rows per distinct status
                                 └ rows in the index
```

The test checks those exact numbers: 5,000 rows, 2,500 per status (2 statuses), and at most 10 per pair.

#### Selectivity math in `sqlite_stat1` and `sqlite_stat4`

The `stat` column in `sqlite_stat1` contains integers `nRow a0 a1 ... aN`:

- `nRow`: total rows in the index B-tree.
- `a0`: integer average `nRow / distinct(col0)`, the estimated rows matched by `WHERE col0 = ?`.
- `ai`: integer average rows matching a given prefix of `i + 1` columns.

When compiled with `SQLITE_ENABLE_STAT4` (enabled in better-sqlite3), `ANALYZE` samples up to ~24 representative keys across the index and stores histogram boundary records in `sqlite_stat4` with columns `(tbl, idx, nEq, nLt, nDLt, sample)`:

- `sample`: serialized binary image of the sampled index key.
- `nEq`: array of integers; `nEq[i]` is the exact row count matching the first `i + 1` columns of `sample`.
- `nLt`: array of integers; `nLt[i]` is the count of rows whose first `i + 1` columns are strictly less than `sample`.
- `nDLt`: array of integers; `nDLt[i]` is the count of distinct prefix values strictly less than `sample`.

When planning an equality predicate `WHERE col0 = ?` with literal value $V$:

1. Binary search identifies adjacent samples $S_k$ and $S_{k+1}$ such that $S_k \le V < S_{k+1}$.
2. If $V = S_k$, the estimated selectivity is exact: $\text{Est} = nEq_k[0]$.
3. If $V$ is not a sample, the planner uses one average for all keys that are not samples (`aAvgEq`): the rows outside the samples divided by the distinct keys outside the samples. For a range such as `col0 > V` it also assumes that $V$ lies one or two thirds into the gap between the two samples (`whereKeyStats()` in `where.c`).

This histogram math allows the planner to recognize non-uniform skew (for example, a status column where 99.9% of rows are `'completed'` and only 0.1% are `'failed'`), choosing index seeks for rare keys and full table scans for common keys.

### 7.2 PRAGMA optimize

`ANALYZE` on a large database is expensive and its results go stale. The [recommended pattern](https://www.sqlite.org/lang_analyze.html#autoanalyze) since 3.46 is:

```sql
PRAGMA optimize = 0x10002;   -- right after opening a long-lived connection (0x10000 = consider all tables)
PRAGMA optimize;             -- periodically (e.g. hourly) and/or just before closing a connection
PRAGMA analysis_limit = 400; -- optional: approximate ANALYZE by sampling about 400 rows per index
```

`PRAGMA optimize` runs `ANALYZE` only on tables whose statistics are missing or appear stale, based on what queries the connection has run and on row-count changes. The test shows it creating `sqlite_stat1` on a table that had none.

### 7.3 Skip-scan

With statistics showing that the leading column of an index has **few distinct values**, the planner can use the index even without a constraint on that column. It iterates each distinct leading value and seeks the second column within it. The test proves the switch: before `ANALYZE` the query `WHERE customer = 7` scans; after `ANALYZE` the plan is `ANY(status) AND customer=?` on `(status, customer)`. Skip-scan is never used without statistics, which is one more reason to run `PRAGMA optimize`.

### 7.4 Statistics as a liability

Statistics are data, so they can be wrong. The negative test hand-edits `sqlite_stat1` (and deletes the STAT4 samples, which would otherwise take precedence) so that `status` looks unique and `customer` looks unselective. After reloading with `ANALYZE sqlite_schema`, the planner switches to the `status` index, a plan that reads half the table. The same thing happens naturally when statistics were collected on an empty or very different dataset (for example, `ANALYZE` in a migration before the data load). Two defences exist:

- run `PRAGMA optimize` routinely, so statistics follow the data;
- for applications that need **plan stability**, the compile-time option `SQLITE_ENABLE_QPSG` (query planner stability guarantee) makes the plan depend only on the schema and statistics, not on bound parameter values, and you can ship a fixed `sqlite_stat1` with the application.

---

## 8. Subqueries, views and CTEs

The planner rewrites before it plans:

- **Flattening.** A subquery in `FROM` (or a view, or a CTE used once) is merged into the outer query when the documented flattening conditions hold, so indexes on the underlying tables become usable.
- **Co-routines.** When it cannot flatten, it may run the subquery as a co-routine that yields rows to the outer loop on demand (`CO-ROUTINE` in the plan), instead of materialising it.
- **Push-down.** `WHERE` terms of the outer query are pushed into a subquery that cannot be flattened, when that is valid.
- **`IN (subquery)`** usually becomes an ephemeral index probed per outer row. Since 3.54.0, a `DISTINCT` inside such a subquery is ignored as redundant.

`AS MATERIALIZED` and `AS NOT MATERIALIZED` override these decisions for CTEs ([Module 03](./03-sql-dialect-and-features.md#22-materialisation-hints)).

---

## 9. Then vs now

| Version | Change | Practical effect |
| --- | --- | --- |
| 3.8.0 (2013) | Next-Generation Query Planner | Better join orders; occasional plan changes on upgrade. |
| 3.8.1 | `sqlite_stat4` replaces `sqlite_stat3` | Per-value selectivity; needs `SQLITE_ENABLE_STAT4`. |
| 3.18.0 (2017) | `PRAGMA optimize` | Cheap, incremental statistics maintenance. |
| 3.32.0 | `analysis_limit` | Approximate `ANALYZE` on large tables. |
| 3.38.0 | Bloom filters in joins | Faster star joins. |
| 3.46.0 | `PRAGMA optimize` improvements: automatic analysis limit, bit `0x10000` to check all tables, re-analysis of tables without statistics | Recommended pattern becomes `optimize = 0x10002` at open. |
| 3.48.0 | Better `EXPLAIN QUERY PLAN` output for covering indexes | Plan text changed slightly; do not assert exact strings across versions. |
| 3.49.0 | Planner improvements for `WITHOUT ROWID` tables and star-schema joins | – |
| 3.54.0 | Expression indexes not updated when the indexed value is unchanged; `expr OR TRUE` / `OR FALSE` simplification; `DISTINCT` ignored in `IN (SELECT …)`; faster `UNION … LIMIT 1` | Cheaper `UPDATE`s on tables with expression indexes. |
| 3.55.0 | A new join optimization ("tree-tracker"); partial indexes can be covering in more cases; faster `LIKE`, `GLOB` and `MATERIALIZED` CTEs | Compare the plans of your slow queries after the upgrade. |

Plan output is **not a stable interface**. Tests that pin exact `EXPLAIN QUERY PLAN` strings break on upgrades; assert on the stable parts (`SCAN` vs `SEARCH`, the index name), as this track's tests do with regular expressions.

---

## 10. A tuning procedure

```text
TUNE(query)
  1  run EXPLAIN QUERY PLAN; note every SCAN, TEMP B-TREE and AUTOMATIC INDEX
  2  for each SCAN of a large table: is there an indexable term (§ 4.1)? if not, why not (§ 4.3)?
  3  design an index: equality columns first, then the ORDER BY columns or the one range column (after a range,
     the index no longer delivers the order of a later column),
     then the remaining selected columns if the index should cover the query
  4  for a fixed condition that keeps few rows: consider a partial index
  5  run PRAGMA optimize (or ANALYZE) so the planner knows the new index's selectivity
  6  re-run EXPLAIN QUERY PLAN and measure (CLI: .timer on; code: wall time over many runs)
  7  check the write cost: every full index adds a B-tree write per INSERT, DELETE and UPDATE of its columns
```

The CLI's `.expert` command automates steps 2–3 by proposing indexes for a query.

#### Worked query tuning walkthrough: unindexed scan vs index seek with deferred seek

Consider an events table in an audit logging service:

```sql
CREATE TABLE events (
  id INTEGER PRIMARY KEY,
  tenant_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);
```

We execute a query filtering by tenant and status, ordered by creation timestamp:

```sql
SELECT payload FROM events
WHERE tenant_id = 42 AND status = 'active'
ORDER BY created_at DESC
LIMIT 10;
```

##### Before optimization (unindexed full-table scan)

Without an index covering the filtered predicates, `EXPLAIN QUERY PLAN` reports:

```text
QUERY PLAN
|--SCAN events
`--USE TEMP B-TREE FOR ORDER BY
```

The corresponding VDBE bytecode program (`EXPLAIN`) executes a full table scan and intermediate memory sort:

- `OpenRead` opens a table cursor on `events`.
- `Rewind` repositions to the first record in the table B-tree.
- `Column` extracts `tenant_id` and `status` for every row, evaluating filter predicates via conditional jump instructions.
- `OpenEphemeral` opens a temporary B-tree with the key `created_at DESC`; `IdxInsert` adds a passing row.
- Because of `LIMIT 10`, the tree keeps only the ten best rows: `Last`, `IdxLE` and `Delete` drop the worst one when a better row arrives. Without a `LIMIT`, SQLite uses `SorterOpen`, `SorterInsert` and `SorterSort` instead.
- `Sort` and `Next` then read the tree in order and emit each row via `ResultRow`.

##### Index optimization

We create a composite descending index matching the equality columns followed by the sort order:

```sql
CREATE INDEX idx_events_search ON events (tenant_id, status, created_at DESC);
```

##### After optimization (index seek with DeferredSeek)

`EXPLAIN QUERY PLAN` verifies that the full scan and temporary sorter B-tree are eliminated:

```text
QUERY PLAN
`--SEARCH events USING INDEX idx_events_search (tenant_id=? AND status=?)
```

`EXPLAIN` on SQLite 3.54.1 shows how cursors and seeks interact (setup opcodes without the seek are left out):

| addr | opcode | p1 | p2 | p3 | p4 | Meaning |
| --- | --- | --- | --- | --- | --- | --- |
| 2 | `Integer` | 10 | 1 | 0 | – | Put the `LIMIT` into register 1 |
| 3 | `OpenRead` | 0 | 2 | 0 | 5 | Open table cursor 0 on `events` (B-tree root page 2) |
| 4 | `OpenRead` | 2 | 3 | 0 | k(4,,,-,) | Open index cursor 2 on `idx_events_search` (B-tree root page 3) |
| 7 | `SeekGE` | 2 | 14 | 2 | 2 | Binary search index cursor 2 (key in registers 2 and 3) to the first key where `tenant_id = 42 AND status = 'active'` |
| 8 | `IdxGT` | 2 | 14 | 2 | 2 | Check if index cursor 2 has advanced beyond the equality prefix; if so, jump to addr 14 (break loop) |
| 9 | `DeferredSeek` | 2 | 0 | 0 | – | Record intent to seek table cursor 0 to the rowid of index cursor 2, postponing physical I/O |
| 10 | `Column` | 0 | 4 | 4 | – | Seek table cursor 0 only upon accessing column 4 (`payload`), reading it into register 4 |
| 11 | `ResultRow` | 4 | 1 | 0 | – | Yield row containing register 4 to caller via `sqlite3_step()` |
| 12 | `DecrJumpZero` | 1 | 14 | 0 | – | Decrement `LIMIT` counter (register 1); jump to addr 14 when 0 rows remain |
| 13 | `Next` | 2 | 8 | 0 | – | Advance index cursor 2 to the next entry; loop back to addr 8 |
| 14 | `Halt` | 0 | 0 | 0 | – | Execution finished (`SQLITE_DONE`) |

Mechanics of key opcodes in this pipeline:

- **`SeekGE` and `IdxGT`**: `SeekGE` executes a binary search to find the lower bound of the index range. In each iteration, `IdxGT` verifies that the index cursor has not stepped past the upper prefix boundary, terminating the scan without examining irrelevant records.
- **`DeferredSeek`**: Postpones seeking the main table B-tree until opcode `Column` accesses a field not present in the index. If all fields are satisfied by the index (a covering index), `DeferredSeek` and the table cursor `OpenRead` are eliminated entirely.
- **Sorter elimination**: Because `idx_events_search` stores records pre-sorted in the requested order (`created_at DESC`), the query engine needs no temporary B-tree and no sort, streaming rows directly to the caller with $O(1)$ memory.

---

## 11. Production failure modes

1. **`LIKE 'prefix%'` scans** because the index is BINARY. Proven.
2. **Function-wrapped columns** (`date(created)`, `lower(email)`) defeat an index on the plain column. Proven.
3. **Partial index ignored** because the query states the predicate differently or binds it as a parameter.
4. **Statistics collected before the data load**, or hand-edited, mislead the planner. Proven.
5. **No statistics at all**, so skip-scan is never chosen (proven) and join orders rest on fixed guesses.
6. **Automatic indexes on hot queries**, rebuilt on every execution.
7. **Unindexed foreign-key columns** make cascades and joins quadratic ([Module 02](./02-type-system-and-schema.md#61-index-the-child-column)).
8. **Over-indexing.** Each index slows every write and enlarges the WAL; an index nobody uses is pure cost.
9. **Asserting exact plan strings in tests**, which break on upgrades.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Unary `+` silently disqualifies an index "for testing"**

- **Naive assumption / failure mode:** A developer writes `WHERE +customer = ?` to copy a query from a blog or to force a literal parse and expects the same plan as `WHERE customer = ?`.
- **Mechanism and observable signal:** SQLite documents unary `+` as an index-disqualifier; `EXPLAIN QUERY PLAN` flips from `SEARCH ... USING INDEX` to `SCAN`, so a test meant to compare plans measures a full scan.
- **Production practice and trade-off:** Use `NOT INDEXED` on the table or `INDEXED BY` when deliberately testing access paths, and review plan diffs in code review; `+` is compact but easy to mistake for a no-op.

**Case 2: An affinity mismatch makes a comparison unindexable**

- **Naive assumption / failure mode:** A `TEXT` column with an index holds numeric codes, and a query compares it with an `INTEGER` column of another table or with `CAST(? AS INTEGER)`, expecting the index to seek.
- **Mechanism and observable signal:** If one side has numeric affinity, SQLite converts the `TEXT` column to a number for every row. The index is sorted as text, so it cannot serve the seek, and the plan shows `SCAN` (proven). A plain parameter has no affinity: a string bound against an `INTEGER` column is converted once, and the index still works.
- **Production practice and trade-off:** Give both sides of a join the same declared type. Where that is not possible, cast the numeric side to `TEXT`, which keeps the index but no longer matches codes with leading zeros.

**Case 3: `CROSS JOIN` freezes a join order that later data growth outgrows**

- **Naive assumption / failure mode:** A team writes `CROSS JOIN` to stop the planner reordering two tables after one bad plan and never revisits it as the data changes.
- **Mechanism and observable signal:** `CROSS JOIN` forces the left table to be the outer loop regardless of statistics; `EXPLAIN QUERY PLAN` shows the fixed order, and when the left table grows or a better index appears the plan remains frozen and slow.
- **Production practice and trade-off:** Use `CROSS JOIN` only as a deliberate, documented override with a regression test, and prefer `ANALYZE`/`PRAGMA optimize` or `likelihood()` hints so the planner can adapt; hints are transparent but add maintenance burden.

## Expert and Niche Boundary Cases

- **Skip-scan appears only after statistics exist — Trigger:** An index on `(status, customer)` is queried by `customer = 7` without `ANALYZE`, then analyzed. **Observable signal:** Before statistics the plan is `SCAN`; after `ANALYZE` it shows `SEARCH ... ANY(status) AND customer=?`, iterating distinct leading values. **Blast radius:** Databases that never run `ANALYZE`/`PRAGMA optimize` cannot use skip-scan and silently full-scan. **Decision/containment rule:** Run `ANALYZE` after data loads and `PRAGMA optimize` periodically; verify the plan after schema or data-shape changes. Proof: [`../examples/ts/07-query-planner-and-vdbe.test.ts`](../examples/ts/07-query-planner-and-vdbe.test.ts) › `"with statistics showing a low-cardinality first column, the planner uses a skip-scan"` — asserts `SCAN` before `ANALYZE` and the `ANY(status) AND customer=?` plan afterwards.
- **Stale hand-written statistics steer the planner to the wrong index — Trigger:** `sqlite_stat1` is edited so `status` appears unique and `customer` unselective, `sqlite_stat4` samples are deleted, and the stats reload. **Observable signal:** The plan for `status = 'done' AND customer = 7` chooses `orders_status` (reading half the table) instead of the customer index. **Blast radius:** Queries regress by orders of magnitude after statistics are collected on an empty database or corrupted by a migration. **Decision/containment rule:** Collect statistics after loading data, refresh with `PRAGMA optimize` routinely, and use QPSG or a fixed `sqlite_stat1` when plan stability is required. Proof: [`../examples/ts/07-query-planner-and-vdbe.test.ts`](../examples/ts/07-query-planner-and-vdbe.test.ts) › `"negative: hand-written stale statistics can make the planner choose a bad index"` — asserts the plan selects `orders_status` after the doctored stats reload.
- **Case-insensitive `LIKE` needs a NOCASE index — Trigger:** `WHERE name LIKE 'abc%'` runs against a `TEXT` column indexed with the default BINARY collation. **Observable signal:** The plan shows `SCAN p`; the same query on a `COLLATE NOCASE` index shows `SEARCH ... USING COVERING INDEX q_nocase (name>? AND name<?)`, while `GLOB 'abc*'` uses the BINARY index. **Blast radius:** Prefix search silently degrades to full scans. **Decision/containment rule:** Create the index with `COLLATE NOCASE` for case-insensitive `LIKE` (on the column it would also change `=` and `UNIQUE`), or use `GLOB` when case-sensitive matching is acceptable; avoid the deprecated `case_sensitive_like` pragma. Proof: [`../examples/ts/07-query-planner-and-vdbe.test.ts`](../examples/ts/07-query-planner-and-vdbe.test.ts) › `"case-insensitive LIKE needs a NOCASE index; a BINARY index only serves GLOB"` — asserts `SCAN p`, the NOCASE range search and the BINARY GLOB range search.

## Continuity

- **Previous module:** [Module 06: WAL Mode](06-wal-mode.md)
- **Next module:** [Module 08: Extensions, FTS5, R*Tree and Virtual Tables](08-extensions-fts5-rtree-and-virtual-tables.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — ordered route stop 7, query planning and bytecode.
- **More about the theory,** optional reading: [data-systems · Module 03 §1: Classical Index Architecture: Clustered, Unclustered, and Composite](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#1-classical-index-architecture-clustered-unclustered-and-composite) and [postgres · Module 07: Query Planning, Cost Model and Tuning](../../postgres/modules/07-query-planning-cost-model-and-tuning.md) own index and cost-model theory; this track adds SQLite's VDBE, NGQP rules, `sqlite_stat1`/`sqlite_stat4` and `PRAGMA optimize`.

## Interview Drill

<details><summary>1. What is the VDBE, and what does <code>EXPLAIN</code> show that <code>EXPLAIN QUERY PLAN</code> does not?</summary>

A register-based virtual machine that executes a compiled bytecode program per prepared statement, with cursors over B-trees. `EXPLAIN` lists every instruction (`OpenRead`, `SeekGE`, `Column`, `ResultRow`, `Next`…), so you see exactly how many cursors are opened, whether the table is touched for a covering index, where sorting happens, and where the transaction starts. `EXPLAIN QUERY PLAN` only summarises the access paths, the join order and the temporary B-trees. More in [2.1 Model](#21-model).

</details>

<details><summary>2. Given an index on <code>(a, b, c)</code>, which of these use it to seek: <code>a=1 AND c=3</code>; <code>b=2</code>; <code>a=1 AND b>2 AND c=3</code>; <code>a IN (1,2) AND b=3</code>?</summary>

`a=1 AND c=3`: seeks on `a` only; `c` is checked from the index entries. `b=2`: no seek (scan), unless statistics show `a` has few distinct values, in which case a skip-scan is possible. `a=1 AND b>2 AND c=3`: seeks on `a` with a range on `b`; `c` is checked but cannot narrow the seek. `a IN (1,2) AND b=3`: seeks on both, once per IN value. More in [4.2 The prefix rule for composite indexes](#42-the-prefix-rule-for-composite-indexes).

</details>

<details><summary>3. Why does <code>WHERE name LIKE 'ab%'</code> scan even though <code>name</code> is indexed? Give two fixes.</summary>

`LIKE` is case-insensitive by default, so the range rewrite is valid only on an index with NOCASE collation, and the default index is BINARY. Fix: create the index (or declare the column) `COLLATE NOCASE`, or use `GLOB 'ab*'` with the BINARY index if case-sensitive matching is acceptable. The deprecated `case_sensitive_like` pragma also works but changes semantics for the connection. More in [6. The LIKE and GLOB optimisation](#6-the-like-and-glob-optimisation).

</details>

<details><summary>4. What does SQLite do for a join when the inner table has no index on the join column?</summary>

Joins are always nested loops. Without an index, the planner may build an automatic (transient) index on the inner table for the duration of the statement, and since 3.38 it may add a Bloom filter. Otherwise it scans the inner table once per outer row. A recurring automatic index in a hot query means a permanent index is missing. More in [5. Joins, automatic indexes and Bloom filters](#5-joins-automatic-indexes-and-bloom-filters).

</details>

<details><summary>5. What do the numbers in <code>sqlite_stat1.stat</code> mean, and why does STAT4 matter?</summary>

The first number is the number of rows in the index; each following number is the average number of rows that share the same values in the first 1, 2, … columns. STAT4 adds sampled key values with their distributions, so the planner can estimate selectivity for a specific literal (a rare status, for example) instead of using an average that hides skew. More in [7.1 ANALYZE and `sqlite_stat1`](#71-analyze-and-sqlite_stat1).

</details>

<details><summary>6. How should a long-running service keep statistics current?</summary>

Run `PRAGMA optimize = 0x10002` right after opening each long-lived connection, run `PRAGMA optimize` periodically and before closing, and optionally set `analysis_limit` to bound the cost. `optimize` only analyses tables whose statistics are missing or appear stale, so it is cheap to call routinely. More in [7.2 PRAGMA optimize](#72-pragma-optimize).

</details>

<details><summary>7. When is a partial index chosen, and what is its advantage?</summary>

Only when the planner can prove from the query's `WHERE` clause, using simple syntactic rules, that every row the query needs satisfies the index's `WHERE` predicate. Usually that means the same term written literally in the query; with a bound parameter, the plan depends on the bound value. The advantage is size and write cost: an index over 2 % of rows is tiny, fits in cache, and is only maintained when matching rows change. More in [4.3 Conditions that silently disable an index](#43-conditions-that-silently-disable-an-index).

</details>

# Module 06 — Indexing Strategies, Access Methods & Physical Storage

Welcome to **Module 06** of the PostgreSQL curriculum. This module provides an advanced, academically grounded analysis of database indexing and physical access methods in PostgreSQL 19. We examine the Lehman-Yao B-link tree concurrency algorithm, investigate PostgreSQL 18 **B-Tree Skip Scans**, analyze specialized access methods (GiST, SP-GiST, BRIN, Hash, Bloom), evaluate Index-Only Scans and their dependency on the Visibility Map, dissect the operational failure modes of `CREATE INDEX CONCURRENTLY`, and perform index integrity verification using `amcheck`.

> [!NOTE]
> For abstract B-tree, B+ tree, and LSM storage engine mathematics and data structure theory, there is optional reading: [architecture/data-systems](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md). This module covers PostgreSQL's concrete physical implementation, concurrency mechanics, and production operations.

---

## 1. Core Terminology & Concept Definitions

- **Lehman-Yao B-link Tree**: The high-concurrency B-tree variant implemented by PostgreSQL, where internal and leaf pages contain a "high key" and a "right-link" pointer to their right sibling, allowing concurrent searches to navigate page splits without holding locks on parent nodes.
- **B-Tree Skip Scan**: An index scan optimization introduced in PostgreSQL 18 enabling composite multi-column B-tree indexes to efficiently satisfy queries that omit the leading prefix column by hopping across distinct prefix values.
- **Block Range Index (BRIN)**: A lightweight index that stores summary metadata (minimum and maximum values) for contiguous physical ranges of disk pages (default: 128 pages / 1MB), achieving near-zero disk footprint for physically sorted data.
- **Generalized Search Tree (GiST)**: An extensible balanced-tree framework for arbitrary data types that models hierarchical bounding properties (used for ranges, spatial geometries, and nearest-neighbor searches).
- **Space-Partitioned GiST (SP-GiST)**: An index framework supporting non-balanced space-partitioning data structures such as quadtrees, k-d trees, and prefix tries for skewed or non-uniform data.
- **Covering Index (`INCLUDE`)**: A B-tree index that stores additional non-search payload attributes directly in the leaf pages, enabling Index-Only Scans without adding those attributes to the sorting B-tree key hierarchy.
- **Index-Only Scan**: A query execution path where all requested columns are satisfied directly from index leaf pages without fetching the underlying heap table pages, provided the corresponding heap pages are flagged as all-visible in the Visibility Map.
- **`INVALID` Index**: An index left in an inconsistent state when a `CREATE INDEX CONCURRENTLY` command is interrupted by an error, deadlock, or cancellation. It is not used for queries, but can still incur write overhead on every `INSERT` and non-HOT `UPDATE`.

---

## 2. B-Tree Internals: The Lehman-Yao Concurrency Architecture

PostgreSQL's B-tree implementation is based on the seminal 1981 paper by Philip L. Lehman and S. Bing Yao: _"Efficient Locking for Concurrent Operations on B-Trees"_.

```mermaid
flowchart LR
    subgraph LehmanYao["Lehman-Yao B-link Tree Page Split"]
        P1["Leaf Page A<br/>Keys: [10, 20]<br/>High Key: 30"] -->|Right-Link Pointer| P2["Leaf Page B (Split Node)<br/>Keys: [30, 40]<br/>High Key: 50"]
    end

    Search["Concurrent Search for Key 35"] -->|Reads Page A| P1
    P1 -->|Key 35 > High Key 30:<br/>Follow Right-Link!| P2
```

### Why Standard B-Trees Suffer Concurrency Bottlenecks

In a classic B-tree, when a leaf page overflows during an insertion:

1. The inserter must acquire an exclusive write lock on the leaf page and its parent.
2. If the parent also splits, locks propagate up to the root, blocking all concurrent readers.

### The Lehman-Yao Solution

Lehman-Yao introduces two invariants on every page:

1. **High Key**: The upper boundary of values stored on the page.
2. **Right-Link**: A physical pointer to the immediate right sibling page at the same tree level.

When Page A splits into Page A and Page B:

1. Page B is allocated, and the upper half of Page A's keys are moved to Page B.
2. Page A's right-link is pointed to Page B, and its High Key is set to the lowest key in Page B.
3. If a concurrent search lands on Page A looking for key `35`, it observes that `35 > High Key (30)` and simply follows the right-link to Page B **without needing a lock on the parent node**.

---

## 3. PostgreSQL 18 B-Tree Skip Scans

Historically, composite indexes (e.g., on `status, created_at`) required queries to supply the leading column (`status`) to utilize the index. A query filtering only on `created_at` had to read the whole index or, more often, the whole table.

```sql
CREATE TABLE task_queue (
    task_id BIGSERIAL PRIMARY KEY,
    status VARCHAR(16) NOT NULL, -- Low cardinality: 'pending', 'running', 'done'
    created_at TIMESTAMPTZ NOT NULL,
    payload TEXT
);

CREATE INDEX idx_tasks_status_created ON task_queue (status, created_at);
```

### How Skip Scan Works in PostgreSQL 18

When executing `SELECT * FROM task_queue WHERE created_at > '2026-10-01'`, PostgreSQL 18 recognizes that the leading column `status` has low distinct cardinality. Instead of scanning the whole table:

1. It seeks to the first distinct value of `status` (e.g., `'done'`).
2. It executes a binary search probe for `created_at > '2026-10-01'` within that prefix.
3. It "skips" to the next distinct value of `status` (e.g., `'pending'`) and repeats the probe.
4. It hops across distinct prefixes, transforming an $O(N)$ table scan into a series of $O(\log N)$ seeks.

---

## 4. Specialized Access Methods: GiST, SP-GiST, BRIN & Bloom

| Access Method | Core Mechanical Structure | Best Use Cases | Supported Operators | Footprint |
| :-- | :-- | :-- | :-- | :-- |
| **B-Tree** | Lehman-Yao balanced tree; sorted keys | Unique keys, equality, ranges, order by | `<`, `<=`, `=`, `>=`, `>`, `BETWEEN` | Medium |
| **BRIN** | Summary ranges per block cluster (128 pages) | Monotonically increasing time-series, append-only logs | `<`, `<=`, `=`, `>=`, `>`, `BETWEEN` | **Tiny** |
| **GiST** | Hierarchical balanced tree with lossy bounding | Geometric shapes, ranges (`tsrange`), nearest neighbor | `&&` (overlaps), `@>`, `<@`, `<->` (distance) | Medium/Large |
| **SP-GiST** | Space-partitioning tries & quadtrees | Skewed data, phone numbers, IP subnets (`inet`), geometric points | `<<`, `>>`, `&&`, `@>` | Medium |
| **Hash** | Bucket array with overflow pages (WAL-logged) | Exact equality lookups on long strings | `=` only | Medium |
| **Bloom** | One Bloom filter signature per row | Multi-column equality queries across wide tables | `=` across arbitrary column combos | Small |

### Block Range Index (BRIN) in Practice

On large event logging tables physically ordered by insertion time, B-tree indexes consume gigabytes of RAM. A BRIN index stores only two values (min and max) for every 128 pages (1MB) of storage:

```sql
CREATE TABLE server_audit_logs (
    id BIGSERIAL PRIMARY KEY,
    event_timestamp TIMESTAMPTZ NOT NULL,
    log_message TEXT
);

-- BRIN index on timestamp:
CREATE INDEX idx_audit_brin ON server_audit_logs USING brin (event_timestamp);
```

With 128 pages per range, a table of 100 GB has 102,400 ranges and therefore about as many index entries. A B-tree has one entry per row, often billions, so it is larger by orders of magnitude.

![PostgreSQL Physical Joins, BRIN Block-Range Pruning, and PG 18 B-Tree Skip Scan](../assets/03-06-joins-brin-skip-scan-animated.svg)

_Animated visualization of BRIN 128-page min/max block-range pruning and PostgreSQL 18 B-Tree Skip Scan prefix hops, paired with PostgreSQL's physical join algorithms (Module 03)._

---

## 5. Strategic Index Features: Partial, Expression & Covering (`INCLUDE`)

### 1. Partial Indexes: Footprint Reduction & Hot-Row Scoping

Index only rows that actively matter to queries:

```sql
-- Indexes only unread notifications (typically < 1% of the table):
CREATE INDEX idx_unread_notifications
ON user_notifications (user_id, created_at)
WHERE is_read = FALSE;
```

### 2. Expression Indexes: Function Caching & The `IMMUTABLE` Rule

```sql
CREATE INDEX idx_users_lower_email ON users (lower(email));
```

> [!CAUTION]
> Functions used in expression indexes **must be marked strictly `IMMUTABLE`** (guaranteed to return identical outputs for identical inputs, independent of configuration or time). PostgreSQL rejects any other function. If you mark a function `IMMUTABLE` that is not, the index returns wrong results!

### 3. Covering Indexes (`INCLUDE`) & The Visibility Map

To achieve an Index-Only Scan, an index must contain all columns requested by the query. Adding payload columns to the B-tree key increases tree depth and causes unnecessary re-sorting. The `INCLUDE` clause adds payload columns to the leaf pages only:

```sql
CREATE INDEX idx_orders_covering
ON orders (customer_id)
INCLUDE (total_amount, order_status);

-- Satisfied completely by an Index-Only Scan:
SELECT total_amount, order_status
FROM orders
WHERE customer_id = 9482;
```

```mermaid
flowchart TD
    Scan["Index-Only Scan on Leaf Page"] --> CheckVM{"Is corresponding heap page marked 'All-Visible' in Visibility Map (_vm)?"}
    CheckVM -->|Yes| Emit["Emit row directly from Index! (Zero Heap I/O)"]
    CheckVM -->|No| HeapFetch["Fetch 8KB Heap Page to check tuple xmin/xmax visibility!"]
```

> [!IMPORTANT]
> If a table suffers from un-vacuumed dead tuples or high write churn, the Visibility Map will not have all-visible bits set, forcing "Index-Only Scans" to perform random heap page reads to verify MVCC visibility!

---

## 6. Operational Index Management: Concurrency Failures & `amcheck`

### The `CREATE INDEX CONCURRENTLY` Failure Trap

Building an index with `CREATE INDEX` acquires a `SHARE` lock on the table, blocking all concurrent `INSERT`, `UPDATE`, and `DELETE` queries.

`CREATE INDEX CONCURRENTLY` avoids this by running across three phases without exclusive locks:

1. **Phase 1**: Registers index in catalog; waits for existing write transactions to complete.
2. **Phase 2**: Scans table and populates index; waits for write transactions to finish.
3. **Phase 3**: Second scan to catch up with changes; waits for every transaction with an older snapshot, then marks the index valid. One long transaction, even on another table, can hold it up.

#### The Failure State

If Phase 2 or Phase 3 is interrupted by a deadlock, statement timeout, or unique constraint violation:

- The command terminates with an error.
- The index remains in the catalog marked `INVALID` (`indisvalid = false` in `pg_index`).
- **Hazard**: An `INVALID` index is never used by the query planner, but **once the build has finished its first phase, every `INSERT` and non-HOT `UPDATE` still maintains it**, silently consuming I/O and disk space!

```sql
-- Detect INVALID indexes:
SELECT schemaname, relname, indexrelname
FROM pg_stat_user_indexes
JOIN pg_index ON pg_index.indexrelid = pg_stat_user_indexes.indexrelid
WHERE indisvalid = FALSE;

-- Remediation:
DROP INDEX CONCURRENTLY broken_index_name;
```

### Verifying Index Physical Integrity with `amcheck`

PostgreSQL provides `amcheck` to detect B-tree index corruption (torn pages, hardware memory faults, or bugs):

```sql
CREATE EXTENSION IF NOT EXISTS amcheck;

-- Verify logical and physical B-tree structure:
SELECT bt_index_check(c.oid, true)
FROM pg_index i
JOIN pg_class c ON c.oid = i.indexrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE c.relam = 403 -- B-tree access method OID
  AND n.nspname = 'public'
  AND i.indisready AND i.indisvalid;
```

---

## 7. Then vs. Now: Indexing

| Feature | PostgreSQL $\le$ 12 | PostgreSQL 13–17 | PostgreSQL 18 & 19 |
| :-- | :-- | :-- | :-- |
| **B-tree duplicates** | One index tuple per row | Deduplicated into posting lists; bottom-up deletion since 14 | Same |
| **Missing leading column** | Index usable only by scanning all of it | Same | Skip scan jumps between values of the leading column |
| **Covering indexes** | `INCLUDE` since 11 | GiST since 12, SP-GiST since 14 | Same |
| **Rebuilding an index** | `REINDEX CONCURRENTLY` since 12, blocking before | Same | Same |
| **Parallel build** | B-tree since 11 | BRIN since 17 | GIN since 18 |

---

## B-Link Search and B-Tree Skip Scan Procedures

<!-- algorithm: BLINK_SEARCH lib=../examples/lib/06-btree-skip-scan.ts#bLinkSearch -->

```text
BLINK_SEARCH(leaves, startLeafId, target)
1   1. current ← startLeafId; hops ← 0
2   2. while current ≠ null and hops ≤ length(leaves)
3   3.     // invariant: target is strictly reachable via right-links from current whenever
4   4.     //            a concurrent split moved keys ≥ current.highKey to the right sibling
5   5.     leaf ← leaves[current]
6   6.     if leaf.highKey ≠ null and target ≥ leaf.highKey and leaf.rightLink ≠ null
7   7.         current ← leaf.rightLink; hops ← hops + 1; continue
8   8.     binary-search target inside leaf.keys
9   9.     return (found, leaf.id, hops)
10   10. return (false, startLeafId, hops)
```

The invariant holds because Lehman-Yao splits publish `rightLink` and set `highKey` on the left sibling before releasing the latch, guaranteeing keys moved right remain reachable without climbing back to parent pages. Complexity is $O(\log B + h)$ where $B$ is keys per leaf and $h$ is concurrent right-link hops ($O(1)$ extra space in-place; the lookup map helper uses $O(L)$). Implemented in [`../examples/lib/06-btree-skip-scan.ts`](../examples/lib/06-btree-skip-scan.ts).

**Optimizations:** Splitting latches drop parent locks immediately after allocating the sibling (trade-off: readers must compare against `highKey` and occasionally chase a right-link under heavy split rates), and B-tree deduplication compresses repeated keys into posting lists (trade-off: small CPU cost on posting-list splits).

<!-- algorithm: BTREE_SKIP_SCAN lib=../examples/lib/06-btree-skip-scan.ts#btreeSkipScan -->

```text
BTREE_SKIP_SCAN(index, minSuffix, maxSuffix)
1   1. pos ← 0; rowIds ← []; prefixHops ← 0
2   2. while pos < length(index)
3   3.     // invariant: all entries strictly before index[pos] have been completely searched
4   4.     //            for suffix ∈ [minSuffix, maxSuffix], and each prefix slice is visited once
5   5.     p ← index[pos].prefix; prefixHops ← prefixHops + 1
6   6.     sliceEnd ← upperBound(index, pos, length(index), prefix = p)
7   7.     lo ← lowerBound(index, pos, sliceEnd, suffix ≥ minSuffix)
8   8.     for i ← lo to sliceEnd − 1 while index[i].suffix ≤ maxSuffix
9   9.         append index[i].rowId to rowIds
10   10.    pos ← sliceEnd
11   11. return (rowIds, prefixHops)
```

The invariant holds because `index` is lexicographically ordered by `(prefix ASC, suffix ASC)`, so each prefix occupies a contiguous slice `[pos, sliceEnd)` and binary search inside it skips out-of-range suffixes cleanly. Time complexity is $O(K \log N + |R|)$ where $K$ is the number of distinct leading prefixes and $|R|$ is matched rows, with $O(1)$ auxiliary working state beyond the output list. Implemented in [`../examples/lib/06-btree-skip-scan.ts`](../examples/lib/06-btree-skip-scan.ts).

**Optimizations:** Skip scan eliminates redundant single-column indexes when the leading column has low cardinality (trade-off: when $K$ approaches $N$, hopping degrades past a sequential scan, so the PostgreSQL 18 planner switches back based on `n_distinct`).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: High-cardinality leading column defeating PostgreSQL 18 B-Tree Skip Scan**

- **Naive assumption / failure mode:** A team relies on a single `(user_id, created_at)` index to answer global date-range queries after upgrading to PostgreSQL 18, assuming skip scan replaces a dedicated `(created_at)` index.
- **Mechanism and observable signal:** Skip scan performs one B-tree descent per distinct prefix; when `user_id` has millions of distinct values, skip overhead exceeds reading the table linearly, so `EXPLAIN (ANALYZE, BUFFERS)` either chooses a `Seq Scan` or shows huge `Index Searches` counts and elevated `shared read` buffers.
- **Production practice and trade-off:** Reserve skip scan for genuinely low-cardinality leading columns (such as status enums, booleans, or small tenant lists) and create an explicit index starting with `created_at` when queries span millions of distinct prefixes; adding the extra index trades write amplification and disk space for fast time-window scans.

**Case 2: BRIN correlation decay after bulk backfills or non-append updates**

- **Naive assumption / failure mode:** Engineers deploy a BRIN index on `updated_at` (or on an append-only table that later undergoes large random `UPDATE`s) and expect the tiny index footprint to sustain fast pruning permanently.
- **Mechanism and observable signal:** Random updates place new timestamps across old 128-page ranges, widening each block summary to `[min_old, max_now]`; `pg_stats.correlation` drops toward `0` and `EXPLAIN (ANALYZE)` shows `Rows Removed by Index Recheck` climbing toward the entire table size.
- **Production practice and trade-off:** Restrict BRIN to physically immutable/append-only columns (like `created_at` on partitioned event logs) or periodically compact/cluster rows when correlation breaks; B-tree indexes trade larger RAM/disk usage for guaranteed pruning regardless of physical heap order.

## Expert and Niche Boundary Cases

- **B-link right-link chase on concurrent split boundary — Trigger:** A concurrent page split moves target key `35` or boundary key `50` to a right sibling after a reader descended using stale parent pointers. **Observable signal:** Without checking `target >= highKey`, the reader reports a false miss on the left leaf; following `rightLink` reaches the split sibling cleanly with `rightLinkHops >= 1`. **Blast radius:** Phantom missing rows under concurrent writes if a custom B-tree omits high-key/right-link invariants. **Decision/containment rule:** Preserve the Lehman-Yao high-key and right-link publication order and validate production B-trees periodically with `amcheck` (`bt_index_check`). Proof: [`../examples/06-indexing.test.ts`](../examples/06-indexing.test.ts) › `"bLinkSearch follows rightLink when target meets or exceeds split page highKey"` — asserts `bLinkSearch` traverses 1 hop for `35` and 2 hops to find `50` on leaf 3.
- **Skip scan prefix hopping without a leading-column filter — Trigger:** A range query filters only on the composite suffix column (`suffix ∈ [4, 8]`) across multiple leading prefixes (`done`, `pending`, `running`). **Observable signal:** The scan visits each distinct prefix exactly once (`prefixHops = 3`) and produces identical row IDs to a full brute-force scan. **Blast radius:** Costly if distinct prefix count $K$ grows unbounded; beneficial when $K$ is small. **Decision/containment rule:** Monitor `n_distinct` on leading columns before dropping secondary single-column indexes. Proof: [`../examples/06-indexing.test.ts`](../examples/06-indexing.test.ts) › `"btreeSkipScan matches brute-force filter across every distinct prefix without leading predicate"` — asserts `rowIds` matches the full-filter oracle with `prefixHops === 3`.
- **Expression index rejects non-`IMMUTABLE` functions — Trigger:** DDL attempts to create an expression index wrapping a `STABLE` or `VOLATILE` function (such as one calling `clock_timestamp()`). **Observable signal:** PostgreSQL rejects the DDL with `ERROR: functions in index expression must be marked IMMUTABLE`. **Blast radius:** Blocks unsafe indexes at creation time, though falsely labeling a volatile function as `IMMUTABLE` corrupts lookup results silently. **Decision/containment rule:** Audit custom `IMMUTABLE` functions during code review to confirm zero catalog/table reads or session-GUC dependencies. Proof: [`../examples/06-indexing.test.ts`](../examples/06-indexing.test.ts) › `"expression index creation rejects non-IMMUTABLE STABLE or VOLATILE functions"` — asserts `CREATE INDEX` rejects with `/functions in index expression must be marked IMMUTABLE/i`.
- **Partial index silently bypassed when predicate fails implication — Trigger:** A query filters `WHERE user_id = 3` against a table whose partial index requires `WHERE is_read = false`. **Observable signal:** `EXPLAIN` omits `idx_notif_unread` even with `enable_seqscan = off`, whereas adding `AND is_read = false` selects the partial index. **Blast radius:** Unexpected sequential scans when callers omit the partial-index predicate literal. **Decision/containment rule:** Match query-builder predicates verbatim to partial index `WHERE` clauses and verify plans in CI tests. Proof: [`../examples/06-indexing.test.ts`](../examples/06-indexing.test.ts) › `"partial index is skipped when query predicate does not imply the index WHERE clause"` — asserts `idx_notif_unread` is absent without `is_read = false` and present when included.

## Continuity

- **Previous module:** [Module 05: Semi-Structured Data, JSONB & Full-Text Search](05-json-jsonb-and-full-text-search.md)
- **Next module:** [Module 07: Query Optimization, Cost Model, EXPLAIN & Tuning](07-query-planning-cost-model-and-tuning.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 6 (Lehman-Yao B-link, PG18 skip scans, BRIN/GiST/SP-GiST, partial/covering, `amcheck`).
- **More about the theory,** optional reading: [data-systems · Module 02 §2: In-Place Update Engines: B-Trees, B+Trees, and B-Link Trees](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md#2-in-place-update-engines-b-trees-btrees-and-b-link-trees), about abstract B-tree/B-link structure theory. This track adds PostgreSQL's `nbtree`, PG18 skip scans, BRIN, `INCLUDE`, `CREATE INDEX CONCURRENTLY`, and `amcheck`.
- **More about the theory,** optional reading: [data-systems · Module 03 §1: Classical Index Architecture: Clustered, Unclustered, and Composite](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#1-classical-index-architecture-clustered-unclustered-and-composite), about general composite-index ordering theory. This track adds PostgreSQL's visibility-map coupling for Index-Only Scans.

---

## Interview Drill

<details><summary>1. Explain the Lehman-Yao B-link tree algorithm and why it improves concurrency over standard B-trees.</summary>

In standard B-trees, splitting an overflowing page requires holding write locks on the page, its parent, and potentially ancestral nodes up to the root, which blocks concurrent readers. The Lehman-Yao B-link tree adds a "high key" and a "right-link" pointer to every page. When a page splits, the right-link connects the old page to the newly created sibling page, and the high key is the upper bound of the keys that remain on the old page. A concurrent reader looking for a key higher than the high key simply follows the right-link to the new sibling page without needing to lock or re-traverse parent nodes, eliminating top-down tree locking bottlenecks.

More in [2. B-Tree Internals: The Lehman-Yao Concurrency Architecture](#2-b-tree-internals-the-lehman-yao-concurrency-architecture).

</details>

<details><summary>2. Why might an "Index-Only Scan" still generate substantial random disk reads to the table heap?</summary>

An Index-Only Scan retrieves all requested column values directly from the index. However, because PostgreSQL indexes do not store transaction visibility metadata (`xmin` or `xmax`), the engine must verify whether the indexed tuple version is visible to the active snapshot. It consults the **Visibility Map (`_vm`)**. If the corresponding 8KB heap page has its "all-visible" bit set, the tuple is guaranteed to be visible, and the heap is not accessed. If the bit is not set (because of un-vacuumed dead tuples or recent writes), the engine must perform a heap fetch to read the tuple header on disk, degrading performance.

More in [5. Strategic Index Features: Partial, Expression & Covering (`INCLUDE`)](#5-strategic-index-features-partial-expression--covering-include).

</details>

<details><summary>3. What happens if a `CREATE INDEX CONCURRENTLY` command fails halfway through execution, and how do you remediate it?</summary>

If `CREATE INDEX CONCURRENTLY` encounters a failure (e.g. deadlock, unique constraint violation, client cancellation), the transaction aborts, but the partially built index remains in the database catalog marked `INVALID` (`pg_index.indisvalid = false`). The query planner will never choose an invalid index for queries. However, the storage engine **must still update the invalid index on every `INSERT` and non-HOT `UPDATE` if `pg_index.indisready` is already true**, causing write amplification and bloat. Remediation requires dropping the failed index (`DROP INDEX CONCURRENTLY <index_name>;`) and re-issuing the creation command.

More in [6. Operational Index Management: Concurrency Failures & `amcheck`](#6-operational-index-management-concurrency-failures--amcheck).

</details>

<details><summary>4. When is a BRIN index dramatically superior to a B-tree index, and when does it fail?</summary>

A Block Range Index (BRIN) is superior for very large tables where data is physically clustered on disk in the same order as the indexed column (e.g., auto-incrementing IDs or append-only time-series data). Instead of indexing every row, BRIN stores the minimum and maximum values for clusters of 128 physical pages (1MB). On a 100GB table, that is about 100,000 entries, while a B-tree has one entry per row and is larger by orders of magnitude. However, BRIN fails completely on randomly updated or un-correlated data: if every 128-page block contains a wide range of values (min 0, max 1,000,000), the optimizer must scan every block anyway, rendering the index useless.

More in [4. Specialized Access Methods: GiST, SP-GiST, BRIN & Bloom](#4-specialized-access-methods-gist-sp-gist-brin--bloom).

</details>

<details><summary>5. How does PostgreSQL 18's B-Tree Skip Scan optimize queries that omit leading columns in composite indexes?</summary>

With a composite index on `(A, B)`, a filter on `B` alone made previous PostgreSQL versions read the whole index, so the planner usually preferred a table scan. In PostgreSQL 18, if `A` has low cardinality (e.g., a status enum or boolean), the planner utilizes B-tree Skip Scan. It seeks to the first distinct value of `A`, executes a binary search for the filter condition on `B`, and then hops directly to the next distinct value of `A` using the index. This avoids scanning un-matched leaf pages and often saves a second index on `B`.

More in [3. PostgreSQL 18 B-Tree Skip Scans](#3-postgresql-18-b-tree-skip-scans).

</details>

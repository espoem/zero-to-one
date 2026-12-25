# Module 07 — Query Optimization, Cost Model, EXPLAIN & Tuning

Welcome to **Module 07** of the PostgreSQL curriculum. This module provides an academically rigorous and production-tested analysis of query optimization, planner cost modeling, and runtime performance tuning in PostgreSQL 19. We dissect the mathematical foundations of the Selinger Cost Model, evaluate column distribution statistics (`pg_stats`) and multivariate extended statistics, interpret execution plans with `EXPLAIN (ANALYZE, BUFFERS)`, diagnose prepared statement plan flips and parameter sniffing, calibrate JIT compilation thresholds, and pin plans with the plan advice that PostgreSQL 19 adds.

---

## 1. Core Terminology & Concept Definitions

- **Cost-Based Optimizer (CBO)**: The core planning engine that generates alternative relational execution trees, calculates estimated disk I/O and CPU computational costs using catalog statistics, and selects the plan with the lowest total cost.
- **Selinger Cost Model**: The dynamic programming cost-estimation model developed by Patricia Selinger (IBM System R, 1979) that evaluates access paths, join algorithms, and join orders based on page fetches and CPU cycle weights.
- **Selectivity ($S$)**: The estimated proportion of tuples in a relation that satisfy a filter condition, expressed as a real number between $0.0$ and $1.0$: $$S(\phi) = \frac{|\sigma_\phi(R)|}{|R|}$$
- **Most Common Values (MCV)**: Catalog arrays in `pg_stats` tracking the highest-frequency attribute values and their empirical occurrence frequencies to optimize selectivity estimates for skewed data.
- **Equi-Depth Histogram**: A statistical partition where non-MCV values are divided into buckets containing an equal number of rows, enabling accurate selectivity calculations for range queries ($A \le x \le B$).
- **Correlation Coefficient ($r$)**: A metric between $-1.0$ and $+1.0$ recording the physical ordering of heap tuples on disk relative to their logical sort order. High correlation ($|r| \approx 1.0$) optimizes index scans into sequential disk reads.
- **Extended Statistics (`CREATE STATISTICS`)**: User-defined multivariate statistics capturing functional dependencies, distinct counts, or MCVs across multiple columns, preventing catastrophic planner under-estimates on correlated attributes.
- **Generic Plan Flip**: The mechanism where a prepared statement switches from parameter-specific custom plans to a single generic plan after five executions, if its estimated cost is not higher, potentially triggering severe latency cliffs on skewed data.

---

## 2. Mathematical Foundations: The PostgreSQL Cost Model

The PostgreSQL query optimizer converts every execution tree node into an estimated cost measured in arbitrary cost units (where $1.0$ unit is traditionally defined as the cost of reading one 8KB page sequentially from disk).

```mermaid
flowchart TD
    SQL["Incoming SQL Query"] --> Parse["Parser & Rewriter"]
    Parse --> Planner["Query Optimizer (Cost-Based Planner)"]

    subgraph CostCalculations["Cost Engine (Selinger Extension)"]
        Seq["Seq Page Cost (Default: 1.0)"]
        Rand["Random Page Cost (Default: 4.0)"]
        CPUTuple["CPU Tuple Cost (Default: 0.01)"]
        CPUOp["CPU Operator Cost (Default: 0.0025)"]
        Stats["Catalog Telemetry (pg_stats)"]
    end

    CostCalculations --> Planner
    Planner --> Plan["Optimal Execution Plan Selected"]
```

### Fundamental Cost Formulas

For a Sequential Scan of relation $R$: $$\text{Cost}_{\text{SeqScan}} = (N_{\text{pages}} \times \text{seq-page-cost}) + (N_{\text{tuples}} \times \text{cpu-tuple-cost}) + (N_{\text{tuples}} \times \text{cpu-operator-cost})$$

For an Index Scan using a B-Tree: $$\text{Cost}_{\text{IndexScan}} = \text{Cost}_{\text{BTreeTraverse}} + (N_{\text{index-pages}} \times \text{random-page-cost}) + (N_{\text{matched-tuples}} \times \text{Cost}_{\text{HeapFetch}})$$

PostgreSQL has no hit ratio in its formula. `cost_index` in `costsize.c` estimates the pages to fetch from `effective_cache_size` and moves between the best and the worst case with $r^2$. The simplified model of this module keeps the same idea in one line, with correlation ($r$) and a hit ratio: $$\text{Cost}_{\text{HeapFetch}} = \text{random-page-cost} \times (1 - \text{HitRatio}) \times (1 - |r|) + \text{seq-page-cost} \times |r| + \text{cpu-tuple-cost}$$

### Calibrating for Modern NVMe SSDs

- **The Historical Problem**: On a mechanical disk a random read costs much more than four sequential reads. The default `random_page_cost = 4.0` is lower because it assumes that most random reads, such as those of an index, are found in cache.
- **The NVMe Reality**: On an SSD a random read costs little more than a sequential one. With `random_page_cost = 4.0` the planner overestimates index scans and can choose a sequential scan where the index is faster.
- **Production Standard**: The documentation names `1.1` as an example for solid-state drives. Start there and check the plans of your important queries.

---

## 3. Catalog Statistics & Selectivity Estimation

The query optimizer relies on statistics gathered by `ANALYZE` and stored in `pg_statistic` (viewed via `pg_stats`):

```sql
SELECT
    attname, null_frac, avg_width, n_distinct,
    correlation, most_common_vals, most_common_freqs
FROM pg_stats
WHERE tablename = 'customer_orders' AND attname = 'order_status';
```

### Statistical Primitives:

1. **`n_distinct`**:
   - Positive number ($> 0$): Estimated count of distinct values.
   - Negative real number ($< 0$): Ratio of distinct values relative to total table rows (e.g., `-1.0` represents a unique column).
2. **`most_common_vals` (MCV) & `most_common_freqs` (MCF)**:
   - Tracks the highest-frequency values and their percentage of the table.
   - For an equality query on an MCV (`WHERE status = 'completed'`), the optimizer calculates selectivity directly from `most_common_freqs` ($S = \text{freq}$), completely bypassing uniform distribution assumptions.
3. **`histogram_bounds`**:
   - Equi-depth buckets for non-MCV values, used for range queries (`WHERE age BETWEEN 20 AND 30`).

---

## 4. The Correlated Column Trap & Extended Statistics

A fundamental assumption of basic database cost estimation is **attribute value independence**: $$P(A \land B) = P(A) \times P(B)$$

### The Production Failure Mode

Consider an automobile inventory table with columns `make` and `model`:

- Table size: 1,000,000 rows.
- Selectivity of `make = 'Audi'`: $1\% = 0.01$.
- Selectivity of `model = 'A4'`: $1\% = 0.01$.

```sql
SELECT * FROM cars WHERE make = 'Audi' AND model = 'A4';
```

Without extended statistics, the optimizer multiplies probabilities: $$S = 0.01 \times 0.01 = 0.0001 \implies \text{Estimated Rows} = 100$$

However, in reality, every A4 is an Audi, and here almost every Audi is an A4! The real row count is **10,000**, meaning the planner underestimated the result set by a factor of **100x**!

```mermaid
flowchart TD
    Under["100x Row Underestimate (Estimated: 100, Actual: 10,000)"]
    Under --> BadPlan["Planner Chooses Nested Loop with Inner Index Scan"]
    BadPlan --> Catastrophe["Disaster: The inner side runs 10,000 times instead of 100."]
```

### The Solution: Multivariate Extended Statistics (`CREATE STATISTICS`)

```sql
-- Create multivariate statistics capturing dependencies and combinations:
CREATE STATISTICS stats_cars_make_model (dependencies, mcv)
ON make, model FROM cars;

ANALYZE cars;
```

`pg_statistic_ext` stores the definition and `pg_statistic_ext_data` the joint distribution of `(make, model)`, enabling the optimizer to estimate row counts accurately and select a Hash Join or Merge Join.

---

## 5. Reading `EXPLAIN (ANALYZE, BUFFERS)` Execution Plans

`EXPLAIN` displays the chosen execution plan; `EXPLAIN (ANALYZE, BUFFERS)` executes the query, recording actual timing and memory/disk buffer telemetry:

```sql
EXPLAIN (ANALYZE, BUFFERS, SETTINGS)
SELECT c.name, COUNT(o.id)
FROM customers c
JOIN orders o ON o.customer_id = c.id
WHERE c.country = 'CZ'
GROUP BY c.name;
```

> [!NOTE]
> In **PostgreSQL 18**, `EXPLAIN (ANALYZE)` includes `BUFFERS` output by default!

### Deconstructing Buffer Output

```text
->  Index Scan using idx_orders_cust on orders o  (cost=0.43..8.45 rows=12 width=8)
                                                  (actual time=0.015..0.022 rows=14.00 loops=100)
      Buffers: shared hit=284 read=16 dirtied=2
```

- **`shared hit`**: Pages found directly in PostgreSQL's `shared_buffers` (memory access: ~100 nanoseconds).
- **`read`**: Pages not in `shared_buffers`, requiring an operating system kernel read (cached in OS page cache or fetched from NVMe SSD).
- **`dirtied`**: Clean pages that this query modified (e.g., by setting hint bits).
- **`written`**: Dirty pages that this backend had to write out to free buffers.
- **`loops`**: The number of times this node was executed (critical: multiply `actual time` and `rows` by `loops` to determine total node impact!).

### How a Table Is Read: Scan Nodes

The lowest nodes of a plan read the tables. The planner chooses them by estimated cost, so the same query can change its node when the data grows:

| Node | What it reads | Typical condition |
| :-- | :-- | :-- |
| `Seq Scan` | Every page of the table, in physical order | Large part of the table, or no usable index |
| `Index Scan` | Index entries in index order, and the table row for each one | Few rows, or `ORDER BY` in the order of the index with a `LIMIT` |
| `Index Only Scan` | Only the index, plus the pages that are not marked all-visible ([Module 06 §5](06-indexing-in-depth.md#3-covering-indexes-include--the-visibility-map)) | The index contains every column of the query |
| `Bitmap Index Scan` with `Bitmap Heap Scan` | First all matching index entries, then each table page once in physical order | More rows than an index scan can fetch cheaply, or several indexes together |

A `Bitmap Index Scan` returns no rows. It builds a map in memory of the places that match. The `Bitmap Heap Scan` above it reads the pages in physical order, so no page is read twice. The planner can combine the maps of several indexes: `BitmapAnd` for `AND`, `BitmapOr` for `OR`.

```text
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF, SUMMARY OFF, BUFFERS OFF)
SELECT * FROM events WHERE a < 20 AND b < 20;

Bitmap Heap Scan on events (actual rows=17.00 loops=1)
  Recheck Cond: ((a < 20) AND (b < 20))
  Heap Blocks: exact=14
  ->  BitmapAnd (actual rows=0.00 loops=1)
        ->  Bitmap Index Scan on events_a (actual rows=400.00 loops=1)
              Index Cond: (a < 20)
              Index Searches: 1
        ->  Bitmap Index Scan on events_b (actual rows=401.00 loops=1)
              Index Cond: (b < 20)
              Index Searches: 1
```

Three details are easy to misread:

- `BitmapAnd` and `BitmapOr` always report zero actual rows. This is a limit of `EXPLAIN` and not an empty result.
- `Recheck Cond` is always printed. For a B-tree index and `exact` blocks, the matching rows are already known. Other index types can return candidates only, for example the trigram index of [Module 05 §6](05-json-jsonb-and-full-text-search.md#6-fuzzy-substring-matching-with-pg_trgm), and then rows are tested again without a lossy page. When the map does not fit into `work_mem`, it remembers only the page for some blocks. These are `lossy`, and each row on them is tested again (`Rows Removed by Index Recheck`). The result stays correct.
- The map has no index order, so `ORDER BY` needs a `Sort`. With `LIMIT 10`, the whole map is still built first.

Two single-column indexes are flexible, because each one also serves its own queries. If most queries filter by both columns, one index on `(a, b)` is typically cheaper than two scans and a `BitmapAnd`.

---

### What `SELECT *` Costs

Name the columns in production code. The table in our test has 2,000 rows with 8 kB of text each, and an index on `(topic, id)`. Both queries return the same 20 rows:

|                                | `SELECT id`       | `SELECT *`                                  |
| :----------------------------- | :---------------- | :------------------------------------------ |
| Plan                           | `Index Only Scan` | `Bitmap Heap Scan`                          |
| Pages read to find the rows    | 3                 | 17                                          |
| Pages read to build the result | 0                 | 89, for the large values in the TOAST table |
| Data for the client            | 1 kB              | 157 kB                                      |

`EXPLAIN (ANALYZE)` alone hides the last two rows, because it does not build the result. Use `EXPLAIN (ANALYZE, BUFFERS, SERIALIZE)` (since PostgreSQL 17).

`SELECT *` also ties the program to the current columns. After `ALTER TABLE ... ADD COLUMN`, a prepared `SELECT *` fails with `cached plan must not change result type` until it is prepared again. A new column with personal data goes to every caller without a review. `SELECT *` is fine by hand, and in `EXISTS (SELECT * ...)`, where PostgreSQL ignores the list. [`07-cost-model.test.ts`](../examples/07-cost-model.test.ts) tests the plans, the size and the error.

---

## 6. Prepared Statements: Generic vs. Custom Plan Flips

When applications execute prepared statements via client connection pools or server-side statements (`PREPARE stmt AS ...`):

```mermaid
flowchart TD
    Exec["Prepared Statement Execution"] --> Count{"Execution count <= 5?"}
    Count -->|Yes| Custom["Generate Custom Plan tailored to bound parameter values"]
    Count -->|No| Compare{"Is the generic plan cheaper than the average custom plan, planning included?"}
    Compare -->|Yes| Freeze["Use the generic plan"]
    Compare -->|No| KeepCustom["Continue generating Custom Plans"]
```

### The Parameter Sniffing Latency Cliff

Suppose an application queries `WHERE status = $1`:

- 99% of rows have `status = 'archived'`.
- 1% of rows have `status = 'pending'`.

The generic plan does not know the value. With two distinct values it expects half of the table for each. If the first five executions pass `$1 = 'archived'`, their custom plans are expensive and the generic plan wins the comparison. A later call with `$1 = 'pending'` then gets a plan made for half of the table, although it needs 1% of it. If the first calls all pass `'pending'`, the custom plans are cheap and PostgreSQL keeps planning them.

### Mitigation

Force custom plans for queries with highly skewed parameter distributions:

```sql
SET plan_cache_mode = 'force_custom_plan';
```

---

## 7. Just-In-Time (JIT) Compilation: Benefits & OLTP Hazard

PostgreSQL includes an LLVM-based JIT compiler that dynamically compiles expression evaluation and tuple deforming into native machine code.

### When JIT Helps

For long-running analytical queries (OLAP) processing millions of rows:

- Replaces interpretation overhead with native CPU instructions.
- Accelerates complex calculations, aggregates, and filtering expressions.

### The OLTP Production Hazard

Compilation costs CPU time before the first row. `EXPLAIN (ANALYZE)` shows it in its `JIT` section:

- In a query that runs for minutes, it is a small part and the faster expressions repay it.
- In a query that runs for milliseconds, it can take longer than the query itself.

### Modern Configuration

```ini
# Recommended for OLTP workloads:
jit = off

# Or raise cost thresholds so only massive analytical queries trigger JIT:
jit_above_cost = 500000
jit_optimize_above_cost = 1000000
```

> [!IMPORTANT]
> `jit` is `off` by default since PostgreSQL 19. The release notes give the reason: the cost estimates that decided when to compile turned out to be unreliable. A system with long analytical queries has to turn it on, ideally per role or per session.

---

## 8. Plan Advice in PostgreSQL 19

A plan can change because statistics changed, although the query did not. PostgreSQL 19 ships two modules that let you hold on to a plan.

**`pg_plan_advice`** describes a plan as text and can apply such text. `EXPLAIN` gets a new option that prints the advice for the chosen plan:

```sql
LOAD 'pg_plan_advice';

EXPLAIN (COSTS OFF, PLAN_ADVICE)
SELECT * FROM join_fact f JOIN join_dim d ON f.dim_id = d.id;
-- The output ends with "Generated Plan Advice:", for example:
--   JOIN_ORDER(f d)
--   HASH_JOIN(d)
--   SEQ_SCAN(f d)

-- Apply only the part you need, here the join order:
SET pg_plan_advice.advice = 'JOIN_ORDER(f d)';
```

**`pg_stash_advice`** stores advice by query identifier and applies it without a change in the application. It needs `CREATE EXTENSION pg_stash_advice`, the module in `shared_preload_libraries`, and `compute_query_id` enabled:

```sql
SELECT pg_create_advice_stash('prod');
SELECT pg_set_stashed_advice('prod', 1234567890, 'JOIN_ORDER(f d)');  -- id from EXPLAIN (VERBOSE)
ALTER DATABASE shop SET pg_stash_advice.stash_name = 'prod';
```

Three limits matter in production:

- Advice restricts the planner. When the data changes, the held plan can become the slow one, so keep the advice short and review it.
- A new stash entry does not touch plans that a session has already cached.
- Any user can set the stash name and read its contents. Do not put secrets into queries whose advice you store.

---

## 9. Then vs. Now: Query Optimization & Tuning

| Feature | PostgreSQL $\le$ 17 | PostgreSQL 18 | PostgreSQL 19 |
| :-- | :-- | :-- | :-- |
| **Buffers in `EXPLAIN ANALYZE`** | Only with `BUFFERS` | Printed by default | Printed by default; option `IO` adds asynchronous I/O |
| **`jit`** | `on` since 12 | `on` | `off` |
| **Holding a plan** | Third-party `pg_hint_plan` | Same | `pg_plan_advice`, `pg_stash_advice` |
| **Aggregation below a join** | Only partition-wise | Same | The planner can aggregate before joining |
| **`random_page_cost`** | 4.0 | 4.0 | 4.0; calibrate for SSD storage |

---

## Selinger Scan-Cost Estimation Procedure

<!-- algorithm: ESTIMATE_SCAN_COST lib=../examples/lib/07-cost-model.ts#chooseScanMethod -->

```text
ESTIMATE_SCAN_COST(stats, params)
1   1. // invariant: all cost terms share the sequential 8 KB page read unit (seqPageCost = 1.0)
2   2. seqCost ← stats.pages · params.seqPageCost
3   3.         + stats.tuples · (params.cpuTupleCost + params.cpuOperatorCost)
4   4. absCorr ← min(1, |stats.correlation|)
5   5. hit ← clamp(stats.hitRatio, 0, 1)
6   6. heapFetch ← params.randomPageCost · (1 − hit) · (1 − absCorr)
7   7.           + params.seqPageCost · absCorr + params.cpuTupleCost
8   8. idxCost ← stats.indexPages · params.randomPageCost + stats.matchedTuples · heapFetch
9   9. if idxCost < seqCost then return ("IndexScan", seqCost, idxCost)
10   10. return ("SeqScan", seqCost, idxCost)
```

The invariant ensures index and sequential costs are commensurable because `absCorr` interpolates linearly between random and sequential page reads while `hit` removes the random reads that `shared_buffers` serves. Evaluation is $O(1)$ time and $O(1)$ space. Implemented in [`../examples/lib/07-cost-model.ts`](../examples/lib/07-cost-model.ts).

**Optimizations:** Clamping `hitRatio` to `[0, 1]` and `|correlation|` to `[0, 1]` prevents pathological negative cost terms from misconfigured estimates (trade-off: extreme bimodal physical layouts are averaged into a single scalar `r`, which can still mislead bitmap vs. index-scan choices); setting `randomPageCost = 1.1` aligns SSD latency with the cost unit (trade-off: over-favors random index fetches if cold HDD or network-throttled block storage sits beneath the cluster).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `effective_cache_size` left at default distorting index-scan costing across large RAM hosts**

- **Naive assumption / failure mode:** Operators tune `shared_buffers` and `random_page_cost` for a 128 GB host but leave `effective_cache_size` at its 4 GB default, assuming it only affects memory allocation.
- **Mechanism and observable signal:** `effective_cache_size` allocates zero memory; it tells the planner how much combined `shared_buffers` plus OS page cache is likely warm (driving the estimated cache-hit term in index scans). Leaving it low makes the planner expect constant cold random reads and favor `Seq Scan` or `Hash Join` even when the working set fits in RAM.
- **Production practice and trade-off:** Set `effective_cache_size` to roughly 50–75% of host RAM (reflecting `shared_buffers` plus typical page cache); overstating it on memory-starved multi-tenant hosts risks picking random index scans that thrash physical disks.

**Case 2: Default `default_statistics_target = 100` flattening long-tail skew after major ingestion**

- **Naive assumption / failure mode:** Teams run `ANALYZE` regularly and trust that catalog MCVs and histograms capture rare skew spikes on multi-billion-row columns.
- **Mechanism and observable signal:** At `default_statistics_target = 100`, PostgreSQL samples 30,000 rows and retains at most 100 MCV entries and 100 histogram buckets; values falling outside the top 100 share an averaged residual selectivity, causing `EXPLAIN (ANALYZE)` to show 1000× row misestimates (`rows=15` vs `actual rows=15000`) and poor nested-loop join picks.
- **Production practice and trade-off:** Increase `ALTER TABLE ... ALTER COLUMN ... SET STATISTICS 1000` (up to 10,000) selectively on skewed join/filter keys rather than globally; higher targets slightly lengthen `ANALYZE` duration and widen `pg_statistic` catalog lookups in exchange for tighter plan accuracy.

## Expert and Niche Boundary Cases

- **Default `random_page_cost` flips SSD plans to `SeqScan` — Trigger:** Running with default `random_page_cost = 4.0` on NVMe SSDs for a moderately selective lookup (`800` of `100,000` rows across `1,000` pages, low physical correlation `0.1`). **Observable signal:** Cost model selects `SeqScan` under `4.0` and flips to `IndexScan` when calibrated to `1.1` with identical sequential cost. **Blast radius:** Elevated scan CPU and buffer-cache churn across OLTP queries that should use indexes. **Decision/containment rule:** Calibrate `random_page_cost = 1.1` (or `1.2–1.5` for networked cloud volumes) after verifying storage read-latency profiles. Proof: [`../examples/07-cost-model.test.ts`](../examples/07-cost-model.test.ts) › `"lowering random_page_cost from 4.0 to 1.1 flips planner cost choice from SeqScan to IndexScan"` — asserts HDD params pick `SeqScan` and NVMe params pick `IndexScan`.
- **PostgreSQL 18 `EXPLAIN (ANALYZE)` emits `Buffers:` automatically — Trigger:** Scripts or parsers built for PostgreSQL ≤17 expect `EXPLAIN (ANALYZE)` without `BUFFERS` to omit buffer statistics lines. **Observable signal:** Output now includes `Buffers: shared hit=...` lines even without requesting `BUFFERS`. **Blast radius:** Brittle regex parsers in CI plan-regression checks break after upgrading to PG18. **Decision/containment rule:** Switch automated plan parsers to `FORMAT JSON` rather than scraping indented text plans. Proof: [`../examples/07-cost-model.test.ts`](../examples/07-cost-model.test.ts) › `"PostgreSQL 18 EXPLAIN ANALYZE includes Buffers output without specifying the BUFFERS option"` — asserts plain `EXPLAIN (ANALYZE)` matches `/Buffers:/`.
- **Correlated columns cause order-of-magnitude underestimate without `CREATE STATISTICS` — Trigger:** Filtering on two strongly dependent columns (`make = 'Audi' AND model = 'A4'`) with only single-column `ANALYZE` statistics. **Observable signal:** Planner multiplies marginal selectivities and predicts far fewer than the actual `100` rows; adding `(dependencies, mcv)` extended statistics brings the estimate close to `100`. **Blast radius:** Nested-loop explosions on production joins when underestimated row counts cascade through multi-table trees. **Decision/containment rule:** Create targeted multivariate statistics objects and run `ANALYZE` whenever `EXPLAIN (ANALYZE)` shows repeated multi-predicate misestimates by >10×. Proof: [`../examples/07-cost-model.test.ts`](../examples/07-cost-model.test.ts) › `"extended statistics CREATE STATISTICS improves correlated column row estimate in catalog"` — asserts estimate jumps from `< 50` before `CREATE STATISTICS` to `[80, 120]` after `ANALYZE`.
- **Bitmap larger than `work_mem` — Trigger:** A bitmap scan matches rows on more pages than the map can describe row by row. **Observable signal:** `Heap Blocks: exact=N lossy=M` and `Rows Removed by Index Recheck` in `EXPLAIN (ANALYZE)`. **Blast radius:** More CPU time for one node, because every row on a lossy page is tested again. The result stays correct. **Decision/containment rule:** Raise `work_mem` for this query with `SET LOCAL` in its own transaction if the recheck removes many rows, not for the whole server. Proof: [`../examples/07-cost-model.test.ts`](../examples/07-cost-model.test.ts) › `"a bitmap that exceeds work_mem turns lossy and rechecks every row of those pages"` — asserts no lossy blocks with `4MB`, lossy blocks with `64kB`, and 5,000 rows in both runs.

## Continuity

- **Previous module:** [Module 06: Indexing Strategies, Access Methods & Physical Storage](06-indexing-in-depth.md)
- **Next module:** [Module 08: Concurrency Control, MVCC Internals, Isolation & Locking](08-concurrency-mvcc-and-isolation.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 7 (Selinger cost model, `pg_stats`, extended stats, `EXPLAIN`, plan caching, JIT).
- **More about the theory,** optional reading: [data-systems · Module 04 §1: Operating System Page Cache versus DBMS Buffer Pool: The Double Buffering Dilemma](../../../architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md#1-operating-system-page-cache-versus-dbms-buffer-pool-the-double-buffering-dilemma), about cache/I/O cost context. This track owns PostgreSQL's `seq_page_cost`/`random_page_cost`, `pg_statistic_ext`, `EXPLAIN (ANALYZE, BUFFERS)`, `plan_cache_mode`, and JIT defaults.

---

## Interview Drill

<details><summary>1. Why should `random_page_cost` be changed from 4.0 to 1.1 on modern production database servers?</summary>

`random_page_cost` measures the estimated cost of reading an arbitrary 8KB disk page relative to a sequential page read (`seq_page_cost = 1.0`). The default of 4.0 is a compromise for mechanical disks: a random read there costs much more than four sequential ones, but most random reads are assumed to be in cache. On an SSD a random read costs little more than a sequential one, so 4.0 biases the planner against index scans. The documentation gives 1.1 as an example for solid-state drives. Compare plans before and after the change.

More in [2. Mathematical Foundations: The PostgreSQL Cost Model](#2-mathematical-foundations-the-postgresql-cost-model).

</details>

<details><summary>2. Explain how correlated columns lead to catastrophic query execution plans, and how `CREATE STATISTICS` fixes the issue.</summary>

By default, the PostgreSQL optimizer assumes attribute value independence: $P(A \land B) = P(A) \times P(B)$. For correlated columns (such as `city = 'San Francisco'` and `state = 'California'`), this formula multiplies probabilities together, resulting in an extreme underestimate of matching rows (e.g. estimating 10 rows when there are actually 100,000). Believing the result set is tiny, the planner selects a Nested Loop join. At execution time, the engine loops 100,000 times instead of 10, causing query time to explode. `CREATE STATISTICS ... (dependencies, mcv) ON colA, colB FROM table` followed by `ANALYZE` gathers statistics about the combination, allowing the optimizer to accurately estimate row counts and select Hash or Merge joins.

More in [4. The Correlated Column Trap & Extended Statistics](#4-the-correlated-column-trap--extended-statistics).

</details>

<details><summary>3. Describe the prepared statement generic plan flip mechanism and why it can trigger sudden query latency cliffs.</summary>

When a query is prepared, PostgreSQL generates parameter-specific custom plans for the first five executions. On the sixth execution, it compares the average cost of custom plans with the estimated cost of a generic plan (which plans without knowing parameter values). If the generic plan is cheaper, the server uses it from then on. If data is heavily skewed (e.g. 99% inactive, 1% active), the generic plan is made for an average value. After five calls with the common status it wins, and a later call for the rare status gets a plan for far too many rows, for example a sequential scan instead of an index lookup.

More in [6. Prepared Statements: Generic vs. Custom Plan Flips](#6-prepared-statements-generic-vs-custom-plan-flips).

</details>

<details><summary>4. What are the key metrics to evaluate in `EXPLAIN (ANALYZE, BUFFERS)` output to identify I/O bottlenecks?</summary>

1. `shared hit` vs `shared read`: `shared hit` indicates pages retrieved directly from memory (`shared_buffers`), while `read` indicates pages that were not in PostgreSQL memory and required kernel filesystem reads. A high `read` count relative to `hit` indicates misses in `shared_buffers`. The kernel may still serve them from its page cache, so read the I/O timings too.
2. `rows` (estimated) vs `actual rows`: A divergence of more than an order of magnitude indicates outdated or inaccurate statistics, suggesting `ANALYZE` or `CREATE STATISTICS` is needed.
3. `loops`: Execution counters on nested loop nodes. The actual time and row count of an inner node must be multiplied by `loops` to determine its true cost.
4. `dirtied` / `written`: Indicates the volume of memory pages altered or flushed to disk by the query.

More in [5. Reading `EXPLAIN (ANALYZE, BUFFERS)` Execution Plans](#5-reading-explain-analyze-buffers-execution-plans).

</details>

<details><summary>5. Why did PostgreSQL 19 change the default setting of `jit` to `off`?</summary>

JIT (Just-In-Time) compilation uses LLVM to compile expressions and tuple deforming into native machine code. While beneficial for long-running analytical queries (OLAP) processing millions of rows, JIT needs time to compile before the first row. In a short transactional query, compilation can take longer than the query itself. The planner was supposed to avoid this with cost thresholds, but its cost estimates proved unreliable, so PostgreSQL 19 turns `jit` off by default. Analytical systems turn it on themselves.

More in [7. Just-In-Time (JIT) Compilation: Benefits & OLTP Hazard](#7-just-in-time-jit-compilation-benefits--oltp-hazard).

</details>

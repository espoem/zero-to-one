# Module 04 — Advanced SQL, CTEs, Window Functions & Analytics

Welcome to **Module 04** of the PostgreSQL curriculum. This module delivers an academically rigorous and production-tested exploration of analytical SQL in PostgreSQL 18. We analyze Common Table Expression (CTE) inlining and the `MATERIALIZED` optimization fence, construct writable data pipelines, trace recursive graph evaluation with SQL:2016 `CYCLE` detection, dissect window frame mechanics (`ROWS`, `RANGE`, `GROUPS`), evaluate multi-dimensional aggregation (`GROUPING SETS`, `ROLLUP`, `CUBE`), and investigate analytical evolutions including PostgreSQL 19's `IGNORE NULLS`.

---

## 1. Core Terminology & Concept Definitions

- **Common Table Expression (CTE)**: A named temporary result set defined using the `WITH` clause that exists only within the execution scope of a single query.
- **CTE Inlining**: An optimizer behavior (default since PostgreSQL 12) where the planner flattens non-recursive, side-effect-free CTEs directly into the parent query, allowing joint cost estimation and predicate pushdown.
- **Optimization Fence (`AS MATERIALIZED`)**: An explicit hint instructing the query planner to evaluate a CTE independently into a temporary in-memory or on-disk worktable, preventing predicate pushdown across the CTE boundary.
- **Writable CTE**: A data-modifying statement (`INSERT`, `UPDATE`, `DELETE`) enclosed inside a `WITH` clause using `RETURNING`, enabling atomic multi-table state pipelines.
- **Recursive CTE**: An iterative query comprising an **Anchor Member** and a **Recursive Member** joined by `UNION` or `UNION ALL`, executed repeatedly over a dynamic working table until an empty set is produced.
- **`CYCLE` Clause (SQL:2016)**: A declarative standard clause that tracks visited node identifiers during recursive evaluation, setting a boolean flag and terminating recursion when an infinite loop or graph cycle is detected.
- **Window Frame**: The dynamic subset of rows within a window partition over which aggregate and ranking functions are calculated, bounded by `ROWS`, `RANGE`, or `GROUPS`.
- **RunCondition Optimization**: An executor optimization that short-circuits window function processing once a bounding filter condition (e.g., `row_number() <= 10`) is satisfied.

---

## 2. Common Table Expressions: Inlining vs. `AS MATERIALIZED`

Prior to PostgreSQL 12, all CTEs acted as rigid optimization fences: they were materialized into temporary structures, preventing the planner from pushing outer `WHERE` filters down into the CTE.

### Modern CTE Inlining

In PostgreSQL 18, standard CTEs are automatically inlined:

```sql
WITH customer_orders AS (
    SELECT o.id, o.customer_id, o.total_amount, o.order_date
    FROM orders o
    JOIN customers c ON c.id = o.customer_id
)
SELECT * FROM customer_orders
WHERE order_date >= '2026-01-01';
```

The optimizer inlines `customer_orders` into the main query, pushing `order_date >= '2026-01-01'` directly into the scan on `orders`, taking advantage of available indexes.

### When to Force Materialization (`AS MATERIALIZED`)

Sometimes inlining produces sub-optimal plans (e.g., when a computationally intensive CTE is referenced multiple times in the outer query, causing duplicate evaluation). The `AS MATERIALIZED` modifier forces independent evaluation:

```sql
WITH expensive_calculation AS MATERIALIZED (
    -- Evaluated exactly once, cached, and reused:
    SELECT department_id, AVG(salary) AS avg_sal
    FROM payroll_ledger
    GROUP BY department_id
)
SELECT e.name, e.salary, c.avg_sal
FROM employees e
JOIN expensive_calculation c ON c.department_id = e.department_id
WHERE e.salary > c.avg_sal;
```

---

## 3. Writable CTEs: Atomic Multi-Table Pipelines

PostgreSQL allows `INSERT`, `UPDATE`, and `DELETE` statements inside CTEs, provided they include a `RETURNING` clause. All statements within a single query execute under the same snapshot and commit atomically.

### Moving Records Between Tables Without Intermediary App Logic

```sql
WITH archived_events AS (
    -- Atomic DELETE and capture of rows
    DELETE FROM live_event_stream
    WHERE created_at < NOW() - INTERVAL '30 days'
    RETURNING event_id, payload, created_at
)
-- Atomic INSERT into cold archive table
INSERT INTO cold_event_archive (event_id, payload, archived_at)
SELECT event_id, payload, created_at
FROM archived_events;
```

---

## 4. Recursive CTEs & SQL:2016 `CYCLE` Detection

A recursive CTE executes using an internal **Working Table** ($W$) and an **Intermediate Table** ($I$):

```mermaid
flowchart TD
    Anchor["1. Evaluate Anchor Member -> Emit results to Working Table W"]
    Anchor --> CheckEmpty{"Is Working Table W empty?"}
    CheckEmpty -->|No| Rec["2. Execute Recursive Member using W -> Result to Intermediate Table I"]
    Rec --> Append["3. Append I to cumulative result set"]
    Append --> Swap["4. Replace W with I, clear I"]
    Swap --> CheckEmpty
    CheckEmpty -->|Yes| Finish["5. Recursion Terminates -> Return final result"]
```

### Hierarchical Tree Traversal

```sql
CREATE TABLE organization_nodes (
    node_id INT PRIMARY KEY,
    parent_id INT REFERENCES organization_nodes(node_id),
    title TEXT NOT NULL
);

WITH RECURSIVE org_hierarchy AS (
    -- Anchor Member: Root node
    SELECT node_id, parent_id, title, 1 AS depth
    FROM organization_nodes
    WHERE parent_id IS NULL

    UNION ALL

    -- Recursive Member: Traverse child nodes
    SELECT c.node_id, c.parent_id, c.title, p.depth + 1
    FROM organization_nodes c
    JOIN org_hierarchy p ON p.node_id = c.parent_id
)
SELECT * FROM org_hierarchy ORDER BY depth, node_id;
```

### Graph Cycles & The Declarative `CYCLE` Clause

In cyclic graphs (e.g., social networks or bad data where $A \rightarrow B \rightarrow A$), standard recursion runs infinitely until out-of-memory or stack overflow occurs.

PostgreSQL natively supports the SQL:2016 standard `CYCLE` clause:

```sql
WITH RECURSIVE graph_traverse AS (
    SELECT node_id, neighbor_id, 1 AS path_length
    FROM network_edges
    WHERE node_id = 1

    UNION ALL

    SELECT e.node_id, e.neighbor_id, g.path_length + 1
    FROM network_edges e
    JOIN graph_traverse g ON g.neighbor_id = e.node_id
)
CYCLE neighbor_id SET is_cycle USING path_trace
SELECT node_id, neighbor_id, path_length, is_cycle, path_trace
FROM graph_traverse;
```

When `neighbor_id` has already been visited along the path, `is_cycle` evaluates to `true`, and the engine stops following that branch.

---

## 5. Window Frames in Depth: `ROWS`, `RANGE` & `GROUPS`

A window function operates on a partition of rows without collapsing them into a single row. The exact rows evaluated are governed by the **Window Frame**:

$$\{ \text{ROWS} \mid \text{RANGE} \mid \text{GROUPS} \} \quad \text{BETWEEN} \quad \text{frame-start} \quad \text{AND} \quad \text{frame-end}$$

```mermaid
flowchart LR
    subgraph WindowFrames["Window Frame Types"]
        ROWS["ROWS:<br/>Physical row offset count<br/>(e.g., 2 PRECEDING)"]
        RANGE["RANGE:<br/>Logical value offset on ORDER BY<br/>(e.g., INTERVAL '7 days')"]
        GROUPS["GROUPS:<br/>Offset by distinct peer groups<br/>of ORDER BY values"]
    end
```

### The Default Window Frame Pitfall

When an `ORDER BY` clause is present inside `OVER ()`, SQL mandates a default frame: $$\text{RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW}$$

This evaluates from the start of the partition through all **peers** of the current row (rows with identical `ORDER BY` values).

```sql
-- DANGEROUS: If multiple transactions share the exact same timestamp,
-- RANGE evaluates the sum across ALL peer rows simultaneously!
SELECT
    id, created_at, amount,
    SUM(amount) OVER (
        ORDER BY created_at
        -- Implicit: RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS running_total_range,
    SUM(amount) OVER (
        ORDER BY created_at
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS running_total_rows
FROM financial_ledger;
```

### Frame Exclusion Clauses

You can selectively omit rows from the calculation frame:

- **`EXCLUDE CURRENT ROW`**: Omit the current row, keeping its peers.
- **`EXCLUDE GROUP`**: Omit the current row and all its peer rows.
- **`EXCLUDE TIES`**: Keep the current row, but omit any peers sharing its sort key.

---

## 6. Analytical Navigation & PostgreSQL 19 `IGNORE NULLS`

Window navigation functions inspect neighboring rows within the partition:

- `LAG(col, offset, default)`: Value from $N$ rows prior.
- `LEAD(col, offset, default)`: Value from $N$ rows ahead.
- `FIRST_VALUE(col)` / `LAST_VALUE(col)`: Boundary values of the current frame.

### The Problem of Sparse Sensor Data

In IoT and financial series, data streams often contain `NULL`s for missing ticks. Finding the "last known non-null value" historically required complex self-joins or array aggregates.

### PostgreSQL 19 Forward-Look: `IGNORE NULLS`

PostgreSQL 19 adds the SQL-standard `IGNORE NULLS` clause:

```sql
-- PostgreSQL 19 Native Non-Null Lookback:
SELECT
    device_id, recorded_at, temperature,
    LAG(temperature) IGNORE NULLS OVER (
        PARTITION BY device_id
        ORDER BY recorded_at
    ) AS last_known_temperature
FROM sensor_telemetry;
```

### 6.1 SQL Gaps and Islands: Row-Number Difference Grouping

A **gap-and-islands** query finds maximal runs of consecutive values (dates, IDs, sequence numbers). The standard window trick assigns every row a row number in the same order as the sequence; subtract that row number from a numeric/date value to get a **group key that stays constant across a consecutive run and changes at every gap**:

```sql
WITH distinct_days AS (
    SELECT DISTINCT activity_date
    FROM daily_activity
),
grouped AS (
    SELECT activity_date,
           activity_date - ROW_NUMBER() OVER (ORDER BY activity_date)::int AS island_key
    FROM distinct_days
)
SELECT MIN(activity_date) AS island_start,
       MAX(activity_date) AS island_end,
       COUNT(*) AS consecutive_days
FROM grouped
GROUP BY island_key
ORDER BY island_start;
```

**Invariant:** within an island, both `activity_date` and `ROW_NUMBER()` increase by exactly one per row, so their difference `island_key` is constant; at a gap, the date jumps by more than one while the row number jumps by one, so the key changes. Deduplicate dates first (a duplicate date would increment the row number without advancing the date and create a false gap). An equivalent `LAG` formulation flags each start with `activity_date - LAG(activity_date) > 1` and takes a running `SUM` of the flag; both are $O(n \log n)$ from the sort unless an index supplies order. For integer IDs the same `value - ROW_NUMBER()` trick works because both operands are integers; for dates cast the row number to `int` so PostgreSQL uses date-minus-integer arithmetic.

### 6.2 Product Analytics: Parameterised DAU/WAU/MAU, Cohorts, and Churn

Define the **activity predicate** once as a parameter (for example `event = 'session_start'`), along with the event timestamp timezone and the window definition; changing the metric must change the predicate, not quietly change the timezone or include bots. DAU is the count of distinct active users per UTC day:

```sql
SELECT date_trunc('day', occurred_at AT TIME ZONE 'UTC') AS day,
       COUNT(DISTINCT user_id) AS dau
FROM events
WHERE event = 'session_start'
GROUP BY day
ORDER BY day;
```

For WAU/MAU, define whether the window is **calendar-aligned** or **rolling**: rolling 7-day active users at each day $d$ count distinct users with an event in $[d-6, d]$; express it with `generate_series` over days and a range join (or a window frame over a daily user-day table), and state the choice in the metric definition. Cohort retention assigns each user to the month of their first qualifying activity, then computes for each period index $k \ge 0$:

$$\text{Retention}(C, k) = \frac{|\{u \in C : \text{active in period } k\}|}{|C|}, \qquad \text{Churn}(C, k) = 1 - \text{Retention}(C, k)$$

```sql
WITH first_seen AS (
    SELECT user_id,
           date_trunc('month', MIN(occurred_at) AT TIME ZONE 'UTC') AS cohort_month
    FROM events
    WHERE event = 'session_start'
    GROUP BY user_id
),
activity AS (
    SELECT DISTINCT user_id,
           date_trunc('month', occurred_at AT TIME ZONE 'UTC') AS active_month
    FROM events
    WHERE event = 'session_start'
)
SELECT f.cohort_month,
       ((EXTRACT(YEAR FROM a.active_month) - EXTRACT(YEAR FROM f.cohort_month)) * 12
        + (EXTRACT(MONTH FROM a.active_month) - EXTRACT(MONTH FROM f.cohort_month)))::int AS period_index,
       COUNT(DISTINCT a.user_id) AS active_users,
       COUNT(DISTINCT a.user_id)::numeric / COUNT(DISTINCT f.user_id) AS retention
FROM first_seen f
JOIN activity a USING (user_id)
GROUP BY f.cohort_month, period_index
ORDER BY f.cohort_month, period_index;
```

**Parameterisation rule:** the same skeleton defines **user activity churn** or **subscription churn** only after fixing the activity predicate, cancellation event source, observation window, and timezone; those are different metrics and must not share a label. Cohort period 0 is by construction the cohort size (100% retention). Do not compare cohorts of different sizes without reporting the denominator, and remember that calendar-month arithmetic via `EXTRACT` is not the same as `age()` or a 30-day window.

---

## 7. Multi-Dimensional Aggregation: `GROUPING SETS`, `ROLLUP` & `CUBE`

Calculating aggregates across multiple dimensional hierarchies in a single query avoids executing multiple separate `GROUP BY` queries and `UNION ALL` scans.

```sql
SELECT
    region,
    product_category,
    SUM(sales_amount) AS total_sales,
    GROUPING(region) AS is_region_subtotal,
    GROUPING(product_category) AS is_category_subtotal
FROM regional_sales
GROUP BY GROUPING SETS (
    (region, product_category), -- Detailed breakdown
    (region),                   -- Subtotal per region
    ()                          -- Grand total across all regions
);
```

### Hierarchy Helpers: `ROLLUP` and `CUBE`

- **`ROLLUP (year, quarter, month)`**: Generates hierarchical subtotals ($N+1$ groupings):
  1. `(year, quarter, month)`
  2. `(year, quarter)`
  3. `(year)`
  4. `()`
- **`CUBE (region, category)`**: Generates all $2^N$ combinatorial groupings:
  1. `(region, category)`
  2. `(region)`
  3. `(category)`
  4. `()`

### The `FILTER (WHERE ...)` Clause

Modern PostgreSQL supports the SQL standard `FILTER` clause directly on aggregate functions, avoiding inefficient `CASE WHEN` constructs:

```sql
SELECT
    account_id,
    COUNT(*) AS total_tx,
    COUNT(*) FILTER (WHERE status = 'settled') AS settled_tx,
    SUM(amount) FILTER (WHERE amount > 1000) AS large_volume_sum
FROM transactions
GROUP BY account_id;
```

---

## 8. Then vs. Now: Advanced SQL & Analytics

| Feature | PostgreSQL $\le$ 11 | PostgreSQL 12–17 | PostgreSQL 18 & 19 (Current) |
| :-- | :-- | :-- | :-- |
| **CTE Optimization** | Rigid optimization fence (always materialized) | Inlined by default; `AS [NOT] MATERIALIZED` syntax | Inlined with cost model pushdown |
| **Cycle Detection** | Manual path array tracking (`path \|\| id`) | SQL:2016 **`CYCLE`** clause | Standard `CYCLE` with path verification |
| **Window Pushdown** | Full partition evaluated before filtering | RunCondition optimization in executor | Enhanced incremental sorting for window aggregates |
| **Null Navigation** | Required custom aggregates / PL/pgSQL | Required custom subqueries | PG19 native **`IGNORE NULLS`** clause |

### 8.1 PostgreSQL vs MySQL Dialect Notes for Analytics Queries

MySQL syntax does not run verbatim in PostgreSQL. Verify function names, date arithmetic, and interval syntax against the pinned PostgreSQL 18 documentation before running:

| Task | PostgreSQL 18 (verified syntax) | MySQL contrast (do not copy into PostgreSQL) |
| :-- | :-- | :-- |
| Month/day bucket | `date_trunc('month', ts AT TIME ZONE 'UTC')` | `DATE_FORMAT(ts, '%Y-%m-01')` |
| Date difference in days | `date_b - date_a` (integer for `date`), or `EXTRACT(EPOCH FROM (ts_b - ts_a))/86400` | `DATEDIFF(date_b, date_a)` (no PostgreSQL `DATEDIFF`) |
| Series generation | `generate_series(start_ts, end_ts, interval '1 day')` | Recursive CTE / calendar table |
| Conditional aggregate | `COUNT(*) FILTER (WHERE status = 'paid')` | `SUM(status = 'paid')` or `CASE` |
| Top-1 per group | `DISTINCT ON (group_key) ... ORDER BY group_key, metric DESC` or `ROW_NUMBER()` | `ROW_NUMBER()` / MySQL 8 window functions |
| Timestamp arithmetic | `ts + interval '7 days'`, `ts1 - ts2` gives `interval` | `DATE_ADD(ts, INTERVAL 7 DAY)`, `TIMESTAMPDIFF` |

Both engines support standard window functions (`ROW_NUMBER`, `RANK`, `LAG`, `LEAD`, `SUM OVER`), but function names and implicit casts differ. Test SQL in the pinned engine (`examples/04-advanced-sql-ctes-and-window-functions.ts` runs on PGlite/PostgreSQL 18 semantics) rather than assuming cross-dialect syntax.

---

## Gaps-and-Islands Grouping Procedure

<!-- algorithm: FIND_DATE_ISLANDS lib=../examples/lib/04-gaps-and-islands.ts#findDateIslands -->

```text
FIND_DATE_ISLANDS(days)
1   1. if days is empty then return []
2   2. distinct ← sort(deduplicate(days)) ascending
3   3. groups ← empty map from integer key to (startDay, endDay, length)
4   4. for i ← 0 to length(distinct) − 1
5   5.     // invariant: within any consecutive run of distinct dates,
6   6.     //            (distinct[i] − (i + 1)) stays strictly constant; across any gap ≥ 2 it increases
7   7.     key ← distinct[i] − (i + 1)
8   8.     if key not in groups
9   9.         groups[key] ← (distinct[i], distinct[i], 1)
10   10.    else
11   11.        groups[key].endDay ← distinct[i]; groups[key].length ← groups[key].length + 1
12   12. return values(groups) sorted by startDay ascending
```

The invariant holds because deduplication guarantees `distinct[i] - distinct[i-1] ≥ 1`; equality holds iff the two days are consecutive, keeping `distinct[i] - (i + 1)` unchanged, while any gap `≥ 2` increases the key strictly and starts a new island. Complexity is $O(n \log n)$ time from sorting/deduplication and $O(n)$ space. Implemented in [`../examples/lib/04-gaps-and-islands.ts`](../examples/lib/04-gaps-and-islands.ts) and cross-checked against a gap-scan oracle (`findDateIslandsNaive`).

**Optimizations:** When a B-tree index already delivers ordered distinct values, PostgreSQL skips the explicit Sort node for `ROW_NUMBER() OVER (ORDER BY ...)`, cutting CPU latency and memory use (trade-off: requires maintaining the index on write-heavy tables); grouping via `LAG` plus a running flag avoids hash-table grouping over negative integer keys (trade-off: adds an extra window pass).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Writable CTE snapshot visibility surprising developers expecting sequential writes**

- **Naive assumption / failure mode:** Developers chain an `UPDATE` CTE and a `SELECT` against the same base table in one `WITH` statement, expecting the outer query to observe the modified rows on the base table.
- **Mechanism and observable signal:** All sub-statements inside a single writable-CTE query share the **exact same MVCC snapshot**; reading the base table directly in the outer query sees the pre-mutation rows rather than the CTE changes, producing silent stale reads or duplicate inserts despite zero SQL errors.
- **Production practice and trade-off:** Always read from the CTE alias fed by `RETURNING` (not the target table itself) when chaining mutations in one statement, or split dependent steps across sequential statements inside a transaction; splitting adds round-trips and requires explicit ordering if later statements depend on earlier row visibility.

**Case 2: `RANGE` peer expansion inflating financial running totals on batch imports**

- **Naive assumption / failure mode:** Analysts write `SUM(amount) OVER (ORDER BY created_at)` expecting a row-by-row running ledger balance.
- **Mechanism and observable signal:** Because the SQL standard defaults `OVER (ORDER BY ...)` to `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW`, rows imported with identical timestamps share a single peer group and emit identical cumulative sums across every peer row instead of stepping sequentially.
- **Production practice and trade-off:** Specify `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` with a deterministic tiebreaker (`ORDER BY created_at, id`); this adds sort-key width in the executor sort buffer in exchange for reproducible, step-wise running totals.

## Expert and Niche Boundary Cases

- **Duplicate dates fracture row-number gap-and-islands grouping — Trigger:** Repeated dates enter `activity_date - ROW_NUMBER()` without a prior `DISTINCT` step. **Observable signal:** `ROW_NUMBER()` increments on the duplicate while `activity_date` stays flat, decrementing `island_key` and splitting one consecutive run into false islands. **Blast radius:** Under-reported user streaks and inflated churn counts across analytics dashboards. **Decision/containment rule:** Deduplicate keys inside a `DISTINCT` CTE or `GROUP BY` before subtracting `ROW_NUMBER()`. Proof: [`../examples/04-analytics-ctes.test.ts`](../examples/04-analytics-ctes.test.ts) › `"findDateIslands matches naive gap-scan oracle across deterministic shuffled inputs with duplicates"` — asserts `findDateIslands` matches `findDateIslandsNaive` across duplicate-containing and 50 seeded shuffled cases.
- **Peer-group sum collapse under implicit `RANGE` frame — Trigger:** Multiple rows share an identical `ORDER BY` value in `SUM(amount) OVER (ORDER BY ts)` with no explicit frame clause. **Observable signal:** Row 1 (`amount = 100`) reports `300` instead of `100` because it includes peer row 2 (`amount = 200`). **Blast radius:** Overstated point-in-time balance checks and false overdraft alerts. **Decision/containment rule:** Require explicit `ROWS BETWEEN ...` whenever a calculation represents row-level accumulation. Proof: [`../examples/04-analytics-ctes.test.ts`](../examples/04-analytics-ctes.test.ts) › `"RANGE default frame merges peer timestamps while ROWS produces strictly incremental running sums"` — asserts `range_sum` returns `[300, 300, 350]` while `rows_sum` returns `[100, 300, 350]`.
- **Recursive CTE `CYCLE` terminates directed loops without infinite worktable growth — Trigger:** Cyclic edges (for example `(1, 2)` and `(2, 1)`) enter a `WITH RECURSIVE` graph walk lacking loop guards. **Observable signal:** Without `CYCLE`, execution consumes temp/RAM until statement timeout or disk exhaustion; with `CYCLE dst SET is_cycle USING path`, PostgreSQL flags `is_cycle = true` and stops expanding the looping branch. **Blast radius:** Unbounded CPU and temp-file growth on corrupted parent-child hierarchies. **Decision/containment rule:** Attach declarative `CYCLE` (or a depth cap) to every recursive graph query over untrusted edge data. Proof: [`../examples/04-analytics-ctes.test.ts`](../examples/04-analytics-ctes.test.ts) › `"recursive CTE CYCLE clause halts traversal on a 2-node directed cycle and flags is_cycle"` — asserts the query terminates and emits at least one row with `is_cycle === true`.

## Continuity

- **Previous module:** [Module 03: SQL Querying, Filtering, Joins & Mutations](03-sql-querying-filtering-and-joins.md)
- **Next module:** [Module 05: Semi-Structured Data, JSONB & Full-Text Search](05-json-jsonb-and-full-text-search.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 4 (CTEs, recursion/`CYCLE`, window frames, gaps-and-islands, analytics).
- **Cross-track ownership:** [data-systems · Module 01 §2: Normalization Theory: Functional Dependencies to BCNF](../../../architecture/data-systems/modules/01-data-models-and-query-languages.md#2-normalization-theory-functional-dependencies-to-bcnf) owns recursive Datalog fixed-point foundations; this track adds PostgreSQL's CTE inlining/`AS MATERIALIZED`, writable CTEs, `CYCLE`, and window frame mechanics.

---

## Interview Drill

<details><summary>1. How did PostgreSQL 12 change CTE optimization, and when must you use `AS MATERIALIZED`?</summary>

Prior to PostgreSQL 12, all CTEs were optimization fences: the engine materialized the CTE into a temporary worktable, preventing the planner from pushing outer `WHERE` predicates into the CTE. In PostgreSQL 12+, non-recursive side-effect-free CTEs are automatically inlined and flattened into the parent query, allowing joint join reordering and index predicate pushdown. You should explicitly declare a CTE `AS MATERIALIZED` when the CTE is referenced multiple times in the outer query (preventing the engine from computing it more than once) or when you deliberately want to prevent the optimizer from generating a complex combined plan.
</details>

<details><summary>2. Explain the fundamental difference between `ROWS BETWEEN`, `RANGE BETWEEN`, and `GROUPS BETWEEN` in a window frame.</summary>

- `ROWS BETWEEN` specifies frame boundaries as a physical count of rows before or after the current row (e.g., `ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING`).
- `RANGE BETWEEN` specifies boundaries as a logical offset relative to the value of the `ORDER BY` expression (e.g., `RANGE BETWEEN INTERVAL '1 day' PRECEDING AND CURRENT ROW`). Identical values of the `ORDER BY` key are treated as peers.
- `GROUPS BETWEEN` specifies boundaries as an offset of distinct peer groups of `ORDER BY` values (e.g., `GROUPS BETWEEN 2 PRECEDING AND CURRENT ROW` includes all rows belonging to the current group and the preceding two distinct groups of sort keys).

</details>

<details><summary>3. Why is `RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` dangerous for running totals when timestamps are not unique?</summary>

Because `RANGE` treats rows with identical values of the sorting key as peers. If five transactions share the exact same timestamp, the window frame extends through the end of the peer group. As a result, all five rows will display the identical cumulative total (the sum including all five rows) rather than an incremental row-by-row running balance. To guarantee strictly progressive running totals, you must specify `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` and include a secondary unique tiebreaker in the `ORDER BY` clause.
</details>

<details><summary>4. How does a recursive CTE prevent infinite loops using the SQL:2016 `CYCLE` clause?</summary>

In cyclic graphs (e.g., $A \rightarrow B \rightarrow A$), recursion continues indefinitely unless terminated. The `CYCLE column SET is_cycle USING path` clause directs the engine to maintain an array of visited values for `column`. If a newly produced row contains a value already present in the path array, the engine sets the boolean column `is_cycle` to `true` and suppresses further recursive evaluation on that branch, allowing the query to terminate safely without application-level loop guards.
</details>

<details><summary>5. What is the operational advantage of `FILTER (WHERE ...)` over `CASE WHEN` inside aggregate functions?</summary>

The `FILTER (WHERE condition)` clause is SQL-standard and directly instructs the aggregation node to discard non-matching tuples before feeding them into the accumulator. With `CASE WHEN condition THEN val ELSE NULL END`, the expression must still be evaluated for every tuple and passed to the aggregate function, which checks for `NULL`. The `FILTER` syntax is more concise, less error-prone with count functions (`COUNT(val)` vs `COUNT(*)`), and optimizes execution speed in the executor.
</details>

<details><summary>6. Why does `activity_date - ROW_NUMBER() OVER (ORDER BY activity_date)` identify consecutive-date islands, and what breaks it?</summary>

Within a consecutive run, both the date and the row number increase by one per row, so their difference is constant; at a gap, the date jumps by more than one while the row number jumps by one, changing the key. It breaks if duplicate dates are not removed first (the row number advances without the date) or if a non-consecutive numeric domain is used without normalizing; use `DISTINCT` dates and validate that the key changes exactly at gaps. A `LAG` + running-sum boundary formulation is equivalent.

- Ref: [modules/04-advanced-sql-ctes-and-window-functions.md](04-advanced-sql-ctes-and-window-functions.md#61-sql-gaps-and-islands-row-number-difference-grouping), PostgreSQL 18 docs: https://www.postgresql.org/docs/18/functions-window.html

</details>

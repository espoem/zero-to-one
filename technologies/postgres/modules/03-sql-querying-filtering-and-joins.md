# Module 03 — SQL Querying, Filtering, Joins & Mutations

Welcome to **Module 03** of the PostgreSQL curriculum. This module provides an advanced, academically grounded analysis of relational querying, data filtering, and high-performance mutations in PostgreSQL 19. We dissect Three-Valued Logic (3VL) and NULL hazards, compare physical join execution algorithms (Nested Loop, Hash, Merge), harness `LATERAL` joins, implement deterministic Keyset Pagination, evaluate high-concurrency Upsert strategies (`ON CONFLICT` vs `MERGE`), investigate PostgreSQL 18's `RETURNING OLD/NEW` capabilities, and use the query features that PostgreSQL 19 adds.

---

## 1. Core Terminology & Concept Definitions

- **Three-Valued Logic (3VL)**: The formal boolean algebraic system implemented by SQL where truth values evaluate to `TRUE`, `FALSE`, or `UNKNOWN` (representing unassigned or missing values).
- **Null-Safe Equality (`IS DISTINCT FROM`)**: A comparison operator that treats two `NULL` values as identical and a `NULL` and non-`NULL` value as distinct, evaluating deterministically to `TRUE` or `FALSE` without ever returning `UNKNOWN`.
- **Nested Loop Join**: A join algorithm that iterates through an outer relation row by row and searches an inner relation for matching keys (highly efficient when the inner relation has an index).
- **Hash Join**: A join algorithm that reads an inner relation into an in-memory hash table and probes it with rows from an outer relation (optimal for large unsorted datasets when the hash table fits in `work_mem`).
- **Merge Join**: A join algorithm that simultaneously steps through two pre-sorted relations, matching keys in linear time ($O(N + M)$).
- **`LATERAL` Join**: A correlated `FROM`-clause subquery or function invocation evaluated repeatedly for each row emitted by preceding relations in the `FROM` list.
- **Keyset Pagination (Seek Method)**: A pagination pattern that fetches subsequent result pages using strict range predicates on indexed sorting columns (`WHERE (created_at, id) < ($last_time, $last_id)`), so the cost of a page does not depend on its depth.
- **`RETURNING OLD / NEW`**: A PostgreSQL 18 DML capability that exposes both the pre-mutation tuple state (`OLD`) and post-mutation tuple state (`NEW`) in the `RETURNING` clause of `INSERT`, `UPDATE`, `DELETE` and `MERGE`.

---

## The Order in Which a Query Is Evaluated

SQL is written in one order and evaluated in another. The order below defines the result. The planner may do the work differently, as long as the result is the same.

```mermaid
flowchart TD
    A["1. FROM and JOIN: combine rows"] --> B["2. WHERE: keep rows"]
    B --> C["3. GROUP BY: one row per group"]
    C --> D["4. HAVING: keep groups"]
    D --> E["5. SELECT: compute columns and window functions"]
    E --> F["6. DISTINCT, then UNION and the like"]
    F --> G["7. ORDER BY: sort"]
    G --> H["8. LIMIT and OFFSET: cut"]
```

Many error messages follow from this list:

- `WHERE total > 100` fails when `total` is an alias from `SELECT`, because step 2 comes before step 5. `ORDER BY total` works.
- `WHERE count(*) > 1` fails, because groups do not exist yet. A condition on an aggregate belongs in `HAVING`. A condition on a plain column belongs in `WHERE`, where it removes rows before the grouping work.
- A window function cannot stand in `WHERE`. Wrap the query and filter outside ([Module 04](04-advanced-sql-ctes-and-window-functions.md#5-window-frames-in-depth-rows-range--groups)).
- Without `ORDER BY` the order of the rows is undefined, also when it has always looked sorted.

### What Each Join Keeps

| Join | Rows in the result |
| :-- | :-- |
| `INNER JOIN` | Pairs that match |
| `LEFT JOIN` | The same pairs, and each left row without a match, with `NULL` on the right |
| `RIGHT JOIN`, `FULL JOIN` | The same for the right side, or for both |
| `CROSS JOIN` | Every pair |
| `WHERE EXISTS (…)` | Each left row at most once, if a match exists (semi-join) |
| `WHERE NOT EXISTS (…)` | Each left row without a match (anti-join) |

Two mistakes give wrong numbers without an error.

**A filter turns `LEFT JOIN` into `INNER JOIN`.** Customers with their paid orders, including customers without any:

```sql
-- Wrong: for a customer without orders o.status is NULL, and WHERE removes the row.
SELECT c.name, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.status = 'paid';

-- Right: the condition says which rows match, not which rows stay.
SELECT c.name, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id AND o.status = 'paid';
```

**Two joins multiply rows.** An order with two lines and two payments gives four rows, so both sums are doubled:

```sql
-- Wrong: every line appears once per payment.
SELECT o.id, sum(l.price), sum(p.amount)
FROM orders o JOIN lines l ON l.order_id = o.id JOIN payments p ON p.order_id = o.id
GROUP BY o.id;

-- Right: aggregate each side first, then join one row to one row.
SELECT o.id, l.total, p.paid
FROM orders o
LEFT JOIN (SELECT order_id, sum(price) AS total FROM lines GROUP BY order_id) l ON l.order_id = o.id
LEFT JOIN (SELECT order_id, sum(amount) AS paid FROM payments GROUP BY order_id) p ON p.order_id = o.id;
```

`sum(DISTINCT price)` is no repair: two lines with the same price would count once. The tests `"a filter in WHERE drops the unmatched rows of a LEFT JOIN"` and `"joining two child tables doubles both sums"` show both mistakes.

---

## 2. Three-Valued Logic (3VL) & The NULL Pitfall

In SQL's Three-Valued Logic, any standard comparison against `NULL` evaluates to `UNKNOWN`:

$$\text{UNKNOWN} \land \text{FALSE} = \text{FALSE}, \quad \text{UNKNOWN} \land \text{TRUE} = \text{UNKNOWN}, \quad \neg(\text{UNKNOWN}) = \text{UNKNOWN}$$

A `WHERE` clause filters out any row whose predicate does not evaluate strictly to `TRUE`. Consequently, predicates evaluating to `UNKNOWN` are silently discarded.

```mermaid
flowchart TD
    subgraph ThreeValuedLogic["3VL Predicate Evaluation"]
        Q["WHERE clause predicate"] --> Cond{"Does expression evaluate to TRUE?"}
        Cond -->|TRUE| Keep["Row Emitted in Result Set"]
        Cond -->|FALSE| Discard["Row Filtered Out"]
        Cond -->|"UNKNOWN (NULL)"| Discard
    end
```

### The `NOT IN (Subquery)` Catastrophe

Consider finding all customers who have not placed an order:

```sql
-- DANGEROUS: If orders.customer_id contains even ONE NULL value:
SELECT customer_id FROM customers
WHERE customer_id NOT IN (SELECT customer_id FROM orders);
```

#### Why This Returns Zero Rows

If `orders` contains IDs `(1, 2, NULL)`:

1. The condition expands to: `customer_id <> 1 AND customer_id <> 2 AND customer_id <> NULL`.
2. Any comparison `<> NULL` yields `UNKNOWN`.
3. `TRUE AND TRUE AND UNKNOWN` yields `UNKNOWN`. For customers 1 and 2 the result is `FALSE`.
4. The entire query returns **zero rows**, regardless of how many customers exist!

#### The Fix: `NOT EXISTS` or Anti-Join

```sql
-- Safe & Highly Optimized by Planner into Anti-Join:
SELECT c.customer_id
FROM customers c
WHERE NOT EXISTS (
    SELECT 1 FROM orders o WHERE o.customer_id = c.customer_id
);
```

> [!NOTE]
> PostgreSQL 19 plans `NOT IN (subquery)` as an anti-join when it can prove that neither side is `NULL`, for example because both columns are `NOT NULL`. The result does not change, only the plan. With a nullable column you still get the subplan and the `NULL` trap, so `NOT EXISTS` stays the safe form.

---

## 3. Physical Join Algorithms

The PostgreSQL optimizer translates logical SQL joins into one of three physical algorithms:

```mermaid
flowchart TD
    subgraph JoinSelection["Optimizer Physical Join Selection"]
        Join["Join Operation"] --> Size{"Inner relation small & indexed?"}
        Size -->|Yes| NL["Nested Loop Join<br/>Outer scan + Inner index lookup"]
        Size -->|No| Sort{"Are both inputs already sorted?"}
        Sort -->|Yes| MJ["Merge Join<br/>Linear scan over both inputs: O(N + M)"]
        Sort -->|No| HJ["Hash Join<br/>Build hash table of inner relation in work_mem,<br/>then probe with outer relation"]
    end
```

### Join Mechanics Comparison

| Join Method | Prerequisites | Time Complexity | Memory Consumption | Spill Behavior |
| :-- | :-- | :-- | :-- | :-- |
| **Nested Loop** | Highly selective outer query; indexed inner relation | $O(N \log M)$ with index | $O(1)$ negligible private memory | Never spills to disk |
| **Hash Join** | Equality operator (`=`) | $O(N + M)$ | $O(\text{Inner Relation Size})$ | Spills to multi-batch disk temp files if it exceeds `work_mem × hash_mem_multiplier` (2.0 by default) |
| **Merge Join** | Equality operator; pre-sorted inputs | $O(N \log N + M \log M)$ (or $O(N+M)$ if pre-indexed) | $O(1)$ streaming | Spills sort runs to disk if sorting required |

![PostgreSQL Physical Joins, BRIN Block-Range Pruning, and PG 18 B-Tree Skip Scan](../assets/03-06-joins-brin-skip-scan-animated.svg)

_Animated comparison of PostgreSQL's Nested Loop Join, Grace Hash Join with `work_mem` multi-batch disk spill, and Sort-Merge Join, paired with BRIN block-range pruning and PostgreSQL 18 B-Tree Skip Scan (Module 06)._

---

## 4. `LATERAL` Joins & Correlated Subqueries

A subquery in `FROM` cannot reference columns of preceding tables in the same `FROM` clause. The `LATERAL` keyword removes this restriction, enabling correlated execution per outer row.

### Solving the Top-N Per Category Problem

Fetch the three most recent transactions for every account in a single query:

```sql
SELECT
    a.account_id,
    a.account_name,
    t.transaction_id,
    t.amount,
    t.created_at
FROM accounts a
CROSS JOIN LATERAL (
    SELECT transaction_id, amount, created_at
    FROM transactions tx
    WHERE tx.account_id = a.account_id
    ORDER BY tx.created_at DESC
    LIMIT 3
) t;
```

When backed by a composite index on `transactions (account_id, created_at DESC)`, the planner executes an Index Scan per account, retrieving the top 3 rows in sub-millisecond time.

---

## 5. Keyset Pagination vs. `OFFSET` Pagination

Traditional web applications implement pagination using `LIMIT` and `OFFSET`:

```sql
-- ANTI-PATTERN for deep pages:
SELECT * FROM activity_feed
ORDER BY created_at DESC, id DESC
LIMIT 20 OFFSET 1000000;
```

### Why `OFFSET` Degrades Linearly ($O(N)$)

1. **Wasted I/O**: PostgreSQL must read 1,000,020 rows in order, throw away the first million and return the last 20. Without a matching index it must also sort the whole table first.
2. **Page Drift**: If a new row is inserted while a user navigates from Page 1 to Page 2, existing rows shift down by one offset, causing the user to observe duplicate rows across consecutive page loads.

### The Keyset Pagination Pattern

Keyset pagination replaces `OFFSET` with a deterministic boundary filter:

```sql
-- Keyset seek, equally fast on every page:
SELECT id, payload, created_at
FROM activity_feed
WHERE (created_at, id) < ('2026-10-30 11:45:00+00'::timestamptz, 948271)
ORDER BY created_at DESC, id DESC
LIMIT 20;
```

```mermaid
flowchart LR
    Index["Composite B-Tree Index: (created_at DESC, id DESC)"]
    Cursor["Seek directly to tuple (timestamp, id): O(log N)"]
    Read20["Read the next 20 leaf entries"]

    Index --> Cursor --> Read20
```

---

## 6. High-Concurrency Mutations: `ON CONFLICT` vs `MERGE`

### `INSERT ... ON CONFLICT` (PostgreSQL Upsert)

The `ON CONFLICT` clause guarantees atomic upserts at the tuple lock level:

```sql
INSERT INTO account_metrics (account_id, login_count, last_login)
VALUES (101, 1, NOW())
ON CONFLICT (account_id) DO UPDATE SET
    login_count = account_metrics.login_count + EXCLUDED.login_count,
    last_login = EXCLUDED.last_login;
```

The target constraint must match a unique or primary key index.

### SQL-Standard `MERGE`

PostgreSQL supports the `MERGE` statement of the SQL standard:

```sql
MERGE INTO inventory_levels target
USING incoming_shipments source
ON target.sku = source.sku
WHEN MATCHED AND target.quantity + source.quantity = 0 THEN
    DELETE
WHEN MATCHED THEN
    UPDATE SET quantity = target.quantity + source.quantity, updated_at = NOW()
WHEN NOT MATCHED THEN
    INSERT (sku, quantity, updated_at) VALUES (source.sku, source.quantity, NOW());
```

#### Behavioral Distinction:

- `ON CONFLICT` is an atomic, low-level tuple-locking primitive designed for high-concurrency single-table OLTP upserts.
- `MERGE` is a relational set-matching statement designed for bulk synchronization and multi-action data warehouse loading. Two sessions that merge the same new key at once can both decide to insert, and one fails with a unique violation (`23505`).

---

## 7. PostgreSQL 18 `RETURNING OLD/NEW` Mechanics

In PostgreSQL 18, `UPDATE` statements can access both the state of the tuple prior to modification (`OLD`) and the state following modification (`NEW`):

```sql
UPDATE user_profiles
SET status = 'active', tier = 'premium'
WHERE id = 42
RETURNING
    old.status AS old_status,
    new.status AS new_status,
    old.tier AS old_tier,
    new.tier AS new_tier;
```

### Client Driver Gotcha: Duplicate Column Names

If you write `RETURNING old.status, new.status` without column aliases, both columns are named `status` in the protocol result stream. In JavaScript/TypeScript (`node-postgres` or `pglite`):

```javascript
// WRONG: Duplicate keys collapse in JS object instantiation:
const res = await db.query('UPDATE ... RETURNING old.status, new.status');
console.log(res.rows[0]);
// Output: { status: 'active' } -> The "old" status was silently overwritten by "new"!

// CORRECT: Always assign distinct aliases:
const res = await db.query(
  'UPDATE ... RETURNING old.status AS old_status, new.status AS new_status',
);
console.log(res.rows[0]);
// Output: { old_status: 'pending', new_status: 'active' }
```

---

## Deleting Duplicate Rows and Keeping One

An import ran twice, and `contacts` now holds several rows with the same `email`. First decide what makes two rows duplicates and which one stays. The order needs a unique last column, otherwise two runs can choose different rows. Look at the rows before you delete them:

```sql
WITH ranked AS (
    SELECT id, email, created_at,
           ROW_NUMBER() OVER (PARTITION BY email ORDER BY created_at DESC, id DESC) AS copy
    FROM contacts
)
SELECT * FROM ranked WHERE copy > 1; -- the newest row of each email has copy = 1 and stays
```

The deletion uses the same query. On a large table, delete in batches and repeat until no row is left. Each batch commits on its own, so locks stay short and vacuum can work in between. Each batch also ranks the table again, which an index on `(email, created_at DESC, id DESC)` makes cheaper: it already has the order of the window, so the plan needs no sort.

```sql
WITH ranked AS ( /* as above */ )
DELETE FROM contacts
WHERE id IN (SELECT id FROM ranked WHERE copy > 1 LIMIT 10000);
```

The second form joins the table with itself. It deletes each row that has a newer copy:

```sql
DELETE FROM contacts AS old
USING contacts AS new
WHERE old.email = new.email
  AND (old.created_at, old.id) < (new.created_at, new.id);
```

The two forms differ when the key is `NULL`. `PARTITION BY` puts all `NULL` keys into one group and keeps one of them. In the join, `NULL = NULL` is not true, so all of them stay. A `NULL` in `created_at` has the same effect, so that column should be `NOT NULL`. If `NULL` means "unknown", they are not duplicates: add `WHERE email IS NOT NULL` to the first form. A group of many copies also makes the join slow, because each copy meets every other one.

Before you delete, point the rows of other tables to the row that stays. Otherwise a foreign key stops the deletion, or `ON DELETE CASCADE` deletes those rows too.

Without a constraint the duplicates come back. A unique index can be built while the service writes:

```sql
CREATE UNIQUE INDEX CONCURRENTLY contacts_email ON contacts (email);
ALTER TABLE contacts ADD CONSTRAINT contacts_email UNIQUE USING INDEX contacts_email;
```

If a new duplicate arrives before the build ends, the build fails and leaves an invalid index ([Module 06 §6](06-indexing-in-depth.md#6-operational-index-management-concurrency-failures--amcheck)). Drop it, clean up and build again. The index accepts any number of `NULL` keys, unless you add `NULLS NOT DISTINCT` (since PostgreSQL 15). [`03-querying-joins.test.ts`](../examples/03-querying-joins.test.ts) tests both forms and both kinds of index.

---

## 8. Then vs. Now: Querying & Mutations

| Capability | PostgreSQL $\le$ 14 | PostgreSQL 15–17 | PostgreSQL 18 | PostgreSQL 19 |
| :-- | :-- | :-- | :-- | :-- |
| **`MERGE`** | Not available | Since 15; `RETURNING` and `WHEN NOT MATCHED BY SOURCE` since 17 | `RETURNING` can use `OLD` and `NEW` | Same |
| **`RETURNING`** | New row for `INSERT` and `UPDATE`, old row for `DELETE` | Same | `OLD` and `NEW` in one statement | Same |
| **`NOT IN` plan** | Subplan | Subplan | Subplan | Anti-join when no `NULL` is possible |
| **Conflict actions** | `DO NOTHING`, `DO UPDATE` | Same | Same | Adds `DO SELECT ... RETURNING`, optionally with `FOR UPDATE` |

---

## Composite Keyset Seek Procedure

<!-- algorithm: KEYSET_SEEK_PAGE lib=../examples/lib/03-keyset-pagination.ts#keysetSeekPage -->

```text
KEYSET_SEEK_PAGE(rows, cursor, limit)
1   1. if limit ≤ 0 then return ([], null)
2   2. ordered ← sort rows by (createdAt DESC, id DESC)   // models composite B-tree scan order
3   3. filtered ← empty list
4   4. for each r in ordered
5   5.     // invariant: filtered holds rows strictly after cursor in (createdAt DESC, id DESC) order
6   6.     if cursor = null or r.createdAt < cursor.createdAt
7   7.        or (r.createdAt = cursor.createdAt and r.id < cursor.id)
8   8.         append r to filtered
9   9. page ← first limit items of filtered
10   10. nextCursor ← (last(page).createdAt, last(page).id) if page non-empty else null
11   11. return (page, nextCursor)
```

The invariant ensures strict lexicographic progress across ties on `createdAt` using the unique `id` tiebreaker, preventing duplicates and skips when new rows arrive above the cursor. In PostgreSQL backed by an index on `(created_at DESC, id DESC)`, seeking runs in $O(\log N + \text{limit})$ time and $O(\text{limit})$ space (the standalone reference helper sorts unsorted arrays in $O(N \log N)$ to emulate index ordering). Implemented in [`../examples/lib/03-keyset-pagination.ts`](../examples/lib/03-keyset-pagination.ts).

**Optimizations:** PostgreSQL pushes the row-value inequality `(created_at, id) < ($1, $2)` into a single B-tree index boundary seek rather than filtering in the heap (trade-off: arbitrary page-number jumps like "page 42" are unsupported without maintaining separate approximate offsets), and requires matching column sort directions in the index definition (trade-off: ascending vs. descending browse requires either matching index order or backward index scans).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Multi-batch Grace Hash Join spilling to `pgsql_tmp` and exhausting ephemeral disk**

- **Naive assumption / failure mode:** Engineers assume a hash join uses `work_mem` once and streams cleanly when inner cardinality grows modestly beyond RAM.
- **Mechanism and observable signal:** Once hash buckets exceed `work_mem`, PostgreSQL partitions both sides into temporary batch files on disk (`pgsql_tmp`), doubling/recursing batches on extreme skew; `EXPLAIN (ANALYZE, BUFFERS)` reports `Batches: 16 ... Memory Usage: ...` and `temp read=... written=...`, while container root/data disks hit `ERROR: could not write to file ... No space left on device`.
- **Production practice and trade-off:** Check join-key skew and `n_distinct` estimates, enforce `temp_file_limit` per role/session to bound blast radius, and index or pre-aggregate skewed keys; setting `temp_file_limit` trades failing runaway analytical queries for protecting OLTP WAL and heap storage from disk exhaustion.

**Case 2: `INSERT ... ON CONFLICT DO UPDATE` firing `BEFORE INSERT` triggers and advancing sequences on conflicting rows**

- **Naive assumption / failure mode:** Applications assume an upsert that resolves to `DO UPDATE` behaves like a pure `UPDATE`, leaving primary-key sequences untouched and skipping insert triggers.
- **Mechanism and observable signal:** PostgreSQL speculatively allocates the row defaults (including `nextval()` / identity increments) and fires `BEFORE INSERT` triggers **before** detecting the unique-index conflict and switching to the `DO UPDATE` path; table IDs exhibit large gaps proportional to upsert conflict rates, and the `BEFORE INSERT` trigger runs although the row is then updated, followed by the `UPDATE` triggers.
- **Production practice and trade-off:** Add a `WHERE ... IS DISTINCT FROM` guard to skip no-op updates (fewer dead tuples and less WAL). It does not close the gaps, so never tie sequence continuity or irreversible external side effects to `BEFORE INSERT` triggers on upserted tables; adding `IS DISTINCT FROM` checks trades slight CPU comparison cost for lower MVCC bloat.

## Expert and Niche Boundary Cases

- **`NOT IN` NULL poisoning silently returns zero rows — Trigger:** A subquery inside `WHERE id NOT IN (SELECT fk FROM child)` yields even one `NULL` value. This holds in every version; PostgreSQL 19 only improves the plan when no `NULL` is possible. **Observable signal:** Queries return `0` rows without raising any error or warning while `NOT EXISTS` returns all unmatched parent rows. **Blast radius:** Silent data omission in reconciliation, pruning, and billing anti-join jobs. **Decision/containment rule:** Always write anti-joins with `NOT EXISTS` or `LEFT JOIN ... WHERE child.id IS NULL`. Proof: [`../examples/03-querying-joins.test.ts`](../examples/03-querying-joins.test.ts) › `"NOT IN subquery returns zero rows when subquery contains a single NULL while NOT EXISTS preserves unmatched rows"` — asserts `NOT IN` returns `0` rows while `NOT EXISTS` returns `[2, 3]`.
- **`RETURNING old.col, new.col` duplicate-key collapse in JS drivers — Trigger:** Queries using PostgreSQL 18 `RETURNING old.status, new.status` omit explicit `AS` aliases when read via row-object drivers (`pg`, `@electric-sql/pglite`). **Observable signal:** The returned JS row object contains only a single `status` property holding the `new` value, silently discarding `old`. **Blast radius:** Audit logs and state-transition diff detectors lose pre-mutation values without throwing. **Decision/containment rule:** Enforce distinct aliases (`AS old_status`, `AS new_status`) via query helpers or SQL lint checks. Proof: [`../examples/03-querying-joins.test.ts`](../examples/03-querying-joins.test.ts) › `"PostgreSQL 18 RETURNING OLD and NEW without aliases collapses duplicate status key in JS driver"` — asserts unaliased row keys equal `['status']` with value `active`, while aliased output preserves both `active` and `archived`.
- **Composite keyset drift under non-unique sort key — Trigger:** Keyset pagination orders solely by `created_at DESC` without a unique tiebreaker, or inserts land above the active cursor. **Observable signal:** Rows sharing the boundary timestamp are skipped or duplicated on page rollover, whereas `(created_at DESC, id DESC)` stays stable under concurrent inserts ahead of the cursor. **Blast radius:** Missing records in export jobs and repeated items in feeds. **Decision/containment rule:** Require a total-order key tuple ending in a unique non-null column matching the index direction. Proof: [`../examples/03-querying-joins.test.ts`](../examples/03-querying-joins.test.ts) › `"keysetSeekPage breaks timestamp ties by descending id with zero duplicates or skips"` and `"keysetSeekPage does not duplicate previously returned rows after a newer row is inserted"` — asserts full deduplicated traversal `[3, 2, 1, 9]` across ties and stable page 2 `[1]` after a newer row arrives.

## Continuity

- **Previous module:** [Module 02: Relational Modeling, Data Types & Integrity Constraints](02-relational-modeling-types-and-constraints.md)
- **Next module:** [Module 04: Advanced SQL, CTEs, Window Functions & Analytics](04-advanced-sql-ctes-and-window-functions.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 3 (3VL, physical joins, keyset seek, upserts, `RETURNING OLD/NEW`).
- **More about the theory,** optional reading: [data-systems · Module 01 §1: Formal Foundations: Relational Algebra and Relational Calculus](../../../architecture/data-systems/modules/01-data-models-and-query-languages.md#1-formal-foundations-relational-algebra-and-relational-calculus), about relational-algebra foundations. This track owns SQL query composition, 3VL `NOT IN` hazards, keyset seek, and mutation guardrails (`RETURNING OLD/NEW`).

---

## Interview Drill

<details><summary>1. Explain why `SELECT * FROM tbl WHERE col NOT IN (SELECT other_col FROM other_tbl)` returns zero rows if `other_col` contains a single NULL.</summary>

In SQL's Three-Valued Logic, `val NOT IN (subquery)` expands to a series of inequalities joined by `AND`: `val <> x1 AND val <> x2 AND val <> NULL`. Any comparison against `NULL` evaluates to `UNKNOWN`. In boolean logic, `TRUE AND UNKNOWN` yields `UNKNOWN`, and `FALSE AND UNKNOWN` yields `FALSE`. Because a `WHERE` filter only admits rows that evaluate strictly to `TRUE`, the entire condition fails for every row in the outer table, returning an empty result set. The safe production idiom is `WHERE NOT EXISTS (SELECT 1 FROM other_tbl WHERE other_col = tbl.col)`.

More in [2. Three-Valued Logic (3VL) & The NULL Pitfall](#2-three-valued-logic-3vl--the-null-pitfall).

</details>

<details><summary>2. Compare Hash Join and Nested Loop Join algorithms in terms of resource consumption and ideal workloads.</summary>

- **Nested Loop Join** runs in $O(N \log M)$ time when the inner relation has an index on the join key. It consumes virtually zero memory ($O(1)$) and streams rows immediately without startup cost, making it ideal for low-latency OLTP queries with small outer result sets.
- **Hash Join** runs in $O(N + M)$ time. It must first read the entire inner relation into an in-memory hash table in `work_mem` before probing can begin. If the inner relation exceeds `work_mem`, it spills into multi-batch temporary disk files, causing high I/O latency. It is ideal for large, unsorted datasets where indexes are absent.

More in [3. Physical Join Algorithms](#3-physical-join-algorithms).

</details>

<details><summary>3. Why does `OFFSET 5000000 LIMIT 20` cause database server performance degradation, and how does Keyset Pagination solve it?</summary>

`OFFSET 5000000` forces the database engine to perform $O(N)$ work: it must scan, read, and evaluate 5,000,020 rows through the index or heap, discard the first 5,000,000 rows, and return the final 20. This causes massive buffer cache churn and CPU utilization. Keyset pagination replaces `OFFSET` with a seek predicate: `WHERE (sort_col, id) < ($last_val, $last_id) ORDER BY sort_col DESC, id DESC LIMIT 20`. This allows the B-tree index to seek directly to the target leaf node in $O(\log N)$ time and read only the next 20 rows.

More in [5. Keyset Pagination vs. `OFFSET` Pagination](#5-keyset-pagination-vs-offset-pagination).

</details>

<details><summary>4. What client-side JavaScript/Node.js bug occurs when using PostgreSQL 18's `RETURNING old.col, new.col` without aliasing?</summary>

Node.js PostgreSQL drivers (`pg`, `@electric-sql/pglite`) instantiate query result rows as standard JavaScript objects where property keys correspond to the returned column names. If a query requests `RETURNING old.status, new.status`, both columns in the wire protocol carry the name `status`. The JavaScript engine creates an object `{ status: ... }` and overwrites the first property with the second. As a result, `old.status` is lost. The mandatory fix is explicit column aliasing: `RETURNING old.status AS old_status, new.status AS new_status`.

More in [7. PostgreSQL 18 `RETURNING OLD/NEW` Mechanics](#7-postgresql-18-returning-oldnew-mechanics).

</details>

<details><summary>5. How does a `LATERAL` join differ from an ordinary inner or left join?</summary>

In an ordinary join, the right-hand relation is independent and cannot reference attributes from the left-hand relation within the `FROM` clause. A `LATERAL` join acts like a correlated subquery in the `FROM` list: the subquery is evaluated dynamically for each row emitted by the preceding table. This allows combining per-row set calculations (e.g. top-N recent records per customer) or expanding array/JSON attributes per row while maintaining push-down index scan efficiencies.

More in [4. `LATERAL` Joins & Correlated Subqueries](#4-lateral-joins--correlated-subqueries).

</details>

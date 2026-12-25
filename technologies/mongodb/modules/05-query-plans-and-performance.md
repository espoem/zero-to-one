# Module 05 — Query Plans and Performance

A slow query has a cause that you can read. This module shows how the server chooses a plan, how it remembers the choice, and how you find the queries that cost the most.

**After this module you can:**

- read the output of `explain` and name the expensive step;
- explain why the same query is fast on one day and slow on the next;
- fix the plan of a query without changing the program;
- find slow and frequent queries on a running server;
- tell a missing index from a cache that is too small.

**You need:** [Module 04](04-indexes.md).

---

## 1. Read a plan

```javascript
db.orders.find({ state: 'open', customer: 905 }).explain('executionStats');
```

The plan is a tree. Read it from the inside to the outside:

```text
FETCH      filter: state = 'open'        read 20 documents, returned 1
  IXSCAN   customer_1, bounds [905, 905] read 20 keys
```

| Stage | Meaning |
| --- | --- |
| `COLLSCAN` | Reads all documents |
| `IXSCAN` | Reads a part of an index |
| `FETCH` | Gets the documents for the keys, and checks the rest of the filter |
| `SORT` | Sorts in memory. It must read everything before the first result |
| `EXPRESS_IXSCAN` | A short way for very simple searches, such as one `_id`. No planning (since 8.0) |

**Compare three numbers:** `nReturned`, `totalKeysExamined` and `totalDocsExamined`. In a good plan they are close to each other. Here the server reads 20 documents for one result. An index on `{ customer: 1, state: 1 }` would read one.

**Modes.** `queryPlanner` only shows the plan. `executionStats` runs the query and counts. `allPlansExecution` also shows the plans that lost. The last two really run the query, so think before you use them on a slow one in production.

---

## 2. The race between plans

Often several indexes fit. The server does not know in advance which one is best, so it tries them.

```mermaid
flowchart TD
    Q["query"] --> C{"active plan in the cache?"}
    C -->|"no"| T["try all plans side by side"]
    T --> W["first with 101 results, or first at its end"]
    W --> S["note plan and number of steps"]
    C -->|"yes"| R["run the cached plan"]
    R --> L{"more than 10 times the expected steps?"}
    L -->|"no"| D["return the result"]
    L -->|"yes"| T
    S --> D
```

Each plan gets the same number of steps, called **works**. The race ends when one plan has 101 results, or has finished, or after a maximum of steps. The plan with the most results for its steps wins.

Since 8.3 the server can also calculate: if the race brings no clear result, a **cost-based ranker** estimates the cost of each plan. The manual says that this happens for few queries.

If only one plan is possible, there is no race.

---

## 3. The plan cache

A race for each query would be expensive. So the server remembers the winner for each **query shape**: the same fields and operators, with any values. `{ customer: 5 }` and `{ customer: 7 }` have the same shape.

<!-- algorithm: RUN-QUERY lib=../examples/lib/05-plan-cache.ts#PlanCache -->

```text
RUN-QUERY(shape, works)
1   old = cache[shape]; wasted = 0
2   if old exists and is active
3       if works[old.plan] <= 10 * old.works
4           return old.plan
5       wasted = 10 * old.works                      // the plan was stopped here
6       mark old as inactive
7   best = plan with the smallest works; all plans ran side by side until it was done
8   if old does not exist
9       cache[shape] = (best, works[best], inactive)
10  else if works[best] <= old.works
11      cache[shape] = (best, works[best], active)
12  else
13      old.works = 2 * old.works
14  // invariant: an active plan has needed no more steps than an earlier query allowed
15  return best
```

**Optimizations:** The first winner is only noted, not used. One unusual query therefore cannot set the plan for all others. Line 13 raises the expectation slowly, which costs some more races after an unusually cheap query. Line 3 limits the damage: a bad cached plan is stopped after ten times the expected steps.

Implementation: [TypeScript](../examples/lib/05-plan-cache.ts), [Python](../examples/python/lib/plan_cache.py) and [Scala](../examples/scala/lib/PlanCache.scala). The [live test](../examples/integration/05-query-plans.test.ts) sends five queries and reads the profiler. The server and our cache agree at each step: planned, planned, cached, replanned, cached. The [model check](../examples/tla/05-plan-cache.tla.ts) covers any order of queries and dropped indexes.

**Why the same query is sometimes slow.** 19,900 orders are done and 100 are open. For `state: 'open'` the index on `state` is best. The plan goes into the cache. Then somebody asks for `state: 'done'`: the same shape, but this plan would read 19,900 keys. The server notices it after about 1,000 steps and starts a new race. But a plan that is "only" nine times worse than expected stays in the cache.

**The best protection is a better index.** With `{ state: 1, customer: 1 }` there is one plan that is good for all values.

The cache belongs to one server and is empty after a restart. A new, dropped or hidden index empties it for the collection. `explain` ignores the cache: it shows which plan would win now, not which one is used. For the cache itself use `db.orders.aggregate([{ $planCacheStats: {} }])`.

---

## 4. Choose the plan yourself

First ask why the server chooses badly. In most cases an index is missing or too similar to another one. If you must decide yourself:

**A hint** in the program:

```javascript
db.orders.find({ state: 'open', customer: 7 }).hint('customer_1');
```

It fails if somebody renames or drops the index.

**Query settings** on the server (since 8.0) work for a shape, for all programs, and stay after a restart:

```javascript
db.adminCommand({
  setQuerySettings: { find: 'orders', filter: { state: 'open', customer: 5 }, $db: 'shop' },
  settings: { indexHints: { ns: { db: 'shop', coll: 'orders' }, allowedIndexes: ['customer_1'] } },
});
```

- They win over a hint of the program.
- They limit the choice, but the server may still read the whole collection.
- `settings: { reject: true }` forbids the shape completely. This helps at night, when one query brings the database down and nobody can release a new program.
- They need a replica set or a sharded cluster.

`removeQuerySettings` takes them back. Write down why each one exists.

---

## 5. Sorts and memory

If no index has the right order, the server sorts in memory. A stage may use 100 MB. Then it writes temporary files to the disk (automatically since 6.0) and gets much slower. With `allowDiskUse: false` the query fails with `QueryExceededMemoryLimitNoDiskUseAllowed`.

With a `limit` the server keeps only the best results so far. A top ten needs very little memory, even from a million documents.

In `explain`, `usedDisk: true` is the sign. The usual repair is an index that has the order.

---

## 6. Find the expensive queries

A query of 5 ms that runs 2,000 times per second costs more than a report of 10 seconds once per hour. So look for the total: time multiplied by number.

| Tool | Shows | Cost |
| --- | --- | --- |
| Log | Operations with more than 100 ms (`slowms`) of work, with their plan | Almost none |
| `$currentOp`, `db.currentOp()` | What runs at this moment | None |
| `$queryStats` | Number and total time for each shape. Since 9.0 it takes a sample of 1 % by default. Marked as unsupported: its output can change | Small |
| Profiler | Every detail of chosen operations, in `system.profile` | Can be high |

Switch the profiler on for a short time, with a filter:

```javascript
db.setProfilingLevel(1, { filter: { docsExamined: { $gt: 1000 } } });
db.system.profile.find().sort({ ts: -1 }).limit(5);
db.setProfilingLevel(0);
```

**`workingMillis` and `durationMillis`.** The first is the time in which the server worked on the operation. The second also contains waiting, for example for a lock. Since 8.0 only the first is compared with `slowms`. A big difference means: this query is not slow, it waits for something else.

**Give your queries a name.** `.comment('product-page')` appears in the log, in the profiler and in `currentOp`. Then you know which part of the program to open.

---

## 7. Memory and connections

**The cache.** WiredTiger keeps used pages in its own cache: half of the memory above 1 GB, at least 256 MB. In addition the operating system keeps files in free memory. In a container with a limit, the server uses this limit for the calculation.

The **working set** is the part of data and indexes that is used all the time. If it fits into the cache, reads need no disk. If not, everything gets slower at once, although no plan has changed.

| Sign in `db.serverStatus().wiredTiger.cache` | Meaning |
| --- | --- |
| `pages read into cache` grows fast | The working set does not fit, or a query reads too much |
| `tracked dirty bytes in the cache` stays high | The disk is too slow for the writes |

Check the plans first. One missing index can push the whole working set out of the cache. More memory hides this only for a while.

**Connections.** Each driver keeps a pool, 100 connections at most by default. Create one `MongoClient` for the whole program. With 50 copies of the program, up to 5,000 connections can arrive at the primary. A client for each request is the most common mistake: each time it costs a new connection with a login.

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| Index filters, lost after each restart | Query settings since 8.0, stored in the cluster |
| `queryHash` in log and `explain` | `planCacheShapeHash` since 8.0; the old name still exists and will be removed |
| A sort above 100 MB fails unless you allow the disk | It goes to the disk by itself since 6.0 |
| Slow log by total time | By working time since 8.0, so waiting queries do not fill the log |
| Plans are chosen only by a race | Race with a cost-based ranker as a second step since 8.3 |

**Pitfall when you mix both.** After an update from 7.0 the slow log contains fewer lines. This does not mean that the server got faster. Waiting time does not count any more.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Fast in the test, slow in the morning**

- **Naive assumption / failure mode:** `explain` shows a good plan, so the team closes the ticket.
- **Mechanism and observable signal:** Each morning the first queries ask for a value for which even the best plan needs many works for its first 101 results, because its filter rejects most documents or it sorts in memory, and this count goes into the cache; other values stay below ten times this number and keep it, although another plan is hundreds of times cheaper; the log shows the same `planCacheShapeHash` with 2 ms and with 900 ms.
- **Production practice and trade-off:** Compare the plans in the log or in `$planCacheStats` instead of `explain`, and create one index that fits all values; it is larger, and a second index can then be removed.

**Case 2: More memory did not help**

- **Naive assumption / failure mode:** Reads from the disk are high, so the server gets twice the memory.
- **Mechanism and observable signal:** After two weeks it is slow again; `$queryStats` shows one shape with 40,000 examined documents for each result, 300 times per minute.
- **Production practice and trade-off:** Sort the shapes by total work, repair the first three, then measure the working set again; this takes some days, but the cause does not grow back with the data.

## Expert and Niche Boundary Cases

- **Nine times slower, and no alarm — Trigger:** the values change, and the cached plan needs less than ten times the expected steps. **Observable signal:** `explain` shows another index than the log, and no `replanned` appears. **Blast radius:** all queries of this shape until the cache is emptied. **Decision/containment rule:** clear the cache of this shape, then improve the index. Proof: [`../examples/05-plan-cache.test.ts`](../examples/05-plan-cache.test.ts) › `"a cached plan may stay although another plan would be nine times faster"`.
- **One cheap query makes others expensive — Trigger:** the first query of a shape finds almost nothing. **Observable signal:** the following queries are planned again and again, and `planningTimeMicros` is high. **Blast radius:** a few queries after each restart or index change. **Decision/containment rule:** accept it, or send some typical queries after a restart. Proof: [`../examples/05-plan-cache.test.ts`](../examples/05-plan-cache.test.ts) › `"after one unusually cheap query some more queries are planned again"`.
- **An index at noon — Trigger:** somebody creates or drops any index of a busy collection. **Observable signal:** for a moment all shapes are planned again, and the time of many queries rises. **Blast radius:** the collection on all members. **Decision/containment rule:** change indexes in quiet hours. Proof: [`../examples/05-plan-cache.test.ts`](../examples/05-plan-cache.test.ts) › `"a dropped index empties the cache"`.
- **A hint that nobody sees — Trigger:** a query setting for a shape exists, and a developer tries hints. **Observable signal:** every hint is without effect, on this cluster only. **Blast radius:** hours of searching. **Decision/containment rule:** look at `$querySettings` first, and write a comment into each setting. Proof: non-executable — query settings need a replica set; a live test of this module shows that they win over a hint.

## Continuity

- **Previous module:** [Module 04: Indexes](04-indexes.md)
- **Next module:** [Module 06: Aggregation](06-aggregation.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 5 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 04](../../../architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md) explains how databases manage their cache.

---

## Interview Drill

<details><summary>1. Which numbers in <code>explain</code> do you look at first?</summary>

`nReturned`, `totalKeysExamined` and `totalDocsExamined`. If the server examines many more than it returns, the index does not fit. Then I look for `COLLSCAN` and `SORT`. See [§ 1](#1-read-a-plan).
</details>

<details><summary>2. How does the server choose between two indexes?</summary>

It lets both plans run side by side for a limited number of steps. The one that is most productive wins. Since 8.3 a cost-based ranker can decide if the race does not. See [§ 2](#2-the-race-between-plans).
</details>

<details><summary>3. The same query takes 2 ms for one customer and 900 ms for another. What do you suspect?</summary>

Both have the same shape and share a cached plan that fits only one of them. Or the second customer simply has much more data. The log shows the plan and the examined keys of the slow one; for the quick one, lower `slowms` or use the profiler for a short time. See [§ 3](#3-the-plan-cache).
</details>

<details><summary>4. Why can <code>explain</code> mislead you?</summary>

It ignores the plan cache and shows the plan that would win now. The running program may use another one. See [§ 3](#3-the-plan-cache).
</details>

<details><summary>5. One query blocks production, and you cannot release a new program. What can you do?</summary>

Set query settings for its shape: allow a better index, or reject the shape. This works at once for all programs. See [§ 4](#4-choose-the-plan-yourself).
</details>

<details><summary>6. How do you find the query that costs the most?</summary>

By total work, not by the longest single time: number of runs multiplied by time for each shape, for example from `$queryStats` or the log. The profiler gives details for a short time. See [§ 6](#6-find-the-expensive-queries).
</details>

<details><summary>7. All queries get slower at the same time. What do you check?</summary>

Whether the working set still fits into the cache, whether a new query reads very much, and whether operations wait: compare `workingMillis` with `durationMillis`. See [§ 7](#7-memory-and-connections).
</details>

<details><summary>8. How many connections does a program open?</summary>

At most the size of the pool for each `MongoClient` and server, 100 by default. One client for the whole program is right. The number of program copies multiplies it. See [§ 7](#7-memory-and-connections).
</details>

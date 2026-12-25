# Module 06 — Aggregation

An aggregation is a list of small steps that the server runs one after the other. This module shows how to build such a list, what the server may reorder, and when a step needs all data at once.

**After this module you can:**

- filter, group, join and rank documents on the server;
- keep a pipeline fast by putting the right step first;
- avoid the three limits: 100 MB for a stage, 16 MiB for a document, one collection scan too many;
- build a report that is updated step by step;
- explain how groups are calculated on several shards.

**You need:** [Module 04](04-indexes.md) and [Module 05](05-query-plans-and-performance.md).

---

## 1. A pipeline

```javascript
db.orders.aggregate([
  { $match: { city: 'Brno' } }, // which orders
  { $group: { _id: '$customer', total: { $sum: '$total' } } }, // one result for each customer
  { $sort: { total: -1 } }, // the largest first
  { $limit: 10 },
]);
```

Each stage gets documents from the stage before it and gives documents to the next one. `'$customer'` with a dollar means the value of the field; `'customer'` without it is only a text.

```mermaid
flowchart LR
    C[("orders")] --> M["$match"] --> G["$group"] --> S["$sort"] --> L["$limit"] --> R["10 results"]
```

| Stage                        | Does                                            |
| ---------------------------- | ----------------------------------------------- |
| `$match`                     | Lets documents pass, like the filter of `find`  |
| `$set`, `$unset`, `$project` | Changes fields                                  |
| `$group`                     | Makes one document for each group               |
| `$unwind`                    | Makes one document for each item of an array    |
| `$lookup`                    | Adds documents of another collection            |
| `$setWindowFields`           | Adds values that are calculated from neighbours |
| `$facet`                     | Runs several pipelines on the same documents    |
| `$merge`, `$out`             | Writes the result into a collection             |

**Streaming and blocking.** `$match`, `$set` and `$unwind` handle one document at a time. `$group` and `$sort` must see all documents before they give the first result. These stages need the memory.

---

## 2. The order of the stages

Only the first stages can use an index. So the most important rule is: **filter first**.

The server helps. It moves a `$match` forward if the result stays the same:

<!-- algorithm: OPTIMIZE lib=../examples/lib/06-pipeline.ts#optimize -->

```text
OPTIMIZE(pipeline)
1   result = empty list
2   for each stage in pipeline
3       // invariant: result gives the same documents as the stages read so far
4       at = LENGTH(result) + 1
5       if stage is a $match
6           while at > 1 and CAN-PASS(stage, result[at - 1])
7               at = at - 1
8       insert stage into result at position at
9   return result

CAN-PASS(match, stage)
1   if stage is $sort
2       return true
3   if stage is $set or $unwind
4       return true if it does not change a field that match reads
5   return false
```

**Optimizations:** A filter in front lets fewer documents reach the expensive stages, and it can use an index. Finding the place costs a few comparisons, once for each query. The server does more than our version: it splits a `$match` into parts and moves each part alone, and it joins `$sort` with `$limit`, so that the sort keeps only the best results.

Implementation: [TypeScript](../examples/lib/06-pipeline.ts), [Python](../examples/python/lib/pipeline.py) and [Scala](../examples/scala/lib/Pipeline.scala). A property test compares random pipelines before and after the change. The [live test](../examples/integration/06-aggregation.test.ts) gets the same documents from the server.

**What the server cannot do for you:**

- move a filter before `$limit` or `$skip`, or a filter on a calculated value, such as a sum, before `$group`: the result would be different (a filter on the group key does move before `$group` if the key is a plain field);
- use an index for a filter on a calculated field. `{ $match: { double: 60 } }` after `$set: { double: … }` reads everything. Write the condition for the stored field: `total: 30`.

A `$project` at the start, "to make documents smaller", brings nothing. The server sees which fields the pipeline needs.

---

## 3. Groups

```javascript
{ $group: { _id: { city: '$city', month: '$month' }, count: { $sum: 1 }, average: { $avg: '$total' } } }
```

`_id` is the group. `_id: null` puts everything into one group.

- `$avg` ignores missing values, `$sum: 1` counts every document. So an average is not always sum divided by count.
- `$first` and `$last` have a meaning only after a `$sort`. To get the largest three of each group, use `$topN`.
- `$push` collects values in an array. This array lives in memory, cannot go to the disk, and the result must fit into 16 MiB.

**Groups on several shards.** Each shard groups its own documents and sends small partial results. One server joins them.

<!-- algorithm: MERGE-GROUPS lib=../examples/lib/06-partial-group.ts#mergeGroups -->

```text
MERGE-GROUPS(parts)
1   merged = empty map
2   for each part in parts
3       // invariant: merged describes all rows of the parts read so far
4       for each (key, partial) in part
5           if key is not in merged
6               merged[key] = partial
7           else
8               merged[key].count = merged[key].count + partial.count
9               merged[key].sum = merged[key].sum + partial.sum
10              merged[key].max = MAX(merged[key].max, partial.max)
11  return merged
```

**Optimizations:** A shard with a million documents and ten groups sends ten small results. This works only for values that can be joined. An average is sent as sum and count. An exact median cannot be split like this; that is one reason why `$median` is an estimate.

Implementation: [TypeScript](../examples/lib/06-partial-group.ts), [Python](../examples/python/lib/partial_group.py) and [Scala](../examples/scala/lib/PartialGroup.scala).

---

## 4. Join collections

```javascript
{ $lookup: { from: 'customers', localField: 'customer', foreignField: '_id', as: 'who' } }
```

The result is always an array: empty if nobody was found. So `$lookup` behaves like a left join. An `$unwind` after it removes orders without a customer. Keep them with `preserveNullAndEmptyArrays: true`.

**Cost.** In the simplest case the server searches the other collection once for each document. Therefore:

1. create an index on `foreignField`;
2. put `$match` and, if possible, `$limit` before `$lookup`;
3. do not join a million documents to show twenty.

With `pipeline` you can filter the joined documents and choose their fields:

```javascript
{
  $lookup: {
    from: 'reviews', localField: '_id', foreignField: 'product', as: 'newest',
    pipeline: [{ $sort: { at: -1 } }, { $limit: 5 }],
  },
}
```

`$graphLookup` follows references again and again, for example from a manager to all people below. `$unionWith` appends the documents of a second collection.

If nearly every page needs the same join, go back to [Module 03](03-data-modeling.md#2-embed-or-refer): the data may belong together.

---

## 5. Windows and series

`$group` replaces documents by groups. `$setWindowFields` keeps every document and adds a value from its neighbours:

```javascript
{
  $setWindowFields: {
    partitionBy: '$city',
    sortBy: { day: 1 },
    output: {
      running: { $sum: '$total', window: { documents: ['unbounded', 'current'] } },
      week: { $avg: '$total', window: { range: [-6, 'current'] } },
    },
  },
}
```

`documents` counts neighbours. `range` looks at the value of the sort field: here the last seven days, however many documents they have. For real dates add `unit: 'day'`.

**Gaps.** A day without a sale has no document, and a chart would connect Monday with Thursday. `$densify` creates the missing days, `$fill` gives them a value: a fixed one, the last known one (`locf`), or one on the line between the neighbours (`linear`).

---

## 6. Several answers at once

A search page needs ten products, the number of results, and counts for each filter. `$facet` answers all of it in one request:

```javascript
[
  { $match: { state: 'active', category: 'shoes' } },
  {
    $facet: {
      products: [{ $sort: { price: 1 } }, { $limit: 10 }],
      makers: [{ $sortByCount: '$maker' }],
      total: [{ $count: 'n' }],
    },
  },
];
```

**Limits.** The pipelines inside cannot use an index; only the stages before `$facet` can. All answers together form one document, so 16 MiB is the end. `$facet` cannot use the disk.

With many matches, separate queries sent at the same time are often faster, because the list of products can then use an index. For search with words, the search engine counts better ([Module 11](11-search-and-vector-search.md)).

---

## 7. Store the result

A report over a year does not have to be calculated for every visitor. `$merge` writes it into a collection:

```javascript
[
  { $match: { day: { $gte: yesterday } } },
  { $group: { _id: { day: '$day', city: '$city' }, total: { $sum: '$total' } } },
  { $merge: { into: 'sales', whenMatched: 'replace', whenNotMatched: 'insert' } },
];
```

This is a **materialized view** that you update yourself. Only the last days are calculated again.

**Replace, do not add.** With `replace` the job can run twice, and the result is the same. With `$add` in `whenMatched` a second run counts everything again. The live test shows 90 and 180.

`$out` replaces the whole target collection in one step. Readers see the old or the new content, never a mixture. `$merge` changes documents one by one, so readers can see half of the work.

---

## 8. Limits

| Limit | Value | What helps |
| --- | --- | --- |
| Memory of one stage | 100 MB, then the disk | An index for the sort, a filter first, `$limit` |
| Memory of one operation (since 9.0) | 1 GB or 20 % of the memory, the larger one | Fewer documents; the limit can be changed |
| `$push`, `$addToSet`, `$facet` | 100 MB, no disk | Do not collect whole documents |
| One result document | 16 MiB | Several documents instead of one array |
| Stages | 1,000 | Usually a sign of generated code |

Send large reports to a secondary with `readPreference: 'secondary'`. They then use the memory of another server. The data can be a little old ([Module 08](08-replication.md)).

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| `mapReduce` with JavaScript | The pipeline. `mapReduce` is deprecated since 5.0 |
| A self-join for ranks and running totals | `$setWindowFields` since 5.0 |
| `$lookup` only into collections that are not sharded | Sharded collections too, since 5.1 |
| Sort and `$first` to get the best of each group | `$top`, `$topN`, `$firstN`, `$maxN` since 5.2 |
| Fill gaps in the program | `$densify` since 5.1 and `$fill` since 5.3 |
| One large operation can use up the memory of the server | A limit for each operation since 9.0 |

**Pitfall when you mix both.** After an update to 9.0 a heavy report can fail with `ExceededMemoryLimit`, although each stage stays below 100 MB. The new limit counts all stages together. Test the largest reports before the update.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The report that adds up**

- **Naive assumption / failure mode:** A nightly job adds the sales of the day to the totals of the month, because this is less work.
- **Mechanism and observable signal:** One night the job fails after half of the cities and starts again; from then on some cities are too high, and no log line says which ones.
- **Production practice and trade-off:** Calculate whole days again and replace them with `$merge`; the job reads more data, but every run gives the same result.

**Case 2: Customers disappear**

- **Naive assumption / failure mode:** `$lookup` and `$unwind` are used as a pair in every query.
- **Mechanism and observable signal:** Orders of deleted customers are missing in the monthly sum, which is 0.4 % lower than in the accounting; there is no error.
- **Production practice and trade-off:** Use `preserveNullAndEmptyArrays: true`, count orders without a customer in the report, and compare totals with a second source; the report gets one more line that somebody must check.

## Expert and Niche Boundary Cases

- **Limit before filter — Trigger:** a helper adds `$limit` in front, and the caller adds `$match` behind it. **Observable signal:** a page shows two results instead of ten, although more exist. **Blast radius:** every list that uses the helper. **Decision/containment rule:** the limit belongs behind all filters; the server does not repair this. Proof: [`../examples/06-pipeline.test.ts`](../examples/06-pipeline.test.ts) › `"a limit before a filter gives another result than after it"`.
- **Empty arrays vanish — Trigger:** `$unwind` on a field that can be empty or missing. **Observable signal:** the number of orders after the stage is lower than before. **Blast radius:** all counts and sums behind it. **Decision/containment rule:** count before `$unwind`, or keep empty ones on purpose. Proof: [`../examples/06-pipeline.test.ts`](../examples/06-pipeline.test.ts) › `"$unwind drops documents with an empty or missing array"`.
- **Average of averages — Trigger:** a program joins daily averages to a monthly one. **Observable signal:** the value differs from the direct calculation, most of all if the days have very different numbers of orders. **Blast radius:** every report that uses stored averages. **Decision/containment rule:** store sum and count, and divide at the end. Proof: [`../examples/06-partial-group.test.ts`](../examples/06-partial-group.test.ts) › `"the average of averages is wrong, the merged sum and count are right"`.
- **`$push` against the wall — Trigger:** a group collects whole documents with `$push: '$$ROOT'`. **Observable signal:** `ExceededMemoryLimit`, although the disk is allowed. **Blast radius:** the report, on the day when one group is large enough. **Decision/containment rule:** collect only IDs, or use `$topN`. Proof: non-executable — it depends on a memory limit of the server; a live test of this module sets a small limit and gets the error.

## Continuity

- **Previous module:** [Module 05: Query Plans and Performance](05-query-plans-and-performance.md)
- **Next module:** [Module 07: Transactions and Guarantees](07-transactions-and-guarantees.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 6 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 11](../../../architecture/data-systems/modules/11-stream-processing-and-event-logs.md) explains calculations over endless streams.

---

## Interview Drill

<details><summary>1. Why should <code>$match</code> stand at the start?</summary>

Only the first stages can use an index, and all later stages then handle fewer documents. The server moves simple filters itself, but not across `$limit` or `$skip`, and not a filter on a sum across `$group`. See [§ 2](#2-the-order-of-the-stages).
</details>

<details><summary>2. Which stages need much memory?</summary>

Stages that must see everything first: `$group` and `$sort`. Above 100 MB they use the disk. `$push` and `$facet` cannot do that. See [§ 1](#1-a-pipeline) and [§ 8](#8-limits).
</details>

<details><summary>3. What does <code>$lookup</code> return if no document matches?</summary>

An empty array. The order stays in the result. An `$unwind` behind it removes the order unless you keep empty arrays. See [§ 4](#4-join-collections).
</details>

<details><summary>4. How do you make a <code>$lookup</code> fast?</summary>

An index on the foreign field, filters and limits before the join, and only the needed fields. If the join is needed all the time, store the data together. See [§ 4](#4-join-collections).
</details>

<details><summary>5. How does a cluster calculate an average?</summary>

Each shard sends the sum and the count for each group. One server adds them and divides at the end. Averages of averages would be wrong. See [§ 3](#3-groups).
</details>

<details><summary>6. What is the difference between <code>$group</code> and <code>$setWindowFields</code>?</summary>

`$group` replaces documents by one for each group. `$setWindowFields` keeps all documents and adds a value from the neighbours, such as a running total or a rank. See [§ 5](#5-windows-and-series).
</details>

<details><summary>7. How do you update a stored report so that a repeated run does no harm?</summary>

Calculate whole periods again and write them with `$merge` and `whenMatched: 'replace'`. See [§ 7](#7-store-the-result).
</details>

<details><summary>8. When is <code>$facet</code> a bad idea?</summary>

If many documents match. The inner pipelines cannot use an index or the disk, and everything must fit into one document. Then send separate queries. See [§ 6](#6-several-answers-at-once).
</details>

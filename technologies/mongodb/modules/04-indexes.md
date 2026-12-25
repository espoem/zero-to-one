# Module 04 — Indexes

An index is a sorted copy of some fields. It lets the server jump to the right documents instead of reading all of them. This module shows how the order of the fields decides about the work, what happens with arrays, and which special indexes exist.

**After this module you can:**

- choose the fields of a compound index and their order;
- say how many keys and documents a query will read;
- index arrays and know the limits;
- use unique, partial, hidden, TTL and wildcard indexes;
- build an index on a large collection and remove one safely.

**You need:** [Module 02](02-reading-and-writing.md) and [Module 03](03-data-modeling.md). Module 05 explains how the server chooses between several indexes.

---

## 1. What an index is

Without an index the server reads every document. This is a **collection scan**, `COLLSCAN`. For one order of 10,000 it reads 10,000 documents.

An index holds one entry for each document: the values of the indexed fields, and the place of the document. The entries are sorted, so the server finds the first match quickly and then reads neighbours.

```mermaid
flowchart LR
    Q["find customer 7"] --> I["index on customer"]
    subgraph I2["sorted entries"]
        direction TB
        A["6 → document 906"] ~~~ B["7 → document 7"] ~~~ C["7 → document 107"] ~~~ D["8 → document 8"]
    end
    I --> B
    B --> F["fetch the documents 7, 107"]
```

WiredTiger stores the entries in a B-tree. The path to one entry has a few steps, even with a billion entries.

**The price.** Every insert, every delete and every update of an indexed field changes the index too. The index also needs memory: it works well only if its used parts fit into the cache. So create an index for a question that the program really asks, not for every field.

A collection can have 64 indexes, and an index can have 32 fields. The index on `_id` always exists.

---

## 2. Several fields

A **compound index** sorts by the first field, then by the second, and so on, like a phone book: first by surname, then by first name.

```javascript
db.orders.createIndex({ customer: 1, day: 1 });
```

| Query | Uses this index well? |
| --- | --- |
| `{ customer: 7 }` | Yes. The first fields of an index work alone |
| `{ customer: 7, day: { $gte: 10 } }` | Yes |
| `{ day: 10 }` | No. In the phone book you cannot look for a first name alone |
| `{ customer: 7 }` sorted by `day` | Yes, the entries already have this order |

So an index on `{ customer: 1 }` is not needed next to `{ customer: 1, day: 1 }`.

**Direction.** `1` sorts up, `-1` sorts down. The server can read an index in both directions. For one field the direction does not matter. For a sort on two fields it does: the index `{ a: 1, b: -1 }` serves the sort `{ a: 1, b: -1 }` and the exact opposite, but not `{ a: 1, b: 1 }`.

---

## 3. Equality, sort, range

A typical query has three parts: fields with one exact value, a sort, and fields with a range.

```javascript
db.orders.find({ customer: 7, total: { $gte: 500 } }).sort({ day: 1 });
```

Good order for the index: **equality, sort, range** (ESR).

```javascript
db.orders.createIndex({ customer: 1, day: 1, total: 1 });
```

- `customer` first: all entries of customer 7 stand next to each other.
- `day` second: within this group they already have the wanted order.
- `total` last: the server checks it in the index and does not fetch documents that are too cheap.

The [live test](../examples/integration/04-indexes.test.ts) compares three orders of the same fields on 10,000 orders:

| Index                  | Reads                            | Sorts in memory |
| ---------------------- | -------------------------------- | --------------- |
| `customer, day, total` | At most 200 keys                 | No              |
| `customer, total, day` | Only the matching keys, plus one | Yes             |
| `total, day, customer` | More than 1,000 keys             | Yes             |

The second one is the exception to the rule. If the range leaves very few documents, sorting them costs little, and range before sort is better. If the query has a `limit`, ESR almost always wins, because the server can stop after the first ten entries.

**How the server walks through the index:**

<!-- algorithm: SCAN lib=../examples/lib/04-compound-index.ts#CompoundIndex -->

```text
SCAN(entries, ranges)
1   at = first entry that reaches the start of the ranges
2   while at is not behind the last entry
3       // invariant: result holds every match before at, in the order of the index
4       f = first field of entries[at] that is outside its range
5       if there is no such field
6           add entries[at] to result; at = at + 1
7       else if field f is before its range
8           at = first entry at or after (fields 1 to f-1 of entries[at], start of the range of f)
9       else
10          while f > 1 and field f-1 is at the end of its range
11              f = f - 1
12          if f = 1
13              return result
14          at = first entry whose fields 1 to f-1 are greater than those of entries[at]
15  return result
```

**Optimizations:** Lines 8 and 14 jump with a new search in the tree instead of reading every entry between. This helps if a jump skips many entries. If each jump skips only one or two, the jumps cost more than plain reading, and a better order of the fields is the real solution.

Implementation: [TypeScript](../examples/lib/04-compound-index.ts), [Python](../examples/python/lib/compound_index.py) and [Scala](../examples/scala/lib/CompoundIndex.scala). They keep a sorted list instead of a tree. A live test runs the same query on the server and gets the same number of examined keys.

---

## 4. Queries that read only the index

If the index contains every field that the query needs, the server does not fetch documents at all. This is a **covered query**.

```javascript
db.orders.find({ customer: 7 }, { _id: 0, day: 1, total: 1 });
```

`explain` shows `totalDocsExamined: 0`. Three things prevent it:

- the result contains `_id`, and the index does not. Write `_id: 0`;
- a field in the result can be an array. An entry holds one item, not the whole array;
- the query looks for `null`. The entry does not say whether the field was null or missing.

Do not add ten fields to an index only to cover a query. The index grows, and each change of one of these fields must update it.

---

## 5. Arrays

An index on an array has one entry for each different item. It is called **multikey**; the server decides this by itself as soon as one document contains an array.

```javascript
db.products.createIndex({ 'attributes.k': 1, 'attributes.v': 1 });
// { attributes: [{ k: 'power', v: 9 }, { k: 'socket', v: 'E27' }] }
// entries: ('power', 9) and ('socket', 'E27')
```

Name and value of one item stay together in an entry.

**Limits:**

- Two different arrays cannot share an index. The server would need an entry for each pair of items. An insert of such a document fails with `cannot index parallel arrays`.
- Two limits on one array are joined only with `$elemMatch`:

```javascript
{ grades: { $gte: 80, $lte: 85 } }                  // one grade ≥ 80 and maybe another ≤ 85
{ grades: { $elemMatch: { $gte: 80, $lte: 85 } } }  // one grade between 80 and 85
```

The first query uses only one of the two limits in the index, reads more keys, and also has another meaning. With `[70, 95]` it matches.

- An array with 1,000 items creates up to 1,000 entries, and each must be written.

---

## 6. Rules and special indexes

**Unique.** The server refuses a second document with the same value. A missing field counts as `null`, so a unique index on `email` allows only one document without an address.

**Partial.** The index contains only documents that match a condition:

```javascript
db.users.createIndex(
  { email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: 'string' } } },
);
db.orders.createIndex({ day: 1 }, { partialFilterExpression: { state: 'open' } });
```

The first line solves the problem with missing addresses. The second makes a small index, because most orders are done. The query must contain `state: 'open'`, otherwise the server does not use it: the answer could be incomplete.

| Index | Use | Remember |
| --- | --- | --- |
| Sparse | Leaves out documents without the field | Partial can do the same and more |
| TTL | Deletes documents by age ([Module 03](03-data-modeling.md#4-lists-that-grow)) | One date field |
| Hashed | Spreads values evenly, for sharding ([Module 09](09-sharding.md)) | Exact values only, no ranges |
| Wildcard `{ 'attributes.$**': 1 }` | Users choose any field | One field for each query; no replacement for a planned index |
| With collation | Ignores case, or sorts by the rules of a language | The query must name the same collation |
| `2dsphere` | Places on a map | GeoJSON, longitude first |
| Text | Simple word search | One for each collection. For real search see [Module 11](11-search-and-vector-search.md) |

**The model check.** The [TLA-ts model](../examples/tla/04-compound-index.tla.ts) changes two documents in every order. The index always finds exactly what the documents contain, and the unique rule holds. One seeded bug forgets to remove the old entry of a changed document, the other ignores the rule.

---

## 7. Build and remove

**Build.** The server locks the collection only briefly at the start and at the end. Reads and writes go on in between. In a replica set all members build at the same time, and the primary waits for the others before it marks the index as ready. One member that is down can therefore hold up the build.

A build reads the whole collection and pushes other data out of the cache. Start it in a quiet hour, and watch it with `db.currentOp()`.

**A new unique rule on old data.** `createIndex` fails at the end if there are duplicates. This way is safer:

1. Create a normal index.
2. `collMod` with `prepareUnique: true`: from now on the server refuses new duplicates.
3. Find and repair the old ones.
4. `collMod` with `unique: true`.

**Remove.** `$indexStats` counts how often each index was used since the start of the server. Look at every member: a report may run only on a secondary. Then hide the index:

```javascript
db.orders.hideIndex('day_1'); // still updated, but no query uses it
db.orders.unhideIndex('day_1'); // back at once
db.orders.dropIndex('day_1'); // after some days without trouble
```

A removed index must be built again, which takes hours for a large collection. A hidden one is back in a moment.

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| `background: true`, otherwise the build blocks everything | The option has no effect since 4.2. All builds lock only at the start and the end |
| Build on each member separately, by hand | All members build at the same time since 4.4 |
| Drop an index and hope | Hide it first, since 4.4 |
| Sparse indexes for missing fields | Partial indexes since 3.2 |
| A new unique rule needs a quiet collection | `prepareUnique` since 6.0 |

**Pitfall when you mix both.** Old migration scripts still pass `background: true`. They work, but their authors believe that the option protects them. The load on the disk and the cache is the same with or without it.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: An index for every field**

- **Naive assumption / failure mode:** A team creates twelve indexes with one field each, because "every filter needs an index".
- **Mechanism and observable signal:** A query with three filters uses only one of them and fetches 40,000 documents to return 20, while each insert writes thirteen indexes and the cache is full of index pages.
- **Production practice and trade-off:** Build two or three compound indexes for the most frequent questions in the order equality, sort, range; rare questions stay slow, or run on a secondary.

**Case 2: The unused index**

- **Naive assumption / failure mode:** `$indexStats` on the primary shows zero uses for `day_1`, so somebody drops it.
- **Mechanism and observable signal:** At the end of the month the report on a secondary runs for six hours instead of two minutes, and building the index again takes the rest of the night.
- **Production practice and trade-off:** Compare the numbers of all members over a whole business period, hide the index first and drop it later; a hidden index still costs writes and space during this time.

## Expert and Niche Boundary Cases

- **A range in front — Trigger:** the index starts with the field that has a range, and an exact field comes later. **Observable signal:** `totalKeysExamined` is many times larger than `nReturned`, although the plan says `IXSCAN`. **Blast radius:** the query, and the cache that it fills. **Decision/containment rule:** put exact fields first. Proof: [`../examples/04-compound-index.test.ts`](../examples/04-compound-index.test.ts) › `"a range on the first field makes the scan touch keys of other customers"`.
- **The second user without an address — Trigger:** a unique index on an optional field. **Observable signal:** the first user without the field can register, and every other one gets `E11000 … dup key: { email: null }`. **Blast radius:** all new users of this kind. **Decision/containment rule:** make the index partial with `$type`. Proof: [`../examples/04-compound-index.test.ts`](../examples/04-compound-index.test.ts) › `"a missing field has the key null, so a unique index allows it once"`.
- **A field becomes an array — Trigger:** an index covers two fields that hold single values, and a new version of the program stores arrays in both. **Observable signal:** the first field changes without a problem, and then inserts fail with `cannot index parallel arrays`. **Blast radius:** all writes of the new version. **Decision/containment rule:** let the validator fix the type of indexed fields. Proof: [`../examples/04-compound-index.test.ts`](../examples/04-compound-index.test.ts) › `"two arrays next to each other cannot share an index"`.
- **The first array stops a query — Trigger:** since 9.0, a write puts the first array into an indexed field while a query on this field runs. **Observable signal:** the query fails with `QueryPlanKilled` (the manual writes `QueryKilledError`), once, and works when it is repeated. **Blast radius:** single long queries. **Decision/containment rule:** repeat reads after this error. Proof: non-executable — the moment depends on the timing inside the server; the manual describes it.

## Continuity

- **Previous module:** [Module 03: Data Modeling](03-data-modeling.md)
- **Next module:** [Module 05: Query Plans and Performance](05-query-plans-and-performance.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 4 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 02](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md) compares B-trees with other structures on disk.

---

## Interview Drill

<details><summary>1. In which order do you put the fields of a compound index?</summary>

Equality, sort, range. Exact values bring all matches together, the sort field keeps them in order, and the range is checked last. If the range leaves very few documents, range before sort can be better. See [§ 3](#3-equality-sort-range).
</details>

<details><summary>2. Which queries can use the index <code>{ a: 1, b: 1, c: 1 }</code>?</summary>

Queries on `a`, on `a` and `b`, and on all three. A query on `b` alone cannot jump to a place, because the entries are sorted by `a` first. See [§ 2](#2-several-fields).
</details>

<details><summary>3. What is a covered query?</summary>

The index contains every field of the filter and of the result, so the server reads no document. `_id` must be left out or be part of the index, and the returned fields must not be arrays. See [§ 4](#4-queries-that-read-only-the-index).
</details>

<details><summary>4. What does an index on an array cost?</summary>

One entry for each different item. A long array makes each write expensive. Two arrays cannot share a compound index, and two limits on one array need `$elemMatch`. See [§ 5](#5-arrays).
</details>

<details><summary>5. A unique index refuses the second user without an e-mail address. Why, and what do you do?</summary>

A missing field is stored as `null` in the index, and `null` may appear once. A partial index with `{ email: { $type: 'string' } }` contains only real addresses. See [§ 6](#6-rules-and-special-indexes).
</details>

<details><summary>6. Why does the server ignore a partial index?</summary>

The query does not contain the condition of the index. The index could miss some matches, so the server does not use it. See [§ 6](#6-rules-and-special-indexes).
</details>

<details><summary>7. How do you remove an index without a risk?</summary>

Look at `$indexStats` on all members, hide the index, wait, then drop it. A hidden index is still updated and comes back at once. See [§ 7](#7-build-and-remove).
</details>

<details><summary>8. Does building an index block the program?</summary>

Only briefly at the start and at the end. But it reads the whole collection, uses the disk and the cache, and waits for the other members of the replica set. See [§ 7](#7-build-and-remove).
</details>

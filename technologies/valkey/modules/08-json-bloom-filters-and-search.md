# Module 08 — JSON, Bloom Filters and Search

Valkey can load modules that add new types and commands. The project keeps four of them in one image, the **bundle**: JSON, Bloom filters, search and LDAP. This module covers the first three. [Module 12](12-operations-security-and-migration.md) covers LDAP.

**After this module you can:**

- decide between a hash, a string with JSON, and the type JSON;
- replace a huge set with a small filter, and say what you lose;
- build an index over your keys and search by words, tags, numbers and vectors;
- explain why a vector search can miss a result, and how to measure that.

**You need:** [Module 02](02-data-types-and-encodings.md). The examples run against the service `bundle` in `docker-compose.yml`, port 6380.

---

## 1. JSON

```text
JSON.SET product:1 $ '{"name":"Rain jacket","price":120,"stock":3,"sizes":["S","M"]}'
JSON.GET product:1 $.price $.stock            {"$.price":[120],"$.stock":[3]}
JSON.NUMINCRBY product:1 $.stock -1           [2]
JSON.GET product:1 '$.sizes[?(@ == "M")]'
```

The server keeps the document as a tree. A path such as `$.stock` reads or changes one place, and two clients can change two places at the same time without losing anything. A path that starts with `$` always returns a list, because it can match several places.

| You have | Use |
| --- | --- |
| Flat fields | Hash. Smaller, faster, and fields can expire one by one |
| A document that you always read and write as a whole | String with JSON text |
| A nested document, of which you change parts | Type JSON |
| Documents that you want to search | JSON or hash, both can be indexed |

Paths with `..` or a filter walk through the whole document. In a large document this blocks the server like any slow command.

---

## 2. Bloom filters

"Has this user seen the banner?" A set answers exactly, but stores every name. A **Bloom filter** stores only bits:

- The answer **no** is always right.
- The answer **yes** is wrong now and then. You choose how often.

```text
BF.RESERVE seen 0.01 20000           1 % wrong answers, up to 20,000 items
BF.ADD seen ada@example.com
BF.EXISTS seen bob@example.com       0
```

Measured in our live test with 20,000 addresses: the filter needs 24 KB, the set 774 KB. Of 20,000 unknown addresses about 1 % got a wrong yes.

<!-- algorithm: BLOOM-FILTER lib=../examples/lib/08-bloom-filter.ts#BloomFilter -->

```text
BLOOM-FILTER(m, k)
1  B ← array of m bits, all 0

BLOOM-ADD(B, x)
1  for i ← 0 to k − 1 do
2      B[(h1(x) + i · h2(x)) mod m] ← 1
3      // invariant: a bit never goes back to 0

BLOOM-CONTAINS(B, x)
1  for i ← 0 to k − 1 do
2      // invariant: the first i bits of x are 1
3      if B[(h1(x) + i · h2(x)) mod m] = 0 then return NO
4  return PROBABLY
```

**Optimizations:** for _n_ items and an error rate _p_, the best size is _m_ = −_n_ · ln _p_ / (ln 2)² bits, and the best number of hashes is _k_ = (_m_ / _n_) · ln 2. For 1 % that makes 9.6 bits per item and 7 hashes, no matter how long the items are. Two real hash functions are enough, the others are computed from them. The price: you cannot list the items, and you cannot delete one, because its bits may also belong to another item.

The filter exists in [TypeScript](../examples/lib/08-bloom-filter.ts), [Python](../examples/python/lib/bloom_filter.py) and [Scala](../examples/scala/lib/BloomFilter.scala).

**When it is full**, the server adds a second, larger filter behind the first. Checks then need more work. With `NONSCALING` it returns an error instead. So plan the number of items generously.

**Good uses:** skip a database query for an ID that surely does not exist, or do not show the same advertisement again. **Bad use:** "this voucher was already redeemed". A wrong yes would refuse a valid voucher. There the filter may only be a first check before the exact one.

---

## 3. An index over your keys

```text
FT.CREATE products ON JSON PREFIX 1 product: SCHEMA
    $.name     AS name     TEXT
    $.category AS category TAG
    $.price    AS price    NUMERIC

FT.SEARCH products '@category:{shoes} @price:[0 70]'
FT.SEARCH products 'rain -boots' SORTBY price ASC LIMIT 0 10
```

You go on writing with `JSON.SET` or `HSET`. The server updates the index for all keys with the prefix.

| Type | For | Query |
| --- | --- | --- |
| `TEXT` | Sentences. Words are split and reduced to their stem | `rain`, `"rain jacket"`, `rai*` |
| `TAG` | Fixed values: category, state, ID | `@category:{shoes \| coats}` |
| `NUMERIC` | Numbers, times | `@price:[50 (100]` |
| `VECTOR` | Lists of numbers from a model | See [§ 4](#4-vectors) |

A space means "and", `|` means "or", `-` means "not". An ID or a state belongs into a `TAG`. As `TEXT`, `order-42` would be split into `order` and `42`.

`FT.AGGREGATE` counts and groups, for example how many products each category has:

```text
FT.AGGREGATE products * LOAD 1 @category GROUPBY 1 @category REDUCE COUNT 0 AS n
```

**What happens behind it:**

- The client that writes waits until the index is updated. More indexes make writing slower.
- An index that you create later first reads the old keys in the background. Until `backfill_in_progress` in `FT.INFO` is 0, results are incomplete **without any error**.
- After a restart, vectors come from the snapshot, and the other fields are built again from the data.
- A replica keeps its own index and can lag behind like its data.

**Values from users.** The query is a language, so user input can change its meaning, such as `*` or `@price:[0 1]`. For tags escape special characters with a backslash; for free text keep only letters, digits and spaces.

---

## 4. Vectors

A model turns a text or picture into a list of numbers, a **vector**. Similar things get vectors that are close to each other. So "warm coat" can find "winter jacket" although no word is the same.

```text
FT.CREATE products … $.vector AS vector VECTOR HNSW 6 TYPE FLOAT32 DIM 768 DISTANCE_METRIC COSINE
FT.SEARCH products '@category:{coats}=>[KNN 5 @vector $q]' PARAMS 2 q <bytes> DIALECT 2
```

`KNN 5` asks for the five nearest ones. The part before `=>` limits the search first.

|               | `FLAT`                           | `HNSW`                              |
| ------------- | -------------------------------- | ----------------------------------- |
| Method        | Compares with every vector       | Walks through a graph of neighbours |
| Result        | Exact                            | Usually most of the true neighbours |
| Time          | Grows with the number of vectors | Grows slowly                        |
| Memory        | Vectors                          | Vectors and the graph               |
| Choose it for | Some ten thousand vectors        | More                                |

**HNSW can miss results, and nothing tells you.** The share of true neighbours that it finds is the **recall**. Our live test asks the same 5,000 vectors with both methods, with a deliberately thin graph (`M 4`) and random vectors, which are the hardest case:

| Search width                 | Recall |
| ---------------------------- | ------ |
| `EF_RUNTIME 10`, the default | 24 %   |
| `EF_RUNTIME 400`             | 95 %   |

Real vectors form groups, and the default `M` is 16, so real recall is much better. But you only know yours if you measure it: build a `FLAT` index over a sample, ask both, and compare.

### Words and vectors together

Words find product numbers and names, vectors find the meaning. Their scores have different scales, so you cannot add them. **Reciprocal rank fusion** looks only at the places in the two lists:

<!-- algorithm: RANK-FUSION lib=../examples/lib/08-rank-fusion.ts#fuse -->

```text
RANK-FUSION(lists, c, w)
1  score ← empty map with default 0
2  for each list L do
3      for r ← 1 to min(w, length(L)) do
4          // invariant: score[x] is the sum over all places of x seen so far
5          score[L[r]] ← score[L[r]] + 1 / (c + r)
6  return all keys, highest score first
```

**Optimizations:** only the first _w_ places count, so both searches can stop early. A large _c_ (default 60) makes the difference between place 1 and place 2 small; then a document that is in both lists beats one that is first in only one, as long as its places are not behind _c_ + 1. The price: how much better the first place was is lost.

```text
FT.HYBRID products SEARCH "rain" VSIM @vector $q KNN 2 K 10 PARAMS 2 q <bytes>
```

The command is new in search 1.3, which is part of the bundle 9.2. The function is in [TypeScript](../examples/lib/08-rank-fusion.ts), [Python](../examples/python/lib/rank_fusion.py) and [Scala](../examples/scala/lib/RankFusion.scala).

---

## 5. Is this the right place?

| Question | If yes |
| --- | --- |
| Do you need all of the data in memory for other reasons? | An index here saves a second system |
| Are there more data than memory? | Use a search engine or a database with an index on disk |
| Do you need several languages in one index, or highlighting of the hits? | A search engine such as Elasticsearch |
| Is Valkey only a copy of your database? | Good. Then you can throw away the index and build it again |

Plan the memory: one million vectors with 768 numbers of 4 bytes are 3 GB for the vectors alone. They exist twice, once in the key and once in the index. `FLOAT16` halves the copy in the index.

**Modules are part of your server.** An old server without the module cannot read a snapshot with JSON values. The names of commands are the same as in Redis, but not all options are. Test your queries before you move.

---

## 6. Then vs now

| Then | Now |
| --- | --- |
| Load each module by hand | The image `valkey-bundle` with tested versions |
| Search only by vector, tag and number (search 1.0) | Words since 1.2, order by relevance and `FT.HYBRID` since 1.3 |
| Sets such as `idx:category:shoes`, written by the program | `FT.CREATE` keeps the index up to date |
| Two searches and a fusion in the program | `FT.HYBRID` |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The empty shop after a release**

- **Naive assumption / failure mode:** A release drops the index and creates it again with one more field.
- **Mechanism and observable signal:** For ten minutes `FT.SEARCH` returns fewer products, without an error; `backfill_in_progress` is 1 in `FT.INFO`.
- **Production practice and trade-off:** Create a second index with a new name, wait for the backfill, then change the name in the program and drop the old one; both need memory for a while.

**Case 2: The filter that refused customers**

- **Naive assumption / failure mode:** A shop checks user names with a Bloom filter for 100,000 names and gets a million.
- **Mechanism and observable signal:** With `NONSCALING` every `BF.ADD` fails; without it the filter grows, and `BF.INFO` shows several filters and slower checks; a home-made filter would say yes to everybody.
- **Production practice and trade-off:** Reserve for the number of the next years, watch `BF.CARD` against the capacity, and ask the database after each yes; the memory is reserved from the first day.

**Case 3: "Our search got worse"**

- **Naive assumption / failure mode:** A team moves from `FLAT` to `HNSW` with default values, because the queries became slow.
- **Mechanism and observable signal:** The queries are fast and return ten results as before, but customers do not find known products; no metric shows it.
- **Production practice and trade-off:** Measure the recall every night with a sample against an exact search, and raise `EF_RUNTIME` until it is good enough; each step costs time per query.

## Expert and Niche Boundary Cases

- **A full filter — Trigger:** many more items than planned in a filter that does not grow. **Observable signal:** almost every answer is yes. **Blast radius:** the filter is useless, and every request goes to the database. **Decision/containment rule:** compare the number of items with the capacity, and build a new filter before it is full. Proof: [`../examples/08-search-structures.test.ts`](../examples/08-search-structures.test.ts) › `"a filter with too many items says yes to almost everything"`.
- **The order of a filtered vector search — Trigger:** a `KNN` query has a text or tag filter. **Observable signal:** the results come ordered by the relevance of the text, not by distance. **Blast radius:** the nearest result is not the first one on the page. **Decision/containment rule:** add `SORTBY` with the distance field when you want the nearest first. Proof: non-executable — the order is a rule of search 1.3 in its scoring documentation, and it differs from earlier versions.
- **A good place outside the window — Trigger:** a document is on place 25 of one list and first in the other, with a window of 20. **Observable signal:** it gets points from one list only. **Blast radius:** documents that both searches found look like hits of one. **Decision/containment rule:** choose the window larger than the number of results you show. Proof: [`../examples/08-search-structures.test.ts`](../examples/08-search-structures.test.ts) › `"fusion depends on the ranks only, and on the window"`.

## Continuity

- **Previous module:** [Module 07: Locks, Rate Limits and Idempotency](07-locks-rate-limits-and-idempotency.md)
- **Next module:** [Module 09: Persistence and Snapshots](09-persistence-and-snapshots.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 8 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 03](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md) explains how vector indexes work inside.

---

## Interview Drill

<details><summary>1. Hash, string with JSON, or the type JSON?</summary>

Flat fields: hash. A document that is always read and written as a whole: string. A nested document with changes in parts: JSON. See [§ 1](#1-json).
</details>

<details><summary>2. Which answer of a Bloom filter can you trust?</summary>

"No" is always right. An item that is not in the set gets a wrong "yes" at the rate you chose. How many of all "yes" answers are wrong also depends on how often you ask for missing items. So it is good for skipping work, and a yes needs an exact check if a mistake hurts. See [§ 2](#2-bloom-filters).
</details>

<details><summary>3. Why can you not delete an item from a Bloom filter?</summary>

Its bits may also belong to other items. Clearing them would make the filter forget those. See [§ 2](#2-bloom-filters).
</details>

<details><summary>4. You create an index on a running system. What do users see?</summary>

Incomplete results without an error, until the background work is done. Build a second index and switch when it is ready. See [§ 3](#3-an-index-over-your-keys).
</details>

<details><summary>5. What is recall, and how do you measure it?</summary>

The share of the true nearest neighbours that an approximate search finds. Ask an exact index and the graph the same questions and compare. See [§ 4](#4-vectors).
</details>

<details><summary>6. How do you join a word search with a vector search?</summary>

By places, not by scores, because the scales differ. Each list gives 1 / (60 + place), and the sums decide. `FT.HYBRID` does it in the server. See [§ 4](#words-and-vectors-together).
</details>

<details><summary>7. When is Valkey the wrong place for search?</summary>

When the data do not fit into memory, or when you need features such as highlighting or several languages in one index. See [§ 5](#5-is-this-the-right-place).
</details>

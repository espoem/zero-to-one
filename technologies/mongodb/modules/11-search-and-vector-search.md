# Module 11 — Search and Vector Search

A normal index finds a value. A search index finds the **best** documents for a few words. A vector index finds documents with a similar meaning, even if they share no word. You often want both.

**After this module you can:**

- build a search with filters, counts and suggestions;
- explain why one result is above another;
- add search by meaning, and say how exact it is;
- join both result lists;
- run the search process and know when it is behind.

**You need:** [Module 04](04-indexes.md), [Module 06](06-aggregation.md) and [Module 10](10-change-streams-and-time-series.md#3-a-copy-that-stays-current).

---

## 1. A second process

```mermaid
flowchart LR
  A["Your program"] -->|"aggregate"| M["mongod: documents"]
  M -->|"search part of the query"| T["mongot: search indexes"]
  T -->|"IDs and scores"| M
  M -->|"change stream"| T
```

The search indexes are not in `mongod`. A process called `mongot` keeps them, with the library Lucene. Your program talks only to `mongod`. In Atlas both are ready. On your own servers you start `mongot` yourself; it exists for the Community and the Enterprise edition.

Three things follow:

1. **The index is a projection.** `mongot` follows a change stream, so a new document can be found a moment later. By default `mongot` shows new entries once a second. If you must read your own write, use a normal index.
2. **A write does not wait for search indexes.** They cost memory and CPU in `mongot`.
3. **If `mongot` is down, only the search stages fail.** Normal queries continue.

Start it for this module:

```bash
docker compose --profile search up -d --wait
```

---

## 2. Text becomes words

```javascript
db.products.createSearchIndex('words', {
  mappings: {
    dynamic: false,
    fields: {
      name: [{ type: 'string', analyzer: 'lucene.english' }, { type: 'autocomplete' }],
      kind: { type: 'token' },
      tags: { type: 'string' },
      price: { type: 'number' },
    },
  },
});
```

An **analyzer** divides a text into words and changes them. The query goes through an analyzer too. A document is found only if both give the same word.

| Analyzer                    | "Red running shoes" becomes | Use it for                       |
| --------------------------- | --------------------------- | -------------------------------- |
| `lucene.standard` (default) | `red`, `running`, `shoes`   | Names, mixed languages           |
| `lucene.english`            | `red`, `run`, `shoe`        | Texts in one language            |
| `lucene.keyword`            | `Red running shoes`         | Codes, categories, exact filters |

The type `token` keeps the whole value without an analyzer. Use it for conditions with `equals`, for the order, and for counts.

**`dynamic: true` indexes every field that it can.** This is good for a first test. In production, name the fields. Otherwise the index grows with each new field, and a logged text can become searchable by accident.

The index is built in the background. Query it only when `$listSearchIndexes` says `queryable: true`. A query with a wrong index name gives **no error and no results**.

---

## 3. Which document is first

For each word the index knows the documents that contain it. This is an **inverted index**. The score follows three ideas:

- A rare word counts more than a frequent one.
- A second mention helps, but less than the first.
- A word in a short text counts more than in a long one.

<!-- algorithm: SEARCH lib=../examples/lib/11-text-index.ts#TextIndex -->

```text
SEARCH(query, limit)
1   n = number of documents; average = mean number of words in a document
2   for each word w of the query
3       // invariant: score[d] is the sum for the words that were read so far
4       D = documents that contain w
5       rarity = ln(1 + (n - |D| + 0.5) / (|D| + 0.5))
6       for each d in D
7           length = 0.25 + 0.75 * words(d) / average
8           score[d] = score[d] + rarity * count(w, d) / (count(w, d) + 1.2 * length)
9   return the limit documents with the highest score
```

**Optimizations:** Only documents with at least one of the words are read, so the time depends on these lists and not on the size of the collection. Lucene also keeps the highest possible score for parts of each list and skips parts that cannot reach the top. The price is one more structure that must follow each write.

Implementation: [TypeScript](../examples/lib/11-text-index.ts), [Python](../examples/python/lib/text_index.py) and [Scala](../examples/scala/lib/TextIndex.scala). This is the formula **BM25**. In the [live test](../examples/integration/11-search.test.ts) the server gives the same scores.

**What to remember:** a score is only good for comparing results of one query. It is not a percentage. The same document gets another score tomorrow, because other documents were added. So do not use a rule like "only results above 2.0".

Each `mongot` calculates with its own copy of the data. Two of them can give slightly different scores. If this is a problem, set `similarity: { type: 'stableTfl' }` for the field.

---

## 4. Conditions, suggestions, counts

```javascript
db.products.aggregate([
  {
    $search: {
      index: 'words',
      compound: {
        must: [{ text: { query: 'runing shoes', path: 'name', fuzzy: { maxEdits: 1 } } }],
        should: [{ text: { query: 'sale', path: 'tags' } }],
        filter: [{ range: { path: 'price', lt: 100 } }],
      },
    },
  },
  { $limit: 20 },
  { $project: { name: 1, price: 1, score: { $meta: 'searchScore' } } },
]);
```

| Part      | Must it fit?                     | Does it change the score? |
| --------- | -------------------------------- | ------------------------- |
| `must`    | Yes                              | Yes                       |
| `should`  | No, but it moves the document up | Yes                       |
| `filter`  | Yes                              | No                        |
| `mustNot` | It must not fit                  | No                        |

**Keep the work in `$search`.** A `$match` after it reads each found document from the disk first. Use `filter` for conditions, `sort` for the order, and `facet` for counts.

**Wrong letters:** `fuzzy` accepts one or two changed letters. Set `prefixLength: 2`, so that the first letters must be right; this is faster and gives fewer strange results.

**Suggestions while typing:** the type `autocomplete` stores the beginnings of words. It makes the index much larger. Use it for one or two fields.

**Counts for a side bar:**

```javascript
db.products.aggregate([
  {
    $searchMeta: {
      index: 'words',
      facet: {
        operator: { text: { query: 'running', path: 'name' } },
        facets: { kinds: { type: 'string', path: 'kind' } },
      },
    },
  },
]);
// facet.kinds.buckets: [{ _id: 'shoes', count: 2 }, { _id: 'lamps', count: 1 }]
```

**Pages:** `$skip` gets slower with each page. Ask for the token of each result with `{ $meta: 'searchSequenceToken' }` and give the last one to `searchAfter`. Sort by the score and then by a unique field, or results with the same score can come twice. The index needs this field too, for example `_id: { type: 'objectId' }`, or `token` if it is a text.

---

## 5. Search by meaning

A model turns a text or a picture into a list of numbers, a **vector** or embedding. Texts with a similar meaning get vectors with a similar direction. "Sneakers" is near "running shoes", although the words are different.

```javascript
db.products.createSearchIndex('meaning', 'vectorSearch', {
  fields: [
    { type: 'vector', path: 'vector', numDimensions: 1024, similarity: 'cosine' },
    { type: 'filter', path: 'kind' },
  ],
});

db.products.aggregate([
  {
    $vectorSearch: {
      index: 'meaning',
      path: 'vector',
      queryVector: vectorOf('shoes for the morning run'),
      filter: { kind: 'shoes' },
      numCandidates: 200,
      limit: 10,
    },
  },
  { $project: { name: 1, score: { $meta: 'vectorSearchScore' } } },
]);
```

`$vectorSearch` must be the first stage. Query and documents need vectors **from the same model**. MongoDB can call a model for you (`autoEmbed`). In Atlas this is generally available since August 2026. Your own `mongot` has it since version 1.70.1.

**Exact or fast.** The server can compare the query with every vector, or walk through a graph of neighbours (HNSW) and look only at a part.

|          | `exact: true`                                        | `numCandidates`           |
| -------- | ---------------------------------------------------- | ------------------------- |
| Result   | Always the nearest                                   | Nearly always the nearest |
| Time     | Grows with the number of vectors                     | Grows slowly              |
| Good for | Fewer than 10,000 vectors, strong filters, measuring | Everything else           |

**Measure how good the fast search is.** Take 100 real queries, run both, and count how many of the exact results the fast search has found. This part is the **recall**. Increase `numCandidates` until it is good enough, for example 0.95. Twenty times `limit` is a usual start.

The functions `nearest` and `recall` are here: [TypeScript](../examples/lib/11-vector-search.ts), [Python](../examples/python/lib/hybrid_search.py), [Scala](../examples/scala/lib/HybridSearch.scala).

**Filter inside, not behind.** With `limit: 10` and a `$match` after it, you can get two results or none. The search has already taken its ten nearest. A `filter` inside is applied before. Its fields must be in the index.

**A vector search always answers.** It returns the nearest documents, even if nothing fits. Decide what your program shows then.

---

## 6. Memory for vectors

The graph is fast only if it is in memory. Calculate it before you start:

```text
10,000,000 vectors × 1,024 numbers × 4 bytes = 41 GB
```

| `quantization` | Bytes for a number | 10 million vectors | Remark |
| --- | --- | --- | --- |
| `none` | 4 | 41 GB | Up to about 100,000 vectors |
| `scalar` | 1 | 10 GB | Little loss |
| `binary` | 1/8 | 1.3 GB | Candidates are compared again with the full vectors from the disk |

The table counts only the numbers; the graph needs more. Measure the recall again after the change.

In the documents, store vectors as `Binary.fromFloat32Array(…)`. A normal array uses 8 bytes for each number plus its position as text ([Module 01](01-document-model-bson-and-first-server.md)).

---

## 7. Join both lists

Words are better for names, codes and rare terms. Vectors are better for descriptions. A shop needs both, but the scores cannot be added: one goes to 1, the other has no limit. The simplest solution looks only at the **places**.

<!-- algorithm: FUSE lib=../examples/lib/11-rank-fusion.ts#rankFusion -->

```text
FUSE(lists, weights)
1   for each list L
2       for place = 1 to length(L)
3           // invariant: score[d] is the sum for all places that were read so far
4           d = L[place]
5           score[d] = score[d] + weights[L] / (60 + place)
6   return all d, highest score first
```

**Optimizations:** The number 60 makes the first places similar, so a document that is good in both lists beats the winner of one list. The lists can run at the same time. Only the first 20 to 100 places of each list are needed, because later places add nearly nothing.

Implementation: [TypeScript](../examples/lib/11-rank-fusion.ts), [Python](../examples/python/lib/hybrid_search.py), [Scala](../examples/scala/lib/HybridSearch.scala). The server has it as a stage since 8.0:

```javascript
db.products.aggregate([
  {
    $rankFusion: {
      input: {
        pipelines: {
          words: [{ $search: { index: 'words', text: { query, path: 'name' } } }, { $limit: 50 }],
          meaning: [
            {
              $vectorSearch: {
                index: 'meaning',
                path: 'vector',
                queryVector,
                numCandidates: 500,
                limit: 50,
              },
            },
          ],
        },
      },
      combination: { weights: { words: 1, meaning: 2 } },
    },
  },
  { $limit: 10 },
]);
```

`$scoreFusion` (since 8.3) can bring the scores to the range from 0 to 1 and then joins them. It keeps the distance between results, but one extreme score can push all others together. Start with `$rankFusion`. Change only if you can measure that it is better.

**How to measure:** collect 50 real queries, and write down which documents are right for each. Without this list, each change is a guess.

---

## 8. Run it

| Question | Where to look |
| --- | --- |
| Is the index behind? | Metric `mongot_index_stats_indexing_replicationLagMs`; less than some seconds is normal |
| Will it have to start again? | If the delay becomes longer than the oplog window, `mongot` reads the whole collection again |
| Is the disk large enough? | A changed index is built next to the old one; keep more than its size free |
| Why is a query slow? | `explain('executionStats')` shows the part of `mongot` |

**Changing an index** does not stop the search. The old version answers until the new one is ready.

**Where should `mongot` run?** Next to `mongod` for tests. On its own machine for production, because building an index takes CPU and memory that the database needs.

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| `$text` with one text index for each collection | `$search`; `$text` still works without `mongot` |
| Search only in Atlas | `mongot` for your own servers: preview since 2025, released with version 1.70 |
| The field type `stringFacet` for counts | `token`, which also serves conditions and the order |
| `knnBeta` inside `$search` | `$vectorSearch` as its own stage |
| Two queries, joined in the program | `$rankFusion` since 8.0, `$scoreFusion` since 8.3 |
| A separate search system for every search box | Often not needed; a separate system is still useful for logs and very special ranking |

**Pitfall when you mix both.** `$text` and `$search` use different analyzers and scores. If one page uses both, a user sees different orders for the same words. Change a whole page at once.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The new product that support could not find**

- **Naive assumption / failure mode:** The page saves a product and then shows the list with `$search`, because the list already uses it.
- **Mechanism and observable signal:** The index gets the change about a second later, so the new product is missing, and users save it again; the collection has pairs with the same name.
- **Production practice and trade-off:** After saving, the page shows the document from the answer or reads it by `_id`; the program has two ways to read.

**Case 2: The assistant that knew the documents of other customers**

- **Naive assumption / failure mode:** `$vectorSearch` returns 10 parts of documents, and a `$match` for the customer follows.
- **Mechanism and observable signal:** Small customers get empty answers, because the nearest parts belong to large ones; then somebody removes the `$match` "to improve the results".
- **Production practice and trade-off:** The customer is a `filter` field in the index, and one function builds every search; the index is a little larger.

## Expert and Niche Boundary Cases

- **A filter behind the search — Trigger:** `$match` follows `$vectorSearch`. **Observable signal:** fewer results than `limit`, sometimes none. **Blast radius:** all rare values of the filter. **Decision/containment rule:** put the field into the index and use `filter`. Proof: [`../examples/11-hybrid-search.test.ts`](../examples/11-hybrid-search.test.ts) › `"a filter after the search can leave fewer results than wanted"`.
- **The wrong analyzer — Trigger:** the field uses the standard analyzer, and users write another form of the word. **Observable signal:** "shoes" does not find "shoe". **Blast radius:** every text in a language with many word forms, such as Czech. **Decision/containment rule:** use the analyzer of the language, and keep a second one for exact words. Proof: [`../examples/11-text-index.test.ts`](../examples/11-text-index.test.ts) › `"another form of a word is not found without a language analyzer"`.
- **Vectors from two models — Trigger:** a new model is used for new documents, and old ones keep their vectors. **Observable signal:** old documents disappear from the results without an error. **Blast radius:** all old documents. **Decision/containment rule:** a new field and a new index for the new model, then change the query. Proof: non-executable — the quality of real models cannot be tested without them.
- **A misspelled index name — Trigger:** a deployment uses the name of an index that does not exist. **Observable signal:** empty results, and no error. **Blast radius:** the whole search. **Decision/containment rule:** check `$listSearchIndexes` for the name and `queryable` when the program starts. Proof: non-executable — it needs the search process.

## Continuity

- **Previous module:** [Module 10: Change Streams and Time Series](10-change-streams-and-time-series.md)
- **Next module:** [Module 12: Security and Encryption](12-security-and-encryption.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 11 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 03](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md) explains BM25, HNSW and quantization in depth.

---

## Interview Drill

<details><summary>1. Why can a document that you just saved be missing in the search?</summary>

The search index is in another process. It follows a change stream and shows new entries about once a second. See [§ 1](#1-a-second-process).
</details>

<details><summary>2. What does an analyzer do?</summary>

It divides a text into words and changes them, for example to lower case or to the basic form. Query and document must give the same word. See [§ 2](#2-text-becomes-words).
</details>

<details><summary>3. What makes one document better than another in BM25?</summary>

Rare words count more, repeated words help less and less, and short texts get more than long ones. See [§ 3](#3-which-document-is-first).
</details>

<details><summary>4. What is the difference between <code>must</code> and <code>filter</code>?</summary>

Both must fit. Only `must` changes the score. See [§ 4](#4-conditions-suggestions-counts).
</details>

<details><summary>5. When do you use an exact vector search?</summary>

For few vectors, for filters that leave few documents, and to measure the recall of the fast search. See [§ 5](#5-search-by-meaning).
</details>

<details><summary>6. How do you choose <code>numCandidates</code>?</summary>

Start with about twenty times `limit`. Measure the recall against the exact search with real queries, and increase the number until it is good enough. See [§ 5](#5-search-by-meaning).
</details>

<details><summary>7. How do you join a word search and a vector search?</summary>

By the places in both lists, for example with `$rankFusion`. The scores have different ranges and cannot be added. See [§ 7](#7-join-both-lists).
</details>

<details><summary>8. How much memory do ten million vectors with 1,024 numbers need?</summary>

About 41 GB with four bytes for a number, and more for the graph. Quantization makes it four or 32 times smaller. See [§ 6](#6-memory-for-vectors).
</details>

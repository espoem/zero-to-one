# MongoDB Associate Developer: Question Bank (`associate-developer`)

64 original questions. They follow the public description of the exam, the official documentation and tests against a running server. MongoDB shows its list of topics and their weights only after a sign-in, so the domains and weights below are our own.

- **Question types:** `single` (one correct answer), `multi` (choose all that apply), `scenario` (a situation from production), `ordering` (put steps in order).
- **Difficulty:** 1 = you use it, 2 = you run it in production, 3 = you know why it behaves like this.

## Domains

| #   | Domain                    | Weight | Questions | Status |
| --- | ------------------------- | ------ | --------- | ------ |
| D1  | Documents and types       | 11%    | 7         | ✅     |
| D2  | Reading and writing       | 11%    | 7         | ✅     |
| D3  | Data modeling             | 11%    | 7         | ✅     |
| D4  | Indexes and plans         | 22%    | 14        | ✅     |
| D5  | Aggregation               | 11%    | 7         | ✅     |
| D6  | Transactions and drivers  | 11%    | 7         | ✅     |
| D7  | Change streams and search | 23%    | 15        | ✅     |
|     | **Total**                 | 100%   | **64**    |        |

---

## D1 · Documents and types

### Q-MDEV-001 · Documents and types · difficulty 1 · single

Which value identifies a document inside its collection?

- A) A hash of the whole document
- B) The field `_id`
- C) The position of the document
- D) The first field, whatever its name

<details><summary>Answer</summary>

**B.** Every document has an `_id`. It is unique in the collection and cannot change.

- Why not A: MongoDB does not identify documents by a hash of their content.
- Why not C: Documents have no fixed position.
- Why not D: Only the name `_id` has this meaning.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#2-the-model), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDEV-002 · Documents and types · difficulty 2 · single

A Node.js program inserts `{ total: 0.1 + 0.2 }`. The accounting needs exact amounts. What do you use?

- A) `Timestamp`
- B) `Double`
- C) `Int32` with rounding
- D) `Decimal128`

<details><summary>Answer</summary>

**D.** `Decimal128` stores decimal fractions exactly. Whole cents in an integer would also work.

- Why not A: A timestamp is an internal type for points in time.
- Why not B: A double is the type that causes the error.
- Why not C: Rounding to whole units loses the cents.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#5-choose-the-right-type), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDEV-003 · Documents and types · difficulty 3 · scenario

Partner IDs like 9007199254740993 arrive as JSON numbers in a Node.js service. Some IDs in the database end with another digit. Where is the error?

- A) `JSON.parse` turns the number into a double
- B) `mongosh` cannot display long numbers
- C) The server rounds 64-bit integers
- D) The index stores only 32 bits

<details><summary>Answer</summary>

**A.** A double is exact only up to 2⁵³. The digit is lost before the driver sees the value.

- Why not B: The stored value itself is wrong, not its display.
- Why not C: The server stores 64-bit integers exactly.
- Why not D: An index stores the value with its full precision.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#5-choose-the-right-type), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDEV-004 · Documents and types · difficulty 2 · single

Which documents does `find({ v: null })` return?

- A) No documents, because null is not a value
- B) Documents where `v` is null and documents without `v`
- C) Only documents without `v`
- D) Only documents where `v` is null

<details><summary>Answer</summary>

**B.** A missing field counts as null in an equality match. Use `$type` or `$exists` to separate the two.

- Why not A: Null is a BSON type of its own.
- Why not C: Documents with an explicit null match too.
- Why not D: Documents without the field match too.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#6-how-mongodb-compares-values), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDEV-005 · Documents and types · difficulty 2 · scenario

`find({ address: { city: "Brno", zip: "60200" } })` returns nothing, although the document contains exactly these two fields. What is the likely reason?

- A) Embedded documents cannot be compared
- B) The index on `address` is missing
- C) The fields are stored in another order
- D) The filter needs `$eq` for embedded documents

<details><summary>Answer</summary>

**C.** A comparison of a whole embedded document includes the order of its fields. `address.city` and `address.zip` as separate conditions do not depend on it.

- Why not A: They can be compared, but only as a whole.
- Why not B: A missing index makes a query slower, not wrong.
- Why not D: `$eq` does the same comparison.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#4-what-a-document-looks-like-as-bytes), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDEV-006 · Documents and types · difficulty 2 · multi

Which statements about `{ price: { $lt: 10 } }` are true? Choose two.

- A) It finds a document with `price: Decimal128("9.5")`
- B) It finds a document with `price: [50, 5]`
- C) It finds a document with `price: "5"`
- D) It finds a document without `price`

<details><summary>Answer</summary>

**A, B.** For an array one matching element is enough, and all number types are compared by value.

- Why not C: A comparison in a query stays inside one kind of value, so a number never finds a text.
- Why not D: A missing field is not a number.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#6-how-mongodb-compares-values), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDEV-007 · Documents and types · difficulty 1 · single

What should a web service do with `MongoClient`?

- A) Create one for each request
- B) Create one for each collection
- C) Create one for the whole program and keep it open
- D) Create a new one after every error

<details><summary>Answer</summary>

**C.** The client holds a pool of connections and finds the primary by itself.

- Why not A: Each new client opens new connections and has to find the servers again.
- Why not B: One client can reach all collections of all databases.
- Why not D: The client connects again by itself.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#3-start-a-server), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

## D2 · Reading and writing

### Q-MDEV-008 · Reading and writing · difficulty 1 · single

A document has the fields `name`, `city` and `age`. You run `replaceOne({ _id: 1 }, { city: "Brno" })`. What does it contain afterwards?

- A) Only `city`
- B) `_id`, `name`, `city` and `age`
- C) `_id` and `city`
- D) `_id`, `city` and empty fields `name` and `age`

<details><summary>Answer</summary>

**C.** `replaceOne` exchanges the whole document and keeps only `_id`.

- Why not A: The `_id` always stays.
- Why not B: This is the result of `updateOne` with `$set`.
- Why not D: Fields that are not in the new document disappear.
- Ref: [modules/02-reading-and-writing.md](../modules/02-reading-and-writing.md#2-change-documents), https://www.mongodb.com/docs/manual/crud/

</details>

### Q-MDEV-009 · Reading and writing · difficulty 2 · scenario

Many users vote at the same time. The program reads `votes`, adds one and writes it with `$set`. Votes are missing. What is the best correction?

- A) Read the value twice before writing
- B) Write with `w: "majority"`
- C) Use `$inc: { votes: 1 }`
- D) Add an index on `votes`

<details><summary>Answer</summary>

**C.** The server adds to the present value in one atomic step.

- Why not A: Another client can still write between the second read and the write.
- Why not B: A confirmation by more servers does not prevent that an old value is written.
- Why not D: An index makes the search faster but does not join the read and the write.
- Ref: [modules/02-reading-and-writing.md](../modules/02-reading-and-writing.md#3-two-clients-change-the-same-document), https://www.mongodb.com/docs/manual/crud/

</details>

### Q-MDEV-010 · Reading and writing · difficulty 2 · single

Which filter finds orders in which one single item has the SKU "a" and a count above 5?

- A) `{ "items.sku": "a", "items.count": { $gt: 5 } }`
- B) `{ items: { sku: "a", count: { $gt: 5 } } }`
- C) `{ items: { $all: ["a", { $gt: 5 }] } }`
- D) `{ items: { $elemMatch: { sku: "a", count: { $gt: 5 } } } }`

<details><summary>Answer</summary>

**D.** `$elemMatch` applies all conditions to the same element.

- Why not A: Two different items can satisfy the two conditions.
- Why not B: This compares an item with exactly this document.
- Why not C: `$all` compares complete elements with the given values.
- Ref: [modules/02-reading-and-writing.md](../modules/02-reading-and-writing.md#1-find-documents), https://www.mongodb.com/docs/manual/crud/

</details>

### Q-MDEV-011 · Reading and writing · difficulty 2 · scenario

`insertMany` with 1,000 documents and default options fails because document 400 has a duplicate `_id`. What is in the collection?

- A) Nothing
- B) All 1,000 documents
- C) All documents except number 400
- D) The first 399 documents

<details><summary>Answer</summary>

**D.** The default is ordered: the server stops at the first error and keeps what it has already written.

- Why not A: A bulk write is not a transaction.
- Why not B: The unique index on `_id` refuses the duplicate.
- Why not C: This is the result with `ordered: false`.
- Ref: [modules/02-reading-and-writing.md](../modules/02-reading-and-writing.md#4-many-documents-in-one-request), https://www.mongodb.com/docs/manual/crud/

</details>

### Q-MDEV-012 · Reading and writing · difficulty 3 · multi

A driver with default settings loses the connection during a write. Which statements are true? Choose two.

- A) If the program calls `updateOne` again, the server recognises the repetition
- B) The server recognises a repetition by the session and a number
- C) An `updateMany` is repeated once and counts once
- D) An `updateOne` is repeated once and counts once

<details><summary>Answer</summary>

**B, D.** A write to a single document carries a session and a number. The server returns the stored result for a number that it has already seen.

- Why not A: A new call gets a new number, so the server runs it.
- Why not C: The driver does not repeat `updateMany` and `deleteMany`.
- Ref: [modules/02-reading-and-writing.md](../modules/02-reading-and-writing.md#5-when-the-connection-breaks), https://www.mongodb.com/docs/manual/crud/

</details>

### Q-MDEV-013 · Reading and writing · difficulty 2 · single

How many index entries does `find().sort({ n: 1 }).skip(4000).limit(10)` read with an index on `n`?

- A) 4,010
- B) 4,000
- C) 10
- D) All entries of the index

<details><summary>Answer</summary>

**A.** The server walks over the skipped entries as well. A filter on the last value of the previous page reads only 10.

- Why not B: The ten returned entries come on top.
- Why not C: The server cannot jump to the entry 4,001.
- Why not D: It stops after the tenth result.
- Ref: [modules/02-reading-and-writing.md](../modules/02-reading-and-writing.md#6-read-large-results), https://www.mongodb.com/docs/manual/crud/

</details>

### Q-MDEV-014 · Reading and writing · difficulty 2 · scenario

Two requests run the same upsert `updateOne({ email }, …, { upsert: true })` at the same moment. Sometimes two documents appear. What do you add?

- A) A unique index on `email`
- B) `$setOnInsert`
- C) A longer timeout
- D) `ordered: true`

<details><summary>Answer</summary>

**A.** Both requests can find nothing and insert. With a unique index only one insert succeeds.

- Why not B: It sets fields at the insert but does not prevent a second document.
- Why not C: The time limit does not change the race.
- Why not D: This option belongs to bulk writes and does not connect two requests.
- Ref: [modules/02-reading-and-writing.md](../modules/02-reading-and-writing.md#2-change-documents), https://www.mongodb.com/docs/manual/crud/

</details>

## D3 · Data modeling

### Q-MDEV-015 · Data modeling · difficulty 1 · single

A blog post has at most 20 tags, and the page always shows them. Where do you store the tags?

- A) In a collection `tags` with one document for each post and tag
- B) In an array inside the post
- C) In one document that contains the tags of all posts
- D) In the name of the collection

<details><summary>Answer</summary>

**B.** The list is short, limited and always read with the post.

- Why not A: Every page would need a second read without a gain.
- Why not C: This document would grow without a limit, and all writers would change it.
- Why not D: A collection for each tag makes other questions impossible.
- Ref: [modules/03-data-modeling.md](../modules/03-data-modeling.md#2-embed-or-refer), https://www.mongodb.com/docs/manual/data-modeling/

</details>

### Q-MDEV-016 · Data modeling · difficulty 2 · scenario

A sensor sends a value every second. The program appends it to an array in the document of the sensor. What happens after some weeks?

- A) Writes get slower and finally fail because of the size limit
- B) The server splits the document by itself
- C) The oldest values are removed
- D) The array moves to the index

<details><summary>Answer</summary>

**A.** The document grows towards 16 MiB, and each new value changes a larger document.

- Why not B: Only time series collections group values into buckets by themselves.
- Why not C: The server removes nothing from an array unless the update asks for it with `$slice`.
- Why not D: An index adds entries but does not hold the array.
- Ref: [modules/03-data-modeling.md](../modules/03-data-modeling.md#4-lists-that-grow), https://www.mongodb.com/docs/manual/data-modeling/

</details>

### Q-MDEV-017 · Data modeling · difficulty 2 · single

An order contains the price of each product at the time of the sale. The price of the product changes later. What do you do with the order?

- A) Leave the order as it is
- B) Delete the order
- C) Replace the copy by a reference
- D) Update the price in all orders

<details><summary>Answer</summary>

**A.** The order records what was agreed. This copy must not follow the original.

- Why not B: The order is still needed.
- Why not C: A reference would always show the present price.
- Why not D: This would change invoices that have been sent.
- Ref: [modules/03-data-modeling.md](../modules/03-data-modeling.md#3-copy-data-on-purpose), https://www.mongodb.com/docs/manual/data-modeling/

</details>

### Q-MDEV-018 · Data modeling · difficulty 2 · scenario

A collection contains old documents without `email`. You add a validator that requires it, with `validationLevel: "moderate"`. What happens to an update of an old document that changes another field?

- A) The server adds an empty `email`
- B) It succeeds, and the document stays without `email`
- C) It is refused with code 121
- D) The document is deleted

<details><summary>Answer</summary>

**B.** With `moderate` the server does not check updates of documents that were already invalid.

- Why not A: A validator never changes a document.
- Why not C: This is the behaviour of `strict`.
- Why not D: A validator never deletes anything.
- Ref: [modules/03-data-modeling.md](../modules/03-data-modeling.md#6-rules-that-the-server-checks), https://www.mongodb.com/docs/manual/data-modeling/

</details>

### Q-MDEV-019 · Data modeling · difficulty 3 · single

Which level guarantees since MongoDB 9.0 that every document of a collection satisfies the rules?

- A) `errorAndLog`
- B) `moderate`
- C) `strict`
- D) `constraint`

<details><summary>Answer</summary>

**D.** The server scans the collection before it sets this level and does not allow a bypass afterwards.

- Why not A: This is a value of `validationAction`, not a level.
- Why not B: `moderate` even accepts updates of invalid documents.
- Why not C: `strict` checks writes, but older invalid documents can still exist.
- Ref: [modules/03-data-modeling.md](../modules/03-data-modeling.md#6-rules-that-the-server-checks), https://www.mongodb.com/docs/manual/data-modeling/

</details>

### Q-MDEV-020 · Data modeling · difficulty 2 · multi

Products have many different attributes. They are stored as `attributes: [{ k, v }]`. Which statements are true? Choose two.

- A) One index on `attributes.k` and `attributes.v` serves all attributes
- B) Each attribute needs its own index
- C) The server refuses different types in `v`
- D) A query needs `$elemMatch` to connect a name with its value

<details><summary>Answer</summary>

**A, D.** All attributes share the same two paths. Without `$elemMatch` the name and the value can come from different pairs.

- Why not B: This is true for separate fields such as `attributes.power`.
- Why not C: A field can hold different types unless a validator forbids it.
- Ref: [modules/03-data-modeling.md](../modules/03-data-modeling.md#5-different-shapes-in-one-collection), https://www.mongodb.com/docs/manual/data-modeling/

</details>

### Q-MDEV-021 · Data modeling · difficulty 2 · ordering

You want to split the field `name` into `first` and `last` without stopping the program. Put the steps in order: (1) change old documents in batches, (2) release a program that reads both forms and writes both, (3) remove the old field and the code for it.

- A) 1, 2, 3
- B) 2, 1, 3
- C) 3, 2, 1
- D) 2, 3, 1

<details><summary>Answer</summary>

**B.** Expand, migrate, contract. Every program that runs at the same time can read every document that exists.

- Why not A: The old program could not read the changed documents.
- Why not C: The program would fail with all existing documents.
- Why not D: Without the old code the documents that are not changed yet cannot be read.
- Ref: [modules/03-data-modeling.md](../modules/03-data-modeling.md#7-change-the-structure-while-the-program-runs), https://www.mongodb.com/docs/manual/data-modeling/

</details>

## D4 · Indexes and plans

### Q-MDEV-022 · Indexes and plans · difficulty 1 · single

A collection has the index `{ city: 1, name: 1 }`. Which query cannot use it to jump to the matching entries?

- A) `{ name: "Ada" }`
- B) `{ city: "Brno" }`
- C) `{ city: { $in: ["Brno", "Praha"] } }`
- D) `{ city: "Brno", name: "Ada" }`

<details><summary>Answer</summary>

**A.** The entries are sorted by city first, so the same name stands in many places.

- Why not B: The first field works alone.
- Why not C: The server jumps to each of the two cities.
- Why not D: Both fields are used.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#2-several-fields), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDEV-023 · Indexes and plans · difficulty 2 · scenario

A query has the filter `{ state: "open", total: { $gt: 100 } }`, the sort `{ day: -1 }` and a limit of 10. Which index is the best start?

- A) `{ state: 1, day: -1, total: 1 }`
- B) `{ total: 1, state: 1, day: -1 }`
- C) `{ day: -1 }`
- D) `{ state: 1, total: 1, day: -1 }`

<details><summary>Answer</summary>

**A.** Equality, sort, range. The server reads open orders in the right order and stops after ten matches.

- Why not B: The range is first, so entries of all states are read.
- Why not C: It has the order, but orders of every state are read.
- Why not D: All matches must be sorted in memory before the first ten are known.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#3-equality-sort-range), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDEV-024 · Indexes and plans · difficulty 2 · single

The index `{ customer: 1, day: 1 }` exists. Which query is covered?

- A) `find({ customer: 7 })`
- B) `find({ customer: 7 }, { day: 1 })`
- C) `find({ customer: 7 }, { _id: 0, day: 1 })`
- D) `find({ customer: 7 }, { _id: 0, total: 1 })`

<details><summary>Answer</summary>

**C.** All fields of the filter and of the result are in the index, and `_id` is left out.

- Why not A: The result contains whole documents.
- Why not B: The result contains `_id`, which is not in the index.
- Why not D: `total` is not in the index.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#4-queries-that-read-only-the-index), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDEV-025 · Indexes and plans · difficulty 2 · single

A document contains `tags: ["a", "b", "a"]`. How many entries does it have in the index `{ tags: 1 }`?

- A) 0
- B) 1
- C) 2
- D) 3

<details><summary>Answer</summary>

**C.** The index has one entry for each different item.

- Why not A: Arrays are indexed automatically.
- Why not B: The whole array is not one entry.
- Why not D: A repeated item gives no second entry.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#5-arrays), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDEV-026 · Indexes and plans · difficulty 3 · scenario

`grades` is an indexed array. Which documents does `{ grades: { $gte: 80, $lte: 85 } }` find?

- A) Documents in which all grades are between 80 and 85
- B) No documents, because the server refuses the query
- C) Documents in which one grade is at least 80 and the same or another one is at most 85
- D) Only documents with a grade between 80 and 85

<details><summary>Answer</summary>

**C.** Without `$elemMatch` each condition can be met by a different item.

- Why not A: No operator of this query asks about all items.
- Why not B: The query is valid.
- Why not D: This needs `$elemMatch`.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#5-arrays), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDEV-027 · Indexes and plans · difficulty 2 · multi

The index `{ day: 1 }` has `partialFilterExpression: { state: "open" }`. Which queries can use it? Choose all that apply.

- A) `{ day: 5, state: { $in: ["open", "done"] } }`
- B) `{ day: { $gt: 5 }, state: "open" }`
- C) `{ day: 5, state: "open" }`
- D) `{ day: 5 }`

<details><summary>Answer</summary>

**B, C.** The query must be limited to documents that the index contains.

- Why not A: It asks also for orders that are done.
- Why not D: Orders that are done would be missing.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#6-rules-and-special-indexes), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDEV-028 · Indexes and plans · difficulty 2 · single

Which sort can the index `{ a: 1, b: -1 }` serve without sorting in memory?

- A) `{ b: -1, a: 1 }`
- B) `{ a: -1, b: 1 }`
- C) `{ a: 1, b: 1 }`
- D) `{ a: -1, b: -1 }`

<details><summary>Answer</summary>

**B.** The server can read the whole index backwards, which turns both directions.

- Why not A: The order of the fields is different.
- Why not C: Only one direction would be turned.
- Why not D: Only one direction would be turned.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#2-several-fields), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDEV-029 · Indexes and plans · difficulty 1 · single

`explain` shows `nReturned: 5`, `totalKeysExamined: 5` and `totalDocsExamined: 5`. What does this say?

- A) A collection scan
- B) A covered query
- C) A sort in memory
- D) The index fits the query well

<details><summary>Answer</summary>

**D.** The server read exactly what it returned.

- Why not A: Then `totalKeysExamined` would be 0.
- Why not B: A covered query examines no documents.
- Why not C: These numbers say nothing about a sort.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#1-read-a-plan), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDEV-030 · Indexes and plans · difficulty 2 · scenario

A plan has the stage `SORT` above `IXSCAN`, and the query has a limit of 10. The filter matches 500,000 documents. What is the best improvement?

- A) An index with the exact fields first and then the sort field
- B) A higher memory limit for sorts
- C) `allowDiskUse: false`
- D) A larger batch size

<details><summary>Answer</summary>

**A.** Then the server reads ten entries in the right order and stops.

- Why not B: All 500,000 matches would still be read.
- Why not C: This can only make the query fail.
- Why not D: It changes how results travel, not how they are found.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#5-sorts-and-memory), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDEV-031 · Indexes and plans · difficulty 2 · single

What is a query shape?

- A) The list of returned documents
- B) The plan with the lowest cost
- C) The JSON text of a query
- D) A query without its concrete values

<details><summary>Answer</summary>

**D.** Queries with the same fields and operators share one entry in the plan cache.

- Why not A: This is the result.
- Why not B: The plan is chosen for a shape.
- Why not C: Other values give another text, but the same shape.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#3-the-plan-cache), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDEV-032 · Indexes and plans · difficulty 3 · scenario

`explain` shows the index `a_1`, but the log shows that the same query runs with `b_1`. How is this possible?

- A) `explain` ignores the plan cache, and the program uses the cached plan
- B) `explain` never shows the real indexes
- C) The log is from another database version
- D) The index `a_1` is hidden

<details><summary>Answer</summary>

**A.** `explain` holds a new race each time. The cached plan can come from other values.

- Why not B: It shows the plan that would win now.
- Why not C: Nothing in the situation points to this.
- Why not D: A hidden index cannot win.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#3-the-plan-cache), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDEV-033 · Indexes and plans · difficulty 2 · multi

Which signs point to a missing or unsuitable index? Choose all that apply.

- A) `totalDocsExamined` is much larger than `nReturned`
- B) `totalDocsExamined: 0`
- C) `EXPRESS_IXSCAN`
- D) `COLLSCAN` on a large collection

<details><summary>Answer</summary>

**A, D.** In both cases the server reads many documents that it does not return.

- Why not B: This is a covered query, the best case.
- Why not C: This is the short way for a simple search.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#1-read-a-plan), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDEV-034 · Indexes and plans · difficulty 2 · single

How should a web program use `MongoClient`?

- A) One client for each collection
- B) One client for the whole program
- C) One client for each request
- D) One client for each user

<details><summary>Answer</summary>

**B.** The client holds a pool of connections that all requests share.

- Why not A: Collections do not need separate connections.
- Why not C: Each request would open new connections and log in.
- Why not D: The number of connections would grow with the users.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#7-memory-and-connections), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDEV-035 · Indexes and plans · difficulty 2 · single

A sort without an index needs 300 MB. What happens in a current version with the default settings?

- A) The query fails
- B) The server restarts
- C) The server writes temporary files and goes on
- D) The result is not sorted

<details><summary>Answer</summary>

**C.** Since 6.0 stages above 100 MB use the disk by default.

- Why not A: Only with `allowDiskUse: false`.
- Why not B: The limit protects the server.
- Why not D: The result is always sorted.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#5-sorts-and-memory), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

## D5 · Aggregation

### Q-MDEV-036 · Aggregation · difficulty 1 · single

Which stage should usually stand first in a pipeline?

- A) `$sort`
- B) `$match`
- C) `$group`
- D) `$project`

<details><summary>Answer</summary>

**B.** It can use an index, and later stages get fewer documents.

- Why not A: Without a filter it sorts everything.
- Why not C: It would read the whole collection.
- Why not D: The server finds the needed fields by itself.
- Ref: [modules/06-aggregation.md](../modules/06-aggregation.md#2-the-order-of-the-stages), https://www.mongodb.com/docs/manual/aggregation/

</details>

### Q-MDEV-037 · Aggregation · difficulty 2 · scenario

A pipeline contains `$lookup` and then `$unwind` on the joined array. Orders without a customer are missing in the result. How do you keep them?

- A) Create an index on the customer
- B) Set `preserveNullAndEmptyArrays: true` in `$unwind`
- C) Replace `$lookup` by `$unionWith`
- D) Put `$unwind` before `$lookup`

<details><summary>Answer</summary>

**B.** `$lookup` gives an empty array, and `$unwind` drops it by default.

- Why not A: An index changes the time, not the result.
- Why not C: It appends documents and does not join.
- Why not D: The joined array does not exist there yet.
- Ref: [modules/06-aggregation.md](../modules/06-aggregation.md#4-join-collections), https://www.mongodb.com/docs/manual/aggregation/

</details>

### Q-MDEV-038 · Aggregation · difficulty 2 · single

You need a running total for each order, and every order must stay in the result. Which stage fits?

- A) `$setWindowFields`
- B) `$group`
- C) `$bucket`
- D) `$facet`

<details><summary>Answer</summary>

**A.** It adds a value that is calculated from the neighbours and keeps all documents.

- Why not B: It gives one document for each group.
- Why not C: It is a special kind of group.
- Why not D: It runs several pipelines on the same documents.
- Ref: [modules/06-aggregation.md](../modules/06-aggregation.md#5-windows-and-series), https://www.mongodb.com/docs/manual/aggregation/

</details>

### Q-MDEV-039 · Aggregation · difficulty 3 · scenario

Two shards have the averages 10 (from 3 orders) and 50 (from 1 order). What is the average of all orders?

- A) 60
- B) 20
- C) 30
- D) It cannot be calculated from sums and counts

<details><summary>Answer</summary>

**B.** The sum is 80, the count is 4.

- Why not A: This is the sum of the averages.
- Why not C: This is the average of the averages.
- Why not D: Sum and count are exactly what is needed.
- Ref: [modules/06-aggregation.md](../modules/06-aggregation.md#3-groups), https://www.mongodb.com/docs/manual/aggregation/

</details>

### Q-MDEV-040 · Aggregation · difficulty 2 · multi

Which operations cannot use the disk when their memory limit is reached? Choose all that apply.

- A) The groups of `$group`
- B) `$push` in a group
- C) `$sort`
- D) `$facet`

<details><summary>Answer</summary>

**B, D.** Their result must stay in memory.

- Why not A: The table of groups can go to the disk.
- Why not C: It writes temporary files.
- Ref: [modules/06-aggregation.md](../modules/06-aggregation.md#8-limits), https://www.mongodb.com/docs/manual/aggregation/

</details>

### Q-MDEV-041 · Aggregation · difficulty 2 · scenario

A nightly job writes daily totals with `$merge`. It must be safe to run it twice for the same day. Which setting fits?

- A) `whenNotMatched: "discard"`
- B) `whenMatched: [{ $set: { total: { $add: ["$total", "$$new.total"] } } }]`
- C) `whenMatched: "fail"`
- D) `whenMatched: "replace"`

<details><summary>Answer</summary>

**D.** The second run writes the same value again.

- Why not A: New days would never be stored.
- Why not B: The second run counts the day twice.
- Why not C: The second run would end with an error.
- Ref: [modules/06-aggregation.md](../modules/06-aggregation.md#7-store-the-result), https://www.mongodb.com/docs/manual/aggregation/

</details>

### Q-MDEV-042 · Aggregation · difficulty 3 · single

Why does `$facet` not replace separate queries for a page with 500,000 matches?

- A) It cannot contain `$sort`
- B) Its inner pipelines cannot use an index
- C) It returns the answers in random order
- D) It works only on sharded collections

<details><summary>Answer</summary>

**B.** Each inner pipeline must go through all 500,000 documents, also the one that needs only ten.

- Why not A: Sorting is allowed.
- Why not C: The answers have names.
- Why not D: It works everywhere.
- Ref: [modules/06-aggregation.md](../modules/06-aggregation.md#6-several-answers-at-once), https://www.mongodb.com/docs/manual/aggregation/

</details>

## D6 · Transactions and drivers

### Q-MDEV-043 · Transactions and drivers · difficulty 1 · single

An application stores an order with its items in one document. Does the insert need a transaction?

- A) Yes, because it has several items
- B) Yes, if the document is larger than 1 MB
- C) No, a write of one document is always complete or not done
- D) Only on a sharded cluster

<details><summary>Answer</summary>

**C.** One document is the unit of an atomic write.

- Why not A: The items are part of the document.
- Why not B: The size does not matter.
- Why not D: One document is on one shard.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#1-do-you-need-a-transaction), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDEV-044 · Transactions and drivers · difficulty 2 · scenario

A transaction is undone, but one of its writes is still in the database. What is the most likely reason?

- A) The operation was called without `{ session }`
- B) The transaction was longer than one second
- C) The collection has no index
- D) The write concern was `majority`

<details><summary>Answer</summary>

**A.** An operation without the session runs outside the transaction.

- Why not B: The limit is 60 seconds, and then everything is undone.
- Why not C: An index has no influence on this.
- Why not D: It does not change what belongs to the transaction.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#2-write-a-transaction), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDEV-045 · Transactions and drivers · difficulty 2 · single

What should a program do after an error with the label `UnknownTransactionCommitResult`?

- A) Repeat the whole transaction
- B) Report the failure to the user
- C) Delete the changed documents
- D) Repeat only the commit

<details><summary>Answer</summary>

**D.** The commit may have worked; the server recognizes a repeated commit.

- Why not A: If the commit has worked, the changes would be done twice.
- Why not B: It is not known that it has failed.
- Why not C: This could destroy correct data.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#2-write-a-transaction), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDEV-046 · Transactions and drivers · difficulty 3 · scenario

Two transactions check that at least one doctor is on duty. Each sets another doctor to off duty. Both commit. Which change prevents this?

- A) Use write concern `w: 3`
- B) Read with read concern `linearizable` in the transaction
- C) Set `maxTimeMS`
- D) Let each transaction also write the document of the doctor that it has checked

<details><summary>Answer</summary>

**D.** Both transactions then write a common document, and one gets a conflict.

- Why not A: It changes how safely the writes are stored, not what is allowed.
- Why not B: Transactions do not support it.
- Why not C: It limits the time only.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#the-gap-rules-over-several-documents), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDEV-047 · Transactions and drivers · difficulty 2 · multi

Which read concerns can a transaction use? Choose all that apply.

- A) `majority`
- B) `linearizable`
- C) `local`
- D) `snapshot`

<details><summary>Answer</summary>

**A, C, D.** These three levels are allowed for a transaction.

- Why not B: It works only for single reads on the primary.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#5-how-current-is-a-read), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDEV-048 · Transactions and drivers · difficulty 2 · single

A session must read its own writes from a secondary, also after a failure. Which settings are needed?

- A) Only `readPreference: "secondary"`
- B) `w: "majority"` and read concern `majority` in a causally consistent session
- C) `w: 1` and `local`
- D) `w: 0` and `available`

<details><summary>Answer</summary>

**B.** Only this pair gives all four guarantees.

- Why not A: The secondary can be behind.
- Why not C: A write can be undone, and the read can show it.
- Why not D: These are the weakest settings.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#6-read-your-own-writes), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDEV-049 · Transactions and drivers · difficulty 3 · scenario

All orders increase the same counter document in their transaction. Under load, errors with code 112 appear. What helps most?

- A) Divide the counter into several documents or move it out of the transaction
- B) An index on the counter
- C) A longer `transactionLifetimeLimitSeconds`
- D) More secondaries

<details><summary>Answer</summary>

**A.** The transactions then no longer write the same document.

- Why not B: The document is found quickly already.
- Why not C: The error appears at once, not after a long time.
- Why not D: All writes go to the primary.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#3-two-transactions-at-once), https://www.mongodb.com/docs/manual/core/transactions/

</details>

## D7 · Change streams and search

### Q-MDEV-050 · Change streams and search · difficulty 1 · single

A program must react to new orders. Which way puts the least work on the server?

- A) Read the whole collection every minute
- B) Read the oplog directly
- C) Open a change stream with a filter
- D) Ask for new orders every second

<details><summary>Answer</summary>

**C.** The server sends an event only when something fits.

- Why not A: It reads old orders again and again.
- Why not B: It is an internal format, and the program must filter it.
- Why not D: Most questions find nothing.
- Ref: [modules/10-change-streams-and-time-series.md](../modules/10-change-streams-and-time-series.md#1-follow-the-changes), https://www.mongodb.com/docs/manual/changeStreams/

</details>

### Q-MDEV-051 · Change streams and search · difficulty 2 · scenario

An event says `updatedFields: { price: 2 }`, but its `fullDocument` has the price 3. Why?

- A) The event is damaged
- B) The stream reads from a secondary with old data
- C) The write was undone
- D) `updateLookup` reads the document later, and it had changed again

<details><summary>Answer</summary>

**D.** The lookup returns the current document.

- Why not A: Both values are correct at their time.
- Why not B: Then the document would be older, not newer.
- Why not C: Only changes of a majority are sent.
- Ref: [modules/10-change-streams-and-time-series.md](../modules/10-change-streams-and-time-series.md#2-what-is-in-an-event), https://www.mongodb.com/docs/manual/changeStreams/

</details>

### Q-MDEV-052 · Change streams and search · difficulty 2 · scenario

A consumer copies changes into a search index. In which order must it work so that a crash loses nothing?

- A) Store the token only when the program ends
- B) Store the token, write to the index
- C) The order does not matter
- D) Write to the index, store the token

<details><summary>Answer</summary>

**D.** After a crash the change comes again, and a repeated write does no harm.

- Why not A: After a crash there is no token.
- Why not B: A crash between both steps loses the change.
- Why not C: Only one order is safe.
- Ref: [modules/10-change-streams-and-time-series.md](../modules/10-change-streams-and-time-series.md#3-a-copy-that-stays-current), https://www.mongodb.com/docs/manual/changeStreams/

</details>

### Q-MDEV-053 · Change streams and search · difficulty 3 · ordering

Put the steps for a first copy without a gap in order: 1. read all documents, 2. note the current position of the log, 3. follow the changes from the noted position.

- A) 2, 1, 3
- B) 1, 2, 3
- C) 3, 1, 2
- D) 1, 3, 2

<details><summary>Answer</summary>

**A.** Changes during the reading are then applied again.

- Why not B: Changes between reading and position are lost.
- Why not C: There is no position to start from.
- Why not D: There is no position to start from.
- Ref: [modules/10-change-streams-and-time-series.md](../modules/10-change-streams-and-time-series.md#3-a-copy-that-stays-current), https://www.mongodb.com/docs/manual/changeStreams/

</details>

### Q-MDEV-054 · Change streams and search · difficulty 2 · single

A change stream ends with the event `invalidate`. How can a new stream continue?

- A) With `startAfter`
- B) With a larger pool
- C) With `resumeAfter`
- D) It cannot

<details><summary>Answer</summary>

**A.** `resumeAfter` refuses the token of this event.

- Why not B: Connections are not the problem.
- Why not C: It does not work after `invalidate`.
- Why not D: `startAfter` exists for this case.
- Ref: [modules/10-change-streams-and-time-series.md](../modules/10-change-streams-and-time-series.md#4-continue-after-a-break), https://www.mongodb.com/docs/manual/changeStreams/

</details>

### Q-MDEV-055 · Change streams and search · difficulty 2 · scenario

A time series has the `metaField` `{ device, requestId }`. The buckets contain one measurement each. What do you change?

- A) Move `requestId` out of the `metaField`
- B) Set `granularity` to `hours`
- C) Shard the collection
- D) Create an index on `requestId`

<details><summary>Answer</summary>

**A.** Only measurements with the same `metaField` share a bucket.

- Why not B: The sources would still be different.
- Why not C: It distributes the same small buckets.
- Why not D: It does not change the buckets.
- Ref: [modules/10-change-streams-and-time-series.md](../modules/10-change-streams-and-time-series.md#5-time-series), https://www.mongodb.com/docs/manual/changeStreams/

</details>

### Q-MDEV-056 · Change streams and search · difficulty 2 · multi

What is not possible with a time series collection? Choose all that apply.

- A) Changing a measured value with `updateMany`
- B) A change stream
- C) Automatic deletion of old data
- D) `$setWindowFields`

<details><summary>Answer</summary>

**A, B.** Change streams are not supported, and updates can change only the `metaField`.

- Why not C: `expireAfterSeconds` does this.
- Why not D: Windows are a typical use.
- Ref: [modules/10-change-streams-and-time-series.md](../modules/10-change-streams-and-time-series.md#6-questions-about-time), https://www.mongodb.com/docs/manual/changeStreams/

</details>

### Q-MDEV-057 · Change streams and search · difficulty 1 · single

A page saves a product and reads the list with `$search` at once. The product is missing. Why?

- A) The write failed
- B) The search index follows the collection with a short delay
- C) `$search` reads only from the primary
- D) The product has no score

<details><summary>Answer</summary>

**B.** `mongot` follows a change stream and shows new entries about once a second.

- Why not A: A normal query finds the product.
- Why not C: The place of the read is not the reason.
- Why not D: Each result gets a score when it is found.
- Ref: [modules/11-search-and-vector-search.md](../modules/11-search-and-vector-search.md#1-a-second-process), https://www.mongodb.com/docs/search/

</details>

### Q-MDEV-058 · Change streams and search · difficulty 2 · single

A search for "shoes" should also find "shoe". What do you change?

- A) The analyzer `lucene.keyword`
- B) `dynamic: true`
- C) An analyzer for the language of the text
- D) `fuzzy` with `maxEdits: 2` for all queries

<details><summary>Answer</summary>

**C.** It brings both forms to the same basic form.

- Why not A: It keeps the whole text as one word.
- Why not B: It adds fields and does not change words.
- Why not D: It also finds wrong words, such as "shows".
- Ref: [modules/11-search-and-vector-search.md](../modules/11-search-and-vector-search.md#2-text-becomes-words), https://www.mongodb.com/docs/search/

</details>

### Q-MDEV-059 · Change streams and search · difficulty 2 · single

Only products below 100 may be found, and the price must not change the order. Where does the condition belong?

- A) `mustNot`
- B) `should`
- C) `filter`
- D) `must`

<details><summary>Answer</summary>

**C.** `filter` must fit and does not count for the score.

- Why not A: It would exclude these products.
- Why not B: It is not required.
- Why not D: It changes the score.
- Ref: [modules/11-search-and-vector-search.md](../modules/11-search-and-vector-search.md#4-conditions-suggestions-counts), https://www.mongodb.com/docs/search/

</details>

### Q-MDEV-060 · Change streams and search · difficulty 2 · scenario

`$vectorSearch` with `limit: 10` is followed by `$match: { tenant: 7 }`. Tenant 7 often gets no results. What is right?

- A) Put `$match` before `$vectorSearch`
- B) Increase `limit` to 10,000
- C) Use `exact: true`
- D) Put `tenant` into the index as a `filter` field and use `filter` in the stage

<details><summary>Answer</summary>

**D.** The filter is then applied before the nearest vectors are chosen.

- Why not A: `$vectorSearch` must be the first stage.
- Why not B: It reads many documents and still guarantees nothing.
- Why not C: The exact ten nearest can also belong to others.
- Ref: [modules/11-search-and-vector-search.md](../modules/11-search-and-vector-search.md#5-search-by-meaning), https://www.mongodb.com/docs/search/

</details>

### Q-MDEV-061 · Change streams and search · difficulty 3 · scenario

A fast vector search finds 7 of the 10 results of the exact search. What do you change first?

- A) `similarity` to `euclidean`
- B) `limit` lower
- C) `numCandidates` higher
- D) The number of shards

<details><summary>Answer</summary>

**C.** The search then looks at more of the graph; the recall is 0.7 now.

- Why not A: It is another definition of "near", not a better search.
- Why not B: You would only see fewer results.
- Why not D: It does not make the search in the graph more exact.
- Ref: [modules/11-search-and-vector-search.md](../modules/11-search-and-vector-search.md#5-search-by-meaning), https://www.mongodb.com/docs/search/

</details>

### Q-MDEV-062 · Change streams and search · difficulty 2 · single

Why does `$rankFusion` use places and not scores?

- A) `$search` returns no scores
- B) Scores are secret
- C) Scores of a word search and of a vector search have different ranges
- D) Places need less memory

<details><summary>Answer</summary>

**C.** One goes to 1, the other has no limit, so a sum has no meaning.

- Why not A: It returns `searchScore`.
- Why not B: You can read them with `$meta`.
- Why not D: Memory is not the reason.
- Ref: [modules/11-search-and-vector-search.md](../modules/11-search-and-vector-search.md#7-join-both-lists), https://www.mongodb.com/docs/search/

</details>

### Q-MDEV-063 · Change streams and search · difficulty 3 · multi

Ten million vectors do not fit into memory. What helps? Choose all that apply.

- A) A model with fewer dimensions
- B) `quantization: 'binary'`
- C) `quantization: 'scalar'`
- D) A higher `numCandidates`

<details><summary>Answer</summary>

**A, B, C.** All three make each vector smaller; measure the recall again.

- Why not D: It makes queries slower and needs the same memory.
- Ref: [modules/11-search-and-vector-search.md](../modules/11-search-and-vector-search.md#6-memory-for-vectors), https://www.mongodb.com/docs/search/

</details>

### Q-MDEV-064 · Change streams and search · difficulty 2 · single

What does a `$search` with a misspelled index name return?

- A) All documents
- B) No documents
- C) An error
- D) The results of the default index

<details><summary>Answer</summary>

**B.** The server does not report a missing index, so check the name when the program starts.

- Why not A: Nothing is found.
- Why not C: There is no error.
- Why not D: The server does not use another index.
- Ref: [modules/11-search-and-vector-search.md](../modules/11-search-and-vector-search.md#2-text-becomes-words), https://www.mongodb.com/docs/search/

</details>

## Mock exam (53 questions, 75 minutes)

The real exam also has 53 questions and 75 minutes. Close all documents and answer first, then compare with the scoring key.

1. [Q-MDEV-003](#q-mdev-003--documents-and-types--difficulty-3--scenario) · D1 · Lost digits
2. [Q-MDEV-004](#q-mdev-004--documents-and-types--difficulty-2--single) · D1 · Null and missing
3. [Q-MDEV-005](#q-mdev-005--documents-and-types--difficulty-2--scenario) · D1 · Order of fields
4. [Q-MDEV-006](#q-mdev-006--documents-and-types--difficulty-2--multi) · D1 · Types under a filter
5. [Q-MDEV-009](#q-mdev-009--reading-and-writing--difficulty-2--scenario) · D2 · Missing votes
6. [Q-MDEV-010](#q-mdev-010--reading-and-writing--difficulty-2--single) · D2 · Conditions on one element
7. [Q-MDEV-011](#q-mdev-011--reading-and-writing--difficulty-2--scenario) · D2 · Error in a bulk insert
8. [Q-MDEV-012](#q-mdev-012--reading-and-writing--difficulty-3--multi) · D2 · Lost connection
9. [Q-MDEV-013](#q-mdev-013--reading-and-writing--difficulty-2--single) · D2 · Cost of skip
10. [Q-MDEV-014](#q-mdev-014--reading-and-writing--difficulty-2--scenario) · D2 · Two upserts
11. [Q-MDEV-016](#q-mdev-016--data-modeling--difficulty-2--scenario) · D3 · Array without a limit
12. [Q-MDEV-017](#q-mdev-017--data-modeling--difficulty-2--single) · D3 · Copy of a price
13. [Q-MDEV-018](#q-mdev-018--data-modeling--difficulty-2--scenario) · D3 · Moderate level
14. [Q-MDEV-019](#q-mdev-019--data-modeling--difficulty-3--single) · D3 · Guaranteed validity
15. [Q-MDEV-020](#q-mdev-020--data-modeling--difficulty-2--multi) · D3 · List of attributes
16. [Q-MDEV-021](#q-mdev-021--data-modeling--difficulty-2--ordering) · D3 · Order of a migration
17. [Q-MDEV-023](#q-mdev-023--indexes-and-plans--difficulty-2--scenario) · D4 · ESR with a limit
18. [Q-MDEV-024](#q-mdev-024--indexes-and-plans--difficulty-2--single) · D4 · Covered query
19. [Q-MDEV-025](#q-mdev-025--indexes-and-plans--difficulty-2--single) · D4 · Entries of an array
20. [Q-MDEV-026](#q-mdev-026--indexes-and-plans--difficulty-3--scenario) · D4 · Two limits on an array
21. [Q-MDEV-027](#q-mdev-027--indexes-and-plans--difficulty-2--multi) · D4 · Use of a partial index
22. [Q-MDEV-028](#q-mdev-028--indexes-and-plans--difficulty-2--single) · D4 · Sort direction
23. [Q-MDEV-030](#q-mdev-030--indexes-and-plans--difficulty-2--scenario) · D4 · Sort above an index
24. [Q-MDEV-031](#q-mdev-031--indexes-and-plans--difficulty-2--single) · D4 · Query shape
25. [Q-MDEV-032](#q-mdev-032--indexes-and-plans--difficulty-3--scenario) · D4 · Explain and log differ
26. [Q-MDEV-033](#q-mdev-033--indexes-and-plans--difficulty-2--multi) · D4 · Signs of a missing index
27. [Q-MDEV-034](#q-mdev-034--indexes-and-plans--difficulty-2--single) · D4 · One client
28. [Q-MDEV-035](#q-mdev-035--indexes-and-plans--difficulty-2--single) · D4 · Large sort
29. [Q-MDEV-037](#q-mdev-037--aggregation--difficulty-2--scenario) · D5 · Orders without a customer
30. [Q-MDEV-038](#q-mdev-038--aggregation--difficulty-2--single) · D5 · Running total
31. [Q-MDEV-039](#q-mdev-039--aggregation--difficulty-3--scenario) · D5 · Average over shards
32. [Q-MDEV-040](#q-mdev-040--aggregation--difficulty-2--multi) · D5 · No disk
33. [Q-MDEV-041](#q-mdev-041--aggregation--difficulty-2--scenario) · D5 · Repeated job
34. [Q-MDEV-042](#q-mdev-042--aggregation--difficulty-3--single) · D5 · Facet with many matches
35. [Q-MDEV-044](#q-mdev-044--transactions-and-drivers--difficulty-2--scenario) · D6 · Forgotten session
36. [Q-MDEV-045](#q-mdev-045--transactions-and-drivers--difficulty-2--single) · D6 · Unknown commit
37. [Q-MDEV-046](#q-mdev-046--transactions-and-drivers--difficulty-3--scenario) · D6 · Write skew
38. [Q-MDEV-047](#q-mdev-047--transactions-and-drivers--difficulty-2--multi) · D6 · Read concerns in a transaction
39. [Q-MDEV-048](#q-mdev-048--transactions-and-drivers--difficulty-2--single) · D6 · Own writes
40. [Q-MDEV-049](#q-mdev-049--transactions-and-drivers--difficulty-3--scenario) · D6 · Shared counter
41. [Q-MDEV-051](#q-mdev-051--change-streams-and-search--difficulty-2--scenario) · D7 · Newer document
42. [Q-MDEV-052](#q-mdev-052--change-streams-and-search--difficulty-2--scenario) · D7 · Token order
43. [Q-MDEV-053](#q-mdev-053--change-streams-and-search--difficulty-3--ordering) · D7 · First copy
44. [Q-MDEV-054](#q-mdev-054--change-streams-and-search--difficulty-2--single) · D7 · Invalidate
45. [Q-MDEV-055](#q-mdev-055--change-streams-and-search--difficulty-2--scenario) · D7 · metaField
46. [Q-MDEV-056](#q-mdev-056--change-streams-and-search--difficulty-2--multi) · D7 · Limits of time series
47. [Q-MDEV-058](#q-mdev-058--change-streams-and-search--difficulty-2--single) · D7 · Analyzer
48. [Q-MDEV-059](#q-mdev-059--change-streams-and-search--difficulty-2--single) · D7 · Filter clause
49. [Q-MDEV-060](#q-mdev-060--change-streams-and-search--difficulty-2--scenario) · D7 · Filter for vectors
50. [Q-MDEV-061](#q-mdev-061--change-streams-and-search--difficulty-3--scenario) · D7 · Recall
51. [Q-MDEV-062](#q-mdev-062--change-streams-and-search--difficulty-2--single) · D7 · Rank fusion
52. [Q-MDEV-063](#q-mdev-063--change-streams-and-search--difficulty-3--multi) · D7 · Smaller vectors
53. [Q-MDEV-064](#q-mdev-064--change-streams-and-search--difficulty-2--single) · D7 · Missing index

Score one point for each right answer. MongoDB does not publish the passing score. Our own scale: 42 or more is a good sign, below 37 read the modules of the wrong answers again.

## Scoring key

| Question ID | Domain                    | Type     | Difficulty | Correct answer | Target module |
| ----------- | ------------------------- | -------- | ---------- | -------------- | ------------- |
| Q-MDEV-001  | Documents and types       | single   | 1          | B              | Module 01     |
| Q-MDEV-002  | Documents and types       | single   | 2          | D              | Module 01     |
| Q-MDEV-003  | Documents and types       | scenario | 3          | A              | Module 01     |
| Q-MDEV-004  | Documents and types       | single   | 2          | B              | Module 01     |
| Q-MDEV-005  | Documents and types       | scenario | 2          | C              | Module 01     |
| Q-MDEV-006  | Documents and types       | multi    | 2          | A, B           | Module 01     |
| Q-MDEV-007  | Documents and types       | single   | 1          | C              | Module 01     |
| Q-MDEV-008  | Reading and writing       | single   | 1          | C              | Module 02     |
| Q-MDEV-009  | Reading and writing       | scenario | 2          | C              | Module 02     |
| Q-MDEV-010  | Reading and writing       | single   | 2          | D              | Module 02     |
| Q-MDEV-011  | Reading and writing       | scenario | 2          | D              | Module 02     |
| Q-MDEV-012  | Reading and writing       | multi    | 3          | B, D           | Module 02     |
| Q-MDEV-013  | Reading and writing       | single   | 2          | A              | Module 02     |
| Q-MDEV-014  | Reading and writing       | scenario | 2          | A              | Module 02     |
| Q-MDEV-015  | Data modeling             | single   | 1          | B              | Module 03     |
| Q-MDEV-016  | Data modeling             | scenario | 2          | A              | Module 03     |
| Q-MDEV-017  | Data modeling             | single   | 2          | A              | Module 03     |
| Q-MDEV-018  | Data modeling             | scenario | 2          | B              | Module 03     |
| Q-MDEV-019  | Data modeling             | single   | 3          | D              | Module 03     |
| Q-MDEV-020  | Data modeling             | multi    | 2          | A, D           | Module 03     |
| Q-MDEV-021  | Data modeling             | ordering | 2          | B              | Module 03     |
| Q-MDEV-022  | Indexes and plans         | single   | 1          | A              | Module 04     |
| Q-MDEV-023  | Indexes and plans         | scenario | 2          | A              | Module 04     |
| Q-MDEV-024  | Indexes and plans         | single   | 2          | C              | Module 04     |
| Q-MDEV-025  | Indexes and plans         | single   | 2          | C              | Module 04     |
| Q-MDEV-026  | Indexes and plans         | scenario | 3          | C              | Module 04     |
| Q-MDEV-027  | Indexes and plans         | multi    | 2          | B, C           | Module 04     |
| Q-MDEV-028  | Indexes and plans         | single   | 2          | B              | Module 04     |
| Q-MDEV-029  | Indexes and plans         | single   | 1          | D              | Module 05     |
| Q-MDEV-030  | Indexes and plans         | scenario | 2          | A              | Module 05     |
| Q-MDEV-031  | Indexes and plans         | single   | 2          | D              | Module 05     |
| Q-MDEV-032  | Indexes and plans         | scenario | 3          | A              | Module 05     |
| Q-MDEV-033  | Indexes and plans         | multi    | 2          | A, D           | Module 05     |
| Q-MDEV-034  | Indexes and plans         | single   | 2          | B              | Module 05     |
| Q-MDEV-035  | Indexes and plans         | single   | 2          | C              | Module 05     |
| Q-MDEV-036  | Aggregation               | single   | 1          | B              | Module 06     |
| Q-MDEV-037  | Aggregation               | scenario | 2          | B              | Module 06     |
| Q-MDEV-038  | Aggregation               | single   | 2          | A              | Module 06     |
| Q-MDEV-039  | Aggregation               | scenario | 3          | B              | Module 06     |
| Q-MDEV-040  | Aggregation               | multi    | 2          | B, D           | Module 06     |
| Q-MDEV-041  | Aggregation               | scenario | 2          | D              | Module 06     |
| Q-MDEV-042  | Aggregation               | single   | 3          | B              | Module 06     |
| Q-MDEV-043  | Transactions and drivers  | single   | 1          | C              | Module 07     |
| Q-MDEV-044  | Transactions and drivers  | scenario | 2          | A              | Module 07     |
| Q-MDEV-045  | Transactions and drivers  | single   | 2          | D              | Module 07     |
| Q-MDEV-046  | Transactions and drivers  | scenario | 3          | D              | Module 07     |
| Q-MDEV-047  | Transactions and drivers  | multi    | 2          | A, C, D        | Module 07     |
| Q-MDEV-048  | Transactions and drivers  | single   | 2          | B              | Module 07     |
| Q-MDEV-049  | Transactions and drivers  | scenario | 3          | A              | Module 07     |
| Q-MDEV-050  | Change streams and search | single   | 1          | C              | Module 10     |
| Q-MDEV-051  | Change streams and search | scenario | 2          | D              | Module 10     |
| Q-MDEV-052  | Change streams and search | scenario | 2          | D              | Module 10     |
| Q-MDEV-053  | Change streams and search | ordering | 3          | A              | Module 10     |
| Q-MDEV-054  | Change streams and search | single   | 2          | A              | Module 10     |
| Q-MDEV-055  | Change streams and search | scenario | 2          | A              | Module 10     |
| Q-MDEV-056  | Change streams and search | multi    | 2          | A, B           | Module 10     |
| Q-MDEV-057  | Change streams and search | single   | 1          | B              | Module 11     |
| Q-MDEV-058  | Change streams and search | single   | 2          | C              | Module 11     |
| Q-MDEV-059  | Change streams and search | single   | 2          | C              | Module 11     |
| Q-MDEV-060  | Change streams and search | scenario | 2          | D              | Module 11     |
| Q-MDEV-061  | Change streams and search | scenario | 3          | C              | Module 11     |
| Q-MDEV-062  | Change streams and search | single   | 2          | C              | Module 11     |
| Q-MDEV-063  | Change streams and search | multi    | 3          | A, B, C        | Module 11     |
| Q-MDEV-064  | Change streams and search | single   | 2          | B              | Module 11     |

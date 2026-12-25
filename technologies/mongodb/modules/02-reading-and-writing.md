# Module 02 — Reading and Writing

This module covers the daily work with MongoDB: finding, inserting, changing and deleting documents. It also covers the part that causes most of the errors in production: what a program knows after a connection breaks.

**After this module you can:**

- find documents with conditions on fields, embedded documents and arrays;
- change parts of a document safely while other clients do the same;
- write many documents in one request and read the result of a partial failure;
- read large results with a cursor and in pages;
- say when a repeated write counts once and when it counts twice.

**You need:** [Module 01](01-document-model-bson-and-first-server.md), a running replica set for the live parts.

---

## 1. Find documents

A filter is a document. Each field in it is a condition, and all conditions must be true:

```javascript
db.products.find({ category: 'shoes', price: { $gte: 20, $lt: 100 } });
db.products.find({ 'maker.country': 'CZ' }); // field of an embedded document
db.products.find({ sizes: 42 }); // one element of the array is 42
db.products.find({ sizes: { $all: [41, 42] } }); // both are in the array
db.products.find({ $or: [{ stock: 0 }, { hidden: true }] });
```

**One element or several?** `{ items: { $elemMatch: { sku: 'a', count: { $gt: 5 } } } }` asks for one item that meets both conditions. `{ 'items.sku': 'a', 'items.count': { $gt: 5 } }` is also true if one item has the SKU and another item has the count.

**Return only what you need.** The projection `{ name: 1, price: 1, _id: 0 }` names the fields of the answer. Less data travels, and an index can sometimes answer the query alone ([Module 04](04-indexes.md)).

**The order is not defined without `sort`.** Documents often come in the order of insertion in a small test. Production has other plans, updates and shards. If the order matters, sort, and end the sort with a unique field such as `_id`.

---

## 2. Change documents

Two methods look alike but do different things. `updateOne` changes the named fields. `replaceOne` exchanges the whole document except `_id`, so a field that you forget is gone.

| Operator                       | Effect                                              |
| ------------------------------ | --------------------------------------------------- |
| `$set`, `$unset`               | Sets or removes a field                             |
| `$inc`, `$min`, `$max`         | Changes a number relative to the present value      |
| `$push` with `$each`, `$slice` | Adds to an array and can limit its length           |
| `$addToSet`, `$pull`           | Adds a value only once; removes matching values     |
| `$setOnInsert`                 | Sets a field only if an upsert creates the document |
| `$currentDate`                 | Sets the time of the server                         |

A path with dots reaches into the document: `$set: { 'address.city': 'Brno' }` changes one field, but `$set: { address: { city: 'Brno' } }` replaces the whole address.

**Change matching array items** with a name in the path and a filter for it:

```javascript
db.orders.updateOne(
  { _id: 1 },
  { $set: { 'items.$[item].state': 'sent' } },
  { arrayFilters: [{ 'item.state': 'open' }] },
);
```

**Use old values** with a pipeline instead of an update document. Note the square brackets:

```javascript
db.prices.updateOne({ _id: 1 }, [{ $set: { gross: { $multiply: ['$net', 1.21] } } }]);
```

**Upsert** means: update the document, or create it if the filter finds none. Two clients can do this at the same moment, and both find nothing. A unique index on the fields of the filter makes sure that only one document appears.

The server applies all operators of one update together or not at all:

<!-- algorithm: APPLY-UPDATE lib=../examples/lib/02-document-update.ts#applyUpdate -->

```text
APPLY-UPDATE(document, update)
1  if two operators name the same path, or one path contains another
2      fail with "conflict"
3  copy = COPY(document)
4  for each operator with path and value
5      // invariant: document has not changed; copy contains all earlier operators
6      container = WALK(copy, all parts of path except the last)     // creates missing documents
7      change the last part of path in container; fail if its type does not fit
8  return copy
```

**Optimizations:** The server does not copy the whole document. It records only the changed fields and writes the difference to its log, so a small change in a large document stays small for replication. The storage engine still writes a new version of the document. That is why large documents with frequent small changes are expensive ([Module 03](03-data-modeling.md)).

Implementation: [TypeScript](../examples/lib/02-document-update.ts), [Python](../examples/python/lib/document_update.py) and [Scala](../examples/scala/lib/DocumentUpdate.scala), with [tests](../examples/02-document-update.test.ts).

---

## 3. Two clients change the same document

One update of one document is atomic. A read followed by a write is not. Twenty clients read `n: 0`, add one in their own memory and write `n: 1`. The result is 1, not 20, and nobody gets an error. This is a **lost update**.

Three ways to avoid it, from simple to general:

1. **Let the server calculate.** `$inc`, `$push` and the other operators use the present value.
2. **Put the condition into the filter.** The server checks it again at the moment of the change:

   ```javascript
   const result = await shows.updateOne(
     { _id: 'evening', free: { $gt: 0 } },
     { $inc: { free: -1 } },
   );
   if (result.modifiedCount === 0) throw new SoldOut();
   ```

3. **Use a version number.** Read the document with its `version`. Write with `{ _id, version }` as the filter and `$inc: { version: 1 }`. If nothing matches, somebody was faster: read again and decide again.

**Take a job from a list.** `findOneAndUpdate` changes one document and returns it in a single step. Eight workers can ask at the same time, and each job goes to only one of them:

```javascript
const job = await jobs.findOneAndUpdate(
  { state: 'waiting' },
  { $set: { state: 'running', worker: 7 } },
  { sort: { createdAt: 1 }, returnDocument: 'after' },
);
```

The [live tests](../examples/integration/02-reading-and-writing.test.ts) show the lost update, the last ticket and the workers.

---

## 4. Many documents in one request

`insertMany` and `bulkWrite` send many operations together. This saves round trips. It does not make them one transaction.

|                | Ordered (default)                  | Unordered             |
| -------------- | ---------------------------------- | --------------------- |
| After an error | Stops. Later operations do not run | Goes on with the rest |
| Order          | One after the other                | The server may choose |
| Use            | Steps that depend on each other    | Imports               |

An error does not undo what has already happened. The error object contains the number of inserted documents and the list of failed ones. Read it, and repeat only what failed.

**Several collections in one request.** Since 8.0 the client has its own bulk write. Each operation names its collection:

```typescript
await client.bulkWrite([
  { name: 'insertOne', namespace: 'shop.orders', document: { _id: 1, total: 5 } },
  { name: 'updateOne', namespace: 'shop.stock', filter: { _id: 'a' }, update: { $inc: { n: -1 } } },
]);
```

If the second operation fails, the first one stays. For "both or none" use a transaction ([Module 07](07-transactions-and-guarantees.md)).

---

## 5. When the connection breaks

A program sends `$inc: { n: 1 }`, and the connection closes before the answer. Did the server run the update? The program cannot know. If it repeats the update, the counter can grow twice.

**Drivers solve the common case by themselves.** Each write to a single document carries a session ID and a number. The server remembers the last number of each session together with the result. If the same number comes again, it returns the old result and changes nothing:

```mermaid
sequenceDiagram
    participant P as Driver
    participant S as Primary
    P->>S: session A, number 7, $inc n by 1
    S->>S: n = 1, remember A 7 with its result
    S--xP: the answer is lost
    P->>S: session A, number 7, $inc n by 1
    S-->>P: the old result, n stays 1
```

<!-- algorithm: RUN-NUMBERED-WRITE lib=../examples/lib/02-retryable-writes.ts#WriteServer -->

```text
RUN-NUMBERED-WRITE(session, number, amount)
1  last = lastWrites[session]
2  if last exists and number < last.number
3      fail with "too old"
4  if last exists and number = last.number
5      return last.result
6  counter = counter + amount
7  // invariant: line 6 and line 8 happen together, or neither happens
8  lastWrites[session] = (number, counter)
9  return counter
```

**Optimizations:** The server keeps one record for each session, not for each write. The memory grows with the number of sessions. The price is that a session can only have one write on its way, so the driver takes another session for each parallel write.

Implementation: [TypeScript](../examples/lib/02-retryable-writes.ts), [Python](../examples/python/lib/retryable_writes.py) and [Scala](../examples/scala/lib/RetryableWrites.scala). A [model check](../examples/tla/02-retryable-writes.tla.ts) tries every order of lost answers and repeated requests for two clients.

**What this does not cover:**

- `updateMany` and `deleteMany` are not repeated.
- The driver repeats once. If no new primary appears within `serverSelectionTimeoutMS` (30 seconds by default), your program gets the error.
- If **your program** repeats the call, the driver uses a new number, and the server sees a new write. Make such a write safe yourself: insert a document with an ID that you chose before the first attempt, or put the ID of the request into the filter.

**Stopping to wait does not stop the write.** In the live test the client gives up after 100 ms. The server runs the update half a second later.

---

## 6. Read large results

`find` returns a **cursor**: a position in the result on the server. The first answer contains up to 101 documents. The driver gets the next batch with `getMore`, up to 16 MiB at a time.

```typescript
for await (const order of orders.find({ state: 'open' })) {
  await handle(order);
}
```

- `toArray()` loads the whole result into the memory of your program. Use it only when you know that the result is small.
- Drivers open each cursor in a session. The server ends a session after 30 minutes without a request, and its cursors end with it. If your work on one batch takes long, set a smaller `batchSize` so that the next request comes earlier.
- A cursor is not a frozen picture of the collection. Documents that change during the reading can be missing or appear in their new form. [Module 07](07-transactions-and-guarantees.md) shows reads from one point in time.

**Pages.** `skip(4000).limit(10)` reads 4,010 index entries to return 10. Page 400 is slower than page 1, and a new document shifts all pages. Remember the last value instead:

```javascript
db.orders
  .find({ $or: [{ day: { $lt: last.day } }, { day: last.day, _id: { $lt: last._id } }] })
  .sort({ day: -1, _id: -1 })
  .limit(10);
```

This reads 10 entries for every page. The price is that a reader can only go to the next page, not to page 400.

---

## 7. Limit the time

| Limit | Where it works | What it does |
| --- | --- | --- |
| `maxTimeMS` | Server | Stops the operation. Error `MaxTimeMSExpired` |
| `signal` with an `AbortSignal` | Node.js | The program stops waiting for `find` or `aggregate` |
| `pymongo.timeout(seconds)` | Python | One limit for all operations in a block, including retries |
| `serverSelectionTimeoutMS` | Driver | How long to look for a suitable server |
| `timeoutMS` | Node.js driver 8 | **Nothing.** The option is deprecated and has no effect |

Give every query that a user can start a limit on the server. Without it a slow query goes on after the user has closed the page, and the repeated request adds a second one.

Python has an asynchronous client in the same package:

```python
from pymongo import AsyncMongoClient

client = AsyncMongoClient("mongodb://127.0.0.1:27017/?replicaSet=rs0")
async for book in client.shop.books.find({"pages": {"$gte": 300}}):
    print(book["_id"])
```

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| `retryWrites=true` in the connection string | On by default in drivers that support MongoDB 4.2 and later |
| Read, calculate in the program, write back | Update with a pipeline, since 4.2 |
| One bulk write for each collection | `client.bulkWrite` for several collections, since 8.0 |
| Motor for asynchronous Python | `AsyncMongoClient` in PyMongo. Motor is deprecated |
| Node.js driver before 7: each `getMore` asks for 1,000 documents | The server fills the batch up to 16 MiB. A program that relied on small batches must set `batchSize` |
| `timeoutMS` in the Node.js driver 6 and 7 | No effect since version 8. Use `maxTimeMS` and an `AbortSignal` |

**Pitfall when you mix both.** The text of the option `timeoutMS` is the same in both driver versions, and version 8 prints only a warning. After an upgrade a program can wait without a limit although its configuration contains one.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The payment that was booked twice**

- **Naive assumption / failure mode:** A service catches every error of `$inc: { balance: -100 }` and calls the same method again, because "the driver would have repeated it".
- **Mechanism and observable signal:** The first update had happened and only the answer was lost; the second call has a new number, so the server runs it, and the balance is lower by 200 with one error in the log.
- **Production practice and trade-off:** Insert a booking document whose `_id` is the ID of the payment, and treat error 11000 as "already done"; this needs one more document for each payment, but any repetition is safe.

**Case 2: The import that lost half of the file**

- **Naive assumption / failure mode:** A nightly job calls `insertMany` with 50,000 lines, catches the error for a duplicate and continues with the next file.
- **Mechanism and observable signal:** The insert is ordered, so it stops at the first duplicate; `insertedCount` in the error is far lower than the number of lines, but nobody reads it.
- **Production practice and trade-off:** Use `ordered: false`, compare `insertedCount` plus the known duplicates with the number of lines, and save the failed lines; the order of the inserts is then not guaranteed.

## Expert and Niche Boundary Cases

- **An old write arrives late — Trigger:** a network device delays a request, and the session has already sent a newer write. **Observable signal:** the server log shows `TransactionTooOld`, and nothing else happens. **Blast radius:** none, because the driver has long received its answer. **Decision/containment rule:** ignore single cases; many of them mean that several programs use the same session. Proof: [`../examples/02-retryable-writes.test.ts`](../examples/02-retryable-writes.test.ts) › `"a write that arrives after a newer one of the same session is refused"`.
- **Two operators on one path — Trigger:** code builds an update from parts, and one part sets `customer` while another changes `customer.visits`. **Observable signal:** the error "would create a conflict", only for certain combinations of input. **Blast radius:** the whole update, including the parts that are correct. **Decision/containment rule:** let one place build the update, and set single paths. Proof: [`../examples/02-document-update.test.ts`](../examples/02-document-update.test.ts) › `"two operators on overlapping paths are refused"`.
- **`$set` with half a document — Trigger:** a form sends only the changed fields of an address, and the server code writes `$set: { address: form }`. **Observable signal:** the other fields of the address disappear without an error. **Blast radius:** every address that somebody edits. **Decision/containment rule:** turn the form into paths such as `address.city`. Proof: [`../examples/02-document-update.test.ts`](../examples/02-document-update.test.ts) › `"$set with a document replaces it, a path changes one field"`.
- **A write without confirmation — Trigger:** `w: 0` is set to make logging faster. **Observable signal:** the call succeeds, also for a document that the server refuses. **Blast radius:** all errors of this collection stay hidden. **Decision/containment rule:** use at least `w: 1`, and group writes to save time. Proof: non-executable — the refusal happens in the server; a live test of this module shows it.

## Continuity

- **Previous module:** [Module 01: Document Model, BSON and First Server](01-document-model-bson-and-first-server.md)
- **Next module:** [Module 03: Data Modeling](03-data-modeling.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 2 of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 02](../../../architecture/distributed-systems/modules/02-networks-rpc-and-failure-detection.md#2-idempotency-keys-and-server-deduplication-tables) explains repeated requests in general. This track explains everything you need for MongoDB.

---

## Interview Drill

<details><summary>1. What is the difference between `updateOne` and `replaceOne`?</summary>

`updateOne` changes the fields that its operators name. `replaceOne` puts a new document in the place of the old one and keeps only `_id`. See [§ 2](#2-change-documents).
</details>

<details><summary>2. Two users buy the last ticket at the same time. How do you prevent a sale of both?</summary>

Put the condition into the filter: `{ _id, free: { $gt: 0 } }` with `$inc: { free: -1 }`. The server checks the condition when it changes the document. The loser sees `modifiedCount: 0`. See [§ 3](#3-two-clients-change-the-same-document).
</details>

<details><summary>3. A write fails with a network error. Is it safe to repeat it?</summary>

The driver has already repeated a write to a single document once, with the same number, and that is safe. A new call from your program gets a new number. It is safe only if the write itself can run twice, for example an insert with a fixed `_id`. See [§ 5](#5-when-the-connection-breaks).
</details>

<details><summary>4. What does the server store so that a repeated write counts once?</summary>

For each session the number of the last write and its result, written together with the change. A request with the same number returns this result. See [§ 5](#5-when-the-connection-breaks).
</details>

<details><summary>5. An `insertMany` with 1,000 documents fails at number 400. What is in the collection?</summary>

With the default order: the 399 documents before it. With `ordered: false`: all except the failed ones. The error contains the counts. See [§ 4](#4-many-documents-in-one-request).
</details>

<details><summary>6. Why does page 1,000 of a list take longer than page 1?</summary>

`skip` reads all entries before the page and throws them away. Filter by the last value of the previous page instead. See [§ 6](#6-read-large-results).
</details>

<details><summary>7. When is `$elemMatch` necessary?</summary>

When one element of an array must meet several conditions. Separate conditions on `items.sku` and `items.count` can be true for two different elements. See [§ 1](#1-find-documents).
</details>

<details><summary>8. How do you limit the time of a query, and what happens on the server?</summary>

`maxTimeMS` stops it on the server. A limit in the program, such as an `AbortSignal`, ends the waiting. Check the documentation of your driver version, because options change: `timeoutMS` has no effect in version 8 of the Node.js driver. See [§ 7](#7-limit-the-time).
</details>

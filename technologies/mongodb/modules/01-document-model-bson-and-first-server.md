# Module 01 — Document Model, BSON and First Server

MongoDB is a database that stores documents: records that can contain lists and other records. This module explains the model, starts a real server and shows what a document looks like in memory and on disk.

**After this module you can:**

- explain documents, collections, databases and `_id`;
- start a MongoDB 9.0 replica set and work with it from the shell and from a program;
- choose the right type for money, large numbers and dates;
- predict how MongoDB compares and sorts values of different types;
- say what the storage engine keeps in memory and what it writes to disk.

**You need:** a terminal, basic TypeScript or Python, and a container runtime for the live parts. No earlier knowledge of databases.

---

## 1. The problem MongoDB solves

A shop sells shoes and lamps. A shoe has sizes and a material. A lamp has a power and a type of bulb. An order contains a list of items and a delivery address. In a program, each of these things is one object.

In a database with tables, one order becomes several rows in several tables, and the program puts them together again when it reads. MongoDB stores the order as one document:

```javascript
{
  _id: ObjectId('65920080aabbccddee000001'),
  customer: { name: 'Ada', city: 'Brno' },
  items: [
    { sku: 'shoe-42', price: Decimal128('59.90'), count: 1 },
    { sku: 'lamp-7', price: Decimal128('25.00'), count: 2 },
  ],
  createdAt: ISODate('2024-01-01T00:00:00Z'),
}
```

One read returns the whole order. One write changes it, and no reader sees half of the change.

This has a price. If the customer's city is copied into each order, a change of the city must reach many documents. So the central question of this database is: **which data belongs together in one document?** [Module 03](03-data-modeling.md) is about that question.

---

## 2. The model

| Term | Meaning | Limit |
| --- | --- | --- |
| Document | A list of fields. Each field has a name and a value | 16 MiB, 100 levels of nesting |
| Collection | A group of documents, for example `orders` | No fixed limit on the number of documents |
| Database | A group of collections, for example `shop` | Name shorter than 64 bytes |
| `_id` | The field that identifies a document inside its collection | Unique, cannot change, not an array |

**No fixed structure by default.** Two documents in one collection can have different fields. That helps when shoes and lamps share a collection. It also means that a typing error creates a new field instead of an error. A collection can have rules that check each write ([Module 03](03-data-modeling.md)).

**Nothing to create first.** The first insert creates the database and the collection.

**Every document has an `_id`.** If you do not set one, the driver creates an ObjectId. A second document with the same `_id` fails with error code 11000.

**One document is the unit of change.** An update of one document is atomic, even if it changes ten fields in it. Several documents need a transaction to change together ([Module 07](07-transactions-and-guarantees.md)).

```mermaid
flowchart TD
    D[("Database: shop")] --> O["Collection: orders"]
    D --> P["Collection: products"]
    O --> O1["Document: _id 1, items, customer"]
    O --> O2["Document: _id 2, items, customer"]
    P --> P1["Document: _id shoe-42, sizes"]
    P --> P2["Document: _id lamp-7, power"]
```

---

## 3. Start a server

The track has a Compose file with three MongoDB servers in one container. Together they form a **replica set**: three copies of the same data. One of them, the primary, accepts writes. Transactions and change streams need a replica set, so the track uses one from the start. [Module 08](08-replication.md) explains how it works.

```bash
docker compose up -d --wait
docker compose exec mongo mongosh shop
```

`mongosh` is the shell. It runs JavaScript, and `db` is the current database:

```javascript
db.products.insertOne({ _id: 'shoe-42', name: 'Running shoe', sizes: [41, 42, 43] });
db.products.find({ sizes: 42 });      // finds the document, because one element matches
db.products.countDocuments();
show collections
```

The same in a program. A connection string names the servers and the replica set:

```typescript
import { MongoClient } from 'mongodb';

const client = new MongoClient(
  'mongodb://127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/?replicaSet=rs0',
);
const products = client.db('shop').collection('products');
console.log(await products.findOne({ sizes: 42 }));
await client.close();
```

Create one client for the whole program and keep it open. It holds a pool of connections and finds the primary by itself. A new client for each request opens new connections each time.

The [live tests](../examples/integration/01-first-server.test.ts) run every claim of this module against the server.

---

## 4. What a document looks like as bytes

Drivers and servers exchange documents in **BSON**, a binary format. The [specification](https://bsonspec.org/spec.html) is short. A document is its length, then its fields, then a zero byte. Each field is a type number, the name with a zero byte at the end, and the value.

`{ name: 'Ada', age: 36 }` has 28 bytes:

```text
1c000000                       length of the document: 28
02 6e616d6500                  type 2 (string), name "name"
   04000000 41646100           length 4, "Ada", zero byte
10 61676500                    type 16 (32-bit integer), name "age"
   24000000                    36
00                             end of the document
```

Four facts follow from this format:

1. **Types survive.** JSON knows one kind of number. BSON knows four, plus dates and raw bytes.
2. **Field names are stored in each document.** A longer name costs its bytes again in every document. Compression on disk removes most of this cost, but not in memory.
3. **Fields have an order.** `{ a: 1, b: 2 }` and `{ b: 2, a: 1 }` are different documents. A query for a whole embedded document compares the order too.
4. **Lengths come first.** A reader can skip a value without reading it.

<!-- algorithm: ENCODE-DOCUMENT lib=../examples/lib/01-bson-format.ts#encodeDocument -->

```text
ENCODE-DOCUMENT(fields)
1  body = empty
2  for each (name, value) in fields, in their order
3      // invariant: body holds the complete elements of all earlier fields
4      (type, bytes) = ENCODE-VALUE(value)     // calls ENCODE-DOCUMENT for documents and arrays
5      append type, name, 0x00 and bytes to body
6  return LENGTH(body) + 5 as 4 bytes, then body, then 0x00
```

**Optimizations:** A driver writes into one buffer, leaves four bytes free and fills in the length at the end. This saves the copies of nested documents, which our version makes once per level. The price is code that has to manage the buffer and its growth.

Implementation: [TypeScript](../examples/lib/01-bson-format.ts), [Python](../examples/python/lib/bson_format.py) and [Scala](../examples/scala/lib/BsonFormat.scala). The [tests](../examples/01-bson-format.test.ts) compare our bytes with the bytes of the official driver.

---

## 5. Choose the right type

| Data | Type | Why |
| --- | --- | --- |
| Money | `Decimal128`, or whole cents as an integer | A double cannot store 0.1 exactly |
| Counters, sizes | 32-bit or 64-bit integer | Exact |
| Measured values | Double | Small and fast |
| Points in time | Date | Milliseconds since 1970 in UTC, sorts correctly |
| Identifiers | ObjectId, UUID or your own string | See below |
| Files, encrypted values | Binary | No text encoding |

**Numbers in JavaScript.** A JavaScript number has no integer type. The driver writes a whole number as a 32-bit integer if it fits, and as a double if it does not. A double is exact only up to 2⁵³. An ID with 18 digits from another system loses its last digits before the driver sees it. Use `Long.fromString('…')` or a `bigint`, or store such IDs as strings. Python has whole numbers without a limit, and its driver writes a 64-bit integer when 32 bits are not enough.

**Money.** The live test adds 0.1 and 0.2 with `$inc`. The double field contains 0.30000000000000004, and the `Decimal128` field contains 0.3.

**Dates.** A Date has no time zone. If the local time matters, for example for a booking, store the name of the zone in a second field.

**ObjectId.** Twelve bytes: four bytes of time in seconds, five random bytes for each process, and a counter of three bytes. It grows roughly with time, but clients create it with their own clocks. Do not use it as an exact order of events. It also tells anyone who sees it when the document was created.

---

## 6. How MongoDB compares values

A field can contain a number in one document and a text in another. MongoDB still has to sort them, so types have a fixed order:

```text
null < numbers < strings < documents < arrays < binary < ObjectId < booleans < dates
```

There are a few more internal types; the [manual](https://www.mongodb.com/docs/manual/reference/bson-type-comparison-order/) has the full list. Rules inside a type:

- All four number types compare by value. `2`, `2.0` and `Decimal128('2.00')` are equal.
- Strings compare byte by byte. `'Z'` comes before `'a'`, and `'ž'` comes after both. A **collation** gives the order of a language.
- A missing field counts as `null` when sorting. The query `{ v: null }` finds both. `{ v: { $exists: false } }` finds only the missing field.

**A query is stricter than a sort.** `{ price: { $lt: 10 } }` looks only at numbers. A document with `price: '5'` is not found, and no error tells you so.

**Arrays.** A comparison in a query asks whether one element matches. An ascending sort uses the smallest element of the array, and a descending sort the largest. An empty array comes before `null`.

<!-- algorithm: COMPARE-VALUES lib=../examples/lib/01-value-order.ts#compareValues -->

```text
COMPARE-VALUES(a, b)
1  if RANK(TYPE(a)) != RANK(TYPE(b))
2      return the order of the two ranks
3  if a and b are arrays or documents
4      for i = 1 to MIN(SIZE(a), SIZE(b))
5          // invariant: the first i - 1 elements of a and b are equal
6          if element i of a and b differ           // for a field: type, then name, then value
7              return their order
8      return the order of SIZE(a) and SIZE(b)
9  return the order of the two values
```

**Optimizations:** The server does not run this comparison for each step of an index search. It turns every key into a string of bytes whose byte order equals this order, and compares bytes. That is faster, but the original value can no longer be read from the bytes without its type information.

Implementation: [TypeScript](../examples/lib/01-value-order.ts), [Python](../examples/python/lib/value_order.py) and [Scala](../examples/scala/lib/ValueOrder.scala).

---

## 7. What happens inside the server

```mermaid
flowchart TD
    C["Client with a driver"] -->|"BSON over TCP"| Q["Query layer: checks, plans, runs"]
    Q --> W["WiredTiger cache: pages without compression"]
    W -->|"journal, at least every 100 ms"| J[("Journal on disk")]
    W -->|"checkpoint, every 60 s"| F[("Data files, compressed")]
    F -->|"read a missing page"| W
```

**WiredTiger** is the storage engine, the part that keeps the data. It stores each collection and each index in its own tree of pages.

- **Cache.** By default it uses the larger of 50 % of (RAM − 1 GB) and 256 MB. Pages in the cache are not compressed. If your most-used data and indexes fit into the cache, most reads need no disk.
- **Journal.** Every change goes to this log first. A crash loses nothing that has reached the journal. [Module 07](07-transactions-and-guarantees.md) shows how a client waits for it.
- **Checkpoint.** Every 60 seconds the server writes a complete, consistent state to the data files. After a crash it starts from the last checkpoint and repeats the journal.
- **Compression.** Data files use snappy by default. In the live test, 20,000 similar documents need less than half of their size on disk.
- **Writers work on documents.** Two clients can change two documents of one collection at the same time. If both change the same document, one of them has to try again. The server does this by itself.

**In a container, set the cache size.** The Compose file starts three servers on one machine, so each gets `--wiredTigerCacheSizeGB 0.25`. Without the limit each server takes the share that is meant for one.

---

## 8. When to use MongoDB

**Good reasons:** you read and write objects as a whole; the records of one kind differ in their fields; the data will need more than one machine; you want search or change events next to the data.

**Reasons to choose something else:** most questions combine many kinds of records in new ways each time; the database must check relations between records, because MongoDB has no foreign keys; one program on one machine needs a small file.

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| The shell `mongo` | `mongosh`. The old shell was removed in 6.0 |
| MMAPv1 storage engine with locks for a whole collection | WiredTiger, the default since 3.2. MMAPv1 was removed in 4.2 |
| Dollar signs and dots in field names were rejected | The server stores them since 5.0, but such fields cannot have an index. Avoid them |
| A fixed maximum of 128 parallel operations in the storage engine | The server adjusts the number by itself since 7.0. A low number is not a sign of overload |
| A replica set only for production | Also for development, because transactions, change streams and search need it |

**Pitfall when you mix both.** Old articles measure overload by the number of free "tickets". Since 7.0 this number is low even without load. Look at the number of waiting operations in `db.serverStatus().queues.execution`.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The order number that changed**

- **Naive assumption / failure mode:** A service receives JSON with the order number 9007199254740993, reads it with `JSON.parse` and stores it.
- **Mechanism and observable signal:** JavaScript turns the number into a double before the driver sees it; the database contains 9007199254740992, and the search for the original number finds nothing or another order.
- **Production practice and trade-off:** Treat numbers that only identify something as strings from end to end; strings need more bytes than a 64-bit integer, but no step in between can change them.

**Case 2: The price filter that missed products**

- **Naive assumption / failure mode:** An import from a file stores some prices as text, and the page shows products with `{ price: { $lt: 100 } }`.
- **Mechanism and observable signal:** A comparison in a query looks only at values of the same kind: numbers of every type, or texts, or dates. So these products never appear; the count of the filter and of its opposite together is lower than the count of the collection.
- **Production practice and trade-off:** Convert types at the import and add a rule to the collection that accepts only numbers; the rule rejects bad files at once, so somebody has to handle the rejected lines.

## Expert and Niche Boundary Cases

- **Order of fields — Trigger:** a query compares a whole embedded document, and another program writes its fields in another order. **Observable signal:** the query finds some of the documents, and the missing ones look identical in the shell. **Blast radius:** every filter and unique index on the whole subdocument. **Decision/containment rule:** query the single fields with dot notation. Proof: [`../examples/01-bson-format.test.ts`](../examples/01-bson-format.test.ts) › `"the order of the fields is part of the document"`.
- **Integer or double — Trigger:** a JavaScript program stores a counter that grows beyond 2,147,483,647. **Observable signal:** the type of the field changes from `int` to `double`, and a rule that asks for `int` rejects the write. **Blast radius:** all documents with large values. **Decision/containment rule:** write such fields as `Long` from the start. Proof: [`../examples/01-bson-format.test.ts`](../examples/01-bson-format.test.ts) › `"a whole number above 32 bits becomes a double and loses its last digits"`.
- **An array under a filter — Trigger:** a field that normally holds one number holds a list in a few documents. **Observable signal:** `{ v: { $lt: 10 } }` returns a document whose first element is 50. **Blast radius:** reports that read only the first element. **Decision/containment rule:** decide for each field whether it is a list, and check it with a rule. Proof: [`../examples/01-value-order.test.ts`](../examples/01-value-order.test.ts) › `"a comparison with an array asks whether one element matches"`.
- **The clock in the ObjectId — Trigger:** a program uses the `_id` as the order of events, and one server has a wrong clock. **Observable signal:** new documents appear in the middle of the list. **Blast radius:** paging and "last seen" marks that use `_id`. **Decision/containment rule:** use an own time field that the server sets with `$currentDate`, and `_id` only to break ties. Proof: [`../examples/01-bson-format.test.ts`](../examples/01-bson-format.test.ts) › `"an ObjectId contains its creation time in whole seconds"`.

## Continuity

- **Next module:** [Module 02: Reading and Writing](02-reading-and-writing.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 1 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 01](../../../architecture/data-systems/modules/01-data-models-and-query-languages.md#3-data-model-paradigms-relational-document-graph-and-columnar) compares the data models of databases. This track explains everything you need for MongoDB.

---

## Interview Drill

<details><summary>1. What is the difference between JSON and BSON?</summary>

JSON is text with one number type and no dates. BSON is binary, stores lengths before the values, and has types for integers, exact decimals, dates and raw bytes. MongoDB stores and sends BSON; the shell shows it in a form that looks like JSON. See [§ 4](#4-what-a-document-looks-like-as-bytes).
</details>

<details><summary>2. How do you store money?</summary>

As `Decimal128`, or as whole cents in an integer. A double cannot represent most decimal fractions, so sums drift. See [§ 5](#5-choose-the-right-type).
</details>

<details><summary>3. MongoDB has no fixed structure. Is that an advantage?</summary>

It helps when records of one kind differ, and when a program changes step by step. It moves the responsibility to the program: a typing error creates a new field. Rules on the collection bring the checks back where you need them. See [§ 2](#2-the-model).
</details>

<details><summary>4. What does an ObjectId consist of, and what can you not conclude from it?</summary>

Four bytes of time in seconds, five random bytes for each process and a counter of three bytes. You cannot conclude the exact order of two documents, because clients create it with their own clocks. See [§ 5](#5-choose-the-right-type).
</details>

<details><summary>5. A filter `{ price: { $lt: 100 } }` misses products. Name a reason that is not a bug in MongoDB.</summary>

Some prices are stored as text. A comparison in a query stays inside one kind of value: a number finds numbers of every type, but no text. Search with `{ price: { $type: 'string' } }`. See [§ 6](#6-how-mongodb-compares-values).
</details>

<details><summary>6. What does the server write to disk, and when?</summary>

Changes go to the journal, at the latest after 100 milliseconds or earlier if a client waits for it. A checkpoint writes the data files every 60 seconds. After a crash the server starts from the checkpoint and repeats the journal. See [§ 7](#7-what-happens-inside-the-server).
</details>

<details><summary>7. How large is the WiredTiger cache, and when do you change it?</summary>

The larger of half of (RAM − 1 GB) and 256 MB. Change it when several servers share a machine or a container has less memory than the host. See [§ 7](#7-what-happens-inside-the-server).
</details>

<details><summary>8. When would you advise against MongoDB?</summary>

When most questions join many kinds of records in changing ways, when the database itself must check relations, or when one small program needs only a local file. See [§ 8](#8-when-to-use-mongodb).
</details>

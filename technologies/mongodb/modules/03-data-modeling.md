# Module 03 — Data Modeling

A MongoDB schema starts with the questions that the program asks, not with the things that exist. This module shows how to decide what belongs in one document, how to handle lists that grow, and how the database can check your rules.

**After this module you can:**

- choose between embedding and references with four questions;
- copy data on purpose and keep the copies correct;
- split a growing list into documents of a limited size;
- write rules that the server checks, and introduce them into a collection with old data;
- change the structure of documents while the program runs.

**You need:** [Module 02](02-reading-and-writing.md). Update operators and filters are used without explanation.

---

## 1. Start with the questions

Write down what the program does most often, before you draw any document. For a shop:

| Question | How often | Needs |
| --- | --- | --- |
| Show a product page | 1,000 per second | Product, price, five newest reviews, average rating |
| Place an order | 10 per second | Prices, stock, address |
| Show my orders | 50 per second | The last ten orders with product names |
| Change the name of a product | 5 per day | The product |

The first line decides the design. The page should need one read, or two. The last line is so rare that it may cost more.

**The rule:** data that is read together is stored together.

---

## 2. Embed or refer

**Embed:** put the other object into the document. **Refer:** store its `_id` and read it separately.

```javascript
// Embedded: one read
{ _id: 1, customer: 'ada', items: [{ sku: 'shoe-42', name: 'Running shoe', price: Decimal128('59.90'), count: 1 }] }

// Reference: the maker has its own document
{ _id: 'shoe-42', name: 'Running shoe', maker: 'botas' }
{ _id: 'botas', name: 'Botas', country: 'CZ' }
```

Four questions decide:

```mermaid
flowchart TD
    A{"Read together almost always?"} -->|"no"| R["Refer"]
    A -->|"yes"| B{"Can the list grow without a limit?"}
    B -->|"yes"| K["Split the list: section 4"]
    B -->|"no"| C{"Does it change often and appear in many documents?"}
    C -->|"yes"| R
    C -->|"no"| D{"Does it need a life without its parent?"}
    D -->|"yes"| R
    D -->|"no"| E["Embed"]
```

|                          | Embed                    | Refer                   |
| ------------------------ | ------------------------ | ----------------------- |
| Reading                  | One read                 | Two reads, or `$lookup` |
| Writing together         | Atomic                   | Needs a transaction     |
| Same data in many places | Copies                   | One place               |
| Limit                    | 16 MiB for each document | None                    |

**A reference is only a value.** MongoDB has no foreign keys. A shoe with `maker: 'gone'` is accepted, and nobody removes the reference when the maker is deleted. The program must handle a reference to nothing.

**`$lookup`** joins two collections on the server ([Module 06](06-aggregation.md)). Use it for reports and rare questions. If each page view needs one, the data probably belongs together.

**Many to many.** A student has a few courses, and a course has many students. Store the list on the side where it stays short: the IDs of the courses in the student. An index on that array finds all students of a course.

---

## 3. Copy data on purpose

An order contains the name and price of the product at the time of the sale. This copy is correct forever, because an invoice must not change.

Other copies must follow the original. A review shows the name of its author. The name is copied so that the product page needs one read. If the author changes the name:

```javascript
db.reviews.updateMany({ 'author._id': 7 }, { $set: { 'author.name': 'Ada L.' } });
```

Decide for each copy:

1. **Who changes it?** One place in the code, or a program that follows the change stream of the original ([Module 10](10-change-streams-and-time-series.md)).
2. **How old may it be?** For a name some seconds are fine. For a price at the checkout they are not: read the original there.
3. **How do you repair it?** Have a job that compares copies with originals. Every system with copies needs it one day.

**Computed values** are copies too. The product stores `rating: { sum: 480, count: 100 }`. A new review adds to both with `$inc`. The page does not have to read 100 reviews.

---

## 4. Lists that grow

A product with 200,000 reviews in one array does not work. The document reaches 16 MiB, and long before that every new review rewrites a large document. Every read of the product loads all reviews.

**Bucket pattern:** several documents hold a limited number of items each.

```javascript
{ product: 'shoe-42', count: 50, items: [ /* 50 reviews */ ] }
{ product: 'shoe-42', count: 12, items: [ /* 12 reviews */ ] }
```

One update finds a bucket with free space or creates a new one:

```javascript
db.reviews.updateOne(
  { product: 'shoe-42', count: { $lt: 50 } },
  { $push: { items: review }, $inc: { count: 1 } },
  { upsert: true },
);
```

<!-- algorithm: APPEND-TO-BUCKET lib=../examples/lib/03-buckets.ts#BucketStore -->

```text
APPEND-TO-BUCKET(key, item)
1  bucket = any bucket with this key and count < LIMIT
2  if there is none
3      bucket = a new bucket with this key, count 0 and no items
4  append item to bucket.items
5  bucket.count = bucket.count + 1
6  // invariant: bucket.count = LENGTH(bucket.items) and bucket.count <= LIMIT
```

**Optimizations:** The counter makes the filter cheap, because an index on `{ product: 1, count: 1 }` finds the free bucket without reading arrays. The price is a second field that must change in the same update.

Implementation: [TypeScript](../examples/lib/03-buckets.ts), [Python](../examples/python/lib/buckets.py) and [Scala](../examples/scala/lib/Buckets.scala). The [model check](../examples/tla/03-buckets.tla.ts) covers the limit and the counter. In the [live test](../examples/integration/03-data-modeling.test.ts) 100 parallel writers lose nothing. They can open two buckets at the same moment, so a bucket may stay half full. That costs a little space, nothing else.

**Often simpler:** one document for each review with an index on `{ product: 1, createdAt: -1 }`, and the five newest reviews copied into the product with `$push`, `$each` and `$slice: -5`. Use buckets when the items are tiny and there are very many of them.

**Special collections:**

| Need | Tool |
| --- | --- |
| Measurements over time | Time series collection ([Module 10](10-change-streams-and-time-series.md)). It builds buckets by itself |
| Delete documents after some time | TTL index on a date field. A background task runs every 60 seconds, so documents live a little longer |
| Keep only the last entries | Capped collection with a fixed size. Writers wait for each other, so a TTL index is usually better |
| Always read by `_id` ranges | Clustered collection: the documents themselves are sorted by `_id`, and there is no separate index for it |

---

## 5. Different shapes in one collection

Shoes and lamps share a collection, because the shop searches both together. Common fields have the same names. The field `kind` says which other fields to expect.

For attributes that differ from product to product, use a list of pairs:

```javascript
{ kind: 'lamp', attributes: [ { k: 'power', v: 9 }, { k: 'socket', v: 'E27' } ] }
```

One index on `{ 'attributes.k': 1, 'attributes.v': 1 }` serves all of them. Fields such as `attributes.power` and `attributes.socket` would need one index each. A query must use `$elemMatch`, so that name and value come from the same pair.

---

## 6. Rules that the server checks

A **validator** belongs to the collection. The server checks each insert and update, whoever sends it:

```javascript
db.createCollection('products', {
  validator: {
    $jsonSchema: {
      bsonType: 'object',
      required: ['name', 'price'],
      properties: {
        name: { bsonType: 'string' },
        price: { bsonType: 'number', minimum: 0 },
        state: { enum: ['draft', 'active'] },
      },
    },
  },
});
```

An invalid document fails with code 121. `errInfo.details` in the error names the broken rules.

**What the rules do not catch.** `prise: 5` is accepted, because unknown fields are allowed. `additionalProperties: false` forbids them, but then you must list every field, also `_id`. A rule sees one document only; it cannot check that a reference exists.

<!-- algorithm: CHECK lib=../examples/lib/03-schema-check.ts#check -->

```text
CHECK(value, schema, path)
1   if schema.bsonType is set and TYPE(value) does not match
2       return one error                          // the other rules make no sense now
3   errors = broken rules of enum, minimum and maxItems
4   for each name in schema.required that is missing
5       add "missing" to errors
6   for each field or item in value
7       // invariant: errors contains every broken rule of the earlier fields
8       if schema has a rule for it
9           errors = errors + CHECK(field, rule, path + name)
10      else if unknown fields are forbidden
11          add "unknown field" to errors
12  return errors
```

**Optimizations:** The server first answers only the question "valid or not" and stops at the first broken rule. It builds the detailed list only for the error. Our version always builds the list, which costs time for valid documents too.

Implementation: [TypeScript](../examples/lib/03-schema-check.ts), [Python](../examples/python/lib/schema_check.py) and [Scala](../examples/scala/lib/SchemaCheck.scala). A live test sends the same documents to our checker and to the server and compares the answers.

**Rules for a collection with old data:**

| `validationLevel` | New documents | Old valid documents | Old invalid documents |
| --- | --- | --- | --- |
| `moderate` | Checked | Checked | An update is not checked |
| `strict` (default) | Checked | Checked | An update must make them valid |
| `constraint` (since 9.0) | Checked | Checked | There are none: the server scans the collection first |

A safe order: find the invalid documents with `find({ $nor: [{ $jsonSchema: rules }] })`, start with `validationAction: 'warn'`, repair the documents, then switch to `validationAction: 'error'` with the level `strict`. If the program relies on the rules, go on to `constraint`:

```javascript
db.runCommand({ collMod: 'products', prepareConstraintValidationLevel: true });
db.runCommand({ collMod: 'products', validationLevel: 'constraint' });
```

After the first command, `bypassDocumentValidation` no longer works and the validator cannot change. The second command reads the whole collection.

---

## 7. Change the structure while the program runs

You want to split `name` into `first` and `last`. Old and new versions of the program run side by side during the release.

1. **Expand.** The new program reads both forms and writes the new one. Each document carries `schemaVersion`.
2. **Migrate.** A job updates the old documents in small batches. It can stop and go on at any time.
3. **Contract.** When no document has the old version, remove the old code and tighten the validator.

```typescript
function readCustomer(raw: StoredCustomer): Customer {
  if (raw.schemaVersion === 2) return raw;
  const [first = '', ...rest] = raw.name.split(' ');
  return { _id: raw._id, schemaVersion: 2, first, last: rest.join(' ') };
}
```

The old program must survive the new form too. If it cannot, write both forms during step 1.

**Views** help readers that you do not control. A view is a stored pipeline that looks like a collection. It can hide a salary field or show the old names. It cannot be written, and it runs its pipeline at every read.

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| Rules only in the program or in a library such as Mongoose | `$jsonSchema` in the server since 3.6, with details in the error since 5.0 |
| `strict` checks new writes, but nobody knows whether old documents are valid | `constraint` since 9.0 guarantees it |
| Buckets for measurements by hand | Time series collections since 5.0 |
| One separate index for `_id` in every collection | Clustered collections since 5.3, chosen when the collection is created |

**Pitfall when you mix both.** Rules in a library and rules in the server can differ. The library accepts a document, and the server refuses it at the last moment. Generate both from one source, or test both with the same documents as the live test does.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The popular product**

- **Naive assumption / failure mode:** Reviews are an array in the product, because "a product has only a few reviews".
- **Mechanism and observable signal:** One product becomes famous; its document grows to 9 MiB, each page view loads all of it, and the time for `updateOne` rises with every review until updates fail with a size error.
- **Production practice and trade-off:** Keep only the five newest reviews and the totals in the product, and store all reviews in their own collection; a new review then needs two writes, and a repair job for the copy.

**Case 2: The rule that stopped the shop**

- **Naive assumption / failure mode:** A team adds a strict validator to a collection with four years of data and tests it only with new documents.
- **Mechanism and observable signal:** Old customers without an e-mail address cannot log in, because the update of `lastLogin` fails with code 121; new customers have no problem.
- **Production practice and trade-off:** Count the invalid documents with the negated rule first, start with the level `moderate` or the action `warn`, and repair in batches; until the repair is done the program must still accept both forms.

## Expert and Niche Boundary Cases

- **Required but null — Trigger:** `required: ['name']` without a rule for the type. **Observable signal:** documents with `name: null` pass, and the page shows "null". **Blast radius:** all programs that trust the rule. **Decision/containment rule:** always combine `required` with `bsonType`. Proof: [`../examples/03-schema-check.test.ts`](../examples/03-schema-check.test.ts) › `"a required field may be null if the type is not checked"`.
- **Closed schema without `_id` — Trigger:** `additionalProperties: false`, and `_id` is not in the list. **Observable signal:** every insert fails with code 121, also for documents that look correct. **Blast radius:** the whole collection, from the moment of the change. **Decision/containment rule:** list `_id`, and test the validator with an insert before you set it in production. Proof: [`../examples/03-schema-check.test.ts`](../examples/03-schema-check.test.ts) › `"forbidding unknown fields also forbids _id unless it is listed"`.
- **The newest items at a border — Trigger:** the program reads only the last bucket for "the newest ten". **Observable signal:** right after a new bucket opens, the page shows one item instead of ten. **Blast radius:** every list, for a short time after each full bucket. **Decision/containment rule:** read buckets backwards until there are enough items. Proof: [`../examples/03-buckets.test.ts`](../examples/03-buckets.test.ts) › `"the newest items can come from two buckets"`.
- **TTL on a text field — Trigger:** the end time is stored as an ISO string instead of a Date. **Observable signal:** the index exists, but no document disappears, and the collection grows. **Blast radius:** disk space, and personal data that should have been deleted. **Decision/containment rule:** let the validator require `bsonType: 'date'`. Proof: non-executable — the background task runs in the server; a live test of this module shows a document that stays.

## Continuity

- **Previous module:** [Module 02: Reading and Writing](02-reading-and-writing.md)
- **Next module:** [Module 04: Indexes](04-indexes.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 3 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 10](../../../architecture/data-systems/modules/10-encoding-serialization-and-schema-evolution.md) explains how data formats change over time in general.

---

## Interview Drill

<details><summary>1. How do you decide between embedding and a reference?</summary>

By the questions of the program. Embed what is read together, has a limited size, seldom changes in many places and does not live without its parent. Otherwise refer. See [§ 2](#2-embed-or-refer).
</details>

<details><summary>2. An order contains the name of the product. Is that a mistake?</summary>

No. The order must show the name and price at the time of the sale. A copy that must follow the original is different: it needs somebody who updates it and a way to repair it. See [§ 3](#3-copy-data-on-purpose).
</details>

<details><summary>3. What goes wrong with an array that grows without a limit?</summary>

The document grows towards 16 MiB. Long before that, each change rewrites a large document, each read loads all items, and an index on the array gets one entry for each item. See [§ 4](#4-lists-that-grow).
</details>

<details><summary>4. How does the bucket pattern work with parallel writers?</summary>

One update has the filter `count < limit` and `upsert: true`. The server checks the filter at the moment of the change, so no bucket goes above the limit. Two writers can each create a new bucket, which is harmless. See [§ 4](#4-lists-that-grow).
</details>

<details><summary>5. How do you add rules to a collection with old data?</summary>

Find the invalid documents with the negated rule, log violations with the action `warn`, repair, then switch to the action `error` with the level `strict`. Since 9.0 the level `constraint` guarantees that no invalid document is left. See [§ 6](#6-rules-that-the-server-checks).
</details>

<details><summary>6. How do you rename a field without stopping the program?</summary>

Expand, migrate, contract. First comes a program that reads both forms, and writes both while old copies of the program still run. Then a job changes the documents in batches. At the end the program writes only the new form, and the old one is removed. See [§ 7](#7-change-the-structure-while-the-program-runs).
</details>

<details><summary>7. Products have hundreds of different attributes. How do you make all of them searchable?</summary>

Store them as pairs of name and value in an array, with one index on both fields, and query with `$elemMatch`. For full-text search and counts for each filter, use the search engine of [Module 11](11-search-and-vector-search.md). See [§ 5](#5-different-shapes-in-one-collection).
</details>

<details><summary>8. When do you use a TTL index and when a capped collection?</summary>

A TTL index deletes by age and works with normal collections. A capped collection limits the size and keeps the order of insertion, but its writers wait for each other. In most cases take the TTL index. See [§ 4](#4-lists-that-grow).
</details>

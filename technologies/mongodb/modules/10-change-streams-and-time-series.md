# Module 10 — Change Streams and Time Series

This module is about data that never ends. A change stream tells a program what happens in the database. A time series collection stores measurements that arrive all the time.

**After this module you can:**

- react to changes without asking the database again and again;
- keep a search index, a cache or a report up to date, also after a crash;
- decide what an event must contain;
- store millions of measurements in little space;
- find the mistakes that make a time series collection slow.

**You need:** [Module 07](07-transactions-and-guarantees.md) and [Module 08](08-replication.md#2-the-log).

---

## 1. Follow the changes

```javascript
const stream = db.collection('products').watch([
  { $match: { operationType: { $in: ['insert', 'update', 'delete'] } } },
]);
for await (const event of stream) {
  console.log(event.operationType, event.documentKey._id);
}
```

The server reads its own log, the oplog, and sends the changes that fit. You can watch a collection, a database, or everything. This needs a replica set or a sharded cluster.

**What you can rely on:**

- Changes of a document arrive in the order in which they happened.
- You get only changes that more than half of the servers have. A rollback cannot take them back.
- The changes of a transaction arrive after the commit.
- After a short loss of the connection the driver continues by itself.

**What you cannot rely on:** that an event arrives only once. After a restart your program can get events again. Section 3 shows what to do.

---

## 2. What is in an event

```javascript
{
  _id: { _data: '8265…' },                 // the resume token
  operationType: 'update',
  ns: { db: 'shop', coll: 'products' },
  documentKey: { _id: 'p1' },
  updateDescription: { updatedFields: { price: 2 }, removedFields: [] },
}
```

An update contains only the changed fields. If you need the whole document, you have three ways:

| Option | You get | Price |
| --- | --- | --- |
| `fullDocument: 'updateLookup'` | The document of **now**, not of the event | One more read for each event |
| `fullDocument: 'required'` with stored images | The document directly after the change | Disk and time for each write |
| `fullDocumentBeforeChange: 'required'` | The document before the change | The same |

Images must be turned on for the collection (`changeStreamPreAndPostImages: { enabled: true }`, since 6.0).

**The lookup can surprise you.** In the [live test](../examples/integration/10-change-streams.test.ts) the price changes to 2 and then to 3. The first event says "price is 2", and its full document says 3. If the document is already deleted, the full document is `null`. For a copy that must only show the last state, this is fine. For a history it is wrong.

---

## 3. A copy that stays current

A search index, a cache or a second collection is a **projection**: it is calculated from the original. The program that updates it can crash at any moment. Two rules are enough:

1. **Write the change first, then store the token.** After a crash the last changes come again.
2. **Make every change repeatable.** Set the new value or replace the document. Do not add.

<!-- algorithm: FOLLOW lib=../examples/lib/10-projection.ts#Projection -->

```text
FOLLOW(source, copy)
1   token = read the stored token of copy
2   if there is no token
3       token = the current end of the log      // before reading, but only in memory
4       replace copy with all documents from source
5       store token                             // a crash before this line starts again
6   for each change after token
7       // invariant: every change before the stored token is in copy
8       set the new value in copy, or delete the document
9       from time to time: store the position of the last applied change as token
```

**Optimizations:** Storing the token after each change costs as many writes as the changes themselves. Store it after each group, for example after 500 changes or one second. The price is that more changes come again after a crash.

**The first copy.** Take the position **before** you read the documents. Changes during the reading then come again, and nothing is missing. In the other order, all changes between reading and position are lost. **Store** the position only when all documents are written. If you store it earlier and the program crashes during the copy, it finds a token, continues with the changes, and the rest of the documents is missing forever.

Implementation: [TypeScript](../examples/lib/10-projection.ts), [Python](../examples/python/lib/projection.py) and [Scala](../examples/scala/lib/Projection.scala). A [model](../examples/tla/10-projection.tla.ts) tries crashes at every point: when all changes are applied, the copy equals the collection.

If source and copy are in the same MongoDB, you can write the change and the token in one transaction. Then nothing comes twice.

---

## 4. Continue after a break

```javascript
const stream = products.watch([], { resumeAfter: token });
```

This works as long as the token is in the oplog. If your program was off for longer than the oplog window, you get `ChangeStreamHistoryLost`. Then you must build the copy again. So watch the difference between the last event and now, and compare it with the window ([Module 08](08-replication.md#2-the-log)).

`resumeAfter` does not work after the event `invalidate`, which comes when the collection is dropped or renamed. Use `startAfter` there.

**When the primary dies.** The driver continues the stream on the new primary by itself. With Node.js driver 8.0.0 this can take much longer than the election: the driver first tries to close the old cursor on the dead server, and waits for this server up to `serverSelectionTimeoutMS`, 30 seconds by default. The [demo project](../examples/demo/README.md#traps-that-the-tests-found) measured it. Set a shorter time for programs that only follow changes.

**Several readers.** A change stream has no groups that share the work. Ten copies of your program get every event ten times. Either only one works at a time, or each takes a part, for example with a filter on a hash of `_id`. If many systems need the changes, send them to a message broker once.

**Large events.** An event must fit into 16 MiB. A large document with images before and after can be too large. The stage `$changeStreamSplitLargeEvent` divides it (since 7.0).

**Many streams.** Each open stream holds a connection of the pool and reads the log. A thousand browser windows must not open a thousand streams. Open one, and distribute the events in your program.

---

## 5. Time series

Measurements have a time, a source, and values. They are written once and nearly never changed.

```javascript
db.createCollection('readings', {
  timeseries: { timeField: 'at', metaField: 'sensor', granularity: 'minutes' },
  expireAfterSeconds: 90 * 24 * 3600,
});
db.readings.insertOne({ at: new Date(), sensor: { id: 'a7', room: 12 }, temperature: 21.4 });
```

You work with single documents. The server stores up to 1,000 of them in one **bucket**, column by column and compressed.

<!-- algorithm: PACK lib=../examples/lib/10-time-buckets.ts#pack -->

```text
PACK(measurements, span)
1   for each m in measurements
2       // invariant: each source has at most one open bucket in this model
3       b = open bucket with b.meta = m.meta
4       if b does not exist, or m.time is not in [b.from, b.from + span),
5               or b has 1000 measurements, or a field of m has another type than in b
6           close b
7           b = new bucket that starts at m.time, rounded down
8       add m to b
```

**Optimizations:** Neighbouring values of one source are similar, so a column needs few bytes. One index entry leads to a whole bucket and not to one measurement. A query for an hour skips all buckets with other times. The real server can also open an old bucket again and keep several open.

Implementation: [TypeScript](../examples/lib/10-time-buckets.ts), [Python](../examples/python/lib/time_buckets.py) and [Scala](../examples/scala/lib/TimeBuckets.scala). For three sets of measurements the [live test](../examples/integration/10-time-series.test.ts) gets the same number of buckets from the server.

**Choose `metaField` well.** It says who measures, not what was measured. If it contains something that always changes, such as a request ID, each measurement gets its own bucket, and you pay for the format without a benefit.

**Choose `granularity`** by the time between two measurements **of one source**:

| `granularity`       | A bucket covers at most |
| ------------------- | ----------------------- |
| `seconds` (default) | 1 hour                  |
| `minutes`           | 24 hours                |
| `hours`             | 30 days                 |

You can change it later, but only to a longer time.

**Leave out missing values.** `null` has another type than a number. A field that changes between both closes the bucket each time.

---

## 6. Questions about time

```javascript
db.readings.aggregate([
  { $match: { 'sensor.id': 'a7', at: { $gte: yesterday } } },
  {
    $group: {
      _id: { $dateTrunc: { date: '$at', unit: 'hour' } },
      average: { $avg: '$temperature' },
      highest: { $max: '$temperature' },
    },
  },
  { $sort: { _id: 1 } },
]);
```

Moving averages, gaps and filled values are in [Module 06](06-aggregation.md#5-windows-and-series).

**Always filter by source and time.** The automatic index (since 6.3) has the whole `sensor` and the time. It helps when you compare the whole value, or when `metaField` is a single value. The query above asks for a part of it. For this, create `db.readings.createIndex({ 'sensor.id': 1, at: 1 })`. Without it, the server reads the buckets of all sources in this time.

**Limits of these collections:** no change streams, no search index, no validation rules. You can change only the `metaField`, and only with `updateMany`; a value or a time stays as it is. A document can have at most 4 MB. Do not use `distinct`; use `$group`.

**Old data.** `expireAfterSeconds` deletes whole buckets, which is much cheaper than deleting single documents. Calculate hourly values before that, and store them in a normal collection with `$merge`.

---

## 7. Then vs now

| Then | Now |
| --- | --- |
| Programs read the oplog directly | Change streams since 3.6 |
| No old value in an event | Images before and after since 6.0 |
| An event above 16 MiB ended the stream | It can be divided since 7.0 |
| Buckets built by the program ([Module 03](03-data-modeling.md#4-lists-that-grow)) | Time series collections since 5.0 |
| No index by default | Automatic index on source and time since 6.3 |
| A second collection `system.buckets.…` behind a view | One collection since 9.0; it can also be renamed |

**Pitfall when you mix both.** Scripts for backup or monitoring that use the name `system.buckets.readings` stop working with 9.0. Search for this name before the update.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The search index that slowly became wrong**

- **Naive assumption / failure mode:** The program stores the token as soon as it gets an event, and then writes to the search index.
- **Mechanism and observable signal:** Each restart loses the events between both steps; after three months 200 products are not in the search, and no log shows an error.
- **Production practice and trade-off:** Store the token after the write, replace whole documents, and compare the numbers of both sides each night; some events are handled twice.

**Case 2: The compressed collection that was larger than before**

- **Naive assumption / failure mode:** `metaField` contains the device, its version, and the ID of the connection, because all of this describes the measurement.
- **Mechanism and observable signal:** `stats().timeseries` counts almost as many buckets as measurements; the collection needs twice the disk of the old one.
- **Production practice and trade-off:** Only the device and the room stay in `metaField`, the rest are normal fields; filters on these fields are a little slower.

## Expert and Niche Boundary Cases

- **Token before the write — Trigger:** the token is stored when an event is received. **Observable signal:** after a crash one change is missing forever. **Blast radius:** every copy that is built this way. **Decision/containment rule:** the token may count only changes that are already in the copy. Proof: [`../examples/10-projection.test.ts`](../examples/10-projection.test.ts) › `"the token never counts a change that is only received"`.
- **Changes during the first copy — Trigger:** the collection is in use while it is copied. **Observable signal:** documents from these minutes are missing or old. **Blast radius:** the new copy, until somebody notices. **Decision/containment rule:** take the position first and read afterwards. Proof: [`../examples/10-projection.test.ts`](../examples/10-projection.test.ts) › `"changes during the first load are not lost"`.
- **`null` in a series — Trigger:** a sensor without a value sends `null`. **Observable signal:** many buckets with few measurements. **Blast radius:** disk, cache and all queries of this collection. **Decision/containment rule:** leave the field out. Proof: [`../examples/10-time-buckets.test.ts`](../examples/10-time-buckets.test.ts) › `"a field that changes between a number and null closes the bucket each time"`.
- **Late measurements — Trigger:** a device was offline and sends old values between new ones. **Observable signal:** the number of buckets grows faster than the number of measurements. **Blast radius:** this source. **Decision/containment rule:** send old values sorted and in one group. Proof: [`../examples/10-time-buckets.test.ts`](../examples/10-time-buckets.test.ts) › `"an old measurement does not fit into the open bucket"`.

## Continuity

- **Previous module:** [Module 09: Sharding](09-sharding.md)
- **Next module:** [Module 11: Search and Vector Search](11-search-and-vector-search.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 10 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 11](../../../architecture/data-systems/modules/11-stream-processing-and-event-logs.md) explains event logs in general.

---

## Interview Drill

<details><summary>1. Where do the events of a change stream come from?</summary>

From the oplog of the replica set. The server sends only changes that a majority has. See [§ 1](#1-follow-the-changes).
</details>

<details><summary>2. Your program crashes after the write and before it stores the token. What happens?</summary>

The change comes again. This does no harm if the program sets a value and does not add. See [§ 3](#3-a-copy-that-stays-current).
</details>

<details><summary>3. Why can the full document of an event be newer than the event?</summary>

With `updateLookup` the server reads the document when it sends the event. In the meantime it may have changed again. Stored images show the exact state. See [§ 2](#2-what-is-in-an-event).
</details>

<details><summary>4. The program was off for a week. Can it continue?</summary>

Only if the oplog still contains the position. Otherwise it gets `ChangeStreamHistoryLost` and must build the copy again. See [§ 4](#4-continue-after-a-break).
</details>

<details><summary>5. How do you build the first copy without a gap?</summary>

Note the position, read all documents, store the position only after the copy is complete, then follow the changes from it. See [§ 3](#3-a-copy-that-stays-current).
</details>

<details><summary>6. What belongs into <code>metaField</code>?</summary>

What names the source and hardly ever changes, and what you filter by. Not the ID of a request. See [§ 5](#5-time-series).
</details>

<details><summary>7. How do you choose the granularity?</summary>

By the time between two measurements of one source, and by the period of typical queries. It can later only become longer. See [§ 5](#5-time-series).
</details>

<details><summary>8. When is a time series collection the wrong choice?</summary>

If values are corrected often, if you need change streams or validation on it, or if there is no clear source. See [§ 6](#6-questions-about-time).
</details>

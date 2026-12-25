# Module 07 — Transactions and Guarantees

A change of one document is always complete or not done at all. This module is about everything larger: changes of several documents, and the question of how sure you can be that a write stays and a read is current.

**After this module you can:**

- decide whether you need a transaction at all;
- write a transaction that survives conflicts and lost connections;
- find rules that two transactions can break together;
- choose how many servers must confirm a write;
- read your own changes, also from another server.

**You need:** [Module 02](02-reading-and-writing.md) and [Module 03](03-data-modeling.md).

---

## 1. Do you need a transaction?

First look at the documents. An order with its items is one document, so one write stores all of it. A reservation is one `updateOne` with a condition ([Module 02](02-reading-and-writing.md#3-two-clients-change-the-same-document)). Such a write is faster than a transaction, and there is nothing to repeat.

You need a transaction if **several documents** must change together, and nobody may see half of it:

- money moves from one account to another;
- an order is stored, and a message for the next system is stored with it;
- a new user appears in two collections, and none of them may have the user alone.

Transactions need a replica set. One server alone cannot run them. For development, a replica set with one member is enough.

---

## 2. Write a transaction

```javascript
const session = client.startSession();
try {
  await session.withTransaction(async () => {
    const paid = await accounts.updateOne(
      { _id: 'ada', balance: { $gte: 30 } },
      { $inc: { balance: -30 } },
      { session },
    );
    if (paid.matchedCount === 0) throw new Error('not enough money');
    const got = await accounts.updateOne({ _id: 'bob' }, { $inc: { balance: 30 } }, { session });
    if (got.matchedCount === 0) throw new Error('no such account');
  });
} finally {
  await session.endSession();
}
```

**Every operation needs `{ session }`.** An operation without it runs outside. It is stored even if the transaction is undone, and there is no warning. In the [live test](../examples/integration/07-transactions.test.ts) Bob keeps 30 that Ada never paid.

`withTransaction` does three things: it starts, it commits, and it repeats. It repeats

- **the whole function** after an error with the label `TransientTransactionError`, for example a conflict or a new primary;
- **only the commit** after an error with the label `UnknownTransactionCommitResult`: the answer was lost, and the server knows whether it has already committed.

The Node.js driver stops repeating after 120 seconds.

**The function can run more than once.** So it must not send an e-mail or change a variable outside. Store a message in the same transaction and let another program send it.

**One operation after the other.** Do not use `Promise.all` inside a transaction. The operations of a session run one at a time.

**An error ends everything.** After a duplicate key the transaction is gone, and the next operation gets `NoSuchTransaction`. Do not catch the error inside the function and continue.

---

## 3. Two transactions at once

A transaction reads from a **snapshot**: the state of the data at one moment. What others commit later stays invisible. The server keeps several versions of a document for this, so readers and writers do not wait for each other.

Two writers of the same document cannot both win:

```mermaid
sequenceDiagram
    participant A as Transaction A
    participant S as Server
    participant B as Transaction B
    A->>S: start, read balance 100
    B->>S: start, read balance 100
    A->>S: write 70
    S-->>A: ok
    B->>S: write 90
    S-->>B: WriteConflict (code 112)
    A->>S: commit
    B->>S: start again, read balance 70
```

<!-- algorithm: SNAPSHOT-WRITE lib=../examples/lib/07-snapshot-store.ts#SnapshotStore -->

```text
SNAPSHOT-WRITE(transaction, key, value)
1   // invariant: the versions of a key are sorted by the time of their commit
2   newest = time of the last version of key
3   if newest > transaction.start
4       abort transaction and report a conflict     // committed after our start
5   for each other open transaction
6       if other has written key
7           abort transaction and report a conflict // the first writer wins
8   transaction.writes[key] = value

SNAPSHOT-READ(transaction, key)
1   if key is in transaction.writes
2       return transaction.writes[key]
3   return the last version of key with time ≤ transaction.start
```

**Optimizations:** The second writer fails at once instead of waiting, so two transactions can never wait for each other forever. The price is repeated work: if many transactions write the same document, most of them run in vain. Old versions need memory until the last transaction that can see them has ended.

Implementation: [TypeScript](../examples/lib/07-snapshot-store.ts), [Python](../examples/python/lib/snapshot_store.py) and [Scala](../examples/scala/lib/SnapshotStore.scala). A [model](../examples/tla/07-snapshot-store.tla.ts) tries all orders of two writers and a reader within small limits: no addition is lost, and a second read gives the same value.

**A write without a transaction** behaves differently. It does not fail; it waits until the transaction has ended.

### The gap: rules over several documents

A hospital wants at least one doctor on duty. Ada and Bob both want to go home:

| Ada's transaction       | Bob's transaction       |
| ----------------------- | ----------------------- |
| reads: Bob is on duty   | reads: Ada is on duty   |
| writes: Ada is off duty | writes: Bob is off duty |
| commit                  | commit                  |

They wrote different documents, so there was no conflict. Now nobody is on duty. This is called **write skew**. A snapshot does not protect against it.

Three ways out:

1. **Write what you depend on.** Ada's transaction also changes a field in Bob's document. Now both write the same document, and one of them fails.
2. **Put the rule into one document**, for example a shift with a list of doctors, and change it with a condition.
3. **Let a unique index check the rule**, if it can be expressed as "only one of these".

---

## 4. How safe is a write?

The **write concern** says who must have stored the write before you get an answer.

| Write concern | The answer comes when | Risk |
| --- | --- | --- |
| `w: 0` | the request is sent | You do not see errors |
| `w: 1` | the primary has the write | A new primary may not know it; then it is undone |
| `w: 'majority'` (default) | more than half of the servers have it | Slower: the answer waits for the network |

Set it for the whole transaction, not for single operations.

**`wtimeout` limits the waiting, not the write.** After the time has passed you get an error, but the write stays on the primary and will usually reach the others. Treat this error as "unknown", not as "failed".

**Arbiters change the default.** With two data servers and one arbiter the default is `w: 1`. An arbiter votes but stores nothing ([Module 08](08-replication.md)).

---

## 5. How current is a read?

The **read concern** says which data a read may show.

| Read concern | Shows | Use it for |
| --- | --- | --- |
| `local` (default) | The newest data of this server; it can still be undone | Most reads |
| `available` | Like `local`; on a sharded cluster possibly documents twice | Almost never |
| `majority` | Data that more than half of the servers have; it can be a little older | Decisions that must not be undone |
| `snapshot` | One moment over several collections and shards | Reports and transactions |
| `linearizable` | The last confirmed state of one document; it asks the other servers | Rare, for example to see who holds a lock |

`majority` does not mean "newest". It means "will not disappear".

`linearizable` works only on the primary and only for one document. Always set `maxTimeMS`: without a majority it would wait forever.

**Reports from one moment.** Since 5.0 you do not need a transaction for this:

```javascript
await client.withSession({ snapshot: true }, async (session) => {
  const open = await orders.countDocuments({ state: 'open' }, { session });
  const paid = await payments.find({}, { session }).toArray(); // the same moment
});
```

The server keeps old versions for 300 seconds by default (`minSnapshotHistoryWindowInSeconds`). A longer report can fail.

---

## 6. Read your own writes

A user changes the address and then sees the old one. The write went to the primary, the read to a secondary that was a little behind.

A **causally consistent session** solves this. The driver sends the time of the last operation with the next one, and the secondary waits until it has reached that time.

```javascript
await client.withSession({ causalConsistency: true }, async (session) => {
  await users.updateOne({ _id }, { $set: { city } }, { session, writeConcern: { w: 'majority' } });
  await users.findOne(
    { _id },
    {
      session,
      readPreference: 'secondary',
      readConcern: { level: 'majority' },
    },
  );
});
```

You get the full guarantee only with `majority` on **both** sides. With `w: 1` the write can be lost before it reaches a majority, and then you do not find it. With a weaker read concern you can read a write that is undone later.

The session lives in one program. If the next request reaches another server of your application, send the times (`operationTime` and `clusterTime`) with it, or simply read from the primary.

---

## 7. Limits in production

| Limit | Default | What happens |
| --- | --- | --- |
| Duration (`transactionLifetimeLimitSeconds`) | 60 seconds | The server ends the transaction |
| Waiting for a lock | 5 milliseconds | The transaction fails, for example while an index is created |
| Open transactions on one server (since 9.0) | 10,000 | `TooManyOpenTransactions` |
| Memory | The cache | `WriteConflict`, or `TransactionTooLargeForCache` if it can never fit |

**A killed client leaves its transaction open.** The server does not end it when the connection closes. Until the limit for the duration has passed, every other transaction that changes the same documents gets a `WriteConflict`. If your transactions take milliseconds, lower `transactionLifetimeLimitSeconds` to some seconds on every server.

**Keep transactions short.** Read and calculate before, call other systems never. A usual guide is at most 1,000 changed documents. Divide larger work into parts that can be repeated.

**Index creation and transactions.** The start of an index creation needs a short lock on the collection. It waits for open transactions, and all new transactions wait behind it. After 5 ms they fail. So one forgotten transaction can stop a whole collection.

**Several shards.** A transaction over several shards needs a second round of messages. If the documents that change together have the same shard key, one shard does it alone ([Module 09](09-sharding.md)).

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| No transactions; programs stored their own steps and undid them | Transactions in a replica set since 4.0 and over shards since 4.2 |
| All changes of a transaction in 16 MB | No total limit since 4.2; each log entry still has the limit |
| Default `w: 1` | Default `w: 'majority'` since 5.0 |
| A transaction only to read from one moment | Snapshot sessions since 5.0 |
| No limit for open transactions | 10,000 for each server since 9.0 |

**Pitfall when you mix both.** Old programs often set `w: 1` in the connection string, "because it is the default". After the update they still use it and miss the safer default. Look for `w=` in all connection strings.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The welcome mail that came three times**

- **Naive assumption / failure mode:** The registration creates the user and sends the welcome mail inside `withTransaction`, because both belong together.
- **Mechanism and observable signal:** At busy times conflicts let the function run again; users get two or three mails, and some get a mail although the registration failed.
- **Production practice and trade-off:** Store the mail as a document in the same transaction, and let a worker send it with a stable ID; this needs one more program, and the mail arrives a few seconds later.

**Case 2: The counter that stopped the shop**

- **Naive assumption / failure mode:** Each order increases one document with the total number of orders, inside the transaction of the order.
- **Mechanism and observable signal:** All orders write the same document; the number of `WriteConflict` errors grows faster than the number of orders, and the response time rises from 20 ms to seconds.
- **Production practice and trade-off:** Divide the counter into 20 documents, change a random one in the transaction and add them when reading; reading the total then costs 20 documents. If the number may be a little wrong, count outside the transaction: a crash between the two steps loses one.

## Expert and Niche Boundary Cases

- **Write skew — Trigger:** two transactions read the same documents and write different ones. **Observable signal:** both commits succeed, and a rule over both documents is broken. **Blast radius:** every rule that needs more than one document. **Decision/containment rule:** write the documents that the decision depends on. Proof: [`../examples/07-snapshot-store.test.ts`](../examples/07-snapshot-store.test.ts) › `"two transactions that read both values and write different ones break a rule together"`.
- **Conflict after the other commit — Trigger:** a transaction reads, waits for a slow service, and writes a document that was changed in the meantime. **Observable signal:** `WriteConflict` although no other transaction is open. **Blast radius:** long transactions fail again and again. **Decision/containment rule:** read as late as possible and keep the function short. Proof: [`../examples/07-snapshot-store.test.ts`](../examples/07-snapshot-store.test.ts) › `"the second writer of a value is aborted, also after the first one has committed"`.
- **Forgotten session — Trigger:** one operation in the function has no `{ session }`. **Observable signal:** a write stays after the transaction was undone. **Blast radius:** wrong data without an error. **Decision/containment rule:** give the function a data layer that already knows the session. Proof: non-executable — it needs a running server; a live test of this module shows the remaining write.
- **Failed write concern — Trigger:** a server is missing, and `w` cannot be reached. **Observable signal:** the client gets an error, and the document is changed anyway. **Blast radius:** a program that repeats the work does it twice. **Decision/containment rule:** repeat only operations that can run twice, or read before you decide. Proof: non-executable — it needs a replica set; a live test of this module asks for five servers and finds the write.

## Continuity

- **Previous module:** [Module 06: Aggregation](06-aggregation.md)
- **Next module:** [Module 08: Replication](08-replication.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 7 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 05](../../../architecture/data-systems/modules/05-transactions-acid-and-isolation-levels.md) compares isolation levels in general.

---

## Interview Drill

<details><summary>1. When do you not need a transaction in MongoDB?</summary>

When all changes are in one document. One write of one document is complete or not done. Often a better document model makes the transaction unnecessary. See [§ 1](#1-do-you-need-a-transaction).
</details>

<details><summary>2. Why may the function of <code>withTransaction</code> not send an e-mail?</summary>

The driver runs it again after a conflict. The mail would be sent again, also if the transaction fails in the end. See [§ 2](#2-write-a-transaction).
</details>

<details><summary>3. What is the difference between the two error labels?</summary>

`TransientTransactionError`: repeat everything. `UnknownTransactionCommitResult`: repeat only the commit, because it may already have worked. See [§ 2](#2-write-a-transaction).
</details>

<details><summary>4. Two transactions write the same document. What happens?</summary>

The first one wins. The second one gets a `WriteConflict` at once and must start again. A write without a transaction waits instead. See [§ 3](#3-two-transactions-at-once).
</details>

<details><summary>5. What is write skew, and how do you prevent it?</summary>

Two transactions read the same data and write different documents. Together they break a rule. Let both write a common document, or put the rule into one document. If the rule is "only one of these", a unique index checks it. See [the gap](#the-gap-rules-over-several-documents).
</details>

<details><summary>6. Does read concern <code>majority</code> return the newest data?</summary>

No. It returns data that will not be undone. It can be a little older than the data of the primary. See [§ 5](#5-how-current-is-a-read).
</details>

<details><summary>7. A write ends with a write concern timeout. Is it stored?</summary>

Unknown. The primary has it, and the timeout undoes nothing. But if this primary fails before a majority has the write, the new primary may not know it, and the write is undone. Read again, or repeat it in a way that does no harm twice. See [§ 4](#4-how-safe-is-a-write).
</details>

<details><summary>8. How can a user read the own change from a secondary?</summary>

With a causally consistent session and `majority` for both the write and the read. The secondary waits until it has reached the time of the write. See [§ 6](#6-read-your-own-writes).
</details>

# Module 06 — Transactions and Exactly-Once Processing

Many programs read from one topic, compute something and write to another. A crash between the write and the commit repeats the output. A Kafka transaction joins both steps into one.

**After this module you can:**

- say what "exactly once" covers in Kafka and what it does not;
- write a read-process-write loop that survives a crash;
- choose a transactional ID and explain what fencing does;
- explain why one open transaction can stop all readers;
- decide when a transaction is the wrong tool.

**You need:** [Module 03, § 4](03-producers-partitioning-batching-and-idempotence.md#4-acknowledgements-retries-and-idempotence) for idempotent producers and [Module 04, § 2](04-consumers-groups-offsets-and-rebalancing.md#2-when-to-commit) for commits.

---

## 1. The problem and the promise

A service reads orders and writes invoices. It writes invoice 41, and then it crashes before it commits offset 42. After the restart it reads order 41 again and writes a second invoice. An idempotent producer does not help: the second write comes from a new program, not from a retry.

A transaction covers several writes:

- records in any number of topics and partitions;
- the committed offsets of a consumer group. They are records too, in the topic `__consumer_offsets`.

Either all of them take effect or none does. For a chain of topics this gives **exactly-once processing**: your code may run twice for the same input, but only one run has a visible result for consumers that read committed records only ([§ 3](#3-reading-only-committed-records)).

The promise ends at the border of the cluster. An e-mail, a call to another service or a row in a database is not part of the transaction. For these you need repeatable effects ([Module 04, § 3](04-consumers-groups-offsets-and-rebalancing.md#3-make-repetition-harmless)) or an outbox ([§ 6](#6-when-not-to-use-transactions)).

---

## 2. How a transaction runs

A producer with a **transactional ID** talks to a **transaction coordinator**. This is a broker that stores the state of transactions in the internal topic `__transaction_state`.

```mermaid
sequenceDiagram
    participant P as Producer
    participant T as Coordinator
    participant L as Partition leaders
    P->>T: init with transactional ID "invoicer-0"
    T-->>P: producer ID 7, epoch 3
    P->>L: invoice records (part of the transaction)
    P->>L: consumer offsets (part of the transaction)
    P->>T: commit
    Note over T: decision is stored
    T->>L: write commit markers
    Note over L: visible for read_committed consumers
```

The records go to their partitions at once, not at commit. What decides about them is a **marker**, a small record the coordinator writes to each partition at the end. It says "commit" or "abort" for one producer.

Two consequences are visible from outside:

- Aborted records stay in the log until retention or compaction removes them. Consumers with `isolation.level=read_committed` skip them.
- Markers use offsets. After three transactions of one record each, one after the other, a partition has records at offsets 0, 2 and 4. Never count records by subtracting offsets. A group that has read everything may show a lag of 1: it commits the offset after its last record, and that is the offset of the marker.

### Fencing: only one producer may continue

Suppose a program hangs, and the platform starts a replacement. Then the first one wakes up. Both hold the same transactional ID. When the replacement calls init, the coordinator aborts the open transaction and raises the **producer epoch**. Every later request of the old program carries a lower epoch and fails. It is **fenced**.

This works only if the replacement uses the same ID:

- Give each running instance a stable ID, such as `invoicer-0` and `invoicer-1`.
- Never give two live instances the same ID. They would fence each other forever.
- A random ID for each start gives up this protection. An open transaction of a crashed instance stays open until it times out ([§ 5](#5-errors-and-timeouts)).

The offsets go to the coordinator of the consumer group and have their own protection. The producer sends the group membership of its consumer along with the offsets. If the group has given the partition to another member in the meantime, the group coordinator refuses them.

---

## 3. Reading only committed records

A consumer chooses with `isolation.level` what it sees:

|                                   | `read_uncommitted` | `read_committed`                  |
| --------------------------------- | ------------------ | --------------------------------- |
| Plain records                     | yes                | yes                               |
| Records of committed transactions | yes                | yes                               |
| Records of aborted transactions   | **yes**            | no                                |
| Records of open transactions      | **yes**            | no                                |
| Reads up to                       | high watermark     | last stable offset                |
| Default in                        | Java               | librdkafka, `@platformatic/kafka` |

The Java default means that transactions of a producer have no effect for a consumer that nobody configured. Set the level in every consumer of such a topic.

The **last stable offset** is the offset of the first record that belongs to an open transaction. If no transaction is open, it equals the high watermark. A `read_committed` consumer stops there, even if later records are plain or already committed. One slow transaction therefore delays all `read_committed` readers of its partitions. It has to be so: a consumer stores one position for each partition. If it moved past the open record, it could not come back when that transaction commits.

```mermaid
flowchart LR
    A["0: committed"] --> B["1: open transaction"] --> C["2: plain record"] --> D["3: committed"]
    B -.- X["last stable offset = 1; readers wait here"]
```

<!-- algorithm: READ-COMMITTED lib=../examples/lib/06-transactional-log.ts#TransactionalLog -->

```text
READ-COMMITTED(log, open, position)
1   end ← smallest first offset in open, or the end of log if open is empty
2   result ← empty list
3   for offset ← position to end − 1 do
4       // invariant: every transaction with a record before end has a marker
5       entry ← log[offset]
6       if entry is a marker then continue
7       if entry is plain or its transaction was committed then
8           append entry to result
9   return result, max(position, end)
```

**Optimizations:** the broker tracks the first offset of each open transaction, so it finds `end` without reading the log; it also keeps a small index of aborted transactions for each segment and sends the matching entries with every fetch, so the consumer can skip records without searching for markers. `log` in the pseudocode ends at the high watermark.

The [implementation](../examples/lib/06-transactional-log.ts) (ports: [Python](../examples/python/lib/transactional_log.py), [Scala](../examples/scala/lib/TransactionalLog.scala)) looks for the next marker instead, which is simpler and slower. It has property tests and a [TLA-ts specification](../examples/tla/06-transactional-log.tla.ts) with two rules: no uncommitted record is read, and no committed record is skipped. It covers one partition, one transactional producer with one restart, and four records. Consumer offsets and timeouts are not part of it.

---

## 4. A read-process-write loop

This loop copies numbers from one topic to another and multiplies them by ten. It is the core of the live test, which also crashes it in the middle.

```ts
const producer = new Producer({
  clientId: 'invoicer',
  bootstrapBrokers: ['localhost:9092'],
  serializers: stringSerializers,
  idempotent: true,
  transactionalId: 'invoicer-0',
});
const stream = await consumer.consume({
  topics: ['input'],
  mode: 'committed',
  fallbackMode: 'earliest',
  isolationLevel: FetchIsolationLevels.READ_COMMITTED,
  autocommit: false,
});

for await (const message of stream) {
  const transaction = await producer.beginTransaction();
  try {
    await transaction.addConsumer(consumer);
    await transaction.send({
      messages: [{ topic: 'output', value: String(Number(message.value) * 10) }],
    });
    await transaction.addOffset(message);
    await transaction.commit();
  } catch (error) {
    await transaction.abort().catch(() => {}); // fails if the broker has already ended it
    throw error; // restart: the consumer goes back to the last committed offset
  }
}
```

Three details carry the guarantee:

1. Automatic commits are off. The offset goes through the transaction and nowhere else.
2. After an abort the consumer does **not** go back by itself. Its position is already past the failed record. The simplest correct reaction is to close both clients and start again from the committed offset.
3. The output is read with `read_committed`. If other programs write the input in transactions, the input needs it too.

The same loop in Python. Here one transaction covers a batch:

```python
producer.init_transactions()
while running:
    messages = consumer.consume(num_messages=500, timeout=1.0)
    if not messages:
        continue
    producer.begin_transaction()
    for message in messages:
        if message.error():
            raise KafkaException(message.error())
        producer.produce("output", str(int(message.value()) * 10))
    producer.send_offsets_to_transaction(
        consumer.position(consumer.assignment()), consumer.consumer_group_metadata()
    )
    producer.commit_transaction()
```

The consumer needs `enable.auto.commit` set to `False`; librdkafka turns it on by default. If anything raises an error inside a transaction, call `abort_transaction()`, close both clients and restart. After a fatal error, such as fencing, the abort fails too, and you only close and restart. The [full version](../examples/python/lib/transactional_copy.py) runs in the live tests.

Java uses the same steps with the names `initTransactions`, `beginTransaction`, `sendOffsetsToTransaction`, `commitTransaction` and `abortTransaction`. Kafka Streams does all of this for you when you set `processing.guarantee=exactly_once_v2`.

### How large should a transaction be?

Every commit costs several requests and one marker in each partition it touched. One transaction for each record, as in the Node.js example, is easy to follow and slow. Real programs collect records for a fraction of a second or a few hundred records.

Larger transactions raise the throughput and the delay: `read_committed` consumers see nothing before the commit. After an abort the entire batch is computed again.

---

## 5. Errors and timeouts

| Error | Meaning | Reaction |
| --- | --- | --- |
| Connection lost, leader moved | Temporary | The client retries |
| Abortable, such as a send that failed for good | This transaction cannot commit | Abort, move the consumer back to the committed offset, try again |
| `INVALID_PRODUCER_EPOCH`, `PRODUCER_FENCED` | Another instance has taken over, or the coordinator has ended this transaction after its timeout | Close this producer and find out which of the two it was; do not recreate it in a loop |
| Timeout of the commit | The result is unknown | Repeat the commit, or restart with the same ID and read the committed offset |

The coordinator aborts a transaction that stays open longer than `transaction.timeout.ms`. In Java and librdkafka this is 60 seconds by default. `@platformatic/kafka` 2.24 has no setting of this name and sends its general `timeout` option instead, by default **5 seconds**. If a batch in Node.js can take longer, raise `timeout`. The broker accepts at most `transaction.max.timeout.ms`, 15 minutes by default. A long timeout protects slow programs and lets a dead one block `read_committed` readers for as long.

To find a transaction that does not end:

```sh
kafka-transactions.sh --bootstrap-server localhost:9092 list
kafka-transactions.sh --bootstrap-server localhost:9092 describe --transactional-id invoicer-0
```

The tool also has `find-hanging` and `abort` for transactions that the coordinator has lost track of.

`__transaction_state` needs three replicas and two in sync by default. A cluster with one broker must lower `transaction.state.log.replication.factor` to 1; our compose file also lowers `transaction.state.log.min.isr`. Otherwise Kafka cannot create the topic, and the first `init` ends with a timeout.

### Then vs now

|  | Before | Now |
| --- | --- | --- |
| Isolation of transactions | One epoch for the life of a producer. A delayed request could land in the next transaction | Since 4.0 the epoch rises with every transaction (KIP-890), if broker and client support it |
| Producers in a consumer group | One producer for each input partition | One for each consumer instance, thanks to the group metadata (KIP-447, since 2.5) |
| Kafka Streams setting | `exactly_once`, `exactly_once_beta` (removed in 4.0) | `exactly_once_v2` |

A cluster upgraded from 3.x uses the new protocol after you raise `transaction.version` to 2 with `kafka-features.sh`.

---

## 6. When not to use transactions

| Situation | Better choice |
| --- | --- |
| The result goes to a database | Store the event ID in the same database transaction under a unique key, so that a repeated event is refused |
| A database change must also produce an event | Outbox: write the event to a table in the same database transaction; a separate process sends it to Kafka |
| Consumers already ignore duplicates | At least once; it is cheaper and simpler |
| The step calls a payment service | An idempotency key for that service |

The outbox sends at least once. If its process crashes after the send, it sends the event again, so consumers still need the event ID.

Transactions fit best where data flows from topic to topic: enrichment, aggregation, splitting and routing.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Exactly once, but the report counts double**

- **Naive assumption / failure mode:** A team turns on transactions in the producer and expects every consumer to profit.
- **Mechanism and observable signal:** The reporting job is a Java consumer with the default `read_uncommitted`; after each crash of the producer its totals are too high, because it reads the aborted records and the repeated ones; a job on librdkafka, where `read_committed` is the default, reports correct numbers.
- **Production practice and trade-off:** Set `isolation.level=read_committed` in all consumers of the topic and test it with an aborted transaction; the consumers then see records only after the commit.

**Case 2: All consumers stop, nobody has an error**

- **Naive assumption / failure mode:** The transaction timeout is raised to 15 minutes because one batch was slow, and the program uses a new random transactional ID at each start.
- **Mechanism and observable signal:** An instance crashes with an open transaction; every `read_committed` consumer of its partitions stands at the same offset for up to 15 minutes, while the end offset grows.
- **Production practice and trade-off:** Use a stable ID, so that the restarted instance aborts the old transaction at once, and keep the timeout short; slow batches must then become smaller.

**Case 3: The lost input after an abort**

- **Naive assumption / failure mode:** The code catches an error, aborts the transaction and continues with the next record.
- **Mechanism and observable signal:** The position of the consumer is already past the failed record, and the next transaction commits a higher offset; the output lacks everything from the aborted transaction and there is only one warning in the log.
- **Production practice and trade-off:** After an abort, go back to the committed offset, or close both clients and restart; the batch is computed twice, which is harmless as long as its only effects are in Kafka; a record that fails every time needs a dead-letter topic.

## Expert and Niche Boundary Cases

- **Offsets with holes — Trigger:** a topic receives transactional records. **Observable signal:** consumed offsets jump, and a count computed from offsets is higher than the number of records. **Blast radius:** checks such as "end offset minus start offset equals row count" report false losses. **Decision/containment rule:** count records, not offsets. Proof: [`../examples/06-transactions.test.ts`](../examples/06-transactions.test.ts) › `"a transaction becomes visible as a whole when its commit marker is written"` — two records move the position to 3.
- **Plain records held hostage — Trigger:** a plain producer and a transactional producer share a partition that is read with `read_committed`. **Observable signal:** records of the plain producer arrive in bursts, at the rhythm of the other one's commits. **Blast radius:** a service without transactions gets the delay of one that has them. **Decision/containment rule:** give transactional output its own topic. Proof: [`../examples/06-transactions.test.ts`](../examples/06-transactions.test.ts) › `"an open transaction holds back every later record of the partition"` — `after` is read only once the transaction ends.
- **Two instances, one ID — Trigger:** a deployment copies the transactional ID to two replicas of a service. **Observable signal:** both log fencing errors in turn and restart. **Blast radius:** little or no progress on all partitions of the group. **Decision/containment rule:** derive the ID from a stable instance number, such as the ordinal of a StatefulSet pod. Proof: [`../examples/06-transactions.test.ts`](../examples/06-transactions.test.ts) › `"a new instance aborts the open transaction and fences the old one"` — the old epoch can neither write nor commit.
- **The ID that expired — Trigger:** a producer with a transactional ID is idle for more than `transactional.id.expiration.ms`, by default seven days. **Observable signal:** its next transaction fails because the coordinator no longer knows its producer ID. **Blast radius:** a monthly job fails on its first write. **Decision/containment rule:** create the producer when the job starts instead of keeping it open. Proof: non-executable — the broker checks for expired IDs once an hour by default, and the interval is a start-up setting of the broker.

## Continuity

- **Previous module:** [Module 05: Replication: In-Sync Replicas, Leader Election and KRaft](05-replication-in-sync-replicas-and-kraft.md)
- **Next module:** [Module 07: Share Groups and Queues](07-share-groups-and-queues.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 6 of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 09](../../../architecture/distributed-systems/modules/09-distributed-transactions-and-atomic-commit.md#the-transactional-outbox-pattern) owns the outbox and atomic commit across systems.

---

## Interview Drill

<details><summary>1. What does exactly once mean in Kafka?</summary>

For consumers with `read_committed`, the result of reading, processing and writing within one cluster is the same as if each record had been processed once. The code may run more often. Effects outside Kafka are not covered. See [§ 1](#1-the-problem-and-the-promise).
</details>

<details><summary>2. How do idempotent producers and transactions differ?</summary>

Idempotence removes duplicates from the retries of one producer session, for each partition separately. A transaction commits writes to several partitions and consumer offsets together or not at all. Its transactional ID also works across restarts: it ends the unfinished transaction and fences the old instance. Transactions build on idempotence. See [§ 2](#2-how-a-transaction-runs).
</details>

<details><summary>3. Where are the records of an aborted transaction?</summary>

In the log, with an abort marker after them. `read_committed` consumers skip them. They disappear with retention or compaction. See [§ 2](#2-how-a-transaction-runs).
</details>

<details><summary>4. What is the last stable offset and why does it exist?</summary>

The offset of the first record of the oldest open transaction, or the high watermark if none is open. Consumers with `read_committed` stop there, because they keep one position and could not return to a record they had passed. See [§ 3](#3-reading-only-committed-records).
</details>

<details><summary>5. How do you choose a transactional ID?</summary>

Stable across restarts of the same instance and unique among live instances. A restart then aborts the open transaction of its predecessor and fences it. See [§ 2](#2-how-a-transaction-runs).
</details>

<details><summary>6. The transaction aborts. What must the consumer do?</summary>

Go back to the last committed offset, or to the start of the batch if nothing is committed yet. Its position does not move back by itself, so continuing would skip the failed input. See [§ 4](#4-a-read-process-write-loop).
</details>

<details><summary>7. Your service writes to PostgreSQL and to Kafka. Do Kafka transactions help?</summary>

No, they do not include the database. Write the change and the event to the database in one transaction and send the event from an outbox table. Consumers must still tolerate duplicates. See [§ 6](#6-when-not-to-use-transactions).
</details>

<details><summary>8. What do transactions cost?</summary>

Several extra requests and one marker per partition for each commit, more delay for readers, and the risk that an open transaction holds up a partition. Larger transactions reduce the first cost and raise the second. See [§ 4](#4-a-read-process-write-loop).
</details>

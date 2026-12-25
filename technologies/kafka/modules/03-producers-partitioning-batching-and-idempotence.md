# Module 03 — Producers: Partitioning, Batching and Idempotence

A producer turns your call to `send` into a record on a broker's disk. On the way it chooses a partition, groups records, waits for a confirmation and retries after errors. Each step has settings that change what you can lose, duplicate or reorder.

**After this module you can:**

- say which partition a key goes to, in Java, Node.js and Python;
- set batching for throughput or for latency;
- explain which failures lose data and which create duplicates;
- describe what an idempotent producer guarantees and where the guarantee ends.

**You need:** [Module 01](01-event-log-first-cluster-and-tools.md) and [the record batch in Module 02, § 2](02-storage-segments-indexes-retention-and-compaction.md#2-the-record-batch).

---

## 1. The path of a record

```mermaid
flowchart LR
    App["send(record)"] --> Ser["Serialize<br/>key and value"]
    Ser --> Part["Choose<br/>partition"]
    Part --> Acc["Add to the batch<br/>of that partition"]
    Acc --> Net["Send batches<br/>to each leader"]
    Net --> Ack["Confirm or<br/>retry"]
```

`send` is asynchronous in every client. The Java client returns a future, `@platformatic/kafka` returns a promise, and `confluent-kafka` for Python takes a callback. A record is safe only when that result reports success. A program that ignores the result does not know whether its data arrived:

```ts
await producer.send({ messages: [{ topic: 'orders', key: 'order-1', value: 'paid' }] });
```

```python
failed = []


def on_delivery(error, message):
    if error is not None:
        failed.append(error)

producer.produce("orders", key="order-1", value="paid", on_delivery=on_delivery)
undelivered = producer.flush(10)  # runs the callbacks; returns how many records are still waiting
```

---

## 2. Choosing a partition

The producer decides, not the broker. The rules, in this order:

1. If you set the partition yourself, that one is used.
2. If the record has a key, the client computes a hash of the key and takes the remainder after division by the number of partitions.
3. Without a key, the client may choose freely. The Java client fills a batch for one partition and then switches (the _sticky_ strategy), which creates larger batches than changing the partition for each record.

The Java client uses the hash function murmur2 and clears the sign bit before it divides:

<!-- algorithm: KEY-PARTITION lib=../examples/lib/03-partitioner.ts#murmur2Partition -->

```text
KEY-PARTITION(key, partitions)
1   h ← MURMUR2(key, seed 0x9747b28c), a signed 32-bit integer
2   h ← h AND 0x7fffffff
3   // invariant: 0 ≤ h < 2^31, so the remainder is a valid partition number
4   return h mod partitions
```

The cost is linear in the length of the key.

**Optimizations:** murmur2 reads four bytes at a time and needs no tables, so it is fast, but it is not a cryptographic hash and someone who controls the keys can direct them all to one partition. Clearing the sign bit avoids a branch for negative numbers. The price is that every other client must copy this exact step to get the same result.

**Clients do not agree by default.** This is the most important fact in this section:

| Client | Default for a record with a key | Java-compatible setting |
| --- | --- | --- |
| Java | murmur2, sign bit cleared | — |
| librdkafka (`confluent-kafka` for Python, Go, .NET) | CRC-32 (`consistent_random`) | `partitioner=murmur2_random` |
| `@platformatic/kafka` | murmur2 read as an unsigned number | `partitioner: compatibilityPartitioner` |

For the key `order-9` and six partitions the Java client chooses partition 4, librdkafka 3 and `@platformatic/kafka` 0. If a Java service and a Python service both write events of `order-9`, the events go to two partitions and their relative order is lost. Nothing reports an error.

The two murmur2 variants give equal results whenever the number of partitions is a power of two, because clearing the highest bit does not change that remainder. A test with 8 partitions therefore passes and production with 6 fails.

The functions are in [03-partitioner.ts](../examples/lib/03-partitioner.ts), with ports in [Python](../examples/python/lib/partitioner.py) and [Scala](../examples/scala/lib/Partitioner.scala). The Scala tests compare ours with the class in the official Java client. The live tests check the choice of [the Node.js client](../examples/integration/03-producers.test.ts) and [the Python client](../examples/python/test_partitioner.py) on a real broker.

**Hot partitions.** A hash spreads _keys_ evenly, not records. If one customer creates half of all events, one partition gets half of the load. Options: a finer key such as customer plus order, a separate topic for the large customer, or giving up order for that key. More partitions do not help, because one key still goes to one partition.

---

## 3. Batching and compression

The producer keeps one open batch for each partition. A batch leaves when it is full or when it has waited long enough.

| Setting (Java) | Default | Meaning |
| --- | --: | --- |
| `batch.size` | 16 384 bytes | Target size of a batch; one larger record still goes out, in its own batch |
| `linger.ms` | 5 | How long a batch may wait for more records |
| `compression.type` | `none` | `gzip`, `snappy`, `lz4` or `zstd`, for each batch |
| `buffer.memory` | 32 MiB | Memory for all waiting records |
| `max.block.ms` | 60 000 | How long `send` may block when the memory is full or metadata is missing |
| `max.request.size` | 1 MiB | Upper limit for a request, and so for a record |

The other clients use their own names and defaults. librdkafka also lingers 5 ms but allows batches of 1 000 000 bytes. `@platformatic/kafka` has `linger` 0 by default, so each call to `send` becomes its own request; pass many messages in one call or set `linger`.

A short wait often improves latency under load, not only throughput. Fewer, larger requests mean less waiting in the broker's queue. This is the reason Kafka 4.0 raised the Java default from 0 to 5 ms.

**How to tune:** measure the average batch size first, with the metric `batch-size-avg` in Java, the `batchsize` statistic in librdkafka, or `kafka-dump-log.sh` for any client. If batches are nearly empty and you want throughput, raise `linger.ms` to 10–50 and turn on `lz4` or `zstd`. If batches are full before the time is over, raise `batch.size`; more waiting time would change nothing.

A [live test](../examples/integration/03-producers.test.ts) sends 50 records at the same time and counts the batches in the segment file. With `linger` 20 there are fewer than with 0.

**Size limits:** the producer (`max.request.size`) and the topic (`max.message.bytes`, about 1 MiB) refuse larger data. The consumer's `max.partition.fetch.bytes` does not: a larger batch is still delivered, but it needs more memory. For large files, put the file in object storage and send its address.

---

## 4. Acknowledgements, retries and idempotence

### What the producer waits for

| `acks` | The producer waits for | What can go wrong |
| --- | --- | --- |
| `0` | Nothing | Records vanish and nobody notices |
| `1` | The leader's own write | The leader crashes before the followers copied the record |
| `all` | All replicas that are currently in sync | Loss needs the failure of all of them |

`all` is the default in Java and librdkafka. `@platformatic/kafka` defaults to `1` unless you turn idempotence on, so set it explicitly there. "All in sync" can shrink to the leader alone, so the topic setting `min.insync.replicas` sets a lower limit. With three replicas and a limit of 2, a write with `acks=all` needs two copies or fails with `NotEnoughReplicas`.

One detail surprises people: the broker reduces the limit to the number of replicas the partition has. A topic with one replica and `min.insync.replicas=2` accepts writes, as a [live test](../examples/integration/03-producers.test.ts) shows. The setting looks safe and does nothing. Module 05 shows the rule with three brokers.

### Why retries create duplicates

A confirmation can be lost after the broker has stored the record. The producer sees a timeout and cannot tell this from a request that never arrived. If it retries, the record may exist twice. If it does not, the record may be missing.

```mermaid
sequenceDiagram
    participant P as Producer
    participant L as Partition leader
    P->>L: payment 7
    L->>L: append at offset 100
    L--xP: confirmation is lost
    P->>L: payment 7 (retry)
    L->>L: append at offset 101
    L-->>P: success, offset 101
```

### How an idempotent producer solves it

An idempotent producer gets a **producer ID** from the cluster. It numbers the records of each partition with a **sequence**. An **epoch** is a version number of the producer ID: when it rises, sequences start at 0 again, and the leader refuses batches that carry an older epoch. The same lost confirmation now ends well:

```mermaid
sequenceDiagram
    participant P as Producer
    participant L as Partition leader
    P->>L: batch, producer 7, sequence 0
    L->>L: append at offset 100
    L--xP: confirmation is lost
    P->>L: retry: producer 7, sequence 0
    Note over L: sequence 0 is already stored
    L-->>P: success, offset 100
```

The leader remembers the last five batches of each producer and decides:

<!-- algorithm: IDEMPOTENT-APPEND lib=../examples/lib/03-idempotent-partition.ts#IdempotentPartition -->

```text
IDEMPOTENT-APPEND(log, state, batch)
1   p ← state[batch.producerId]
2   if p exists then
3       if batch.epoch < p.epoch then return INVALID-PRODUCER-EPOCH
4       if batch.epoch > p.epoch then
5           if batch.first ≠ 0 then return OUT-OF-ORDER-SEQUENCE
6       else if some b in p.batches has (b.first, b.last) = (batch.first, batch.last) then
7           return DUPLICATE(b.baseOffset)
8       else if batch.first ≠ NEXT-SEQUENCE(p.batches) then return OUT-OF-ORDER-SEQUENCE
9   append batch to log
10  remember batch in state, keeping only the newest five of this epoch
11  // invariant: for each producer ID and epoch, the log holds consecutive sequences without repetition
12  return APPENDED(base offset of batch)
```

A duplicate is reported to the producer as a success with the original offset. A gap means that an earlier batch is missing, so the leader refuses the new one and order is preserved.

There is one exception. If the leader knows nothing about a producer ID, it accepts any first sequence. It has to: retention may have deleted all earlier records of a producer that is still working. Kafka is stricter only for producers that use the second version of the transaction protocol, which must start at 0.

**Optimizations:** the leader stores five batches per producer instead of every sequence, so the memory is constant; the price is that a producer may have at most five unconfirmed requests per connection. It compares whole batches rather than records, which is cheap but requires that a retry sends exactly the same batch.

The [model](../examples/lib/03-idempotent-partition.ts) (ports: [Python](../examples/python/lib/idempotent_partition.py), [Scala](../examples/scala/lib/IdempotentPartition.scala)) has property tests for retries. A [TLA-ts specification](../examples/tla/03-idempotent-partition.tla.ts) tries every order of up to five requests with sequences 0 to 3 and two remembered batches. It covers one producer in one epoch and says nothing about leader changes.

### Where the guarantee ends

Idempotence covers retries **inside one producer session**. It does not cover these cases:

- **Your program restarts and sends again.** The new producer gets a new ID, so the leader sees new records.
- **Your code calls `send` twice.** Each call gets its own sequence numbers.
- **The consumer processes a record twice.** This is a separate problem; see Module 04.
- **Several partitions or topics must change together.** That needs transactions; see Module 06.

A stable business ID in the record, such as the order ID plus the event type, lets a consumer recognise duplicates from all of these sources.

---

## 5. Order, timeouts and errors

**Order.** Without idempotence, several requests on the way and a retry can swap two batches: the first fails, the second succeeds, the first is retried. With idempotence the leader refuses the second batch until the first has arrived.

**Time.** In Java, `delivery.timeout.ms` (2 minutes) limits the entire attempt: waiting in the batch, sending and all retries. `retries` is practically unlimited, so control the time and leave the count alone. librdkafka calls the same limit `message.timeout.ms` and allows 5 minutes.

**After the timeout** the result is unknown, not negative. The last attempt may have reached the broker. If you send the record again yourself, a duplicate is possible.

| Error | Retry helps? | What to do |
| --- | --- | --- |
| Leader moved, network error, timeout | Yes | The client does it |
| `NotEnoughReplicas` | Yes, when a replica returns | Alert on it; the cluster has lost its safety margin |
| `RecordTooLarge` | No | Shorten the record or store it elsewhere |
| Serialization error | No | Fix the data or the code |
| `TopicAuthorizationFailed` | No | Fix the permissions |

**Before the process ends,** call `close` or `flush` and wait for it. Otherwise the last batches exist only in memory.

---

## 6. Settings that differ between clients

Advice written for the Java client does not apply to other clients automatically.

| Behaviour | Java 4.4 | librdkafka (`confluent-kafka` 2.16) | `@platformatic/kafka` 2.24 |
| --- | --- | --- | --- |
| Idempotence | On | **Off** (`enable.idempotence=true`) | **Off** (`idempotent: true`) |
| `acks` | `all` | `all` | **`1`**, or `all` with `idempotent: true` |
| Requests on the way per partition with idempotence | Up to 5 | Up to 5 | 1 |
| Waiting time | 5 ms | 5 ms | 0 |
| Partition for a key | murmur2 | CRC-32 | murmur2, unsigned |

A safe configuration for important data, in each client:

```properties
# Java: idempotence and acks=all are already the defaults since 3.0
compression.type=zstd
linger.ms=10
```

```python
Producer(
    {
        "bootstrap.servers": "localhost:9092",
        "enable.idempotence": True,
        "partitioner": "murmur2_random",
        "compression.type": "zstd",
    }
)
```

```ts
new Producer({
  clientId: 'shop',
  bootstrapBrokers: ['localhost:9092'],
  serializers: stringSerializers,
  idempotent: true,
  acks: ProduceAcks.ALL,
  partitioner: compatibilityPartitioner,
  linger: 5,
});
```

The [Scala test](../examples/scala/JavaClientDefaults.test.scala) reads the Java defaults from the official library, so this table cannot go out of date without a failing test.

---

## 7. Then vs now

| Topic | Then | Now (4.4) | Pitfall when mixing |
| --- | --- | --- | --- |
| Safe defaults (Java) | `acks=1`, no idempotence before 3.0 | `acks=all`, idempotence on | An old configuration file may still set `acks=1` and turn idempotence off |
| `linger.ms` (Java) | 0 before 4.0 | 5 | A producer that sends one record at a time waits 5 ms longer for each |
| Too many requests on the way | Idempotence was silently switched off when `max.in.flight.requests.per.connection` exceeded 5 | Configuration error since 4.0 | The producer fails at the start after an upgrade |
| Records without a key | Round-robin before 2.4 | One partition until a batch is full | A test that expects an even spread of a few records fails |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Two services, one key, two partitions**

- **Naive assumption / failure mode:** A Java service writes `created` and a Python service writes `cancelled` with the same order ID as the key; the team relies on per-key order.
- **Mechanism and observable signal:** Java hashes the key with murmur2 and librdkafka with CRC-32, so the two events land in different partitions; a consumer sometimes sees the cancellation first, and `print.partition=true` shows two partitions for one key.
- **Production practice and trade-off:** Choose one partitioning function for each topic, document it, and test each client with a few known keys; changing the function on a live topic moves keys once, so plan it like adding partitions.

**Case 2: A safety setting that does nothing**

- **Naive assumption / failure mode:** A team sets `min.insync.replicas=2` and `acks=all` and believes that each record has two copies.
- **Mechanism and observable signal:** The topic was created with one replica and the broker lowers the limit to one; every write succeeds, and `kafka-topics.sh --describe` shows `ReplicationFactor: 1`.
- **Production practice and trade-off:** Check the replication factor and the limit together when topics are created, usually 3 and 2; writes then stop when two of three replicas are missing, which is the price of not losing confirmed data.

**Case 3: The payment that was sent twice**

- **Naive assumption / failure mode:** A job turns idempotence on, crashes before it records its progress, and sends the same payments again after the restart.
- **Mechanism and observable signal:** The new process has a new producer ID, so the leader has nothing to compare; the topic holds two records with one payment ID and two different producer IDs in `kafka-dump-log.sh`.
- **Production practice and trade-off:** Put a stable payment ID in the record and let the consumer ignore IDs it has already handled; the consumer needs storage for those IDs and a rule for how long to keep them.

## Expert and Niche Boundary Cases

- **Retry older than five batches — Trigger:** a delayed copy of a batch reaches the leader after five newer batches of the same producer. **Observable signal:** the leader answers `OutOfOrderSequence`, not success. **Blast radius:** nothing is stored twice, but a client that treats this error as fatal stops. **Decision/containment rule:** keep `max.in.flight.requests.per.connection` at 5 or below so that an unconfirmed batch is always among the remembered ones. Proof: [`../examples/03-producers.test.ts`](../examples/03-producers.test.ts) › `"a retry older than the last five batches is refused, not recognised as a duplicate"` — batch 1 of 6 is recognised, batch 0 is refused.
- **Powers of two hide the wrong partitioner — Trigger:** a client reads the murmur2 hash as an unsigned number and the test topic has 8 partitions. **Observable signal:** all tests pass; with 6 partitions some keys move. **Blast radius:** order is lost for part of the keys in production only. **Decision/containment rule:** test partitioners with a partition count that is not a power of two. Proof: [`../examples/03-producers.test.ts`](../examples/03-producers.test.ts) › `"signed and unsigned murmur2 agree when the partition count is a power of two"` — equal for random keys and every power of two up to 1 024; the neighbouring test shows the difference for six.
- **Adding partitions moves most keys — Trigger:** a topic grows from 6 to 8 partitions. **Observable signal:** new records of an existing key appear in another partition while old ones wait in the first. **Blast radius:** two consumers handle one key at the same time, and per-key state is split. **Decision/containment rule:** create a new topic and move over, or stop producers and let consumers finish before you add partitions. Proof: [`../examples/03-producers.test.ts`](../examples/03-producers.test.ts) › `"adding partitions moves existing keys"` — more than 600 of 1 000 keys change their partition.
- **Sequence wrap-around — Trigger:** a producer sends more than 2 147 483 648 records to one partition in one session. **Observable signal:** none; the sequence continues at 0. **Blast radius:** a custom client that keeps counting is refused with `OutOfOrderSequence`. **Decision/containment rule:** test the wrap in any client you write yourself. Proof: [`../examples/03-producers.test.ts`](../examples/03-producers.test.ts) › `"sequence numbers wrap to zero after the largest int32"` — sequence 0 is accepted after the largest value.

## Continuity

- **Previous module:** [Module 02: Storage: Segments, Indexes, Retention and Compaction](02-storage-segments-indexes-retention-and-compaction.md)
- **Next module:** [Module 04: Consumers: Groups, Offsets and Rebalancing](04-consumers-groups-offsets-and-rebalancing.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 3 of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 02](../../../architecture/distributed-systems/modules/02-networks-rpc-and-failure-detection.md#2-idempotency-keys-and-server-deduplication-tables) owns idempotency keys and server-side deduplication in general.

---

## Interview Drill

<details><summary>1. How does a producer choose the partition?</summary>

An explicit partition wins. Otherwise a key is hashed and reduced modulo the partition count. Without a key the client chooses; the Java client stays with one partition until a batch is full. See [§ 2](#2-choosing-a-partition).
</details>

<details><summary>2. A Python and a Java producer use the same key. Do the records keep their order?</summary>

Not with default settings. librdkafka uses CRC-32 and Java uses murmur2, so the partitions usually differ. Set `partitioner=murmur2_random` in Python, encode the key to the same bytes, and test with a partition count that is not a power of two. Even then Kafka only keeps the order in which the records arrive. If `cancelled` must follow `created`, the second service has to wait until the first record is confirmed. See [§ 2](#2-choosing-a-partition).
</details>

<details><summary>3. Why can a longer `linger.ms` reduce latency?</summary>

Under load, larger batches mean fewer requests, so records spend less time in queues. At low load each record simply waits longer. This is why Kafka 4.0 changed the Java default from 0 to 5 ms. See [§ 3](#3-batching-and-compression).
</details>

<details><summary>4. With `acks=all`, can Kafka still lose a confirmed record?</summary>

Yes. "All" means all replicas in sync, which can be the leader alone if `min.insync.replicas` is 1 or the topic has one replica. If that broker's disk is lost, so is the record. Replication factor 3 with a limit of 2 needs two failures. See [§ 4](#4-acknowledgements-retries-and-idempotence).
</details>

<details><summary>5. How does an idempotent producer avoid duplicates?</summary>

It gets a producer ID and numbers its records per partition. The leader remembers the last five batches. It confirms an exact repeat without storing it and refuses a gap. See [§ 4](#4-acknowledgements-retries-and-idempotence).
</details>

<details><summary>6. Name two duplicates an idempotent producer does not prevent.</summary>

A restarted program that sends its data again gets a new producer ID, and code that calls `send` twice creates two different sequences. Both need a business ID that the consumer checks. See [§ 4](#4-acknowledgements-retries-and-idempotence).
</details>

<details><summary>7. A send failed with a timeout. Is it safe to send the record again?</summary>

The result is unknown: the broker may have stored it. A second `send` can create a duplicate. It is safe only when the consumer can recognise repeated records. See [§ 5](#5-order-timeouts-and-errors).
</details>

<details><summary>8. One partition has ten times the traffic of the others. What do you do?</summary>

Look for a key with many records. More partitions do not split one key. Use a finer key, move that key to its own topic, or drop the order requirement for it. See [§ 2](#2-choosing-a-partition).
</details>

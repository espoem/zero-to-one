# Module 01 — Event Log, First Cluster and Command-Line Tools

Kafka stores streams of records and lets many programs read them independently. This module builds the mental model, starts a real broker and uses the command-line tools to look at every part of the model.

**After this module you can:**

- explain a topic, partition, offset, consumer group, broker and controller;
- start a one-node Kafka 4.4 cluster and find out why a client cannot connect to it;
- create a topic, write and read records, and read the lag of a group;
- decide whether a problem needs Kafka at all.

**You need:** a terminal, basic TypeScript or Python, and a container runtime for the live parts. No earlier Kafka knowledge.

---

## 1. The problem Kafka solves

A web shop accepts an order. Billing, the warehouse, e-mail and analytics all need to know. If the shop calls each of them directly, it must know every receiver, wait for each one and decide what to do when one is down. Adding a fifth receiver means changing the shop.

With Kafka the shop writes one record, `order-1 created`, and is finished. Each receiver reads the record at its own speed. A receiver that was down for an hour continues where it stopped.

```mermaid
flowchart LR
    Shop["Web shop (producer)"] -->|"append"| Topic["Topic: orders"]
    Topic -->|"read at offset 41"| Billing["Billing"]
    Topic -->|"read at offset 41"| Warehouse["Warehouse"]
    Topic -->|"read at offset 7"| Analytics["Analytics (restarted)"]
```

The difference from a traditional message queue is what happens after a read. A queue removes the message once a worker confirms it. Kafka keeps the record until a retention rule deletes it, whether or not anyone has read it.

| Question | Traditional queue | Kafka topic |
| --- | --- | --- |
| What does reading do to the data? | Removes it after acknowledgement | Nothing |
| Who remembers the progress? | The broker, per message | Each consumer group, as one offset per partition |
| Can a new reader see old data? | No | Yes, as far back as retention reaches |
| How is work divided? | Any worker takes the next message | Each partition belongs to one member of a group |

Kafka 4.2 made share groups production-ready. They add per-message acknowledgement on top of a topic, so Kafka can also serve as a work queue. Module 07 covers them.

---

## 2. The vocabulary

**Record.** The unit you write and read. It has an optional key, a value, a timestamp and optional headers. Kafka treats key and value as bytes; your program decides what they mean.

**Topic.** A named stream of records, for example `orders`.

**Partition.** A topic is split into partitions. Each partition is an ordered log that only grows at its end. Partitions are how Kafka spreads one topic over several servers and several readers.

**Offset.** The position of a record in its partition: 0, 1, 2 and so on. An offset means nothing without the topic and the partition. Kafka never reuses an offset, even after the record is deleted.

**Producer and consumer.** Programs that write and read records.

**Consumer group.** Consumers that share a group ID divide the partitions among themselves. Two different groups each receive all records.

**Broker.** A Kafka server that stores partitions and answers producers and consumers.

**Controller.** A Kafka server that manages the cluster metadata: which topics exist, which broker leads which partition, which brokers are alive. Several controllers form a _quorum_: a change is valid when a majority has stored it. The protocol is based on Raft and is called KRaft. One process can be both a broker and a controller, which is convenient for development.

**Replica and leader.** A partition can be stored on several brokers. One copy is the leader and handles writes; the others follow it. Module 05 covers replication.

```mermaid
flowchart TB
    subgraph T["Topic orders, 3 partitions"]
        P0["Partition 0: offsets 0, 1, 2"]
        P1["Partition 1: offsets 0, 1"]
        P2["Partition 2: empty"]
    end
    subgraph G["Group billing"]
        C1["Consumer A"]
        C2["Consumer B"]
    end
    P0 --> C1
    P1 --> C1
    P2 --> C2
```

---

## 3. The partition as a data structure

A partition needs only three pieces of state: the retained records, the **log start offset** (the oldest record still stored) and the **log end offset** (the offset the next record will get). Four rules describe it:

1. **Append** gives the record the log end offset and raises that offset by one.
2. **Fetch** takes a position and returns the following records. It changes nothing in the log.
3. **Retention** raises the log start offset. The log end offset stays.
4. A fetch below the start offset or above the end offset fails with _offset out of range_.

Because a fetch does not change the log, any number of readers can work at once, and each may go back and read again. The reader stores its own position.

<!-- algorithm: FETCH lib=../examples/lib/01-partition-log.ts#fetchRecords -->

```text
FETCH(log, position, max)
1   if position < log.start or position > log.end then
2       return OFFSET-OUT-OF-RANGE
3   batch ← empty list; next ← position
4   for each record r in log with r.offset ≥ position, in offset order do
5       // invariant: batch holds every retained record in [position, next), in order
6       if length(batch) = max then break
7       append r to batch; next ← r.offset + 1
8   return (batch, next)
```

The caller passes `next` as the position of its following fetch. A reader at the end of the log gets an empty batch and keeps its position; that is the normal waiting state, not an error.

**Optimizations:** a real broker does not scan from the beginning. It finds the file and the approximate byte position through an index, which costs a little memory and disk space ([Module 02, § 4](02-storage-segments-indexes-retention-and-compaction.md#4-finding-an-offset-the-sparse-index)). It also returns whole batches limited by bytes instead of single records, which saves round trips but means a consumer may receive records from before the requested offset and must skip them.

The implementation is [`fetchRecords`](../examples/lib/01-partition-log.ts), and [the tests](../examples/01-partition-log.test.ts) check the four rules on random input.

---

## 4. Start a cluster

The track's [docker-compose.yml](../docker-compose.yml) starts one container that is both broker and controller. Run these commands in the track directory:

```bash
docker compose up -d --wait
docker compose exec kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:19092 --list
```

Leave it running for sections 5 and 6. When you finish the module, stop it and delete its data with `docker compose down -v`.

With Podman, use `podman compose` in the same way. The broker heap is limited to 512 MiB and the container to 1 GiB, so do not forget that last step.

Three settings in that file cause most first-day problems:

**All or nothing configuration.** Without any settings, the `apache/kafka` image uses a complete default configuration. As soon as you set one `KAFKA_*` property, that default is gone and you must supply every property a node needs: its ID, roles, listeners and controller voters.

**Listeners and advertised listeners.** A client connects in two steps. It asks the bootstrap address for metadata, and the broker replies with its _advertised_ address. The client then connects to that second address.

```mermaid
sequenceDiagram
    participant C as Client on the host
    participant B as Broker
    C->>B: Metadata request to localhost:9092
    B-->>C: Leader of orders-0 is at localhost:9092 (advertised)
    C->>B: Produce to localhost:9092
```

If the broker advertised `kafka:9092`, step one would work from your laptop and step two would fail, because only the container network knows the name `kafka`. For this reason the Compose file has two listeners: `HOST` advertises `localhost:9092` to programs on your machine, and `INTERNAL` advertises `kafka:19092` to programs in containers.

**Replication of internal topics.** Kafka stores committed offsets and transaction state in its own topics. They default to three replicas, which one broker cannot provide. The Compose file lowers them to one. Never copy that to production.

---

## 5. Look around with the command-line tools

The examples below leave out the `docker compose exec kafka` prefix. The output comes from Kafka 4.4.0.

Create a topic and describe it:

```console
$ /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:19092 --create --topic orders --partitions 3 --replication-factor 1
Created topic orders.

$ /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:19092 --describe --topic orders
Topic: orders  PartitionCount: 3  ReplicationFactor: 1  Configs: min.insync.replicas=1
  Topic: orders  Partition: 0  Leader: 1  Replicas: 1  Isr: 1  Elr:  LastKnownElr:
  Topic: orders  Partition: 1  Leader: 1  Replicas: 1  Isr: 1  Elr:  LastKnownElr:
  Topic: orders  Partition: 2  Leader: 1  Replicas: 1  Isr: 1  Elr:  LastKnownElr:
```

Write five records with keys. The producer reads them from standard input:

```bash
/opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:19092 --topic orders \
  --reader-property parse.key=true --reader-property key.separator=: <<'EOF'
order-1:created
order-2:created
order-1:paid
order-3:created
order-2:cancelled
EOF
```

Read them back as the group `billing`:

```console
$ /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server kafka:19092 --topic orders --group billing --from-beginning --timeout-ms 6000 \
    --formatter-property print.key=true --formatter-property print.partition=true --formatter-property print.offset=true
Partition:0  Offset:0  order-2  created
Partition:0  Offset:1  order-3  created
Partition:0  Offset:2  order-2  cancelled
Partition:1  Offset:0  order-1  created
Partition:1  Offset:1  order-1  paid
Processed a total of 5 messages
```

Compare this with the input. Both records of `order-1` are in partition 1 and in the right order. Across partitions the order changed: `order-3 created` was written after `order-1 paid` but printed before it. The tool ends with a `TimeoutException` because `--timeout-ms` ran out; without that option it would wait for new records forever.

Now ask how far the group has read:

```console
$ /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:19092 --describe --group billing
Consumer group 'billing' has no active members.

GROUP    TOPIC   PARTITION  CURRENT-OFFSET  LOG-END-OFFSET  LAG
billing  orders  0          3               3               0
billing  orders  1          2               2               0
billing  orders  2          0               0               0
```

`CURRENT-OFFSET` is the _next_ offset the group will read, not the last one it read. **Lag** is the log end offset minus the current offset: the number of offsets still to read. It is the first number to look at when a consumer seems slow.

| Task | Tool |
| --- | --- |
| Create, describe, extend and delete topics | `kafka-topics.sh` |
| Write and read by hand | `kafka-console-producer.sh`, `kafka-console-consumer.sh` |
| Read lag, reset offsets | `kafka-consumer-groups.sh` |
| Read and change settings | `kafka-configs.sh` |
| Look inside a log file | `kafka-dump-log.sh` |
| Check the controllers | `kafka-metadata-quorum.sh` |

> [!NOTE]
> Older guides use `--property`, `--producer-property` and `--consumer-property` with the console tools. These names are deprecated. Use `--command-property` for client settings, and `--reader-property` or `--formatter-property` for the part that parses or prints records.

---

## 6. A first program

Both programs write one record and then read the topic as a new group. Stop them with Ctrl+C; a consumer normally runs forever. Install the libraries in the track directory first:

```bash
mise install && mise exec -- npm ci
(cd examples/python && mise exec -- uv sync)
```

In TypeScript with `@platformatic/kafka`, saved as `first.ts` and started with `mise exec -- node first.ts`:

```ts
import { Consumer, Producer, stringDeserializers, stringSerializers } from '@platformatic/kafka';

const bootstrapBrokers = ['localhost:9092'];

const producer = new Producer({
  clientId: 'shop',
  bootstrapBrokers,
  serializers: stringSerializers,
});
await producer.send({
  messages: [{ topic: 'orders', key: 'order-1', value: 'created' }],
});
await producer.close();

const consumer = new Consumer({
  clientId: 'billing-1',
  groupId: 'billing-node',
  bootstrapBrokers,
  deserializers: stringDeserializers,
});
const stream = await consumer.consume({
  topics: ['orders'],
  mode: 'committed',
  fallbackMode: 'earliest',
});
process.once('SIGINT', () => void consumer.close(true));

for await (const record of stream) {
  console.log(record.partition, record.offset, record.key, record.value);
}
```

And in Python with `confluent-kafka`, which wraps the C library librdkafka. Save it as `examples/python/first.py`, change to that directory and run `mise exec -- uv run first.py`:

```python
from confluent_kafka import Consumer, Producer

producer = Producer({"bootstrap.servers": "localhost:9092"})
producer.produce("orders", key="order-1", value="created")
producer.flush(10)  # produce() only queues; without flush the program may exit first

consumer = Consumer(
    {"bootstrap.servers": "localhost:9092", "group.id": "billing-python", "auto.offset.reset": "earliest"}
)
consumer.subscribe(["orders"])
try:
    while True:
        message = consumer.poll(1.0)
        if message is None:
            continue
        if message.error():
            raise RuntimeError(message.error())
        print(message.partition(), message.offset(), message.key().decode(), message.value().decode())
finally:
    consumer.close()
```

Both programs close the consumer on Ctrl+C; Python also prints a `KeyboardInterrupt`, which is harmless here. This tells the group that the member has left. A process that is killed without it stays a member until its session expires, 45 seconds in Java and librdkafka and one minute in the Node.js client, and a restarted program receives nothing until then.

Run one of them a second time. It prints only the new record, because the group has **committed** its offset: it stored its position in Kafka and continues there. Both clients do this automatically by default. Module 04 shows why that can lose or repeat work.

A new group has no committed offset. A setting decides where it starts:

| Client | Start at the oldest record | Default | Stop with an error |
| --- | --- | --- | --- |
| Java | `auto.offset.reset=earliest` | `latest`, the end of the log | `none` |
| librdkafka | `auto.offset.reset=earliest` | `latest` | `error` |
| `@platformatic/kafka` | `mode: 'committed'` with `fallbackMode: 'earliest'` | `mode: 'latest'` | `fallbackMode: 'fail'` |

With the default, a new group sees nothing that was written before it joined. Note the difference in the Node.js client: `mode: 'earliest'` or `'latest'` ignores the committed offset and starts there every time.

The live tests in [examples/integration](../examples/integration/01-first-cluster.test.ts) run the model from section 3 against the broker: two groups read the same records, and deleted offsets are not reused.

---

## 7. Order and the number of partitions

Kafka guarantees order **inside one partition only**. Records with the same key go to the same partition as long as the number of partitions stays the same and all producers use the same partitioning function ([Module 03, § 2](03-producers-partitioning-batching-and-idempotence.md#2-choosing-a-partition)). So choose the key by asking: which records must stay in order relative to each other? For orders the answer is usually the order ID.

The number of partitions limits parallel work. In a consumer group each partition has at most one reader, so with three partitions a fourth consumer has nothing to do.

You can add partitions later, but you cannot remove them:

```console
$ /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:19092 --alter --topic orders --partitions 2
Error while executing topic command : The topic orders currently has 3 partition(s); 2 would not be an increase.
```

Adding partitions also has a price: the key-to-partition mapping changes, so new records of an old key may land in another partition than its earlier records. Start with enough partitions for the consumers you expect in the next year or two, not for the largest number you can imagine. Each partition costs open files, memory and work during failover.

---

## 8. When to use Kafka

**A good fit:**

- several independent systems need the same events;
- a consumer must be able to re-read history, for example to rebuild a search index;
- the write rate is high and records can be processed in per-key order;
- you process streams continuously, with windows and joins.

**A poor fit:**

- a request needs an answer now; use HTTP or gRPC;
- a few background jobs in an application that already has a database; a job table is simpler to run;
- you need to look up single records by key; Kafka has no such index;
- messages need individual priorities or arbitrary delays; Kafka reads in log order.

---

## 9. Then vs now

| Topic | Then | Now (4.4) | What to do |
| --- | --- | --- | --- |
| Cluster metadata | ZooKeeper, a separate system | KRaft controllers inside Kafka; ZooKeeper mode was removed in 4.0 | Move a ZooKeeper cluster to KRaft on 3.9 first, then upgrade |
| Java version | Java 8 or 11 | Brokers and tools need Java 17, clients Java 11 | Upgrade the runtime before the broker |
| Old clients | Any client since 0.8 could connect | Brokers since 4.0 refuse protocol versions older than Kafka 2.1 | Check client versions before a broker upgrade |
| Work queues | One partition per worker, or another product | Share groups | See Module 07 |

KRaft replaced ZooKeeper for two reasons. There is one system less to install, secure and monitor. And the standby controllers follow the metadata log all the time, so a new active controller has the metadata in memory and takes over quickly, while the old one first had to load it from ZooKeeper.

If a tutorial contains `--zookeeper` or a `zookeeper` container, it describes a version that no longer receives releases.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The client connects, then times out**

- **Naive assumption / failure mode:** A developer opens port 9092 of a container, sees that the port answers, and concludes that the broker is reachable.
- **Mechanism and observable signal:** The port serves the metadata request, but the broker advertises a name that only its own network resolves; the client logs a failure for a host that appears nowhere in its configuration, such as `kafka:9092`.
- **Production practice and trade-off:** Define one listener per network path and advertise the address that path can reach; each extra listener needs its own port, security setting and firewall rule.

**Case 2: Analytics starts on Monday and misses the weekend**

- **Naive assumption / failure mode:** A team deploys a new consumer group and expects it to read everything in the topic.
- **Mechanism and observable signal:** A group without a committed offset starts at the end by default; `kafka-consumer-groups.sh` shows zero lag although the service has processed nothing.
- **Production practice and trade-off:** Decide the start position explicitly for every new group and test it against a topic that already has data; starting from the beginning replays all retained records, so the consumer must be able to handle the load and the repeated effects.

## Expert and Niche Boundary Cases

- **Position lost to retention — Trigger:** a consumer is stopped longer than the retention period and its next offset is deleted. **Observable signal:** the fetch answers _offset out of range_, and the client jumps to the position its reset policy gives. **Blast radius:** the deleted records are lost in any case; with `earliest` the group continues at the oldest record that is left, with `latest` it also skips everything that is still stored. **Decision/containment rule:** alert when lag in time passes half of the retention time, and choose the setting that stops with an error where silent skipping is not acceptable ([§ 6](#6-a-first-program)). Proof: [`../examples/01-partition-log.test.ts`](../examples/01-partition-log.test.ts) › `"retention moves the start offset and a slow reader gets offset-out-of-range"` — a position below the start offset or above the end offset is refused.
- **Empty fetch at the end — Trigger:** a consumer reaches the log end offset. **Observable signal:** fetches return no records and the position does not move. **Blast radius:** code that treats an empty result as the end of the stream stops consuming for good. **Decision/containment rule:** treat empty fetches as normal; a batch job must record the end offset at its start and stop there. Proof: [`../examples/01-partition-log.test.ts`](../examples/01-partition-log.test.ts) › `"a reader at the end offset gets no records and keeps its position"` — the next position equals the requested one.
- **Typo creates a topic — Trigger:** `auto.create.topics.enable` keeps its default `true` and a client uses a misspelled topic name. **Observable signal:** no error; a new topic appears with the broker's default of one partition. **Blast radius:** records go where nobody reads them. **Decision/containment rule:** turn automatic creation off and create topics in reviewed configuration. Proof: non-executable — the track's broker has automatic creation turned off on purpose.

## Continuity

- **Next module:** [Module 02: Storage: Segments, Indexes, Retention and Compaction](02-storage-segments-indexes-retention-and-compaction.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 1 of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 10](../../../architecture/distributed-systems/modules/10-messaging-logs-and-delivery-semantics.md#3-delivery-semantics-and-exactly-once-processing) owns the general theory of messaging logs and delivery guarantees. This track explains everything you need for Kafka.

---

## Interview Drill

<details><summary>1. How does reading from Kafka differ from reading from a classic queue?</summary>

A Kafka read does not change the log. Records stay until retention removes them, and each group stores its own offset per partition. A classic queue removes a message once it is acknowledged, so a second system needs its own copy. See [§ 1](#1-the-problem-kafka-solves).
</details>

<details><summary>2. Does Kafka guarantee message order?</summary>

Only within one partition. Records with the same key normally share a partition, so they stay in order. Order across partitions is not defined. See [§ 7](#7-order-and-the-number-of-partitions).
</details>

<details><summary>3. A topic has six partitions and a group has eight consumers. What happens?</summary>

Six consumers get one partition each and two are idle. They act as spares and take over if another member fails. To use all eight, the topic needs more partitions, or the work must be divided inside the consumers. See [§ 7](#7-order-and-the-number-of-partitions).
</details>

<details><summary>4. A client reaches the bootstrap server but cannot produce. What do you check first?</summary>

The advertised listeners. The bootstrap address only delivers metadata; the client then connects to the address the broker advertises. If the client's network cannot reach or resolve it, producing fails. See [§ 4](#4-start-a-cluster).
</details>

<details><summary>5. What does a lag of 500 on one partition tell you, and what does it not tell you?</summary>

The group's next offset is 500 behind the log end. It does not tell you how old the data is: 500 records can be one second or one day. You also need the trend and the time lag. On compacted topics, some of those offsets may no longer hold a record. See [§ 5](#5-look-around-with-the-command-line-tools).
</details>

<details><summary>6. What replaced ZooKeeper, and why?</summary>

KRaft: a quorum of Kafka controllers that stores the metadata in a replicated log. It removes a second system to run and secure, and a new controller already has the metadata in memory, so failover is quicker. ZooKeeper mode was removed in 4.0. See [§ 9](#9-then-vs-now).
</details>

<details><summary>7. When would you advise a team not to use Kafka?</summary>

When they need request and response, a small number of background jobs next to an existing database, lookups by key, or per-message priorities. Kafka brings a cluster to operate, and that cost needs a reason such as several independent consumers, replay or high throughput. See [§ 8](#8-when-to-use-kafka).
</details>

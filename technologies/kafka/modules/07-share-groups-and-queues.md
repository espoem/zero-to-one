# Module 07 — Share Groups and Queues

A consumer group gives each partition to one member. That keeps the order and limits the number of workers. A share group does the opposite: many workers share the records of a partition, and each record is confirmed on its own. It turns a topic into a queue.

**After this module you can:**

- decide between a consumer group and a share group;
- follow a record from its first delivery to its end;
- write a worker that accepts, releases, rejects and renews;
- send records that always fail to a dead-letter topic;
- name what you give up.

**You need:** [Module 04](04-consumers-groups-offsets-and-rebalancing.md). Share groups are ready for production since Kafka 4.2; dead-letter topics for them need `share.version` 2, which our 4.4 broker has.

---

## 1. When a consumer group does not fit

Take a topic with jobs that last from one second to one minute, such as converting videos. A consumer group has three problems with it:

- With six partitions, only six workers can be busy.
- One long job holds up every job behind it in the same partition, although other workers are free.
- One committed offset per partition cannot say "42 is done, 41 is not". You need a tracker ([Module 04, § 4](04-consumers-groups-offsets-and-rebalancing.md#4-processing-records-in-parallel)).

A share group solves all three. The price is the order.

|                         | Consumer group              | Share group                     |
| ----------------------- | --------------------------- | ------------------------------- |
| A partition goes to     | one member                  | several members                 |
| Useful members          | at most one per partition   | more than partitions            |
| Progress                | one offset per partition    | state of each record            |
| Order                   | within a partition          | none                            |
| Failed record           | you handle it               | delivered again, with a counter |
| Exactly-once processing | with transactions           | no                              |
| Typical use             | event streams, state, joins | independent jobs                |

Both kinds can read the same topic at the same time, under different group IDs. The topic itself does not change.

---

## 2. A worker

This is the core of a worker. `convert` and `isPermanent` stand for your own code. The three answers mean "done", "try again" and "never again"; [§ 3](#3-the-life-of-a-record) explains them.

```ts
const consumer = new ShareConsumer({
  clientId: 'converter',
  groupId: 'converters',
  bootstrapBrokers: ['localhost:9092'],
  deserializers: stringDeserializers,
  acknowledgementMode: 'explicit',
});
const stream = await consumer.consume({ topics: ['videos'] });

for await (const message of stream) {
  try {
    await convert(message.value);
    message.acknowledge('accept');
  } catch (error) {
    message.acknowledge(isPermanent(error) ? 'reject' : 'release');
  }
}
```

If two instances run, both get jobs from the same partition. The worker assumes that a job ends within 30 seconds; longer jobs must renew their lock ([§ 3](#3-the-life-of-a-record)).

Two settings surprise people:

- **Acknowledgement mode.** The default of `@platformatic/kafka` is `implicit`: the client marks a record as accepted when your loop receives it, and sends that with its next request. If the work then fails, the record is lost for the group. Use `explicit` for real work.
- **Start position.** A new share group starts at the end of the log. The setting belongs to the group and lives on the broker, so the client cannot change it. Set it before the first start, because a later change does not move a group that already has a position:

```sh
kafka-configs.sh --bootstrap-server localhost:9092 --alter \
  --entity-type groups --entity-name converters \
  --add-config share.auto.offset.reset=earliest
```

In Python, `confluent-kafka` offers a `ShareConsumer`, and Java has `KafkaShareConsumer`.

---

## 3. The life of a record

The broker that leads a partition keeps the state of its records for each share group:

```mermaid
stateDiagram-v2
    [*] --> Available
    Available --> Acquired: delivered, counter + 1
    Acquired --> Acknowledged: accept
    Acquired --> Archived: reject
    Acquired --> Available: release or lock expired, below the limit
    Acquired --> Archived: release or lock expired, limit reached
    Acquired --> Acquired: renew
    Acknowledged --> [*]
    Archived --> [*]
```

A delivery locks the record for one member, for 30 seconds by default. The member can give one of four answers, or none:

| Answer  | Meaning                                | Use it when                         |
| ------- | -------------------------------------- | ----------------------------------- |
| accept  | Done                                   | the work succeeded                  |
| release | Give it to someone again               | the error may go away               |
| reject  | Never deliver it again                 | the record itself is broken         |
| renew   | Extend the lock                        | the work takes longer than the lock |
| nothing | The lock expires, then as with release | the worker crashed                  |

Each delivery raises a counter. After the fifth failed delivery (`share.delivery.count.limit`), the broker archives the record. A broken record can therefore not block the group forever.

<!-- algorithm: ACQUIRE lib=../examples/lib/07-share-partition.ts#SharePartition -->

```text
ACQUIRE(records, start, member, max, now)
1   for each acquired record whose lock ended at or before now do
2       if its counter has reached the delivery limit then archive it
3       else make it available
4   room ← min(max, lockLimit − number of acquired records)
5   result ← empty list
6   for offset ← start to the end of records while size(result) < room do
7       // invariant: every record before start is acknowledged or archived
8       if records[offset] is available then
9           lock it for member until now + lockDuration
10          increase its counter and append it to result
11  return result
```

`max` is the number of records the member asked for. `lockLimit` is the highest number of records in one partition that members may hold at the same time ([§ 5](#5-limits-and-settings)).

**Optimizations:** `start` moves forward past finished records, so the broker keeps state only for a window of the log and not for the entire partition; the price is a limit on that window. The broker also stores one state for a whole batch as long as all its records share it. Our version keeps one entry for each record and scans them, which is simple and too slow for large partitions.

An answer counts only if the member still holds the lock. If a worker needs 40 seconds and does not renew, another worker already has the record, and the late `accept` is refused. Both have done the work. Share groups deliver **at least once**, so the work must tolerate repetition ([Module 04, § 3](04-consumers-groups-offsets-and-rebalancing.md#3-make-repetition-harmless)).

The [implementation](../examples/lib/07-share-partition.ts) (ports: [Python](../examples/python/lib/share_partition.py), [Scala](../examples/scala/lib/SharePartition.scala)) has property tests and a [TLA-ts specification](../examples/tla/07-share-partition.tla.ts) with two rules: only the last reader of a record can accept it, and no record is delivered more often than the limit allows. It covers two records, two members and three ticks of time. Renewed locks, batches and a change of the leader are not part of it.

---

## 4. Records that always fail

Without further settings an archived record disappears from the view of the group. Nobody is told. It is still in the topic, but you would have to search for it. Since `share.version` 2 the broker can write it to a **dead-letter topic**:

```sh
kafka-topics.sh --bootstrap-server localhost:9092 --create --topic dlq.videos \
  --config errors.deadletterqueue.group.enable=true
kafka-configs.sh --bootstrap-server localhost:9092 --alter \
  --entity-type groups --entity-name converters \
  --add-config errors.deadletterqueue.topic.name=dlq.videos,errors.deadletterqueue.copy.record.enable=true
```

- The topic must carry `errors.deadletterqueue.group.enable=true`. This protects ordinary topics from a typing error.
- The names begin with `dlq.` unless you change the broker setting `errors.deadletterqueue.topic.name.prefix`.
- Without `copy.record.enable` the dead letter holds only headers with the topic, partition and offset of the original. Once retention removes the original, the content is gone.

The live test sends `good`, `poison` and `fine` to a group with a limit of three. The worker releases `poison` each time. It sees it with the counters 1, 2 and 3; then the record appears in the dead-letter topic. The two others are delivered once.

Compare this with [Module 04, § 7](04-consumers-groups-offsets-and-rebalancing.md#7-a-record-that-always-fails), where your own code has to do all of it. The warning from there still applies: if a database is down, `release` uses up the attempts of every record within seconds. Stop reading instead. Waiting before the release helps only as long as you renew the lock.

---

## 5. Limits and settings

All of these belong to the group and are set with `kafka-configs.sh --entity-type groups`:

| Setting | Default | Meaning |
| --- | --- | --- |
| `share.auto.offset.reset` | `latest` | Where a new group starts |
| `share.record.lock.duration.ms` | 30000 (30 s) | Time to answer; the broker accepts 15000 to 60000 |
| `share.delivery.count.limit` | 5 | Deliveries before the record is archived |
| `share.partition.max.record.locks` | 2000 | Records per partition that members hold at the same time |
| `share.isolation.level` | `read_uncommitted` | Also delivers records of aborted transactions |

**The lock limit is back pressure.** If 2,000 records of a partition are locked, nobody gets more until some are finished. The group looks idle although there is work.

**Batches spread unevenly.** The broker prefers to hand out whole batches. If a producer packs 500 jobs into one batch, one worker may get all of them. For long jobs, lower the batch size of the producer. A lower limit in the consumer does not split a batch by itself; Java can ask for that with `share.acquire.mode=record_limit`.

**Look at a group:**

```sh
kafka-share-groups.sh --bootstrap-server localhost:9092 --describe --group converters
```

```text
GROUP       TOPIC   PARTITION  START-OFFSET  LAG
converters  videos  0          18            0
```

`START-OFFSET` is the first unfinished record, not the number of finished ones. The state is stored in the internal topic `__share_group_state`. Like the other internal topics it wants three replicas; our compose file sets `share.coordinator.state.topic.replication.factor` to 1.

### Then vs now

| Version   | State of share groups                                         |
| --------- | ------------------------------------------------------------- |
| up to 3.9 | None. Teams added partitions, or used another broker for jobs |
| 4.0       | Early access, not for production                              |
| 4.1       | Preview                                                       |
| 4.2       | Ready for production, with `renew`                            |
| 4.4       | Dead-letter topics (`share.version` 2)                        |

---

## 6. Choosing

```mermaid
flowchart TD
    Q1{"Does the order of related records matter?"} -->|"yes"| CG["Consumer group"]
    Q1 -->|"no"| Q2{"Do you need exactly-once processing in Kafka?"}
    Q2 -->|"yes"| CG
    Q2 -->|"no"| Q3{"Are jobs slow or very uneven?"}
    Q3 -->|"yes"| SG["Share group"]
    Q3 -->|"no"| CG
```

A share group is not a full replacement for a queue system such as RabbitMQ. It has no priorities and no delay for a single message. A released record comes back at once.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Jobs disappear when a worker fails**

- **Naive assumption / failure mode:** A team starts with the short example of the client and keeps implicit acknowledgement.
- **Mechanism and observable signal:** The client accepts each record that the loop has received, whatever happens to the work; failed conversions are never repeated, the lag is zero and the delivery counter is always 1.
- **Production practice and trade-off:** Use explicit acknowledgement and accept only after success; a crash then repeats a job, so its output must be safe to write twice.

**Case 2: Successful jobs are declared failed**

- **Naive assumption / failure mode:** Jobs take up to 45 seconds and the lock keeps its default of 30.
- **Mechanism and observable signal:** Each lock expires before the job ends, so every `accept` is refused and the next worker starts the same job; after five runs the record is archived although each run succeeded.
- **Production practice and trade-off:** Raise the lock to 60 seconds, or renew it at regular intervals while the job runs; a worker that hangs but still renews keeps its record, so give each job its own time limit.

**Case 3: An outage empties the queue**

- **Naive assumption / failure mode:** The worker releases a record on every error.
- **Mechanism and observable signal:** The storage service is down for one minute; each record comes back at once, uses up five attempts and is archived, and the queue looks perfectly processed.
- **Production practice and trade-off:** Pause the worker while a dependency is down and release only single failures; the lag grows during the outage, which is the correct signal.

## Expert and Niche Boundary Cases

- **The late accept — Trigger:** a worker answers after its lock has expired. **Observable signal:** the broker refuses the acknowledgement, and another member processes the record. **Blast radius:** the work is done twice. **Decision/containment rule:** renew before the lock ends and treat the refusal as normal. Proof: [`../examples/07-share-groups.test.ts`](../examples/07-share-groups.test.ts) › `"an acknowledgement after the lock expired is refused"` — the first member gets `false`, the second one `true`.
- **A full window — Trigger:** many records are locked and none is finished. **Observable signal:** workers get nothing, and the end offset grows. **Blast radius:** one partition stands still for the entire group. **Decision/containment rule:** find the workers that hold records before you raise `share.partition.max.record.locks`. Proof: [`../examples/07-share-groups.test.ts`](../examples/07-share-groups.test.ts) › `"unfinished records use up the lock limit and stop the partition"` — with a limit of two, the third record waits for the first answer.
- **Retried records change the order — Trigger:** a record is released while later ones are being processed. **Observable signal:** offset 0 arrives after offset 1. **Blast radius:** "last write wins" updates end with the old value. **Decision/containment rule:** use share groups only for independent records. Proof: [`../examples/07-share-groups.test.ts`](../examples/07-share-groups.test.ts) › `"a released record is delivered again after later records"` — offset 0 comes back with counter 2 after offset 1.
- **Aborted records reach the workers — Trigger:** a transactional producer writes to a topic that a share group reads. **Observable signal:** workers process records of transactions that were aborted. **Blast radius:** jobs run for events that never happened. **Decision/containment rule:** set `share.isolation.level=read_committed` for the group. Proof: non-executable — `read_uncommitted` is the documented default of this group setting; our live tests use plain records.

## Continuity

- **Previous module:** [Module 06: Transactions and Exactly-Once Processing](06-transactions-and-exactly-once-processing.md)
- **Next module:** [Module 08: Schemas](08-schemas-avro-protobuf-and-json-schema.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 7 of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 10](../../../architecture/distributed-systems/modules/10-messaging-logs-and-delivery-semantics.md#3-delivery-semantics-and-exactly-once-processing) owns the general theory of delivery semantics.

---

## Interview Drill

<details><summary>1. How does a share group differ from a consumer group?</summary>

Several members read the same partition, and each record is confirmed on its own. There can be more members than partitions. The group gives no order and no exactly-once processing. See [§ 1](#1-when-a-consumer-group-does-not-fit).
</details>

<details><summary>2. A worker crashes while it holds a record. What happens?</summary>

Its lock expires, after 30 seconds by default. The record becomes available and goes to another member with a higher delivery counter. If the limit is reached, it is archived. See [§ 3](#3-the-life-of-a-record).
</details>

<details><summary>3. Release or reject?</summary>

Release if another attempt may succeed. Reject if the record can never be processed. A reject ends the record at once and saves the remaining attempts. See [§ 3](#3-the-life-of-a-record).
</details>

<details><summary>4. What does a share group guarantee about duplicates?</summary>

At least once, if you acknowledge explicitly after the work. A worker can finish the job and lose its lock before the answer arrives, and then a second worker repeats it. The work must therefore tolerate repetition. With implicit acknowledgement a failed job can be lost. See [§ 3](#3-the-life-of-a-record).
</details>

<details><summary>5. Where do records go after the last attempt?</summary>

They are archived: the group does not see them again, but they stay in the topic until retention. With `errors.deadletterqueue.topic.name` set, the broker also writes a dead letter. It contains the original key and value only if you turn on copying. See [§ 4](#4-records-that-always-fail).
</details>

<details><summary>6. Ten workers, one busy, nine idle. Why?</summary>

The broker prefers to hand out whole batches, so one worker may have received a large one. Other causes are a full lock window, or simply too few records. Make the batches of the producer smaller and look at the unfinished records. See [§ 5](#5-limits-and-settings).
</details>

<details><summary>7. When would you still choose another message broker?</summary>

When you need priorities, a delay for single messages or complex routing. Share groups have none of these. See [§ 6](#6-choosing).
</details>

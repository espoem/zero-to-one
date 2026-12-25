# Module 04 — Consumers: Groups, Offsets and Rebalancing

A consumer reads records and remembers how far it got. Both parts look simple. Most lost and repeated work in Kafka systems comes from the second one.

**After this module you can:**

- choose the moment of the commit and say what a crash then does;
- make repeated processing harmless;
- process records in parallel without committing too much;
- explain a rebalance in the classic and in the new protocol, and avoid needless ones;
- handle a record that always fails.

**You need:** [Module 01](01-event-log-first-cluster-and-tools.md). [Module 03, § 4](03-producers-partitioning-batching-and-idempotence.md#4-acknowledgements-retries-and-idempotence) explains where duplicates in the topic come from.

---

## 1. The read loop

A consumer asks the broker for records again and again:

1. fetch records from the assigned partitions, starting at the current **position**;
2. hand them to your code;
3. **commit** the position, so that a restarted consumer knows where to continue.

The position lives in the memory of the consumer. The committed offset lives in Kafka, in the internal topic `__consumer_offsets`, one value for each group, topic and partition. It is the _next_ offset to read, so after record 41 you commit 42. A new group has no committed offset. `auto.offset.reset` (in `@platformatic/kafka` `fallbackMode`) then decides where it starts; the default is the end of the log, and the examples here choose `earliest` ([Module 01, § 6](01-event-log-first-cluster-and-tools.md#6-a-first-program)).

The broker answers a fetch when it has enough data or when the waiting time is over:

| Setting (Java)              | Default | Meaning                                            |
| --------------------------- | ------: | -------------------------------------------------- |
| `fetch.min.bytes`           |       1 | Answer as soon as this much data exists            |
| `fetch.max.wait.ms`         |     500 | Answer after this time in any case                 |
| `max.partition.fetch.bytes` |   1 MiB | Limit for one partition                            |
| `fetch.max.bytes`           |  50 MiB | Limit for the entire answer                        |
| `max.poll.records`          |     500 | How many of the fetched records one `poll` returns |

`max.poll.records` does not change what travels over the network. The client keeps the rest in memory. To reduce the load on the brokers, raise `fetch.min.bytes`.

---

## 2. When to commit

A crash can happen between any two steps. The order of processing and commit decides what it does:

```mermaid
flowchart TB
    subgraph A["Commit first: at most once"]
        A1["Read 41"] --> A2["Commit 42"] --> A3["Crash"] --> A4["Restart at 42<br/>record 41 is lost"]
    end
    subgraph B["Process first: at least once"]
        B1["Read 41"] --> B2["Process 41"] --> B3["Crash"] --> B4["Restart at 41<br/>record 41 is processed again"]
    end
```

There is no third order that avoids both. Exactly-once results need more: either processing that tolerates repetition (next section) or a transaction that contains the result and the offset together (Module 06). For nearly all services the right choice is: **process first, then commit, and make repetition harmless.**

**Automatic commits differ between clients.** All three commit automatically by default, but they do not commit the same thing:

| Client | What the automatic commit covers | After a crash |
| --- | --- | --- |
| Java | Records returned by earlier `poll` calls; the commit happens inside a later `poll` | Repeats records, if you finish each batch before the next `poll` |
| librdkafka | Records handed to your program, by a background thread every 5 seconds | Can lose the record you were working on |
| `@platformatic/kafka` | Records the client has _fetched_, even if your program has not seen them | Can lose everything in the client's buffer |

The last row is easy to prove. A [live test](../examples/integration/04-consumers.test.ts) writes 20 records, reads one and looks at the committed offset. It is already 20.

So commit yourself when the work matters:

```ts
const stream = await consumer.consume({
  topics: ['orders'],
  mode: 'committed',
  fallbackMode: 'earliest',
  autocommit: false,
});
for await (const message of stream) {
  await handle(message);
  await message.commit();
}
```

```python
consumer = Consumer(
    {
        "bootstrap.servers": "localhost:9092",
        "group.id": "billing",
        "auto.offset.reset": "earliest",
        "enable.auto.offset.store": False,  # the background commit covers only what we store
    }
)
consumer.subscribe(["orders"])
try:
    while running:
        message = consumer.poll(1.0)
        if message is None:
            continue
        if message.error():
            raise KafkaException(message.error())
        handle(message)
        consumer.store_offsets(message)
finally:
    consumer.close()  # commits what is stored and leaves the group
```

The Python version keeps the cheap background commit and controls only _what_ it covers. A commit after every record costs a round trip each time. Committing every hundred records or every second is usually fine; it only means that a crash repeats up to that much work.

---

## 3. Make repetition harmless

With at-least-once processing each record may arrive twice. Three ways to cope, from the simplest:

**Set, do not add.** `UPDATE orders SET status = 'paid'` gives the same result after the second run. `balance = balance - 10` does not.

**Remember what you have handled.** Store the ID of the event in the same database transaction as its effect:

```sql
CREATE TABLE handled_events (event_id text PRIMARY KEY);

WITH first_time AS (
  INSERT INTO handled_events (event_id) VALUES ('order-1:paid')
  ON CONFLICT DO NOTHING
  RETURNING event_id
)
UPDATE accounts SET balance = balance - 10
WHERE id = 7 AND EXISTS (SELECT 1 FROM first_time);
```

This is PostgreSQL. The primary key makes the second insert do nothing, so the update finds no row in `first_time`. Both changes happen together or not at all. A separate "have I seen this?" query before the update is not enough, because two consumers can ask at the same time. That happens when a partition moves to another member while the old one is still working ([§ 5](#5-dividing-partitions-rebalancing)).

**Pass the ID on.** If the effect is a call to another service, send the event ID as its idempotency key. If that service has none, you must decide which is worse, a missing or a repeated call.

Use an ID that belongs to the business event. Topic, partition and offset also identify a record, but a producer that sends the same event twice creates two offsets.

---

## 4. Processing records in parallel

One slow external call per record limits a partition to one call at a time. Working on several records of a partition at once is faster, but then they finish out of order, and a commit always covers _everything below_ the committed offset. If record 12 is finished and record 10 is still running, committing 13 would give up record 10 after a crash.

The safe position is the first record that is not finished, or one past the last record if all are finished. It starts at the offset where the consumer began to read:

<!-- algorithm: COMMIT-POSITION lib=../examples/lib/04-commit-tracker.ts#CommitTracker -->

```text
COMMIT-POSITION(pending, position, offset)
1   mark offset as done in pending
2   while pending is not empty and its first record is done do
3       // invariant: every record below position has been handled
4       position ← first(pending).offset + 1
5       remove the first record from pending
6   return position
```

`pending` holds the records in progress in offset order. Each record enters and leaves it once, so all removals together are linear.

**Optimizations:** the tracker commits one number for each partition instead of a state for each record, which is all Kafka can store for a consumer group; the price is that one slow record holds the commit back and a crash repeats all finished records after it. Our version looks up a finished record by scanning the list, which is fine for tens of records in progress; for thousands, use a map from offset to entry and pay with some memory.

The [implementation](../examples/lib/04-commit-tracker.ts) (ports: [Python](../examples/python/lib/commit_tracker.py), [Scala](../examples/scala/lib/CommitTracker.scala)) has property tests and a [TLA-ts specification](../examples/tla/04-commit-tracker.tla.ts) that covers all orders in which four records can start and finish. It does not model rebalances.

In practice:

- limit the records in progress, otherwise memory grows while one record is stuck;
- keep records with the same key in order: give each worker a fixed share of the keys;
- `@platformatic/kafka` has this built in as `stream.process(handler, { concurrency: 16, ordering: 'key' })`, which requires `autocommit: false`;
- if order does not matter at all, share groups (Module 07) acknowledge single records.

---

## 5. Dividing partitions: rebalancing

When a member joins, leaves or dies, or when a topic gets new partitions, the group divides the partitions again. This is a **rebalance**. A broker called the **group coordinator** manages it.

### Assignment strategies

**Range** sorts the members and gives each a consecutive block of every topic. Members then own the same partition numbers in all topics, which you need if you join two topics by key. The weakness: with 10 topics of 3 partitions and 2 members, the first member gets the extra partition each time, 20 against 10.

<!-- algorithm: RANGE-ASSIGN lib=../examples/lib/04-assignors.ts#rangeAssign -->

```text
RANGE-ASSIGN(members, partitions)
1   sort members; next ← 0
2   share ← ⌊partitions / length(members)⌋; remainder ← partitions mod length(members)
3   for i ← 1 to length(members) do
4       // invariant: partitions 0 to next − 1 each have exactly one owner
5       count ← share + (1 if i ≤ remainder else 0)
6       give partitions next to next + count − 1 to members[i]
7       next ← next + count
```

**Optimizations:** each member can compute the result alone from the sorted list, so no state is stored; the price is that a new member shifts the blocks of others.

**Sticky** assignment also balances, but keeps as many partitions as possible where they are. This matters because a moved partition costs time: the new owner has empty caches and must load its state.

<!-- algorithm: STICKY-ASSIGN lib=../examples/lib/04-assignors.ts#stickyAssign -->

```text
STICKY-ASSIGN(previous, members, partitions)
1   sort members by the number of partitions they own, largest first
2   for i ← 1 to length(members) do
3       quota ← ⌊partitions / length(members)⌋ + (1 if i ≤ partitions mod length(members) else 0)
4       // invariant: no member keeps more than its quota
5       members[i] keeps its first quota partitions from previous
6   free ← all partitions without an owner
7   for each member below its quota do
8       move partitions from free to the member until the quota is reached
9   // invariant: every partition has exactly one owner, and shares differ by at most one
```

**Optimizations:** members with the most partitions get the larger quotas, so they give up fewer; this needs one sort. The real assignors also handle several topics and different subscriptions per member, and they prefer replicas in the same rack, which makes them much more complex.

With 6 partitions and a third member joining two others, sticky moves 2 partitions and range moves 3. The [code](../examples/lib/04-assignors.ts) (ports: [Python](../examples/python/lib/assignors.py), [Scala](../examples/scala/lib/Assignors.scala)) and its tests handle one topic.

### Classic and new protocol

There are two ways to move partitions. In an **eager** rebalance every member gives up all its partitions before anyone gets new ones. In a **cooperative** one members give up only what moves. In the consumer protocol the coordinator answers each heartbeat with the partitions that member should own:

```mermaid
sequenceDiagram
    participant A as Member A
    participant G as Group coordinator
    participant B as Member B (new)
    Note over A,B: New protocol, KIP-848
    B->>G: heartbeat: I want to join
    G-->>B: nothing yet
    A->>G: heartbeat: I own 0 1 2 3
    G-->>A: keep only 0 and 1
    A->>G: heartbeat: I own 0 1
    G-->>A: confirmed
    B->>G: heartbeat
    G-->>B: you now own 2 and 3
```

|  | Classic protocol | Consumer protocol (KIP-848) |
| --- | --- | --- |
| Setting | `group.protocol=classic`, still the default in 4.4 | `group.protocol=consumer` |
| Who computes the assignment | One of the consumers | The broker: `uniform` (default; balanced and sticky) or `range` |
| What a change stops | With `range`: all members give up everything and wait. With `cooperative-sticky`: only moved partitions | Only moved partitions |
| Waiting | All members must meet at the same point | Only for the previous owner of a moved partition |
| Heartbeat and session time | Set in the client | Set on the broker |

A [live test](../examples/integration/04-consumers.test.ts) starts one member with four partitions, adds a second and waits until each owns two.

**Migration.** Restart the members one by one with the new setting. The coordinator converts the group at the first new member and translates for the old ones. Remove `partition.assignment.strategy`, `session.timeout.ms` and `heartbeat.interval.ms`; they do not apply to the new protocol. To go back, restart the members with `classic`. The group is converted back when the last member with the new protocol has left.

---

## 6. Staying in the group

The coordinator removes a member for two different reasons:

| Reason | Setting | Default | Typical cause |
| --- | --- | --: | --- |
| No heartbeat | `session.timeout.ms` | 45 s | Process or network is dead |
| No new `poll` (Java, librdkafka) | `max.poll.interval.ms` | 5 min | Your code is too slow or stuck |

The second one surprises people. The process lives, heartbeats arrive, but one batch takes six minutes. The coordinator gives the partitions to another member, which processes the same records. The slow member then fails to commit. If this repeats, the group makes no progress at all.

Remedies, in this order: make the work faster or parallel ([§ 4](#4-processing-records-in-parallel)), reduce the number of records per batch (`max.poll.records` in Java, the argument of `consume` in Python), and only then raise the interval. A higher interval means that a truly stuck consumer stays unnoticed for longer.

**Restarts.** A consumer that closes properly leaves the group at once and its partitions move. During a rolling deployment of ten members this can cause many rebalances. **Static membership** avoids them: give each member a fixed `group.instance.id`. It may then disappear for up to the session timeout and gets the same partitions back. Until it returns, nobody reads them, even after a clean shutdown. If your restarts take longer than the timeout and you raise it, real crashes stay unnoticed for longer as well.

**React when partitions move.** Clients call a rebalance listener. In a normal rebalance it runs before the partition is given up (`onPartitionsRevoked` in Java, `on_revoke` in Python): finish or stop the work and commit. After a timeout it is too late, because another member may already own the partition (`onPartitionsLost`, `on_lost`): stop the work, throw away the state and do not commit. Two members can work on the same record for a short time in spite of this, which is one more reason for [§ 3](#3-make-repetition-harmless).

---

## 7. A record that always fails

A record cannot be parsed. The consumer throws, restarts, reads the same offset and throws again. The partition is blocked and the lag grows. Decide in advance what happens:

```mermaid
flowchart TD
    R["Record"] --> H{"Handler succeeds?"}
    H -->|"yes"| C["Commit"]
    H -->|"error may go away"| W["Retry with growing delay"]
    W --> H
    H -->|"error is permanent"| D["Write to dead-letter topic"]
    D --> C
```

- **An error that may go away,** such as a database that is down: retry and do not skip. If the database is down, it is down for every record, and moving them all to a dead-letter topic only creates work. Pause the partition in the meantime and keep the consumer alive.
- **A permanent error:** write the original bytes to a dead-letter topic, with headers for the reason, topic, partition and offset. Wait for that write to succeed, then commit.
- **Order.** Skipping a record means that later records of the same key are processed without it. If that is not acceptable, stop that key or that partition.

A dead-letter topic needs an owner, an alert and a tool to send records back. Without them it is a slow way of losing data.

---

## 8. Lag and moving a group

Watch lag for each partition, not only the sum: one stuck partition disappears in a total. The trend says more than the number. Growing lag means that consumers are slower than producers; a constant lag means equal speed with a backlog.

You can move a group to another position, but only while no member is active:

```console
$ kafka-consumer-groups.sh --bootstrap-server kafka:19092 --group settle --topic pay --reset-offsets --to-earliest --dry-run
Error: Assignments can only be reset if the group 'settle' is inactive, but the current state is Stable.
```

After you stop the members, `--dry-run` shows the new offsets and `--execute` writes them. Besides `--to-earliest` there are `--to-latest`, `--to-datetime`, `--by-duration`, `--shift-by` and `--to-offset`. Before you go back, make sure that the effects can be repeated: a replay of e-mails is not harmless.

`--describe --state` shows the coordinator, the strategy and the state; `--describe --members --verbose` shows who owns what.

---

## 9. Then vs now

| Topic | Then | Now (4.4) | Pitfall when mixing |
| --- | --- | --- | --- |
| Rebalance | All members stop (`range`, `roundrobin`) | Only moved partitions with `cooperative-sticky` (2.4) or the consumer protocol (4.0) | A group cannot switch from eager to cooperative in one step; follow the documented double restart |
| Assignment | Computed by a consumer | Computed by the broker with the consumer protocol | Custom client-side assignors do not work there |
| Session timeout | 10 seconds before 3.0 | 45 seconds | Old settings copied from articles cause needless rebalances |
| Work queue | At most one worker per partition | Share groups since 4.2 | Order is not guaranteed there |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Orders vanish at every deployment**

- **Naive assumption / failure mode:** A Node.js service keeps `autocommit` on and assumes that a commit means "processed".
- **Mechanism and observable signal:** The client commits what it has fetched; at shutdown the records in its buffer are gone for this group, lag is zero, and the database lacks a few dozen orders after each release.
- **Production practice and trade-off:** Turn automatic commits off and commit after the handler succeeds; a crash now repeats records, so the handler must tolerate that.

**Case 2: The group that never finishes a batch**

- **Naive assumption / failure mode:** A team adds consumers because the lag grows, although each record calls a slow external service.
- **Mechanism and observable signal:** 500 records of 0.8 seconds exceed `max.poll.interval.ms`; the member is removed, its commit fails, another member starts the same batch, and the log repeats "member left" while the committed offset stands still.
- **Production practice and trade-off:** Process keys in parallel with a commit tracker and take fewer records per batch; more code and more commits in exchange for steady progress.

**Case 3: A dead-letter topic with a million good records**

- **Naive assumption / failure mode:** The consumer sends every record that fails three times to the dead-letter topic.
- **Mechanism and observable signal:** The database is down for ten minutes, every record fails three times, and the entire stream moves to the dead-letter topic while the lag looks perfect.
- **Production practice and trade-off:** Separate errors of the record from errors of the environment; stop reading for the second kind and accept that the lag grows until the database returns.

## Expert and Niche Boundary Cases

- **One slow record, many repeats — Trigger:** records of a partition run in parallel and the first one hangs. **Observable signal:** the committed offset stands still while the handler reports success for later records. **Blast radius:** a crash repeats every finished record behind the slow one. **Decision/containment rule:** set a time limit for each record and a limit for records in progress. Proof: [`../examples/04-consumers.test.ts`](../examples/04-consumers.test.ts) › `"one slow record holds the commit back and then releases all finished ones"` — the offset to commit stays at 10 until record 10 is done, then moves to 13.
- **Range overloads one member — Trigger:** a group reads many topics whose partition count does not divide by the number of members. **Observable signal:** the first member in sort order has twice the partitions of the others. **Blast radius:** its lag grows although the group has idle capacity. **Decision/containment rule:** use `uniform` with the consumer protocol or `cooperative-sticky` with the classic one, unless you join topics by partition number. Proof: [`../examples/04-consumers.test.ts`](../examples/04-consumers.test.ts) › `"range gives the first member the extra partition of every topic"` — 20 against 10 partitions for ten topics.
- **New partition, missed records — Trigger:** a topic gets more partitions while a group uses the start position `latest`. **Observable signal:** none; the first records of the new partition never arrive. **Blast radius:** everything written before the consumers notice the partition is skipped. **Decision/containment rule:** use `earliest` for groups that must not miss data. Proof: non-executable — the gap depends on the time of the metadata refresh; the Kafka documentation of `auto.offset.reset` describes it.
- **Committed offsets expire — Trigger:** a group has no members for longer than `offsets.retention.minutes`, by default seven days. **Observable signal:** the group starts at the position its reset policy gives, as if it were new. **Blast radius:** a monthly job replays or skips an entire month. **Decision/containment rule:** store the position of rare jobs yourself or raise the retention. Proof: non-executable — the smallest retention is one minute and would slow every test run.

## Continuity

- **Previous module:** [Module 03: Producers: Partitioning, Batching and Idempotence](03-producers-partitioning-batching-and-idempotence.md)
- **Next module:** [Module 05: Replication: In-Sync Replicas, Leader Election and KRaft](05-replication-in-sync-replicas-and-kraft.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 4 of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 10](../../../architecture/distributed-systems/modules/10-messaging-logs-and-delivery-semantics.md#3-delivery-semantics-and-exactly-once-processing) owns the general theory of delivery semantics.

---

## Interview Drill

<details><summary>1. What is the difference between position and committed offset?</summary>

The position is the next record this running consumer will read; it is in memory. The committed offset is stored in Kafka and tells the next owner of the partition where to start. After a crash the records between them are read again. Those you had already processed are repeated. See [§ 1](#1-the-read-loop).
</details>

<details><summary>2. At most once or at least once: what decides it?</summary>

The order of processing and commit. Commit first and a crash loses the record; process first and a crash repeats it. See [§ 2](#2-when-to-commit).
</details>

<details><summary>3. Is automatic commit safe?</summary>

It depends on the client. In Java it is at least once if you finish each batch before the next `poll`. librdkafka can commit the record you are still working on, and `@platformatic/kafka` commits fetched records that you have not seen. See [§ 2](#2-when-to-commit).
</details>

<details><summary>4. How do you process one partition with ten workers without losing records?</summary>

Track the records in progress and commit only up to the first unfinished one. Give each key to a fixed worker if order matters, and limit the number in progress. See [§ 4](#4-processing-records-in-parallel).
</details>

<details><summary>5. What does KIP-848 change?</summary>

The broker computes the assignment and moves partitions step by step through heartbeats. Members no longer stop together. You turn it on with `group.protocol=consumer`; `classic` is still the default in 4.4. See [§ 5](#5-dividing-partitions-rebalancing).
</details>

<details><summary>6. A consumer is alive but keeps getting removed from its group. Why?</summary>

Usually it does not call `poll` within `max.poll.interval.ms` because its batch takes too long. Make processing faster or parallel, take fewer records per batch, and raise the interval only as the last step. The other cause is missing heartbeats: long garbage collection, a blocked event loop or the network. See [§ 6](#6-staying-in-the-group).
</details>

<details><summary>7. When is a dead-letter topic the wrong answer?</summary>

When the error belongs to the environment, not the record. During a database outage every record would go there. It is also wrong when later records of the same key depend on the failed one. See [§ 7](#7-a-record-that-always-fails).
</details>

<details><summary>8. You must reprocess yesterday. How?</summary>

Check that the effects can be repeated and that retention still holds the data. Then stop the group, run `--reset-offsets --topic … --to-datetime …` first with `--dry-run` and then with `--execute`, and start the group again. It then reads everything from that time to the present. If the old group must continue, do the same with a new group ID and stop that consumer at the end of yesterday. See [§ 8](#8-lag-and-moving-a-group).
</details>

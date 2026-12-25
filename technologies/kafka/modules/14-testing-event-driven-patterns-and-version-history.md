# Module 14 — Testing, event-driven patterns and version history

A team changes its consumer. All tests pass, because they call the function with one correct event. In production the event arrives twice, then one fails, and a later one of the same order overtakes it. The code was correct. The tests asked the wrong questions.

This module puts the parts of the course together: how to test a program that uses Kafka, how services work together through events, and what changed between the versions you will meet.

**After this module you can:**

- choose the cheapest test that can find a given error;
- prove that a record did _not_ arrive, without waiting for a fixed time;
- measure a cluster with the tools that come with Kafka;
- repeat a failed event without breaking the order of its key;
- decide what belongs in an event, and rebuild a view from old events;
- name the versions that changed the practice, and plan an upgrade from an old one.

**You need:** [Module 04](04-consumers-groups-offsets-and-rebalancing.md) for commits and repetition. [Module 08](08-schemas-avro-protobuf-and-json-schema.md) and [Module 09](09-kafka-connect-and-change-data-capture.md) help with the patterns.

---

## 1. Try it

```bash
node --test examples/14-testing-and-patterns.test.ts
docker compose up -d --wait
node --test examples/integration/14-testing-and-patterns.test.ts
docker compose down -v
```

---

## 2. Testing

### Three kinds of test

| Kind | What it can find | What it cannot find | Time |
| --- | --- | --- | --- |
| Function without Kafka | Wrong rules, wrong handling of a repeated event | Everything about Kafka | Milliseconds |
| Mock of the client | Wrong order of writing and committing, missing handling of errors | Wrong settings, wrong ideas about the broker | Milliseconds |
| Real broker in a container | Settings, serialization, groups, transactions | Failures that are hard to cause | Seconds |

Write most tests of the first kind. For that, separate the decision from the transport: a function that takes an event and the present state, and returns the new state. It needs no client at all.

### Mocks of the client

The Java library contains `MockProducer` and `MockConsumer`. They implement the same interfaces as the real clients and keep everything in memory. Our example is written in Scala. It copies records and must commit only after writing:

```scala
test("a failed write leaves the offset where it was") {
  val consumer = consumerWith("created")
  val target = producer()
  target.sendException = RuntimeException("broker is gone")
  intercept[RuntimeException](forwardOnce(consumer, target, "copy"))
  assertEquals(committed(consumer), None)
}
```

Here `send` itself fails. A real broker usually answers later, and then only the returned `Future` carries the error. `flush()` of the mock marks all open records as written, which hides late errors. The second failure test therefore replaces `flush()` by one that calls `errorNext`.

The [program](../examples/scala/lib/ForwardOrders.scala) and [its test](../examples/scala/ForwardOrders.test.scala) are short. The same works in every language if your code takes the client as a parameter.

A mock does only what its author thought of. It accepts settings that a broker refuses, and its groups never rebalance. So do not test the behaviour of Kafka with it.

For Kafka Streams use `TopologyTestDriver` ([Module 10, § 8](10-kafka-streams.md#8-building-testing-and-running-it)). It runs the real program without a broker and lets you set the time.

### Tests with a real broker

One container is enough for a whole test run. Four rules keep such tests reliable:

1. **A new topic and a new group for every test.** Then tests can run at the same time, and an old record cannot disturb a new test. Do not delete and create the same topic again: deleting takes a moment, and creating then fails.
2. **Create topics yourself.** With automatic creation a typing error in a name makes a new, empty topic, and the test waits for ever.
3. **Wait for a condition, never for a time.** Ask again and again until the condition is true, with a limit after which the test fails. `sleep(5000)` is too long on a fast computer and too short on a slow one.
4. **Start a new group at the beginning** (`auto.offset.reset=earliest`). The default is `latest`; if the record is written before the group is ready, the consumer never sees it.

**How do you prove that a record did not arrive?** Waiting for two seconds proves nothing. Ask for the end of every partition (`listOffsets`, in Java `endOffsets`), read up to it, and look at what you have. Our helper [`readAll`](../examples/integration/support.ts) does this. If the record is not there, it was not written before that moment:

```typescript
const seen = await readAll(topic, `check-${topic}`); // stops at the end that it saw at the start
assert.deepEqual(
  seen.map(({ value }) => value),
  ['created'],
);
```

First be sure that the program under test has finished. Send one more event, a marker, and wait until its result appears. Give it the same key as the event under test: only within one partition does the marker come after it.

### The four questions every consumer test should ask

| Question | How to cause it |
| --- | --- |
| The same event comes twice | Call the handler twice, or stop the consumer before its commit and start it again |
| An event cannot be read | Write bytes that are not in your format |
| Events of the same key come during a retry | Let the first one fail once ([section 4](#4-retry-without-losing-the-order)) |
| The new and the old schema are in the topic together | Write with both versions, and check compatibility in the build ([Module 08, § 4](08-schemas-avro-protobuf-and-json-schema.md#4-compatibility-rules)) |

---

## 3. Measuring

Kafka brings three measuring tools. Add `--bootstrap-server …` to each:

```bash
kafka-producer-perf-test.sh --topic load --num-records 1000000 --record-size 500 --throughput -1 --command-property acks=all
kafka-consumer-perf-test.sh --topic load --num-records 1000000
kafka-e2e-latency.sh --topic load --num-records 10000 --producer-acks all --record-size 500
```

`--throughput -1` means as fast as possible. This finds the limit, but the times are then useless, because records wait in the producer. For times, set the speed that you expect:

```text
--throughput 5000   → how long does a record take at 5,000 records a second?
```

- **Look at the 99th percentile, not the average.** One slow request in a hundred disappears in the average, but a page with fifty requests meets it often.
- **Use records like your own.** The tool writes random letters, which compress differently from JSON. The producer tool can send lines from a file instead: replace `--record-size` by `--payload-file`.
- **Change one setting at a time**, and measure each several times. The first run is slower, because Java is still warming up.
- **The programs measure themselves too.** A slow laptop measures the laptop. Run the tool near the brokers, on another machine.

---

## 4. Retry without losing the order

[Module 04, § 7](04-consumers-groups-offsets-and-rebalancing.md#7-a-record-that-always-fails) showed two answers to a failed event: wait and block the partition, or put it aside in a dead-letter topic. Many teams add a third: a **retry topic**. The event goes there and is tried again after some minutes, while the partition goes on.

That breaks the order. The order `o-1` gets "address changed", which fails, and then "shipped", which works. Ten minutes later the change of address is repeated, for a parcel that has left.

If the order of a key matters, later events of the same key must wait too. All other keys go on:

<!-- algorithm: ADMIT-EVENT lib=../examples/lib/14-keyed-retry.ts#KeyedRetry -->

```text
ADMIT-EVENT(event)
1   if other events of event.key are waiting then
2       add event behind them
3       return
4   // invariant: no older event of this key is waiting
5   handle event
6   if it failed then
7       let event wait as the first of its key, with 1 attempt

RETRY-KEY(key)
1   first ← the first waiting event of key
2   if there is none or it has used all attempts then return
3   handle first
4   if it succeeded then remove it, and start with 0 attempts for the next one
5   else count one more attempt
6   // invariant: the events of key leave in the order in which they came
```

After the last attempt the key stops. A person decides: repair the cause and try again (`resume`), or give up the first event and send it to the dead-letter topic (`skip`).

**Optimizations:** only the failed keys stand still, not the partition; the price is a lookup for each event, and memory for the waiting ones. If one cause, such as a database that is down, stops nearly all keys, this list grows without limit. Then pause the partition instead, and keep calling `poll()` so that the consumer stays in its group ([Module 04, § 6](04-consumers-groups-offsets-and-rebalancing.md#6-staying-in-the-group)).

The [implementation](../examples/lib/14-keyed-retry.ts) (ports: [Python](../examples/python/lib/keyed_retry.py), [Scala](../examples/scala/lib/KeyedRetry.scala)) has a [model](../examples/tla/14-keyed-retry.tla.ts) that tries every order of new events, attempts and decisions.

**Where do waiting events live?** Our class keeps them in memory, so a crash would lose them if their offsets were already committed. Store them in a table of the service, with the event ID as the key, and commit the offset afterwards. After a crash the same event may come again, and the key prevents a second row. When a later attempt works, delete the row in the same transaction that saves the effects. The [question of order](#5-patterns-between-services) between services stays simple that way: each service answers for its own keys.

---

## 5. Patterns between services

### What is in an event?

| Kind | Example | The receiver |
| --- | --- | --- |
| **Command** | `ChargePayment` | Must do something. One receiver; the sender expects a result |
| **Thin event** | `OrderPaid { id }` | Must ask the sender for the details, and needs it to be reachable |
| **Event with state** | `OrderPaid { id, total, address }` | Has all it needs, and can work while the sender is down |

An event describes something that has happened, so its name is in the past. It does not know who reads it. For events with state, send only what others need: everything you publish becomes a promise that is hard to take back ([Module 08](08-schemas-avro-protobuf-and-json-schema.md)).

Give each event a small envelope, for example as headers: an ID to recognize repetitions, the time when it happened, the type and version, and a **correlation ID** that all events of one business case share. Without it nobody can follow an order through five services.

**The key decides the order.** Use the ID of the thing that changes. If two kinds of event must keep their order with each other, such as "created" and "cancelled", put them into the same topic with the same key, and let all producers use the same partitioner ([Module 03, § 2](03-producers-partitioning-batching-and-idempotence.md#2-choosing-a-partition)). Between two topics there is no order.

**Large contents** such as pictures do not belong in Kafka. Store the file elsewhere and send its address and checksum. Keep the file at least as long as the event, or a later reader finds an address without a file.

### Send an event and change the database together

A service that saves an order and then sends an event can fail between the two. The answer is the **outbox**: write the event into a table in the same transaction, and let Connect send it. [Module 09, § 7](09-kafka-connect-and-change-data-capture.md#7-events-from-an-outbox-table) shows it with Debezium. The receiver still needs protection against repetition ([Module 04, § 3](04-consumers-groups-offsets-and-rebalancing.md#3-make-repetition-harmless)).

### A process across several services

An order needs a payment and a reservation in the stock. No transaction can include both services. A **saga** is a chain of local transactions; if a later step fails, earlier ones are undone by a new action:

```mermaid
sequenceDiagram
    participant O as Orders
    participant P as Payments
    participant S as Stock
    O->>P: OrderPlaced
    P->>S: PaymentTaken
    S-->>P: ReservationFailed
    Note over P: Undo: pay the money back
    P-->>O: PaymentReturned
    Note over O: Mark the order as cancelled
```

All arrows are events in topics. Here each service knows its next step (**choreography**). With more than three or four steps nobody sees the whole any more. Then one service keeps the state and sends commands to the others (**orchestration**).

Three points are special to Kafka:

- **A missing answer is not an event.** Kafka never says "nothing came". The service must store when it expects an answer and look for late ones, for example with a timer in its database.
- **Undoing can come first.** Suppose the customer cancels at once. Payments reads `OrderPlaced` and `OrderCancelled` from two topics, so the cancellation can arrive first. Write down a cancellation for an unknown order, and check it when the order comes.
- **Transactions of Kafka do not help here.** They include topics, not the databases of the services ([Module 06, § 6](06-transactions-and-exactly-once-processing.md#6-when-not-to-use-transactions)).

### Views, and building them again

A service can read events and keep its own table in the form that it needs, for example "open orders for each customer". This is a **view** or projection. It is a copy, so you may delete it and build it again. That is a great advantage of a log: a new idea can use old events.

To change a view without interruption:

1. Start the new version with a **new group** and a **new table**. Set `auto.offset.reset=earliest`, so that it reads from the beginning.
2. Wait until its lag is 0.
3. Let the readers use the new table. Keep the old one for some days as a way back.

This works only if old events still exist. With a retention of seven days the view has only seven days. Use a compacted topic for the latest state of each key. For the whole history set `retention.ms=-1`. Tiered storage does not keep data longer by itself; it makes a long retention cheap ([Module 13, § 2](13-tiered-storage-replication-and-capacity.md#2-tiered-storage)).

While you build again, the program must have **no effects outside**. A consumer that also sends e-mails would send all e-mails of the last year again. Separate the view from the actions.

### Is Kafka the main store?

In **event sourcing** the events are the truth, and the present state is calculated from them. Kafka keeps events well, but two things are missing. You cannot quickly read all events of one order, only a whole partition. And you cannot say "write this only if nobody has written since": the producer has no such condition, so two programs can both accept the last seat. The common way is a database for the decision and the events, and Kafka to distribute them.

### When not to use events

If the caller needs the answer to go on, call the other service directly. Events are good when several receivers are interested, when the receiver may be down, or when work must be spread over time. Each one brings a delay, repetition and a way that is harder to follow.

---

## 6. Version history

Older versions explain many texts and settings that you find. "Then vs now" in each module has the details.

| Version | Year | What changed in practice |
| --- | --: | --- |
| 0.10 | 2016 | Kafka Streams; the new consumer became stable |
| 0.11 | 2017 | Idempotent producer, transactions, record headers; `unclean.leader.election.enable` is off by default |
| 2.1 | 2018 | Compression with Zstandard; the oldest client API that Kafka 4 still accepts |
| 2.4 | 2019 | Cooperative rebalancing, reading from a near replica, MirrorMaker 2 |
| 2.8 | 2021 | KRaft for trying out |
| 3.0 | 2021 | `acks=all` and idempotence by default; an error left idempotence off by default in 3.0.0 and 3.1.0 |
| 3.3 | 2022 | KRaft ready for production for new clusters |
| 3.6 | 2023 | Moving from ZooKeeper to KRaft ready for production; tiered storage for trying out |
| 3.9 | 2024 | Tiered storage ready for production; the last version with ZooKeeper |
| 4.0 | 2025 | Only KRaft; the new consumer protocol is ready; brokers need Java 17; clients before 2.1 are refused; logging with Log4j 2 |
| 4.1 | 2025 | Share groups as a preview; the Streams rebalance protocol for trying out |
| 4.2 | 2026 | Share groups and the Streams rebalance protocol ready for production |
| 4.3 | 2026 | Cordoning: a broker or disk receives no new replicas while you empty it |
| 4.4 | 2026 | Dead-letter topics for share groups; delayed copying for tiered storage |

### From an old cluster to 4.4

```mermaid
flowchart TD
    A{"With ZooKeeper?"} -->|"yes"| B["Upgrade to 3.9"]
    B --> C["Move the metadata to KRaft"]
    C --> E["Upgrade to 4.4"]
    A -->|"no"| D{"3.3 or newer?"}
    D -->|"yes"| E
    D -->|"no"| F["Upgrade to 3.9"]
    F --> E
    E --> G["Finalize the features"]
```

Look at the clients first. Those older than 2.1 stop working with 4.0. The metric `kafka.network:type=RequestMetrics,name=DeprecatedRequestsPerSec` on a 3.9 broker shows them. If you go to 4.4 from 3.3 to 3.8, pass through 3.9 for this check, or ask every team for its client version.

Also check that the metadata version is at least 3.3 (`kafka-features.sh describe`), that the brokers have Java 17, and that your logging settings are written for Log4j 2. The last step is described in [Module 12, § 7](12-operations.md#7-restarts-and-upgrades).

**Pitfalls of mixing old and new:**

- Texts before 3.0 say that the producer uses `acks=1`. The Java client now uses `all`, but clients in other languages have their own defaults ([Module 03, § 6](03-producers-partitioning-batching-and-idempotence.md#6-settings-that-differ-between-clients)).
- Commands with `--zookeeper` no longer exist. Use `--bootstrap-server`.
- Advice such as "install three ZooKeeper servers" now means three controllers.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The test that fails on Fridays**

- **Naive assumption / failure mode:** A test writes a record, sleeps for three seconds and expects a result. When the build server is busy, it fails, and people simply start it again.
- **Mechanism and observable signal:** Joining a group takes longer under load, so the consumer starts after the write; with `auto.offset.reset=latest` it never sees the record, and a longer sleep would not help.
- **Production practice and trade-off:** Start new groups at the beginning (`auto.offset.reset=earliest`), wait for a condition with a limit, and use a new topic for each test. The tests need a small helper library, but a red test then means an error.

**Case 2: A new view that sent 40,000 e-mails**

- **Naive assumption / failure mode:** A team resets the offsets of its order service to correct an error in a table, because reading again is harmless for the table.
- **Mechanism and observable signal:** The same consumer also sends confirmations; customers receive messages about orders of last year, and the mail provider blocks the account.
- **Production practice and trade-off:** Give views and actions separate groups. Actions remember the IDs of handled events for longer than the retention time. This costs one more consumer and a table with IDs.

**Case 3: The cancelled order that was shipped**

- **Naive assumption / failure mode:** Orders and cancellations have separate topics, and the stock service expects the order first.
- **Mechanism and observable signal:** The consumer of the order topic has lag; the cancellation comes first, finds nothing and is ignored, and later the order is processed as if nothing had happened.
- **Production practice and trade-off:** Put both events into one topic with the order ID as key. If that is not possible, store the early cancellation and check it later. One topic for several types needs a schema that can tell them apart.

---

## Expert and Niche Boundary Cases

- **The retry that overtakes — Trigger:** a retry topic for events whose order matters. **Observable signal:** the final state is older than the last event, without any error in the log. **Blast radius:** single keys, found by chance. **Decision/containment rule:** let later events of the key wait, or make every event carry the whole state and a version, and ignore older versions. Proof: [`../examples/14-testing-and-patterns.test.ts`](../examples/14-testing-and-patterns.test.ts) › `"later events of a failed key wait, other keys pass"` — event 2 of key `a` is not admitted while event 1 waits, and key `b` passes.
- **A key that stands still for ever — Trigger:** the first waiting event can never succeed, and nobody looks. **Observable signal:** the lag is 0, but one customer sees no changes. **Blast radius:** this key, with more and more waiting events. **Decision/containment rule:** alert on the age of the oldest waiting event, not on lag; give people a tool to skip it. Proof: [`../examples/14-testing-and-patterns.test.ts`](../examples/14-testing-and-patterns.test.ts) › `"after the last attempt the key stops until a person skips the event"` — `due` returns nothing until `skip`.
- **The mock that forgives — Trigger:** `MockProducer` with `autoComplete=false` and code that calls `flush()`. **Observable signal:** `flush()` confirms every open write, a later `errorNext(…)` returns `false`, and the late error never reaches the code. **Blast radius:** lost records in production. **Decision/containment rule:** `flush()` of the mock completes all open writes successfully; `sendException` does not help, because then `send` itself throws. Override `flush()` in the test and call `errorNext` there. Proof: non-executable — the behaviour is in the source of `MockProducer` 4.4.0, and our TypeScript tests do not use the Java client.
- **More partitions during a rebuild — Trigger:** the number of partitions was raised in the past, and a view is built again. **Observable signal:** some keys end in an old state, and each run gives another result. **Blast radius:** keys that moved to another partition. **Decision/containment rule:** store a version or time with each row and ignore older events; for keys with order, copy into a new topic instead of adding partitions. Proof: non-executable — the wrong order depends on which partition is read faster.

---

## Continuity

- **Previous module:** [Module 13: Tiered storage, several data centres and capacity](13-tiered-storage-replication-and-capacity.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 14, the last of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 09](../../../architecture/distributed-systems/modules/09-distributed-transactions-and-atomic-commit.md#5-the-sagas-pattern-long-running-distributed-workflows) owns sagas and their correctness, and [system-design · Module 06](../../../architecture/system-design/modules/06-scaling-reads-writes-and-partitioning.md#32-cqrs-when-it-is-worth-it) owns the separation of reading and writing. This module adds only what is special to Kafka.

Sources: Kafka [release announcements](https://kafka.apache.org/blog/) 3.6 to 4.4, the upgrade notes of [3.9](https://kafka.apache.org/39/getting-started/upgrade/) and [4.4](https://kafka.apache.org/44/getting-started/upgrade/), [KIP-98](https://cwiki.apache.org/confluence/display/KAFKA/KIP-98+-+Exactly+Once+Delivery+and+Transactional+Messaging) for transactions, the 4.4.0 source of `MockProducer`, `MockConsumer` and the measuring tools, and our own runs.

---

## Interview Drill

<details><summary>1. How do you test a Kafka consumer?</summary>

Most of it without Kafka: a function that takes an event and a state. Then a few tests with a mock for the order of writing and committing. Finally some with a real broker in a container for settings, serialization and groups. In each case ask what happens when the event comes twice. See [§ 2](#2-testing).
</details>

<details><summary>2. How do you test that a record was not sent?</summary>

Let the program finish, for example by sending a marker with the same key and waiting for its result. Then read the topic up to its present end and check that the record is not there. Waiting for a fixed time proves nothing. See [§ 2](#2-testing).
</details>

<details><summary>3. When is a mock better than a real broker, and when worse?</summary>

Better for errors that are hard to cause, such as a failed write at a certain moment, and because it is fast. Worse for everything that the broker decides: settings, limits, rebalancing, transactions. See [§ 2](#2-testing).
</details>

<details><summary>4. Your load test shows a delay of two seconds. Is the cluster slow?</summary>

Perhaps not. With `--throughput -1` the producer sends more than possible, and the records wait in its own memory. Measure delays at the expected speed, look at high percentiles, and check that the measuring machine is not the limit. See [§ 3](#3-measuring).
</details>

<details><summary>5. What is the problem with a retry topic?</summary>

Later events of the same key overtake the failed one. If the order matters, let later events of this key wait too, and store them safely before committing. If events carry the whole state and a version, you can ignore old ones instead. See [§ 4](#4-retry-without-losing-the-order).
</details>

<details><summary>6. An event with only the ID, or with all data?</summary>

With all data the receiver is independent of the sender and sees the state at the time of the event. The price is a larger contract that must stay compatible. With only the ID the contract is small, but the receiver must ask, may get a newer state, and fails together with the sender. See [§ 5](#5-patterns-between-services).
</details>

<details><summary>7. How do you undo a payment when the reservation fails?</summary>

With a saga: the stock service publishes the failure, and the payment service answers with a new local transaction that returns the money. Each step must bear repetition, a missing answer needs a timer, and events of different topics can come in any order. See [§ 5](#5-patterns-between-services).
</details>

<details><summary>8. How do you change a view that is built from events?</summary>

Build the new version beside the old one, with a new group and a new table, from the beginning. Switch the readers when its lag is 0. It needs old events to exist, and the rebuilding program must not cause outside effects. See [§ 5](#5-patterns-between-services).
</details>

<details><summary>9. A cluster runs 2.8 with ZooKeeper. How do you get to 4.4?</summary>

Upgrade the cluster to 3.9 and check there that no client is older than 2.1. Move the metadata to KRaft, give the brokers Java 17 and the new logging settings, then upgrade to 4.4 and finalize the features. A direct way does not exist, because 4.0 removed ZooKeeper. See [§ 6](#6-version-history).
</details>

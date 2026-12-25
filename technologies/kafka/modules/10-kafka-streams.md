# Module 10 — Kafka Streams

A consumer can count orders per city with a few lines of code. The hard questions come later. Where does the count live when the machine dies? What happens to an order that arrives ten minutes late? How do you join orders with payments that lie on another machine? Kafka Streams is a library that answers these questions inside your own program.

**After this module you can:**

- describe a program as a graph from input topics to output topics;
- say when data moves through Kafka a second time, and why;
- explain how a count survives the loss of a machine, and when it does not;
- choose a time window and a grace period;
- pick the right kind of join;
- decide what happens to a record that cannot be processed;
- test the whole graph without a broker.

**You need:** [Module 04](04-consumers-groups-offsets-and-rebalancing.md) and [Module 06](06-transactions-and-exactly-once-processing.md). The examples use Kafka Streams 4.4. It is a Java library, so our application is written in Scala and uses the Java interface. The ideas are also shown in TypeScript and Python. Kafka has no official version of the library for these languages.

---

## 1. A program between topics

Kafka Streams is not a cluster that you install. You add a library to your program, start the program as often as you like, and the copies share the work.

You describe the work as a graph, called a **topology**. Records enter at a source topic, pass through some steps, and leave to an output topic:

```scala
val builder = StreamsBuilder()
builder
  .stream[String, String]("orders")
  .filter((orderId, city) => city != null && city != "test")
  .mapValues(city => city.trim)
  .to("clean-orders")

val streams = KafkaStreams(builder.build(), config)
streams.start()
```

Each step here looks at one record and forgets it. Such steps are **stateless**. Steps that count, sum or join need a memory and are **stateful**.

Two settings are required: `bootstrap.servers` and `application.id`. The application ID is more than a name:

- it is the name of the group that shares the input partitions;
- it is the prefix of all topics that the library creates for itself;
- it names the directory with the local state.

The library must also know how to turn keys and values into bytes. A converter for this is called a **serde**. There is no default: set `default.key.serde` and `default.value.serde`, or name a serde at each topic, as our application does.

If you change the ID, you start a new application without memory and without a position.

**When to use it.** Take Kafka Streams when the input and the output are Kafka topics, the logic needs state, and your team can run a JVM program. For a stateless step, a normal consumer and producer are enough. For other sources, very large state or SQL for analysts, look at a separate stream processor such as Apache Flink.

---

## 2. Streams, tables and the way of a key

The same topic can be read in two ways:

|                                | Stream (`KStream`)          | Table (`KTable`)              |
| ------------------------------ | --------------------------- | ----------------------------- |
| A record means                 | Something happened          | This key now has this value   |
| Two records with the same key  | Two facts                   | The second replaces the first |
| A record with the value `null` | Ignored by joins and counts | The key is deleted            |
| Example                        | Orders, clicks, payments    | Prices, customers, stock      |

A count turns a stream into a table: for each city there is one current number. Each change of the table is again a record that you can send on.

**A table must take back old values.** A table of customers contains the city of each customer, and you count customers per city. When a customer moves from Brno to Praha, one record comes in and two counts change: Brno loses one, Praha wins one. Our [test with the real library](../examples/streams/Streams.test.scala) shows both results.

### The way of a key

The library divides the work into **tasks**, one for each partition of the input, and spreads them over the running copies of the program. A task sees only its own partition. To count per city, all orders of a city must be in the same partition. If the key of the input is the order ID, they are not. The library then writes the records to a **repartition topic** with the new key and reads them again:

```mermaid
flowchart LR
    O["Topic orders<br/>key = order ID"] --> A["Task 0_0<br/>new key: city"]
    A --> R["Repartition topic<br/>key = city"]
    R --> B["Task 1_0<br/>count"]
    B --> P["Topic per-city"]
    B <--> S[("Local store")]
    B --> C["Changelog topic"]
```

- A step that changes the key (`map`, `selectKey`, `groupBy`) marks the stream. The next stateful step then causes the detour.
- `mapValues` cannot change the key and never causes it. Prefer it to `map` when only the value changes.
- If two counts need the same new key, group once, give the group a name with `Grouped`, and use it twice. Our example does this. Without the name the library creates two repartition topics.

The detour cuts the topology into two parts, called **sub-topologies**. Each part has its own tasks: `1_0` is the task of part 1 for partition 0. The total number of tasks limits how many threads can work at the same time. With 4 partitions and two parts there are 8 tasks.

---

## 3. State that survives a crash

A task keeps its counts in a **state store** on the local disk, by default in the embedded database RocksDB. The local disk is fast, but it can disappear. So each change also goes to a **changelog topic** in Kafka. A new machine reads this topic from the start and has the same state again.

One question decides whether the result is correct: do the state and the position in the input fit together after a crash?

| `processing.guarantee` | Changelog, results and position | After a crash |
| --- | --- | --- |
| `at_least_once` (default) | First the changelog and the results, then the position | The state may contain records that are read again: **they count twice** |
| `exactly_once_v2` | Written in one Kafka transaction | Each record counts once |

Do not let the default surprise you. "At least once" sounds harmless, but for a sum it means a wrong number. The price of `exactly_once_v2` is small in most programs: the program commits every 100 ms instead of every 30 s, each time in a transaction, and readers of the output need `isolation.level=read_committed`. In production it needs three brokers and a replication factor of 3 for all topics involved.

<!-- algorithm: COUNT-WITH-CHANGELOG lib=../examples/lib/10-counting-task.ts#CountingTask -->

```text
COUNT-WITH-CHANGELOG(input)
1   store = the last value of each key in the changelog
2   position = committed offset
3   unsent = empty list
4   while there is a record with key k at position do
5       // invariant: store[k] is the number of records with key k before position, for each key k
6       store[k] = store[k] + 1
7       append (k, store[k]) to unsent
8       position = position + 1
9       if it is time to commit then
10          in one transaction: append unsent to the changelog, and set committed offset = position
11          unsent = empty list
```

**Optimizations:** the changelog is compacted, so its length depends on the number of keys and not on the number of records; the price is the work of the log cleaner. The real library also has a record cache of 10 MiB per application instance by default, which merges several updates of a key before they are written and sent; the price is that the output does not contain each intermediate value.

A crash is the same as starting again at line 1. The [implementation](../examples/lib/10-counting-task.ts) (ports: [Python](../examples/python/lib/counting_task.py), [Scala](../examples/scala/lib/CountingTask.scala)) shows the exactly-once case. The [TLA-ts specification](../examples/tla/10-counting-task.tla.ts) lets the program crash up to twice, between any two steps. Its [faulty twin](../examples/tla/negative/mutants/10-counting-task-early-changelog.ts) writes the changelog before the commit, as the default setting allows, and counts a record twice.

The [live test](../examples/integration/10-streams.test.ts) kills the real application, deletes its disk and starts it again. All 1,000 orders are in the total exactly once.

### Faster recovery

Reading a large changelog can take a long time, and the task does not work until it is finished.

- **Keep the disk.** Set `state.dir` to a permanent directory. The default is the temporary directory of the system.
- **Standby replicas** (`num.standby.replicas`) keep a second copy of the state on another instance. The default is 0. With one standby, another instance can take over almost at once, at the price of a second copy.
- **After a crash with `exactly_once_v2`** the library throws the local store away and rebuilds it, even if the disk is fine, because the store may contain uncommitted changes. Kafka 4.4 can avoid this with `enable.transactional.statestores=true`. It is off by default.

---

## 4. Time and windows

"Orders per minute" needs two decisions: which clock, and when is a minute over?

**Which clock.** Kafka Streams uses the timestamp of the record, by default the time when the producer created it. This is **event time**. It gives the same result when you process old data again.

**Stream time** is the highest timestamp that a task has seen so far. Each task has its own. It moves only when records arrive, and it never goes back. The clock on the wall plays no role.

| Window | Boundaries | Typical question |
| --- | --- | --- |
| Tumbling | Fixed length, no overlap | Orders per minute |
| Hopping | Fixed length, a new one starts every step | Orders in the last 5 minutes, updated each minute |
| Sliding | Fixed length; the time of a record sets its start or its end | Are there 5 failed logins within any 10 minutes? |
| Session | Ends after a pause | One visit of a user on the website |

Tumbling and hopping windows start at multiples of their step since 1970 in UTC. A window of one day therefore starts at midnight in UTC, not at midnight in Prague.

**When is a window over?** Records can arrive late, because a phone had no connection. The **grace period** says how long a window still accepts them after its end. A window is closed as soon as stream time reaches the end of the window plus the grace period. A record for a closed window is dropped. No error appears, only the metric `dropped-records-total` grows.

```mermaid
flowchart LR
    A["10:00:00<br/>window starts"] --> B["10:01:00<br/>window ends"]
    B --> C["10:01:10<br/>grace period ends:<br/>result is final"]
    B -.- L["order of 10:00:55 arrives<br/>at stream time 10:01:05:<br/>counted"]
    C -.- D["order of 10:00:55 arrives<br/>at stream time 10:01:10:<br/>dropped"]
```

A longer grace period loses fewer records, but final results come later and the state is larger. Measure how late your records really are before you choose.

<!-- algorithm: COUNT-PER-WINDOW lib=../examples/lib/10-windowed-count.ts#WindowedCount -->

```text
COUNT-PER-WINDOW(records, size, grace)
1   stream_time = 0
2   for each record r do
3       // invariant: no window with start + size + grace ≤ stream_time will change again
4       stream_time = max(stream_time, r.time)
5       start = r.time − (r.time mod size)
6       if start + size + grace ≤ stream_time then drop r
7       else counts[start, r.key] = counts[start, r.key] + 1
8       for each window w in counts with w.start + size + grace ≤ stream_time, oldest first, do
9           send the final counts of w and delete w
```

**Optimizations:** the counts are grouped by the start of the window, so a closed window is removed as a whole; the price is one more level of lookup. The state depends on the size, the grace period and the number of active keys, not on the length of the stream.

The [implementation](../examples/lib/10-windowed-count.ts) has ports to [Python](../examples/python/lib/windowed_count.py) and [Scala](../examples/scala/lib/WindowedCount.scala). The [TLA-ts specification](../examples/tla/10-windowed-count.tla.ts) tries four records in every order. We also compare our code with the real library: for random orders both give the same final counts.

### Results that change, or one final result

By default a windowed count sends an update again and again while the window is open. A dashboard likes that. An e-mail "only two orders in this minute" does not, because each minute starts with few orders. `suppress` holds the result back until the window is closed:

```scala
orders
  .groupByKey()
  .windowedBy(TimeWindows.ofSizeAndGrace(Duration.ofMinutes(1), Duration.ofSeconds(10)))
  .count()
  .suppress(Suppressed.untilWindowCloses(Suppressed.BufferConfig.unbounded()))
```

The waiting results are kept in the Java heap. With many keys set a limit with `maxBytes(…).shutDownWhenFull()`: the application stops when the limit is reached. `untilWindowCloses` accepts no other choice, because an early result would break the promise of one final result.

**The last result can wait forever.** When no more records arrive, stream time stands still and the last window stays open. This often looks like an error in a test or at night. In a quiet topic, send a small record with a special key at regular intervals to every partition that the count reads. Remove its result **after** `suppress`. If you filter it out earlier, it does not move the time there.

### Old data and lost windows

The changelog of a window store does not keep its records forever. The limit is the window plus the grace period plus one day (`windowstore.changelog.additional.retention.ms`). A changelog record gets the time of the order, not the time of writing. The broker compares this time with the clock on the wall.

This matters when you process old data again. The orders of last month have old timestamps, so the broker may delete the saved state right after it was written. If the application then loses its disk, or the task moves to another instance, the open windows start again at zero. Our live test shows it: 60 orders belong to the minute, the final result says 30, and no error appears. The total without a window is still correct, because its changelog has no time limit.

Before such a run, raise `windowstore.changelog.additional.retention.ms` above the age of the data. For a changelog topic that already exists, change its `retention.ms`.

---

## 5. Joins

| Join | Question | Needs a window | Result when |
| --- | --- | :-: | --- |
| Stream with stream | Was this order paid within 10 minutes? | Yes | A record on either side finds a partner |
| Stream with table | What is the price at the moment of this sale? | No | A record arrives in the **stream** |
| Table with table | Customer and address, always current | No | Either side changes |
| Stream with global table | Name of the country for this code | No | A record arrives in the stream |

**Stream with stream.** The window is measured from each record: 10 minutes before it to 10 minutes after it. Both sides are kept until the window and the grace period are over. With `leftJoin`, an order without a payment gives a result with `null`, but only after the window and the grace period are over. As with all windows, this needs a newer record.

**Stream with table.** The table is only looked up. A new price does not change sales that have already passed. A sale that comes before its price gets no result with `join`, or a result without a price with `leftJoin`. When the application starts, or two topics have a different delay, this can happen often. The library reads the input with the smaller timestamp first, but it does not wait for data that has not been written yet. `max.task.idle.ms` makes it wait a little. A **versioned** table store keeps older values too, so a late sale finds the price of its own time.

**Both sides must be divided in the same way.** The same key must be in the partition with the same number on both sides. This is called **co-partitioning**:

1. the same type and bytes of the key;
2. the same number of partitions;
3. the same rule for choosing a partition.

The library checks only the second point and stops with an error if it is wrong. The others fail silently: the join just finds no partner. This happens when one topic was written by a client with another partitioner ([Module 03](03-producers-partitioning-batching-and-idempotence.md)). If in doubt, call `repartition()` on both streams; it writes the records again with the partitioner of Kafka Streams. A table has no such method, so read it as a stream, repartition it and end with `toTable()`.

Two joins do not need this. A `GlobalKTable` keeps **all** partitions on every instance, so it suits small tables. A join of two tables by a **foreign key** sends its requests through internal topics.

---

## 6. Records that cannot be processed

By default an unreadable record or an exception in your code stops the thread, and after a restart the same record stops it again. Three handlers decide, one for each place where something can go wrong:

| Setting | Error while | Default |
| --- | --- | --- |
| `deserialization.exception.handler` | Reading the bytes | Log and stop |
| `processing.exception.handler` | Running your code | Log and stop |
| `production.exception.handler` | Writing the result | Stop after an error; try again after a timeout |

For the first two there are also ready-made handlers that log and continue, one class for each setting. Since Kafka 4.2 the built-in handlers can send the bad record to a dead-letter topic:

```properties
deserialization.exception.handler=org.apache.kafka.streams.errors.LogAndContinueExceptionHandler
processing.exception.handler=org.apache.kafka.streams.errors.LogAndContinueProcessingExceptionHandler
errors.dead.letter.queue.topic.name=order-counts-dead
```

Create the topic yourself and watch it. The dead-letter topic does not work for global tables. Before you choose "continue", ask what a missing record means. For a sum of money, stopping may be better than a wrong sum.

If a thread dies anyway, `setUncaughtExceptionHandler` decides whether a new thread starts, this instance stops, or all instances stop. A new thread helps with a short network problem. It does not help with a bad record.

---

## 7. Sharing the work

Start the same program on three machines, and the tasks are divided among them. A task always has the same partitions. When a machine fails, its tasks move, and their state is rebuilt or taken from a standby.

The default is still the **classic** protocol, in which one of the instances plans the division. Since Kafka 4.2 a second protocol is ready for production. Here the broker plans, and no instance has to wait for all others:

```properties
group.protocol=streams
```

Know these differences before you switch:

- The session timeout, the heartbeat interval and the number of standbys are now settings **of the group**. The values in your program are ignored without an error.
- The tool is `kafka-streams-groups.sh`, not `kafka-consumer-groups.sh`.
- You can switch an existing application only when all instances are stopped. Do not do it with brokers of version 4.2.0, which have an error in this step; 4.2.1 fixes it.
- A change in the structure of the topology, such as a new input topic or a new part, needs a new group.
- Two things are missing: copies that load the state before a task moves (**warm-up replicas**), and reading all topics whose name fits a pattern.

```sh
kafka-configs.sh --bootstrap-server localhost:9092 --alter \
  --entity-type groups --entity-name order-counts \
  --add-config streams.num.standby.replicas=1
kafka-streams-groups.sh --bootstrap-server localhost:9092 --describe --group order-counts --members
```

---

## 8. Building, testing and running it

### Test the topology without a broker

`TopologyTestDriver` runs the real topology in memory. You choose the time of each record, so windows can be tested without waiting:

```scala
Using.resource(TopologyTestDriver(topology, config)) { driver =>
  val orders = driver.createInputTopic("orders", StringSerializer(), StringSerializer())
  orders.pipeInput("o-1", "Brno", Instant.ofEpochSecond(10))
  orders.pipeInput("o-2", "Brno", Instant.ofEpochSecond(70))
}
```

The driver has one partition per topic, no cache delay, no crash and no rebalance. It cannot find an error in co-partitioning. For that you need a few tests with a real broker.

The [application](../examples/streams/OrderCounts.scala) is complete. Run its tests with `scala test examples/streams`.

### Name everything that has state

Without names, the library numbers its stores and internal topics: `KSTREAM-AGGREGATE-STATE-STORE-0000000003`. If you add a step in front, the number changes, and the new version looks for its state in a topic that does not exist. It starts with empty counts and reports no error.

Give each count, join and repartition a name. Set `ensure.explicit.internal.resource.naming=true`, and the application refuses to start if you forgot one.

**This check has a trap.** The names are checked while the topology is built. If only `KafkaStreams` gets the configuration, the setting has no effect and no warning appears. Give it to the builder too:

```scala
val builder = StreamsBuilder(TopologyConfig(StreamsConfig(config)))
```

The first version of our application missed this. Now a test checks both cases.

### Watch it

- **Lag** of the group, as with every consumer.
- `dropped-records-total`: late records and records without a key.
- **State of the client:** `RUNNING`, `REBALANCING` or `ERROR`. The program can be alive while its state is `ERROR`, so your health check must ask for it.
- **Memory outside the Java heap.** RocksDB uses its own memory for each store and each partition. A container with a limit that fits only the heap gets killed. Limit RocksDB with `rocksdb.config.setter`: you name a class of yours that gives all stores one common cache of a fixed size. The [Kafka documentation](https://kafka.apache.org/44/streams/developer-guide/memory-mgmt/) has a complete example.

You can also read the stores from your own program (**interactive queries**), for example for a small web interface. Each instance knows only its own part of the keys. Set `application.server`, and the library tells you which instance has a key; the request to that instance is your job.

---

## Then vs now

| Earlier | Now |
| --- | --- |
| Windows without a stated grace period waited up to 24 hours (`TimeWindows.of`, removed in 4.0) | `ofSizeAndGrace` or `ofSizeWithNoGrace`; you must decide |
| `exactly_once` used one producer per task | `exactly_once_v2` uses one per thread; version 4.0 no longer supports the old mode |
| Exceptions in your own code always stopped the thread | `processing.exception.handler` since 3.9 |
| You built a dead-letter topic yourself | `errors.dead.letter.queue.topic.name` since 4.2 |
| Forgotten names showed up only after a release | `ensure.explicit.internal.resource.naming` since 4.1 |
| One instance planned the division of tasks | `group.protocol=streams`, planned by the broker, ready for production since 4.2 |
| `kafka-streams-scala` for Scala programs | Deprecated since 4.3; use the Java interface |
| After a crash with exactly once, the local state was always rebuilt | `enable.transactional.statestores=true` since 4.4 |

Skip 4.1.0 and 4.3.0. Both have memory leaks in Kafka Streams that 4.1.1 and 4.3.1 fix.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The turnover is higher than the sum of the orders**

- **Naive assumption / failure mode:** The team adds amounts with the default settings and trusts Kafka not to lose anything.
- **Mechanism and observable signal:** After a crash the saved sum already contains orders whose position was not committed, and they are added again; the difference to the database grows with each crash, never with a clean restart.
- **Production practice and trade-off:** Set `exactly_once_v2` and let readers use `read_committed`; results become visible only after the commit, and by default a crash rebuilds the state.

**Case 2: After the release all counters start at one**

- **Naive assumption / failure mode:** A developer adds a filter in front of a count; the tests are green.
- **Mechanism and observable signal:** The generated name of the store contains a number that has moved, so the application creates a new empty changelog topic beside the old one.
- **Production practice and trade-off:** Name all state and enforce it with `ensure.explicit.internal.resource.naming`, given to the builder; compare `topology.describe()` with the last release in the pipeline. Adding names later changes them once more, so this first step needs a planned rebuild.

**Case 3: Minutes are missing after a repeated run**

- **Naive assumption / failure mode:** Last month is processed again with a new application ID, and an instance is replaced in the middle of the run.
- **Mechanism and observable signal:** The broker has deleted the changelog of the open windows because of their old timestamps; some windows have results that are too low, while the total without windows is right.
- **Production practice and trade-off:** Raise `windowstore.changelog.additional.retention.ms` above the age of the data for this run and keep the local disk; the changelog then needs more space.

## Expert and Niche Boundary Cases

- **One wrong clock closes the windows of all keys — Trigger:** a device with a wrong clock sends a record with a time in the next year. **Observable signal:** `dropped-records-total` jumps, and correct records of other keys are missing. **Blast radius:** all keys of the same task, until real time has caught up or the application is reset. **Decision/containment rule:** check timestamps in a `TimestampExtractor` and replace impossible ones before they move stream time. Proof: [`../examples/10-streams.test.ts`](../examples/10-streams.test.ts) › `"one record with a time in the future closes the earlier windows of all keys"` — a correct record of another key is refused.
- **The result of the last window never comes — Trigger:** the result waits for the end of the window (`suppress`), and the partition receives no record at or after the end plus the grace period. **Observable signal:** the group has no lag, and the final result is missing. **Blast radius:** the last window of each quiet partition, for example every night. **Decision/containment rule:** send a regular record to each partition, or use a timer on the clock of the machine in your own processor and accept that a repeated run may give another result. Proof: [`../examples/10-streams.test.ts`](../examples/10-streams.test.ts) › `"the last window stays open until a newer record arrives"` — no result appears before the second record.
- **A record exactly at the end of the grace period — Trigger:** stream time equals the end of the window plus the grace period. **Observable signal:** the record is dropped, although the documentation speaks of a time "greater than" this limit. **Blast radius:** tests and comparisons with another system differ by single records. **Decision/containment rule:** in your own calculations accept a record only while stream time < end + grace. Proof: [`../examples/10-streams.test.ts`](../examples/10-streams.test.ts) › `"a record after the grace period is dropped"` — the limit is 70, stream time is 70, and the record is refused.
- **A good disk that is not used — Trigger:** an application with `exactly_once_v2` is killed and starts again on the same machine. **Observable signal:** the state stays `REBALANCING` while the whole changelog is read, although the files are there. **Blast radius:** this task does not work for minutes or hours with a large state. **Decision/containment rule:** use a standby, or test `enable.transactional.statestores` in 4.4. Proof: non-executable — the time depends on the size of a real store.

## Continuity

- **Previous module:** [Module 09: Kafka Connect](09-kafka-connect-and-change-data-capture.md)
- **Next module:** [Module 11: Security](11-security.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 10 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 11](../../../architecture/data-systems/modules/11-stream-processing-and-event-logs.md#5-time-semantics-and-windowing-event-time-watermarks-and-windows) owns the general theory of event time and watermarks. Kafka Streams does not send watermarks; it uses stream time and a grace period.

---

## Interview Drill

<details><summary>1. What is the difference between a KStream and a KTable?</summary>

In a stream each record is a separate fact. In a table a record replaces the earlier value of its key, and the value `null` deletes the key. The same topic can be read as either. See [§ 2](#2-streams-tables-and-the-way-of-a-key).
</details>

<details><summary>2. When does Kafka Streams create a repartition topic?</summary>

When a step may have changed the key and a later step needs all records of a key in one place, such as a count or a join. `mapValues` cannot change the key and never causes it. See [§ 2](#2-streams-tables-and-the-way-of-a-key).
</details>

<details><summary>3. An instance dies and its disk is lost. What happens to the counts?</summary>

Its tasks move to another instance, which rebuilds the store from the changelog topic. With `exactly_once_v2` the state fits the committed position, and each record counts once. With the default some records may count twice. See [§ 3](#3-state-that-survives-a-crash).
</details>

<details><summary>4. How do you make the takeover faster?</summary>

With standby replicas, which keep a copy of the state on another instance. A permanent `state.dir` helps when the same instance starts again; with `exactly_once_v2` only after a clean stop, unless transactional stores are switched on. See [§ 3](#3-state-that-survives-a-crash).
</details>

<details><summary>5. What is stream time, and when is a record too late?</summary>

Stream time is the highest record timestamp that a task has seen so far; it moves only with new records. A record is too late when stream time has reached the end of its window plus the grace period. It is then dropped and only counted in a metric. See [§ 4](#4-time-and-windows).
</details>

<details><summary>6. A windowed count with suppress gives no output in the test. Why?</summary>

The window is not closed, because no record with a later timestamp came. Send one whose time is at least the end of the window plus the grace period. It must have the same partition and must not be filtered out before `suppress`. With a real broker the result also waits for the next commit. See [§ 4](#4-time-and-windows).
</details>

<details><summary>7. A join finds no partners, although both topics contain the key. What do you check?</summary>

Co-partitioning: the bytes of the key, the number of partitions, and the partitioner of each writing program. The library checks only the number. Then check the values and the time: a `null` never matches in an inner join, the table record must be there before the stream record, and two stream records must lie within the window of each other. See [§ 5](#5-joins).
</details>

<details><summary>8. When do you use a GlobalKTable?</summary>

For a small table that changes rarely, when the key of the stream does not fit or the partitions differ. Each instance keeps the whole table, so it costs disk and network on every instance. Its updates are not ordered by time with the stream, so frequent changes give results that you cannot repeat. See [§ 5](#5-joins).
</details>

<details><summary>9. How do you release a new version of the topology without losing state?</summary>

Give names to all stores, joins and repartitions, and let the application refuse to start without them. Compare the description of the old and the new topology. If the state itself must change, run the new version under a new application ID with its own output topic beside the old one, let it catch up, and then switch the readers. The input topics must still contain the history it needs. See [§ 8](#8-building-testing-and-running-it).
</details>

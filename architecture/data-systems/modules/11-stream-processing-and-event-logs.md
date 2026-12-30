# Module 11: Stream Processing, Event Logs, and Stream-Table Duality

For decades, data engineering was dominated by the batch processing paradigm: transactional databases collected records during the day, and nightly batch ETL jobs (Hadoop MapReduce, SQL scripts) processed the data in bulk hours later. In modern architectures, business events occur continuously and demand real-time ingestion, stateful aggregation, and low-latency reaction. At the center of this paradigm shift is the **distributed append-only commit log**, which unifies databases, message queues, and real-time stream processing engines into a cohesive distributed architecture.

---

## 1. The Log as a Fundamental Data Primitive

In his seminal 2013 paper _"The Log: What every software engineer should know about real-time data's unifying abstraction"_, Jay Kreps articulated that an **append-only log** is the simplest possible storage abstraction: an ordered sequence of records appended strictly to the end and indexed by monotonically increasing sequence numbers (**offsets**).

```mermaid
graph LR
    subgraph The Append-Only Commit Log
        R0["Offset 0: Event A"]
        R1["Offset 1: Event B"]
        R2["Offset 2: Event C"]
        R3["Offset 3: Event D"]
        R4["Offset 4: Event E"]
        R0 --> R1 --> R2 --> R3 --> R4

        C1["Consumer 1 (Real-time: Offset 4)"] -.-> R4
        C2["Consumer 2 (Batch ML: Offset 1)"] -.-> R1
    end
```

### Traditional Message Queues versus Distributed Commit Logs

| Dimension | Traditional Message Queue (RabbitMQ, SQS, AMQP) | Distributed Commit Log (Apache Kafka, Apache Pulsar) |
| :-- | :-- | :-- |
| **Storage Model** | Transient. Messages are held in memory/disk until acknowledged. | Persistent append-only disk segments retained by time or size (e.g. 7 days or 1TB). |
| **Consumption Model** | **Destructive Consumption**: Once a consumer acknowledges a message, the broker permanently deletes it. | **Non-Destructive Consumption**: The broker retains messages. Consumers maintain their own independent read offsets. |
| **Multiple Consumers** | Competing consumers pattern; broadcasting requires complex fanout exchange duplication. | Free fanout. 100 independent services can consume the exact same log at their own pace without duplicating data. |
| **Replayability** | **Impossible**. Once processed, events cannot be re-read. | **Native**. A new microservice or buggy consumer can reset its offset to 0 and replay the entire history of events. |
| **Ordering Guarantees** | Often lost under concurrent consumers, message re-queues, and nacks. | **Strict total ordering** guaranteed within each individual partition. |

---

## 2. Partitioning, Ordering Guarantees, and Consumer Groups

To scale beyond the network and disk limits of a single machine, a topic is divided into multiple **Partitions**.

```mermaid
graph TD
    subgraph TopicOrders["Topic: orders (3 Partitions)"]
        subgraph Partition0["Partition 0 (Key Hash % 3 = 0)"]
            P0_0["Off 0: Cust 12"] --> P0_1["Off 1: Cust 15"] --> P0_2["Off 2: Cust 12"]
        end
        subgraph Partition1["Partition 1 (Key Hash % 3 = 1)"]
            P1_0["Off 0: Cust 43"] --> P1_1["Off 1: Cust 7"]
        end
        subgraph Partition2["Partition 2 (Key Hash % 3 = 2)"]
            P2_0["Off 0: Cust 98"] --> P2_1["Off 1: Cust 50"]
        end
    end
    subgraph ConsumerGroup["Consumer Group: fraud-detection"]
        C1["Consumer Instance 1"] --> Partition0
        C2["Consumer Instance 2"] --> Partition1
        C3["Consumer Instance 3"] --> Partition2
    end
```

### Ordering Invariants

- **Within a Partition**: The log provides a **strict, total monotonic ordering** guarantee. If event $E_1$ has offset 42 and event $E_2$ has offset 43 in Partition 0, all consumers reading Partition 0 will observe $E_1$ before $E_2$.
- **Across Partitions**: There is **no global ordering guarantee**. Events across different partitions can be consumed in arbitrary order depending on network latency and consumer thread scheduling.
- **Key-Based Routing**: Producers compute partition assignments via a deterministic hash: $\text{partition} = \text{hash}(\text{key}) \pmod{\text{num-partitions}}$. All events sharing the identical business key (e.g. `customer_id`) are routed to the same partition, guaranteeing **strict causal ordering per customer**.

### Consumer Groups and Cooperative Rebalancing

- A **Consumer Group** coordinates multiple worker instances to process partitions in parallel.
- **Partition Assignment Invariant**: Each partition is assigned to **at most one** consumer instance within the group at any given time. If a group has more consumers than partitions, the excess consumers sit completely idle as hot standbys.
- **Cooperative Sticky Rebalancing**: Modern protocols reassign only the specific partitions affected by a node failure or joining instance, avoiding "stop-the-world" consumer pauses across unaffected workers.

---

## 3. The Stream-Table Duality and Log Compaction

One of the most profound theoretical insights in modern data architecture is the **Stream-Table Duality**:

$$\text{Stream} \underset{\text{Changelog / CDC}}{\overset{\text{Fold / Aggregation}}{\longleftrightarrow}} \text{Table}$$

```mermaid
graph LR
    subgraph Stream-Table Duality
        Stream["Event Stream: [K=A, V=1], [K=B, V=5], [K=A, V=9]"]
        Table["State Table: [K=A -> V=9, K=B -> V=5]"]

        Stream -->|"Fold / Aggregation over Time"| Table
        Table -->|"Change Data Capture (CDC)"| Stream
    end
```

1. **Stream $\to$ Table**: A stream represents the continuous history of mutations. Replaying the event stream from the beginning and applying each mutation sequentially builds the current state table. (A table is a snapshot of a stream evaluated at a specific point in time).
2. **Table $\to$ Stream**: A table holds the latest state. Recording every mutation (`INSERT`, `UPDATE`, `DELETE`) as an event creates a change-data-capture stream. (A stream is the delta history of a table).

### Log Compaction (Tombstone Pruning)

In a standard log, segments are retained for a fixed duration (e.g. 7 days). However, if an event log represents the state of a database table (e.g. a `users` topic where key is `user_id`), retaining by time is flawed: inactive users are deleted after 7 days, while active users accumulate millions of redundant updates.

**Log Compaction** instructs the broker to retain **the latest value for every key** indefinitely:

```mermaid
graph LR
    subgraph Log Compaction in Action
        Old["Dirty Log: [K1: A], [K2: B], [K1: C], [K3: D], [K2: E], [K1: TOMBSTONE]"]
        Clean["Compacted Log: [K3: D], [K2: E]"]
        Old -->|"Background Cleaner Thread"| Clean
    end
```

- When a cleaner thread runs, it scans past segments and removes obsolete records whose keys have newer versions downstream.
- A **Tombstone** (a record with a non-null key and a `null` payload) indicates a deletion. The cleaner retains the tombstone long enough for all consumers to observe the delete, and subsequently purges the key entirely.
- Log-compacted topics enable stateful stream processing workers to restore state tables in minutes by reading only the latest snapshot of each key, rather than billions of historical raw events.

<!-- algorithm: LOG_COMPACT lib=../examples/lib/stream-table-duality.ts#StreamTableEngine -->

```text
LOG_COMPACT(events)
1  latest <- empty map
2  for each ev in events                   // scan in strictly increasing offset order
3      // invariant: latest[k] holds the highest-offset event seen for key k so far
4      latest[ev.key] <- ev
5  compacted <- empty list
6  for each ev in values(latest)
7      if ev.value != NIL                  // purge terminal tombstones after retention grace
8          append ev to compacted
9  return sort compacted ascending by ev.offset
```

**Complexity:** $O(E + K \log K)$ time and $O(K)$ memory for $E$ input events and $K$ distinct keys (production Kafka cleaners stream dirty segments into a bounded offset map keyed by hashed key digests to keep memory predictable). Sorting surviving records by original offset preserves relative causal order while guaranteeing identical state-table reconstruction for all non-deleted keys.

**Optimizations:** Production log cleaners never drop tombstones until `delete.retention.ms` elapses past segment cleanliness, allowing lagging consumers to observe deletes before final purge, and use two-phase segment compaction (head active segment untouched) to avoid interfering with active appends and reads. See [`../examples/lib/stream-table-duality.ts`](../examples/lib/stream-table-duality.ts).

Runnable implementations: TypeScript [`StreamTableEngine`](../examples/lib/stream-table-duality.ts), Python [`StreamTableEngine`](../examples/python/lib/stream_table_duality.py), Scala [`StreamTableEngine`](../examples/scala/lib/StreamTableDuality.scala).

---

## 4. Processing Guarantees: At-Most-Once, At-Least-Once, and Exactly-Once (EOS)

```mermaid
graph TD
    subgraph Delivery Semantics
        AMO["At-Most-Once: Commit Offset -> Process Event (Risk: Data Loss)"]
        ALO["At-Least-Once: Process Event -> Commit Offset (Risk: Duplicate Processing)"]
        EOS["Exactly-Once / Effectively-Once: Atomic End-to-End Idempotency (Zero Loss, Zero Duplicates)"]
    end
```

### 1. At-Most-Once Delivery

- The consumer commits its offset to the broker _before_ processing the message in business logic.
- If the worker crashes during processing, the newly restarted worker reads from the committed offset, **skipping the failed event**.
- Acceptable strictly for non-critical, loss-tolerant metrics (e.g. temperature telemetry).

### 2. At-Least-Once Delivery (Industry Baseline)

- The consumer processes the message in business logic, writes state, and _then_ commits its offset to the broker.
- If the worker crashes before committing the offset, the restarted worker re-reads the event, **processing it a second time**.
- Requires application business logic to be strictly **idempotent** ($f(f(x)) = f(x)$).

### 3. Effectively-Once Semantics (EOS / Exactly-Once)

Achieving exactly-once processing requires coordinated protocol support across the entire end-to-end pipeline:

```mermaid
sequenceDiagram
    autonumber
    participant Input as Input Topic (Partition 0)
    participant Worker as Stream Processing Engine (Flink / Kafka Streams)
    participant TxnCoord as Transaction Coordinator
    participant Output as Output Topic (Partition 1)

    Worker->>TxnCoord: 1. Begin Transaction
    Worker->>Input: 2. Fetch Event (Offset 42)
    Worker->>Worker: 3. Update Internal State Store (RocksDB)
    Worker->>Output: 4. Produce Aggregated Result (Uncommitted)
    Worker->>TxnCoord: 5. Write Input Offset 42 to Transaction
    TxnCoord->>Output: 6. Commit Markers Written Atomically to Output & Offset Topics!
    Note over Output: Downstream consumers in 'read_committed' mode now observe result!
```

- **Idempotent Producers**: The broker assigns each producer a 64-bit Producer ID (PID) and tracks sequence numbers per partition. Duplicate network retransmissions are detected and discarded at the broker with zero duplicates stored.
- **Two-Phase Commit (2PC) Transactions**: The stream processor coordinates a distributed transaction spanning the consumed input offset, the local state store mutations, and the produced downstream messages. Output messages are stamped with commit markers; downstream consumers operating in `read_committed` mode buffer uncommitted messages and expose them only after the commit marker arrives.

---

## 5. Time Semantics and Windowing: Event Time, Watermarks, and Windows

In real-world networks, physical message transmission experiences arbitrary latency: a mobile app records an event at 12:00:00 (Event Time), but network disconnects delay message delivery until 12:15:00 (Processing Time).

```mermaid
graph TD
    subgraph Three Notions of Time
        EventTime["1. Event Time: Timestamp when event occurred on user device"]
        IngestionTime["2. Ingestion Time: Timestamp when event reached broker partition"]
        ProcessingTime["3. Processing Time: Clock timestamp of stream worker executing query"]
    end
```

### Watermarks and Out-of-Order Handling

To perform accurate time-windowed aggregations (e.g. "count active users in 5-minute tumbling windows"), stream processors must evaluate queries based strictly on **Event Time**.

A **Watermark** is a temporal control signal injected into the event stream that asserts progress:

$$\text{Watermark}(T) \implies \text{No further events with EventTime} < T \text{ will arrive.}$$

```mermaid
graph LR
    subgraph Event Stream with Watermark
        E1["Event (t = 12:01)"] --> E2["Event (t = 12:03)"] --> W["WATERMARK (T = 12:02)"] --> E3["Event (t = 12:00) (LATE!)"]
    end
```

- When the stream processor observes $\text{Watermark}(T = 12:05)$, it triggers the closure and emission of the $[12:00, 12:05)$ window.
- **Late-Arriving Data**: If an event with Event Time $12:03$ arrives _after_ $\text{Watermark}(12:05)$, it is classified as late data. The engine can either:
  1. Drop the event.
  2. Route it to a Dead Letter Queue / Side Output.
  3. Emit an updated window correction (retraction/upsert).

### Window Types

```mermaid
graph TD
    subgraph Windowing Strategies
        Tumbling["Tumbling Window: Fixed, Non-overlapping (e.g. 0-5m, 5-10m)"]
        Hopping["Hopping / Sliding Window: Overlapping (e.g. 5m window sliding every 1m)"]
        Session["Session Window: Dynamic, Inactivity-Gap Bounded (e.g. user activity)"]
    end
```

![Event Logs and Stream Processing: Log Compaction and Event-Time Watermarks](../assets/11-log-compaction-and-watermarks-animated.svg)

_Step-by-step mechanics:_ (1) An append-only partition accumulates multiple updates per key alongside out-of-order event timestamps. (2) Background log compaction retains only the latest offset per key (`K3: D`, `K2: E`) and prunes `null`-payload tombstones after `delete.retention.ms` to enable fast state recovery. (3) As $\text{Watermark}(12:05)$ sweeps across the stream, the processor closes and emits tumbling window $[12:00, 12:05)$ deterministically on event time. (4) Late-arriving events with timestamps behind the watermark (such as `12:03`) are dropped, routed to a side output, or emitted as window upserts.

---

## 6. Then vs Now: Stream Processing Evolution

| Dimension | Classical Era (2000s) | Big Data Era (2010s) | Modern State-of-the-Art (2020s–Present) |
| :-- | :-- | :-- | :-- |
| **Pipeline Architecture** | Nightly batch ETL scripts running on relational databases | Lambda Architecture: Speed layer (Storm) + Batch layer (Hadoop) | **Kappa Architecture**: Single stream engine (Flink/Kafka Streams) for both real-time and historical backfills |
| **State Management** | External remote databases (Redis/PostgreSQL) bottlenecking throughput | In-memory JVM heaps prone to massive GC pauses | Local embedded disk-backed state stores (RocksDB) with async changelog backup |
| **Time Semantics** | Wall-clock Processing Time (non-deterministic results) | Heuristic delayed batching | Strict Event Time with dynamic Watermark generation |
| **Storage Convergence** | Discrete message queues separate from analytical stores | Kafka coupled with HDFS/S3 data dumps | Unified tiered storage (Kafka/Pulsar streaming hot data, offloading segments to S3/Iceberg) |

### Batch engines, micro-batches, and continuous processing

A distributed engine such as Apache Spark does not run each step at once. Its [transformations are lazy](https://spark.apache.org/docs/latest/rdd-programming-guide.html): they build a plan, and an action that needs a result runs it. The engine cuts the plan into **stages**. A stage ends where a **shuffle** must move rows between machines, for example to group or join by a key.

- **Skew.** If one key has far more rows than the others, one task of a stage runs long after the rest.
- **Broadcast join.** If one side of a join is small, the engine can send a copy of it to each worker and avoid shuffling the large side.
- **Adaptive execution.** [Adaptive Query Execution](https://spark.apache.org/docs/latest/sql-performance-tuning.html#adaptive-query-execution) in Spark SQL uses statistics from the running query to change the plan, including the split of skewed partitions in a sort-merge join. It is on by default since Spark 3.2.0.

A stream can run as a series of small batches (**micro-batch**) or process records as they arrive (**continuous**). Spark Structured Streaming [uses micro-batches by default](https://spark.apache.org/docs/latest/streaming/apis-on-dataframes-and-datasets.html#triggers):

| Trigger or mode | Behaviour |
| :-- | :-- |
| Default | The next micro-batch starts when the previous one ends |
| Fixed interval | Micro-batches start at the set interval |
| Available-now | Processes what is available, possibly in several micro-batches, then stops. The one-time trigger is deprecated in its favour |
| Real-time Mode, since Spark 4.1.0 | [Processes records as they arrive, for low latency](https://spark.apache.org/docs/latest/streaming/real-time-mode.html), for a limited set of queries |
| Continuous processing, experimental; the Spark docs call it legacy and point to Real-time Mode | [Low latency with at-least-once guarantees, map-like operations only](https://spark.apache.org/docs/latest/streaming/real-time-mode.html#comparison-with-other-modes) |

A processing guarantee of an engine does not reach further than its sink. See [§4](#4-processing-guarantees-at-most-once-at-least-once-and-exactly-once-eos).

---

## 7. Production Failure Modes and Anti-Patterns

### 1. The Poison Pill Consumer Blockade

- **Symptom**: An entire partition halts processing; consumer lag climbs exponentially across an entire business domain.
- **Root Cause**: A single malformed message (unparseable JSON, invalid schema) crashes the consumer thread. Because the offset is not committed, the consumer restarts, fetches the exact same message, and crashes again in an infinite loop.
- **Mitigation**: Implement a try/catch wrapper that routes unparseable messages to a **Dead Letter Queue (DLQ)** topic with error headers and commits the offset to advance.

### 2. Consumer Rebalance Storms

- **Symptom**: Stream processing cluster spends $100\%$ of its time rebalancing; message throughput drops to zero.
- **Root Cause**: A heavy batch of messages takes longer to process than `max.poll.interval.ms` (e.g. 5 minutes). The broker assumes the consumer has died, evicts it from the group, and triggers a rebalance. When the consumer finishes and attempts to commit, it is rejected, causing another rebalance.
- **Mitigation**: Increase `max.poll.interval.ms`, reduce `max.poll.records`, decouple message fetching from processing using internal thread pools, and adopt Cooperative Sticky Assignors.

### 3. Out-of-Memory via State Store Bloat in Unbounded Windows

- **Symptom**: Flink or Kafka Streams worker nodes run out of memory or disk space.
- **Root Cause**: A stateful stream join or session window is configured without a timeout or clean-up TTL (`joinWindow.grace(0)`). Keys with missing join partners accumulate in embedded RocksDB storage indefinitely.
- **Mitigation**: Explicitly configure state store retention limits and purge inactive keys via state TTL policies.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Expanding partition count on a keyed compacted topic breaking per-key ordering**

- **Naive assumption / failure mode:** Doubling partitions on an active `users` topic from 6 to 12 to relieve consumer throughput assumes `hash(key) % numPartitions` keeps causal history intact for each customer.
- **Mechanism and observable signal:** Existing keys remap to new partitions while older records remain on old partitions; consumers read a newer `UPDATE` from partition 9 before processing an earlier `CREATE` or `DELETE` still queued in partition 3, producing out-of-order state flips and resurrected records.
- **Production practice and trade-off:** Over-provision partition counts up front (or migrate by dual-writing to a new topic with clean cutover/drain rather than resizing in place), trading modest per-partition broker metadata overhead for unbreakable per-key ordering.

**Case 2: Tombstone retention shorter than consumer outage causing silent delete loss**

- **Naive assumption / failure mode:** Lowering `delete.retention.ms` on a compacted changelog topic aggressively to free disk assumes every downstream consumer stays caught up continuously.
- **Mechanism and observable signal:** When a consumer or rebuild job lags longer than the tombstone grace window, compaction purges the `null` tombstone before the consumer reads it; the consumer's local database retains the deleted row permanently while the upstream table has dropped it.
- **Production practice and trade-off:** Set `delete.retention.ms` strictly above maximum expected consumer restore/downtime SLA and alert on consumer lag approaching the retention window, trading extra tombstone disk footprint for delete-propagation durability.

## Expert and Niche Boundary Cases

- **Stream-to-table fold removes keys on `null` tombstones — Trigger:** Appending updates for `user:1`, `user:2`, `user:3` followed by a `null`-payload event for `user:2`, then calling `materializeTable()`. **Observable signal:** Resulting table holds size `2`, returns `'Alice v2'` for `user:1`, `'Charlie v1'` for `user:3`, and `table.has('user:2') === false`. **Blast radius:** Treating `null` as a literal string or skipping deletion leaves phantom deleted records inside materialized KTables indefinitely. **Decision/containment rule:** Distinguish deletion tombstones explicitly in the wire contract (`value === null`) and test tombstone folding across all stateful consumers. Proof: [`../examples/stream-table-duality.test.ts`](../examples/stream-table-duality.test.ts) › `"correctly folds mutation stream into a consistent state table"` — asserts `table.size === 2`, latest `'Alice v2'` for `user:1`, and `table.has('user:2') === false` after tombstone append.
- **Compacted log rebuilds state identically to full raw stream — Trigger:** Appending 10 interleaved updates and a `k3` tombstone, compacting down to 3 surviving records (`k1`, `k2`, `k4`), and folding both streams into maps. **Observable signal:** `compactedLog.length === 3` and `Object.fromEntries(rawTable)` equals `Object.fromEntries(tableFromCompacted)` key-for-key. **Blast radius:** Compacting oldest-wins or forgetting to sort surviving offsets corrupts state recovery or reverses cross-key offset progression. **Decision/containment rule:** Keep strictly the highest offset per key, sort surviving records ascending by offset, and verify equality against full-log replay in tests. Proof: [`../examples/stream-table-duality.test.ts`](../examples/stream-table-duality.test.ts) › `"proves that state table rebuilt from compacted log is identical to full raw log"` — asserts `compactedLog.length === 3` and deep equality between raw-log and compacted-log materialized tables.
- **Late-arriving events falling behind event-time watermarks — Trigger:** An offline mobile client reconnects and publishes an event whose `EventTime` precedes the already-emitted window watermark `T`. **Observable signal:** Window emission already closed, forcing the operator either to drop the event (increasing late-drop metrics), route it to a side output, or emit a downstream retraction/upsert. **Blast radius:** Under-counted billing/SLA aggregations or unexpected duplicate emissions when downstream sinks ignore retractions. **Decision/containment rule:** Define an explicit allowed-lateness policy paired with dead-letter/side-output monitoring and idempotent upsert sinks for corrected windows. Proof: non-executable — `StreamTableEngine` in `../examples/` models offset-ordered key compaction without event-time watermark windows; see [Watermarks and Out-of-Order Handling](#watermarks-and-out-of-order-handling).

## Continuity

- **Previous module:** [Module 10: Data Encoding, Binary Serialization, and Schema Evolution](10-encoding-serialization-and-schema-evolution.md)
- **Next module:** [Module 12: Architectural Decision Matrix, Workload Characterization, and Polyglot Persistence](12-architectural-decision-matrix-and-polyglot-persistence.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 11 of 12 on the ordered route; unifies commit logs, stream-table duality, watermarks, and delivery semantics.
- **Cross-track ownership:** [distributed-systems · Module 10 §3: Delivery Semantics and Exactly-Once Processing](../../../architecture/distributed-systems/modules/10-messaging-logs-and-delivery-semantics.md#3-delivery-semantics-and-exactly-once-processing) owns formal log delivery-semantics theory; this track owns stream-table duality, compaction, and windowing mechanics.
- **Cross-track ownership:** [system-design · Module 18 §2: High-Level Architecture, Segmented Commit Log, and Zero-Copy I/O](../../../architecture/system-design/modules/18-distributed-message-queue.md#2-high-level-architecture-segmented-commit-log-and-zero-copy-io) owns broker segment/zero-copy `sendfile` architecture.

---

## Interview Drill

<details><summary>1. What is the fundamental difference between a traditional message queue (like RabbitMQ) and a distributed commit log (like Apache Kafka)?</summary>

The fundamental distinction lies in their **storage and consumption models**:

- **Traditional Message Queue**: Uses **destructive consumption**. When a consumer reads and acknowledges a message, the broker permanently deletes it from storage. It is designed for task dispatching between competing consumers. Once consumed, messages cannot be replayed by other services.
- **Distributed Commit Log**: Uses **non-destructive, append-only persistent storage**. Messages are stored sequentially in disk segments and retained according to time or size policies (e.g. 7 days or 1TB), completely independent of consumer consumption. Consumers track their own read progress via **offsets**.

This permits multiple independent systems to consume the same stream at their own pace, and allows new services to reset their offset to zero to replay the entire history of events.
</details>

<details><summary>2. Explain the Stream-Table Duality and how Log Compaction leverages this duality to maintain state.</summary>

The Stream-Table Duality establishes that a stream and a table are two representations of the same underlying data:

- **Stream $\to$ Table**: An event stream records every mutation over time. Aggregating or folding that stream from the beginning produces the current state table.
- **Table $\to$ Stream**: Taking the continuous delta change log (CDC) of a state table produces an event stream.

**Log Compaction** leverages this by enforcing that for a specific topic, the broker retains **the latest value for every key** indefinitely, purging older intermediate updates for that key. This allows the topic to act as a durable, compact backup of a state table. A newly launched stream worker can reconstruct its entire local state store in minutes by consuming only the latest compacted state per key, rather than replaying millions of historical raw transactions.
</details>

<details><summary>3. How does Apache Kafka achieve Exactly-Once Semantics (EOS) in a stream-processing read-process-write pipeline?</summary>

Kafka achieves EOS through the coordinated combination of two mechanisms:

1. **Idempotent Producers**: The producer is assigned a 64-bit Producer ID (PID). Each batch of messages sent to a partition carries a sequence number. The broker detects and discards duplicate network retransmissions, guaranteeing that network retries never write duplicate messages to a partition.
2. **Two-Phase Commit Distributed Transactions**: The stream processing engine coordinates an atomic transaction spanning:
   - Producing output messages to downstream topics.
   - Committing consumed input offsets to the internal `__consumer_offsets` topic.

A Transaction Coordinator writes a commit marker across the participating partitions. Downstream consumers running in `read_committed` mode buffer uncommitted messages and expose them to application logic only after the commit marker arrives. If a worker crashes mid-stream, uncommitted messages and offsets are aborted together, ensuring zero loss and zero duplicate state updates.
</details>

<details><summary>4. Why does ordering in Apache Kafka hold only within a partition, and how does key-based hashing guarantee causal ordering for business entities?</summary>

Kafka partitions are independent physical append-only logs hosted on different broker nodes. While each individual partition maintains a single sequential append head with strictly increasing monotonic offsets, there is no global clock or cross-partition barrier synchronization. Therefore, messages written across different partitions have no relative ordering guarantees.

To enforce ordering for a specific business entity (e.g. a customer account), the producer assigns the entity ID as the message **Key**. The producer client computes:

$$\text{Partition} = \text{hash}(\text{Key}) \pmod{\text{Total Partitions}}$$

Because the hash function is deterministic, every single event for that specific customer is guaranteed to be appended to the **exact same partition**, ensuring that the customer's events are processed in strict, uncompromised causal order.
</details>

<details><summary>5. What is a Watermark in event-time stream processing, and how does it balance latency versus completeness?</summary>

In stream processing, network delays cause events to arrive out of chronological order (a message with Event Time 12:01 might arrive after a message with Event Time 12:04).

A **Watermark** is a control event flowing through the data stream that carries a timestamp $T$, asserting the completion heuristic: _"The engine assumes no further events with Event Time $t < T$ will arrive."_

When $\text{Watermark}(T = 12:05)$ arrives at a window operator, the operator immediately triggers the computation and emission of the $[12:00, 12:05)$ window:

- An **aggressive watermark** (close to real time) minimizes latency, emitting window results quickly, but increases the probability that legitimate late-arriving events are dropped.
- A **conservative watermark** (lagging behind real time) maximizes completeness by waiting longer for straggling events, but increases overall pipeline end-to-end latency and state store memory consumption.

</details>

<details><summary>6. What causes a "Consumer Rebalance Storm" in Apache Kafka, and how does the Cooperative Sticky Assignor mitigate it?</summary>

A Consumer Rebalance Storm occurs when one or more consumer workers take longer to process a batch of messages than the configured `max.poll.interval.ms`.

The Kafka broker assumes the worker has died, evicts it from the consumer group, and triggers a group-wide **rebalance**. Under the legacy **Eager Rebalance protocol**, _all_ consumers in the group must revoke _all_ their assigned partitions, stop processing, and re-join the group. While rebalancing, the backlog grows; when workers re-acquire partitions, they face larger message batches, take longer to process, timeout again, and trigger another rebalance in a catastrophic death spiral.

The **Cooperative Sticky Assignor** resolves this:

1. It avoids "stop-the-world" revocations.
2. Unaffected consumer instances **continue processing their existing partitions uninterrupted**.
3. Only the specific partitions migrating between instances are reassigned, reducing rebalance latency by $90\%+$ and preventing cascading group meltdowns.

</details>

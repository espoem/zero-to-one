# Module 10 — Messaging, Distributed Logs, and Delivery Semantics

In distributed systems, state is not static; it is an evolving stream of events. Rather than communicating via synchronous request-response RPCs (which tightly couple service lifecycles), high-scale architectures decouple producers and consumers using an **Append-Only Distributed Commit Log**. This module analyzes the log as the fundamental source of truth, **Apache Kafka's architecture** (Partitions, In-Sync Replicas, High Watermark), delivery semantics (**At-Least-Once**, **Idempotent Producers**, **Transactional Exactly-Once**), **Consumer Rebalance Storms**, **KIP-848**, and **Kafka 4.2 Share Groups (KIP-932)**.

---

## 1. The Distributed Commit Log as Source of Truth

As Martin Kleppmann formulated in _"Turning the Database Inside Out"_, a database table is merely a cached materialized view of an underlying stream of changes:

$$\text{State} = \sum_{i=1}^n \Delta_i \quad (\text{Folding event log changes over time})$$

```mermaid
flowchart LR
    direction LR
    AppendOnly["Append-Only Event Log\n[OrderCreated] -> [PaymentReceived] -> [OrderShipped]"]
    AppendOnly --> Engine["Stream Consumers / Materialized Views"]
    Engine --> Postgres["Relational DB View (Current State)"]
    Engine --> ES["Elasticsearch Index (Search View)"]
    Engine --> Analytics["Data Lakehouse (Analytics View)"]
```

---

## 2. Apache Kafka Architecture: Partitions, ISR, and High Watermark

Apache Kafka provides high throughput by sharding topics into independent, sequential, append-only **Partitions**:

```mermaid
flowchart TD
    subgraph KafkaPartition["Kafka Partition Mechanics"]
        direction LR
        P0["Offset 0"] --> P1["Offset 1"] --> P2["Offset 2"] --> HW["Offset 3: High Watermark (HW)\n(Highest offset replicated to all ISRs)"]
        HW --> P4["Offset 4: Uncommitted (LEO)\n(Replicated only to Leader)"]
    end
```

### 1. High Watermark (HW) vs. Log End Offset (LEO)

- **Log End Offset (LEO)**: The offset of the next record to be written to a partition.
- **High Watermark (HW)**: The offset of the latest record that has been successfully replicated to all active **In-Sync Replicas (ISR)**.
- **Consumer Isolation Guarantee**: Consumers are only permitted to read records up to the High Watermark (`offset < HW`), preventing readers from observing uncommitted records that could be lost during leader failover.

### 2. Producer Acknowledgment (`acks`) and Durability

The producer configuration `acks` governs durability:

- `acks=0`: Fire-and-forget. Zero durability; highest throughput.
- `acks=1`: Leader writes to local log and replies immediately. If leader crashes before replication, acknowledged records are lost!
- `acks=all` (or `-1`): Leader waits for all replicas in the ISR to acknowledge the write.
  - **The Critical Trap**: `acks=all` must be paired with `min.insync.replicas >= 2`! If `min.insync.replicas = 1`, and all followers fall out of sync, `acks=all` silently degrades to `acks=1`, losing data on leader crash.
  - Set `unclean.leader.election.enable = false` to forbid out-of-sync replicas from ever becoming leader.

---

## 3. Delivery Semantics and Exactly-Once Processing

```mermaid
flowchart TD
    subgraph DeliveryTaxonomy["Distributed Messaging Delivery Semantics"]
        direction TD
        AtLeastOnce["At-Least-Once (Standard):\nProducer retries on timeout;\nConsumers may receive duplicate messages."]
        AtMostOnce["At-Most-Once:\nProducer fires without retry;\nMessages may be lost, but duplicates never occur."]
        Idempotent["Idempotent Producer:\nBroker deduplicates retries per partition using Producer ID (PID)\nand sequence numbers."]
        EOS["Transactional Exactly-Once Processing (EOS):\nAtomic read-process-write across multiple Kafka topics & offset commits\nusing a Transaction Coordinator."]
    end
```

### 1. Idempotent Producer (`enable.idempotence = true`)

The broker assigns each producer a 64-bit Producer ID (`PID`). For every partition, the producer maintains a monotonically incrementing sequence number ($0, 1, 2, \dots$). If a network timeout causes a producer to re-send message $k$, the broker inspects the partition log:

- If sequence number $k$ was already recorded, the broker returns `ACK` without appending a duplicate.

### 2. Transactional Exactly-Once (Kafka Transactions)

Kafka's transactional API coordinates atomic commits across input consumer offsets and output topic partitions using a **Transaction Coordinator** and two-phase commit markers:

```typescript
await producer.beginTransaction();
await producer.send({ topic: 'analytics-events', messages: transformedBatch });
await producer.sendOffsets({ consumerGroupId: 'etl-group', offsets: currentOffsets });
await producer.commitTransaction();
```

Downstream consumers configured with `isolation.level = read_committed` will buffer uncommitted transactional batches, exposing messages to application code only after the transaction commit marker is written.

---

## 4. Consumer Groups, Rebalances, and KIP-848

Kafka partitions are distributed among consumers in a **Consumer Group**, providing horizontal scale-out processing:

```mermaid
flowchart LR
    direction LR
    subgraph TopicPartitions["Topic with 4 Partitions"]
        P0["Partition 0"]
        P1["Partition 1"]
        P2["Partition 2"]
        P3["Partition 3"]
    end
    subgraph ConsumerGroup["Consumer Group (2 Consumers)"]
        C1["Consumer 1\n(Reads P0, P1)"]
        C2["Consumer 2\n(Reads P2, P3)"]
    end
    P0 --> C1
    P1 --> C1
    P2 --> C2
    P3 --> C2
```

### The Rebalance Storm Trap

In classic Kafka (prior to KIP-848), when a consumer is added or removed, or when a slow message handler causes `max.poll.interval.ms` to elapse, the entire consumer group triggers a **Stop-The-World Rebalance**:

1. All consumers pause processing and revoke partition assignments.
2. Group coordinator elects a leader consumer to compute new partition mappings.
3. Consumers re-join and resume reading. On heavy clusters, slow consumers trigger repeated timeouts, locking the entire group in an endless **Rebalance Loop**.

### KIP-848: Next-Generation Consumer Rebalance Protocol

Introduced in Kafka 3.7+ and standard in modern deployments, KIP-848 moves partition assignment logic entirely to the broker-side coordinator. Rebalances become **incremental and cooperative**: consumers retain their active partitions while newly assigned partitions are added in the background, eliminating stop-the-world pauses.

### Kafka 4.2 GA: Share Groups / Queues for Kafka (KIP-932)

In classic Kafka, partition count limits consumer parallelism: a topic with 4 partitions can support at most 4 active consumers in a group. Made **Generally Available in Kafka 4.2 (March 2026)**, **Share Groups (KIP-932)** introduce true point-to-point queue semantics:

- Multiple consumers within a share group can cooperatively consume messages from the **same partition**.
- Acknowledgments occur at the individual message level (`ACK`, `REJECT`, `RELEASE`), bringing RabbitMQ/SQS-style competitive consumption directly to high-throughput Kafka topics.

---

## 5. The Partition Count Trap: Broken Key Ordering

A foundational rule of distributed logs: $$\text{Ordering is guaranteed STRICTLY within a single partition, NEVER across partitions.}$$

When messages are published with a key $K$, Kafka maps the key to a partition via hash modulo: $$\text{partition} = \text{murmur2}(K) \pmod N$$

```mermaid
flowchart TD
    Key["Key: 'user_123'"] --> Hash["murmur2('user_123')"]
    Hash --> Mod4["Mod 4 Partitions -> Maps to Partition 2"]
    Mod4 --> Success["All 'user_123' events stay strictly ordered!"]

    Hash -.->|"Operator adds partitions! N changes from 4 to 8"| Mod8["Mod 8 Partitions -> Maps to Partition 6!"]
    Mod8 --> OutOfOrder["Subsequent 'user_123' events sent to Partition 6!\n(ORDERING PERMANENTLY DESTROYED!)"]
```

> [!WARNING]
> Increasing the partition count of an existing topic **breaks the hash mapping of existing keys**. Subsequent updates for key $K$ will route to a new partition while older unconsumed updates sit in the former partition, permanently destroying per-key causality!

---

<!-- algorithm: LOG_READ_UP_TO_HW lib=../examples/lib/log-partition.ts#LogPartition -->

```text
LOG_READ_UP_TO_HW(records, highWatermark, fromOffset)
1  // invariant: 0 <= highWatermark <= length(records) and every returned record has offset < highWatermark
2  safeEnd <- highWatermark
3  if fromOffset >= safeEnd
4      return []
5  out <- []
6  for i <- fromOffset to safeEnd - 1
7      append records[i] to out
8  return out
```

Clamping the consumer read window strictly below `highWatermark` (which itself is bounded above by `LEO = length(records)`) guarantees consumers never observe uncommitted tail records that could be truncated during a leader failover. Time complexity is $O(K)$ where $K = \max(0, \text{highWatermark} - \text{fromOffset})$; space complexity is $O(K)$ for the returned slice (or $O(1)$ on zero-copy `sendfile` broker paths).

**Optimizations:** Bounding reads by `max.partition.fetch.bytes` and using OS `sendfile()` zero-copy transfers from page cache to socket avoids kernel-to-userspace buffer copies and heap churn, trading away in-broker TLS termination (which forces user-space reads).

Runnable implementations: TypeScript [`LogPartition`](../examples/lib/log-partition.ts), Python [`LogPartition`](../examples/python/lib/log_partition.py), Scala [`LogPartition`](../examples/scala/lib/LogPartition.scala).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Consumer Rebalance Storm Triggered by Slow Batch Processing**

- **Naive assumption / failure mode:** A consumer group increases `max.poll.records` to boost throughput while running synchronous external API calls per message, leaving `max.poll.interval.ms` at default.
- **Mechanism and observable signal:** A single slow batch exceeds `max.poll.interval.ms`; the broker evicts the consumer and triggers a rebalance across the group, revoking partitions, forcing duplicate reprocessing from the last committed offset, and repeating endlessly (`rebalance_rate` surges while `consumer_lag` climbs).
- **Production practice and trade-off:** Enable KIP-848 broker-side incremental cooperative rebalancing, cap `max.poll.records` to stay well inside `max.poll.interval.ms`, or offload variable-latency work to Share Groups (KIP-932) where per-record locks avoid head-of-line group revocations; this lowers peak batch size slightly to eliminate cluster-wide stop-the-world loops.

**Case 2: `unclean.leader.election.enable=true` Silently Rewriting Committed History**

- **Naive assumption / failure mode:** Operators enable unclean leader election to recover partition availability rapidly during a simultaneous outage of all in-sync replicas.
- **Mechanism and observable signal:** A lagging out-of-ISR follower takes leadership at a lower LEO, immediately truncating records that producers already received `acks=all` for; consumers with offsets above the new LEO hit `OffsetOutOfRange` or silently skip/diverge from previously read records (visible via `UncleanLeaderElectionsPerSec > 0`).
- **Production practice and trade-off:** Keep `unclean.leader.election.enable=false` paired with `acks=all` and `min.insync.replicas >= 2` across 3 AZs; accept localized partition unavailability until an ISR member returns rather than silently corrupting downstream materialized views.

## Expert and Niche Boundary Cases

- **Uncommitted records between HW and LEO are invisible to consumers — Trigger:** Producer appends records `0..3` (`LEO = 4`) while replication has only advanced `highWatermark` to `2`. **Observable signal:** `readConsumer(0)` returns strictly `[msg0, msg1]` and excludes offsets `2` and `3` until `highWatermark` advances to `4`. **Blast radius:** Reading up to `LEO` exposes uncommitted records that vanish on leader crash, causing ghost side effects in consumers and downstream databases. **Decision/containment rule:** Always gate consumer visibility on `offset < HW` (and `lastStableOffset` when `isolation.level=read_committed` for transactions). Proof: [`../examples/log-partition.test.ts`](../examples/log-partition.test.ts) › `"High Watermark isolates uncommitted entries from consumers"` — asserts `readConsumer(0)` returns only `msg0` and `msg1` at `HW = 2` and exposes `msg2` and `msg3` only after `HW` advances to `4` (companion bounded spec `10-log-hw-isolation.tla.ts` checks all offsets across `LEO <= 3`).
- **Partition-count expansion remaps existing keys and destroys ordering — Trigger:** An operator increases a live topic's partition count from `4` to `6` while keyed records are in flight. **Observable signal:** `hashPartitionKey('user_order_99882', 4)` differs from `hashPartitionKey('user_order_99882', 6)`, sending subsequent updates for that key to a different partition while prior events wait unconsumed in the original partition. **Blast radius:** Consumers process newer state transitions before older ones for the affected fraction of keys (irreversible per-key causality violation). **Decision/containment rule:** Create a new topic with the target partition count, drain consumers on the old topic, or migrate via key-preserving dual-read sequencing rather than resizing stateful keyed topics in place. Proof: [`../examples/log-partition.test.ts`](../examples/log-partition.test.ts) › `"Increasing topic partition count breaks per-key routing and ordering"` — asserts `hashPartitionKey(userKey, 4) !== hashPartitionKey(userKey, 6)`.
- **Idempotent producer sequence-window exhaustion resets deduplication — Trigger:** In Kafka, producer retries persist across broker restarts or exceed the broker's cached per-PID sequence window (or `producer.id` expires after inactivity). **Observable signal:** Broker returns `OutOfOrderSequenceNumber` or `DuplicateSequenceNumber` errors, or silently appends a duplicate once an expired PID receives a fresh ID. **Blast radius:** Breaks single-partition at-most-once append guarantees during prolonged outages or idle producer spikes. **Decision/containment rule:** Bound `delivery.timeout.ms`, handle fatal sequence exceptions explicitly, and keep application-level idempotency keys on downstream sinks for long-running retries. Proof: non-executable — the local log partition model does not implement broker PID/epoch sequence caching or expiration; see [§3](#3-delivery-semantics-and-exactly-once-processing).

## Continuity

- **Previous module:** [Module 09: Distributed Transactions & Atomic Commit](09-distributed-transactions-and-atomic-commit.md) connects the Transactional Outbox directly to durable log append and CDC pipelines.
- **Next module:** [Module 11: CRDTs & Strong Eventual Consistency](11-conflict-free-replicated-data-types-crdts.md) shifts from totally ordered server logs to coordination-free replicated state convergence.
- **Study path:** Stop 5 of 6 (Transactions, Logs & CRDTs) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [data-systems · Module 11 §2: Partitioning, Ordering Guarantees, and Consumer Groups](../../data-systems/modules/11-stream-processing-and-event-logs.md#2-partitioning-ordering-guarantees-and-consumer-groups) owns stream processing operations and compaction; this track owns the log abstraction, HW/LEO safety, and delivery-semantics invariants.
- **Cross-track ownership:** [system-design · Module 18 §4: Consumer Pull Protocol, Rebalancing Evolution, Coordination, and Advanced Broker Features](../../system-design/modules/18-distributed-message-queue.md#4-consumer-pull-protocol-rebalancing-evolution-coordination-and-advanced-broker-features) covers broker-level sizing and KIP evolution; [redis · Module 06 §2: Streams](../../../technologies/redis/modules/06-messaging-pubsub-streams-and-queues.md#2-streams) owns Redis Streams consumer-group realization.

## Interview Drill

<details><summary>1. In Kafka, why does `acks=all` not guarantee durability if `min.insync.replicas` is set to 1?</summary>

`acks=all` means the leader waits for acknowledgments from all members currently in the In-Sync Replicas (ISR) set. If followers crash or fall behind, the leader removes them from the ISR. If `min.insync.replicas` is configured to 1, the leader becomes the sole member of the ISR. The leader commits the write locally, confirms to the producer that `acks=all` was satisfied, and immediately crashes. Because no other node possessed the message, the acknowledged data is permanently lost. Durability requires `min.insync.replicas >= 2`.
</details>

<details><summary>2. Why does Kafka guarantee message ordering only within a partition and not across an entire topic?</summary>

Kafka achieves massive horizontal throughput by distributing partitions across different physical broker nodes. Enforcing a total global ordering across all partitions would require a single centralized sequencer to timestamp and coordinate every write, reintroducing the exact single-machine bottleneck that partitioning was designed to eliminate. Restricting order to individual partitions allows each partition to append at maximum disk sequential write speeds independently.
</details>

<details><summary>3. What is the difference between an Idempotent Producer and Transactional Exactly-Once in Kafka?</summary>

- **Idempotent Producer**: Deduplicates retried messages within a single partition during network glitches. It does not provide multi-partition atomicity.
- **Transactional Exactly-Once**: Coordinates atomic read-process-write loops across multiple topic partitions and consumer offset commits. Either all emitted messages and the consumed offset are committed together, or none are, guaranteeing that an application failure mid-processing rolls back the entire batch.

</details>

<details><summary>4. What problem do Share Groups (KIP-932) solve in Kafka 4.2?</summary>

In standard Kafka consumer groups, a partition can be assigned to only one consumer at a time. If a topic has 3 partitions, spinning up 10 consumers leaves 7 consumers completely idle. Share Groups bring queue-like semantics to Kafka by allowing multiple consumers to pull and process individual messages concurrently from the same partition, enabling dynamic scale-out worker pools without having to artificially over-partition topics.
</details>

<details><summary>5. How does the KIP-848 consumer rebalance protocol eliminate stop-the-world pauses in large clusters?</summary>

In classic consumer groups, any membership change forces all consumers to revoke their partitions and pause processing while a member election runs. Under KIP-848, the partition assignor logic runs on the broker coordinator. Consumers communicate state via periodic heartbeats. When a rebalance occurs, the broker reassigns partitions incrementally: consumers continue processing their existing assigned partitions without interruption, receiving new partition assignments seamlessly on subsequent heartbeat cycles.
</details>

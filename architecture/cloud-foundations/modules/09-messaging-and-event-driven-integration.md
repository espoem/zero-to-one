# Module 09: Messaging and Event-Driven Integration

Synchronous communication between distributed cloud services creates tight temporal coupling, cascading failures, and fragile architectures. Event-driven architectures replace synchronous RPC calls with asynchronous messaging, decoupling producers from consumers in time, space, and scale. Engineers must master message queues, pub/sub topics, streaming logs, visibility timeouts, and consumer idempotency.

## 1. Queues vs. Topics vs. Streams

Cloud messaging services provide three fundamentally different abstractions:

| Dimension | Message Queues (e.g. SQS, Azure Queues) | Pub/Sub Topics (e.g. SNS, EventBridge) | Event Streams (e.g. Kinesis, Kafka) |
| :-- | :-- | :-- | :-- |
| **Consumption Model** | Point-to-point: Competing consumers pull messages; one consumer processes each message | 1-to-many fan-out: Messages pushed to all subscribed queues/endpoints | Partitioned commit log: Multiple consumer groups read replayable offsets |
| **Message Deletion** | Destructive: Message is deleted after consumer confirms successful processing | Ephemeral: Message is discarded once delivered to active subscribers | Retained: Messages persist on disk until retention expiry (e.g. 7 days) |
| **Ordering** | FIFO queues preserve order per group ID; Standard queues do not | Not ordered across parallel subscribers | Strictly ordered per partition / shard key |
| **Backpressure** | Natural: Messages accumulate safely in the queue until workers catch up | Push: Consumers can be overwhelmed unless buffered by an intermediate queue | Offset tracking: Consumer reads at its own pace |

```mermaid
flowchart TD
    subgraph Queue["1. Point-to-Point Queue (Competing Consumers)"]
        ProducerQ["Producer"] --> Q["Queue (SQS)"]
        Q --> W1["Worker 1 (Processes Job A)"]
        Q --> W2["Worker 2 (Processes Job B)"]
    end
    subgraph Topic["2. Pub/Sub Fan-Out (1-to-Many)"]
        ProducerT["Producer"] --> T["Topic (SNS / EventBridge)"]
        T --> Sub1["Billing Queue"]
        T --> Sub2["Analytics Queue"]
        T --> Sub3["Email Service"]
    end
    subgraph Stream["3. Partitioned Stream (Replayable Log)"]
        ProducerS["Producer"] --> S["Stream Partition"]
        S --> CGroup1["Consumer Group 1 (Offset: 412)"]
        S --> CGroup2["Consumer Group 2 (Offset: 390)"]
    end
```

## 2. Delivery Semantics: The Myth of "Exactly-Once"

In distributed systems subject to network unreliability (the Two Generals' Problem), network acknowledgments can be dropped, delayed, or lost. Cloud messaging systems support three delivery models:

1. **At-Most-Once**: The message is delivered 0 or 1 time. If a failure occurs, the message is lost. Unacceptable for business transactions.
2. **At-Least-Once**: The message is guaranteed to be delivered, but in the event of dropped acknowledgments or worker crashes during visibility windows, duplicate messages will be delivered. This is the universal standard for scalable cloud queues (Standard SQS, Pub/Sub, Service Bus).
3. **The "Exactly-Once" Myth**: Distributed systems cannot guarantee end-to-end exactly-once delivery across uncoordinated third-party systems without distributed locks or transactional outboxes. High-level "exactly-once" claims in cloud systems (such as SQS FIFO) guarantee deduplication only within a narrow time window (typically 5 minutes) based on a `MessageDeduplicationId`.

## 3. Visibility Timeout, Poison Messages, and DLQs

When a worker receives a message from a queue, the message is not deleted; it enters a temporary invisible state governed by the **Visibility Timeout**.

```mermaid
sequenceDiagram
    autonumber
    participant Queue as "SQS Queue"
    participant W as "Worker"
    participant DLQ as "Dead Letter Queue (DLQ)"

    Queue->>W: 1. ReceiveMessage (Starts Visibility Timeout: 30s)
    Note over W: Worker processes message...
    alt Success Case
        W->>Queue: 2a. DeleteMessage (Message removed permanently)
    else Crash or Timeout Case
        Note over Queue: 2b. Visibility Timeout (30s) expires without DeleteMessage!
        Note over Queue: Message becomes visible again for redelivery
    end
    Note over Queue: If receiveCount > maxReceiveCount (e.g. 3 attempts)
    Queue->>DLQ: 3. Divert Poison Message to DLQ for Inspection
```

- **Visibility Timeout Sizing**: Must be longer than the maximum anticipated processing time of a single transaction. If the timeout is set to 30 seconds but processing takes 45 seconds, a second worker will receive the exact same message while the first is still working, triggering duplicate processing.
- **Dead Letter Queue (DLQ)**: A malformed payload ("poison message") that causes consumer code to crash will repeatedly return to the queue upon timeout expiry. A DLQ isolates messages that exceed `maxReceiveCount` (e.g., 3 attempts), alerting operators without blocking the remaining queue traffic.

## 4. Consumer Idempotency and the Transactional Outbox Pattern

Because at-least-once delivery guarantees duplicate deliveries, **all message consumers must be engineered to be idempotent**.

### Implementing Consumer Idempotency

Every message must carry a unique, deterministic business identifier (e.g., `idempotencyKey = "order-create-4912"`). The consumer executes processing inside an atomic database transaction:

```
BEGIN TRANSACTION;
  -- 1. Attempt to insert the idempotency key with a UNIQUE constraint
  INSERT INTO processed_events (idempotency_key, processed_at)
  VALUES ('order-create-4912', NOW());

  -- 2. If insert succeeds (key is new), execute the business side-effect
  INSERT INTO orders (id, amount) VALUES (4912, 100.00);
COMMIT;
```

If a duplicate message arrives, the `INSERT INTO processed_events` fails with a unique constraint violation, and the consumer safely acknowledges the message without executing duplicate side effects.

### The Transactional Outbox Pattern

A classic distributed systems failure mode occurs when a service commits a local database transaction (e.g., creating an order) and then attempts to publish an event to SNS/SQS. If the network drops or the process crashes before publishing, the database has committed the state change, but the event is permanently lost.

```mermaid
flowchart LR
    App["Application Service"] -->|"1. Single Atomic DB Transaction"| DB["Database"]
    subgraph DB["Database"]
        OrdersTable["Orders Table"]
        OutboxTable["Outbox Table"]
    end
    OutboxTable -->|"2. Read via CDC / Polling"| Relay["Outbox Event Relay (Debezium / Lambda)"]
    Relay -->|"3. Guaranteed Publish"| Bus["Cloud Event Bus (EventBridge / SQS)"]
```

The **Transactional Outbox Pattern** saves the outgoing event into an `outbox` table inside the exact same local database transaction as the business entity. A background relay process (e.g., Debezium CDC or an outbox worker) reads committed outbox entries and publishes them to the cloud message broker with guaranteed reliability.

## 5. Executable Proofs

The SQS visibility timeout expiration, poison message dead-letter queue routing, and consumer idempotency deduplication invariants are verified in our test suite:

| Assertion / Invariant | Implementation Mechanism | Test File Reference |
| :-- | :-- | :-- |
| **Poison Message DLQ Routing** | Diverts message to DLQ after exceeding configured `maxReceiveCount` | [`../examples/09-messaging-dlq-and-idempotency.test.ts`](../examples/09-messaging-dlq-and-idempotency.test.ts) |
| **Idempotency Deduplication** | Proves duplicate at-least-once deliveries are discarded without duplicate execution | [`../examples/09-messaging-dlq-and-idempotency.test.ts`](../examples/09-messaging-dlq-and-idempotency.test.ts) |

## 6. Then vs. Now: Messaging Paradigm Shift

- **Then**: Synchronous REST calls between monolithic microservices; point-to-point coupling; single message broker VMs running RabbitMQ without durable tiering.
- **Now**: Asynchronous event-driven architecture using managed serverless queues and event buses (EventBridge); CloudEvents JSON schemas; transactional outbox pattern with CDC.

## 7. Provider Mapping Matrix

| Concept | AWS | Google Cloud | Microsoft Azure | Cloudflare |
| :-- | :-- | :-- | :-- | :-- |
| **Message Queue** | Amazon SQS | Cloud Tasks / Pub/Sub | Azure Queue Storage / Service Bus | Cloudflare Queues |
| **Pub/Sub Topic** | Amazon SNS | Cloud Pub/Sub | Azure Service Bus Topics | Cloudflare Queues |
| **Event Bus** | Amazon EventBridge | Eventarc | Azure Event Grid | Cloudflare Workers |
| **Event Streaming** | Amazon Kinesis Data Streams | Cloud Pub/Sub (ordered) | Azure Event Hubs | Workers Analytics Engine |
| **Dead Letter Queue** | SQS DLQ | Pub/Sub Dead Letter Topic | Service Bus DLQ | Queues Dead Letter Target |

## 8. Algorithm: Visibility-Timeout Receive and Idempotent Acknowledgement

<!-- algorithm: QUEUE_RECEIVE lib=../examples/lib/cloud-models.ts#CloudQueue -->

```text
QUEUE_RECEIVE(queue, now)
1  i := first index in queue.messages where messages[i].visibleAfter <= now
2  if i does not exist then
3      return NIL
4  end if
5  msg := queue.messages[i]
6  msg.receiveCount := msg.receiveCount + 1
7  // invariant: receiveCount is incremented before the maxReceiveCount check, so a message enters the DLQ only when receiveCount > maxReceiveCount
8  if msg.receiveCount > queue.maxReceiveCount then
9      remove msg from queue.messages
10     append msg to queue.deadLetterQueue
11     return NIL
12 end if
13 msg.visibleAfter := now + queue.visibilityTimeoutMs
14 // invariant: between receive and visibilityTimeoutMs expiry no receiver can select msg because visibleAfter > now
15 return msg

QUEUE_ACKNOWLEDGE(queue, messageId, idempotencyKey)
1  remove any message with id = messageId from queue.messages
2  if idempotencyKey in queue.processedKeys then
3      // invariant: a key enters processedKeys at most once, so duplicate acknowledgements return processed=false and duplicate=true
4      return {processed: false, duplicate: true}
5  end if
6  add idempotencyKey to queue.processedKeys
7  return {processed: true, duplicate: false}
```

**Optimizations:** Indexing in-flight messages by visibility deadline would remove the linear scan on receive, trading $O(n)$ scan time for $O(\log n)$ heap operations and more bookkeeping; a TTL-bounded idempotency ledger bounds `processedKeys` memory growth at the cost of potentially reprocessing keys older than the window. **Complexity:** $O(n)$ time for a receive scan over $n$ queued messages, $O(1)$ expected time for acknowledgement in a hash set, and $O(n)$ space for queued and dead-letter envelopes.

Implementation: [`examples/lib/cloud-models.ts`](../examples/lib/cloud-models.ts).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Side effect committed before a dropped acknowledgement**

- **Naive assumption / failure mode:** A consumer assumes that completing the business write and then calling DeleteMessage is effectively once even if the process crashes between them.
- **Mechanism and observable signal:** The broker still owns the message until acknowledgement, so visibility timeout expiry redelivers it to another worker and the business side effect runs twice; the signal is duplicate rows or duplicate external calls for one message after a worker restart.
- **Production practice and trade-off:** Record a unique idempotency key in the same atomic database transaction as the side effect so duplicate deliveries hit a unique constraint and are acknowledged without re-execution; the trade-off is an extra deduplication table and retention policy for keys.

**Case 2: Outbox relay publishing twice after a crash between publish and mark-sent**

- **Naive assumption / failure mode:** Adding a transactional outbox is assumed to make downstream delivery exactly-once because the event row is committed with the business write.
- **Mechanism and observable signal:** If the relay publishes the event and crashes before recording the row as sent, it retries publication on restart, producing a duplicate event; the signal is two identical event IDs on the topic for one outbox row.
- **Production practice and trade-off:** Treat outbox publication as at-least-once and require consumers to deduplicate by deterministic event ID, accepting eventual consistency and relay lag; the trade-off is consumer idempotency work in exchange for eliminating lost events.

**Case 3: Assuming ordering in a standard queue with competing consumers**

- **Naive assumption / failure mode:** A standard queue is assumed to deliver messages in publish order because tests with one worker observe order.
- **Mechanism and observable signal:** Standard queues provide best-effort ordering with multiple workers receiving and acknowledging independently, so later events can arrive before earlier ones under retries; the signal is downstream state transitions applied out of order or stale updates overwriting newer ones.
- **Production practice and trade-off:** Use a FIFO queue with message group IDs for strict per-group ordering, or make consumers order-tolerant with sequence checks; the trade-off is lower throughput and stricter group-level ordering constraints.

## Expert and Niche Boundary Cases

- **Poison-message DLQ threshold — Trigger:** A message is received and never acknowledged until its receive count exceeds `maxReceiveCount` of 3. **Observable signal:** The first three receives increment the receive count, and the fourth receive returns no main-queue message while moving one envelope to the dead-letter queue. **Blast radius:** A poison message without DLQ routing loops forever across workers, while an off-by-one threshold dead-letters messages that still have valid attempts remaining. **Decision/containment rule:** Configure a DLQ with a receive threshold and alarm on DLQ depth and age so poison messages are isolated without blocking the main queue. Proof: [`../examples/09-messaging-dlq-and-idempotency.test.ts`](../examples/09-messaging-dlq-and-idempotency.test.ts) › `"routes poison messages to Dead Letter Queue after maxReceiveCount is exceeded"` — asserts three receives succeed, the fourth returns null, and one dead-letter envelope carries the idempotency key.
- **Idempotency ledger boundary for duplicate delivery — Trigger:** Two deliveries carry the same idempotency key and are acknowledged independently. **Observable signal:** The first acknowledgement returns `processed: true, duplicate: false`; the second returns `processed: false, duplicate: true`. **Blast radius:** Reprocessing a duplicate payment capture or order creation causes double-charging and corrupts financial state. **Decision/containment rule:** Treat the idempotency key as the consumer's commit boundary and persist processed keys atomically with side effects. Proof: [`../examples/09-messaging-dlq-and-idempotency.test.ts`](../examples/09-messaging-dlq-and-idempotency.test.ts) › `"proves idempotent consumer discards duplicated at-least-once deliveries"` — asserts the first acknowledgement is processed and the second is flagged duplicate.
- **FIFO deduplication window limit — Trigger:** A producer retries the same deduplication ID outside the broker's finite deduplication window. **Observable signal:** The broker accepts the retry as a new message and delivers a duplicate to consumers despite FIFO deduplication being enabled. **Blast radius:** Duplicate business operations occur long after the original send when idempotency relies solely on the broker's window. **Decision/containment rule:** Pair broker deduplication with durable consumer-side idempotency keys whose retention matches the business retry horizon. Proof: non-executable — the broker's time-bounded deduplication window is provider-managed and not simulated by the deterministic suite in `../examples/`; see [Delivery Semantics: The Myth of "Exactly-Once"](#2-delivery-semantics-the-myth-of-exactly-once).

## Continuity

- **Previous module:** [Module 08: Managed Databases](08-managed-databases.md)
- **Next module:** [Module 10: Serverless and Durable Workflows](10-serverless-and-durable-workflows.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 9 of 14 on the ordered route: establishes asynchronous delivery semantics before serverless workflow orchestration.
- **Cross-track ownership:** [distributed-systems · Module 10 §3: Delivery Semantics and Exactly-Once Processing](../../../architecture/distributed-systems/modules/10-messaging-logs-and-delivery-semantics.md#3-delivery-semantics-and-exactly-once-processing) owns at-most-once, at-least-once, and idempotency theory; this track adds cloud queue visibility timeouts, DLQ routing, and consumer idempotency composition.
- **Cross-track ownership:** [distributed-systems · Module 09 §6: The Dual-Write Problem and the Transactional Outbox](../../../architecture/distributed-systems/modules/09-distributed-transactions-and-atomic-commit.md#6-the-dual-write-problem-and-the-transactional-outbox) owns the dual-write problem and outbox theory; this track adds SQS, SNS, and EventBridge messaging realization.

---

## Interview Drill

<details><summary>1. Why is an SQS Visibility Timeout shorter than the application processing time dangerous?</summary>

The visibility timeout hides a dequeued message from other competing workers while the current worker processes it. If a transaction takes 45 seconds to complete but the visibility timeout is set to 30 seconds, the message becomes visible again in the queue at the 30-second mark. A second worker dequeues the same message and begins processing it concurrently, resulting in duplicate processing, race conditions, and wasted compute resources.
</details>

<details><summary>2. Explain why true "exactly-once" delivery cannot exist in distributed cloud networks without consumer idempotency.</summary>

In distributed systems, the network is inherently unreliable. When a message broker delivers a message to a worker and the worker completes the task, it sends an acknowledgment back to the broker. If a network packet drop or timeout occurs before the acknowledgment reaches the broker, the broker must assume the worker failed and redelivers the message to ensure at-least-once delivery. Therefore, duplicate receipts are inevitable; "exactly-once" processing semantics can be achieved only if the consumer application enforces idempotency by recording transaction keys.
</details>

<details><summary>3. What problem does the Transactional Outbox Pattern solve in microservices?</summary>

It eliminates the "dual-write" failure mode. If a service writes to an application database and then publishes an event to SQS in two separate network calls, a process crash or network drop between the two operations leaves the system in an inconsistent state: the database state committed, but downstream services were never notified. The outbox pattern writes both the business entity and the outgoing event into the same local database transaction. A separate relay process reads the outbox table and guarantees publication to the message broker.
</details>

<details><summary>4. What is a "poison message" in a queue, and how does a Dead Letter Queue (DLQ) protect the system?</summary>

A poison message is a malformed or corrupted message that triggers an unhandled exception or crash in consumer code every time it is read. Without a DLQ, the message returns to the queue upon visibility timeout expiry and is repeatedly picked up by workers, thrashing CPU resources and blocking other legitimate messages. A DLQ tracks `receiveCount`; when attempts exceed a configured threshold, the message is automatically moved to the DLQ, unblocking the main queue and alerting engineers for inspection.
</details>

<details><summary>5. How does a Pub/Sub Topic differ from a Message Queue in terms of consumer topology?</summary>

A message queue implements a point-to-point competing consumer pattern: multiple workers listen to the same queue, but each individual message is processed by exactly one worker. A Pub/Sub topic implements a one-to-many fan-out pattern: when a message is published to a topic, a copy of the message is fanned out and pushed to all active subscribers (e.g., multiple independent queues belonging to billing, notifications, and analytics services).
</details>

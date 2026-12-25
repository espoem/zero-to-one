# CCDAK: Confluent Certified Developer for Apache Kafka

60 original practice questions and a mock exam. The [official exam guide](https://assets.confluent.io/m/26d0f06b432e68e9/original/20250414-DS-Certified_Developer_Apache_Kafka.pdf) is dated 2025-04-14 and was checked on 2026-12-23. The domains and weights below come from it.

Answer a question first, then open the answer. It says why the right option is right and why each other option is wrong. The first link goes to the section of this track that teaches the fact, the second one to the Apache Kafka documentation.

- **Version.** The questions describe Apache Kafka 4.4. The guide names no version. A few difficulty 3 questions use features that are newer than the guide, such as eligible leader replicas, and say so by naming the version.
- **Types.** The real exam uses multiple choice, multiple response, matching and build lists. Here `single` and `scenario` have one answer, `multi` has two, and `ordering` asks for the right sequence.
- **Difficulty.** 1 asks for a fact, 2 asks you to apply it, 3 needs two steps of thinking and is meant to be harder than the exam.
- **Origin.** Every question was written from this track and the public documentation. None of them comes from a real exam.

| Domain                                  | Weight | Questions | Numbers | Difficulty 3 |
| --------------------------------------- | -----: | --------: | ------- | -----------: |
| D1 Apache Kafka Fundamentals            |   23 % |        14 | 001–014 |            3 |
| D2 Apache Kafka Application Development |   28 % |        17 | 015–031 |            4 |
| D3 Apache Kafka Streams                 |   12 % |         7 | 032–038 |            1 |
| D4 Kafka Connect                        |   15 % |         9 | 039–047 |            2 |
| D5 Application Testing                  |    8 % |         5 | 048–052 |            1 |
| D6 Application Observability            |   13 % |         8 | 053–060 |            1 |

---

## Domain 1: Apache Kafka Fundamentals

### Q-CCDAK-001 · D1 Apache Kafka Fundamentals · difficulty 1 · single

How does reading a record from a Kafka topic differ from reading a message from a traditional message queue?

- A) The broker holds a separate copy of the entire topic for every active consumer group.
- B) The broker assigns each record to only one consumer group in the entire cluster.
- C) The broker deletes the record from the partition once a single consumer acknowledges it.
- D) Reading leaves the record in the log, and each consumer group tracks its own offset per partition.

<details><summary>Answer</summary>

**D.** A fetch does not modify a Kafka partition log. Records stay until retention deletes them, and each consumer group stores its own offset per partition so multiple readers can progress independently.

- Why not A: All consumer groups read from the same stored partition log using different offsets.
- Why not B: Each independent consumer group receives all records from the topic.
- Why not C: Kafka keeps records until a retention policy removes them, regardless of reads.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#1-the-problem-kafka-solves), https://kafka.apache.org/44/design/design/

</details>

### Q-CCDAK-002 · D1 Apache Kafka Fundamentals · difficulty 1 · single

What happens to an offset number in a Kafka partition after retention deletes the record stored at that offset?

- A) The offset is never reused, and the log start offset moves forward past the deleted record.
- B) The broker shifts every remaining record down so the oldest retained record is at offset 0.
- C) The offset becomes valid across all partitions of the topic instead of just one partition.
- D) The broker reassigns that offset to the next appended record to keep offsets contiguous.

<details><summary>Answer</summary>

**A.** Kafka never reuses an offset, even after deletion. Retention only raises the log start offset while the log end offset stays where it is.

- Why not B: Offsets are permanent positions within a partition and are never renumbered.
- Why not C: An offset has meaning only together with its specific topic and partition.
- Why not D: Append always uses the current log end offset and increments it by one.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#2-the-vocabulary), https://kafka.apache.org/44/design/design/

</details>

### Q-CCDAK-003 · D1 Apache Kafka Fundamentals · difficulty 2 · scenario

A developer runs a Kafka 4.4 broker in a container with port `9092` published to the host. A producer on the developer's laptop connects to `localhost:9092`, receives metadata, and then times out trying to send records to `kafka:9092`. What is the cause?

- A) The topic `orders` has `replication-factor` 1 while `__consumer_offsets` defaults to 3.
- B) The broker heap is too small to serve both metadata and produce requests.
- C) The broker advertises `kafka:9092`, which only resolves inside the container network.
- D) The laptop client must use `auto.offset.reset=earliest` to discover the broker listener.

<details><summary>Answer</summary>

**C.** Clients connect in two steps: they request metadata from the bootstrap address, then connect to the broker's advertised address. Adding a host listener that advertises `localhost:9092` fixes connectivity for clients outside the container network.

- Why not A: Internal topic replication affects offset commits, not DNS resolution of broker addresses.
- Why not B: Heap size does not cause the client to resolve an unknown hostname like `kafka:9092`.
- Why not D: `auto.offset.reset` is a consumer setting for missing committed offsets, not producer routing.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#4-start-a-cluster), https://kafka.apache.org/44/security/listener-configuration/

</details>

### Q-CCDAK-004 · D1 Apache Kafka Fundamentals · difficulty 2 · scenario

Running `kafka-consumer-groups.sh --describe --group billing` on topic `orders` (3 partitions) shows partition 0 with `CURRENT-OFFSET` 10 and `LOG-END-OFFSET` 15, partition 1 with 8 and 8, and partition 2 with 3 and 7. What does this tell you?

- A) The group has no committed offsets yet, so all partitions will reset to offset 0.
- B) The next offset to read on partition 0 is 11, and the total lag across all partitions is 8.
- C) The next offset to read on partition 0 is 10, and the total lag across all partitions is 9.
- D) The last offset read on partition 0 is 10, and the total lag across all partitions is 9.

<details><summary>Answer</summary>

**C.** `CURRENT-OFFSET` reports the next offset the group will read. Subtracting it from `LOG-END-OFFSET` gives lags of 5, 0, and 4, for a total lag of 9 offsets.

- Why not A: Numeric `CURRENT-OFFSET` values show that the group has committed offsets on each partition.
- Why not B: Lag is `LOG-END-OFFSET` minus `CURRENT-OFFSET`, so partition 0 has 5 and partition 2 has 4.
- Why not D: `CURRENT-OFFSET` is the next offset the group will read, not the last offset it read.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#5-look-around-with-the-command-line-tools), https://kafka.apache.org/44/operations/basic-kafka-operations/

</details>

### Q-CCDAK-005 · D1 Apache Kafka Fundamentals · difficulty 1 · single

In the Java consumer client, what happens by default when a brand-new consumer group with no committed offset subscribes to a topic that already contains records?

- A) It starts at the end of the log and skips records written before it joined.
- B) It reads all retained records starting from the oldest available offset.
- C) It stops immediately with an offset-out-of-range error.
- D) It replays only the records written during the last `broker.session.timeout.ms` window.

<details><summary>Answer</summary>

**A.** The default `auto.offset.reset` value in the Java client (and librdkafka) is `latest`. A new group with no committed offset therefore sees only records written after it starts.

- Why not B: Reading from the beginning requires explicitly setting `auto.offset.reset=earliest`.
- Why not C: Failing when no committed offset exists requires `auto.offset.reset=none`.
- Why not D: `broker.session.timeout.ms` controls broker failure detection, not consumer start position.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#6-a-first-program), https://kafka.apache.org/44/configuration/consumer-configs/

</details>

### Q-CCDAK-006 · D1 Apache Kafka Fundamentals · difficulty 2 · scenario

Topic `orders` has 3 partitions and receives keyed records using the order ID as the key. A developer alters the topic to 6 partitions to add more parallel consumers in a group. What happens to ordering for an existing key like `order-1`?

- A) The alter command fails because Kafka allows changing partition count only before any records exist.
- B) Ordering stays intact globally because Kafka guarantees order across all partitions of a topic.
- C) Existing records for `order-1` are automatically redistributed so all records stay in one partition.
- D) New records for `order-1` may go to a different partition than earlier ones, breaking per-key order.

<details><summary>Answer</summary>

**D.** Records with the same key go to the same partition only while the partition count stays unchanged (and producers use the same partitioning function). Increasing partitions changes the key-to-partition mapping, so new records for an old key may land in another partition.

- Why not A: Kafka lets you increase partitions on a populated topic; it only forbids decreasing them.
- Why not B: Kafka guarantees order only within a single partition, never across partitions.
- Why not C: Kafka does not move already-written records when partitions are added.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#7-order-and-the-number-of-partitions), https://kafka.apache.org/44/operations/basic-kafka-operations/

</details>

### Q-CCDAK-007 · D1 Apache Kafka Fundamentals · difficulty 2 · multi

When upgrading an older deployment to Apache Kafka 4.4, which two compatibility rules apply? Select **TWO**.

- A) ZooKeeper mode remains available as a deprecated option in Kafka 4.4.
- B) Brokers accept protocol versions from any client released since Kafka 0.8.
- C) Brokers since Kafka 4.0 refuse client protocol versions older than Kafka 2.1.
- D) The minimum supported `segment.bytes` value stays at 14 bytes for backwards compatibility.
- E) Brokers and tools require Java 17, while clients require Java 11.

<details><summary>Answer</summary>

**C, E.** Kafka 4.4 brokers and tools require Java 17 (clients require Java 11), and brokers since 4.0 refuse protocol versions older than Kafka 2.1. ZooKeeper mode was removed in Kafka 4.0, so older clusters must move to KRaft on 3.9 before upgrading.

- Why not A: ZooKeeper mode was removed in Kafka 4.0; clusters must migrate to KRaft on 3.9 first.
- Why not B: Since Kafka 4.0, brokers refuse protocol versions older than Kafka 2.1.
- Why not D: Since Kafka 4.0, the smallest allowed `segment.bytes` is 1 MiB (1048576 bytes).
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#9-then-vs-now), https://kafka.apache.org/44/getting-started/upgrade/

</details>

### Q-CCDAK-008 · D1 Apache Kafka Fundamentals · difficulty 2 · ordering

What is the correct order of steps a broker performs to find target offset 1742 inside a partitioned log using the sparse index?

- A) Scan `.log` sequentially from offset 0 → update `.timeindex` → select the matching segment
- B) Select the segment with the largest base offset not above 1742 → search `.index` for the last entry not above 1742 → scan `.log` sequentially until offset 1742
- C) Search `.index` for the last entry not above 1742 → select the segment by base offset → scan `.log` sequentially
- D) Select the active segment → search `.timeindex` for the timestamp of 1742 → binary search `.log` records

<details><summary>Answer</summary>

**B.** The broker narrows the search in three steps: pick the segment whose base offset is the largest value not above the target, binary search that segment's sparse `.index` for the last entry not above the target, then scan `.log` sequentially from that byte position.

- Why not A: Scanning from offset 0 ignores both segment selection and the sparse index.
- Why not C: The broker cannot open the right index file until it selects the segment first.
- Why not D: Offset lookup uses the `.index` file and the matching segment, not only the active segment or `.timeindex`.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#4-finding-an-offset-the-sparse-index), https://kafka.apache.org/44/design/design/

</details>

### Q-CCDAK-009 · D1 Apache Kafka Fundamentals · difficulty 1 · single

Why does enabling TLS prevent a Kafka broker from using the `sendfile` zero-copy optimization when serving consumers?

- A) TLS disables the operating system page cache for all `.log` segment files.
- B) With TLS, consumers cannot fetch compressed record batches and must request single records.
- C) TLS forces `log.flush.interval.messages` to 1, requiring a disk sync on every append.
- D) With TLS, the broker must encrypt the record bytes before sending them to the network.

<details><summary>Answer</summary>

**D.** Without TLS, consumers receive the exact bytes stored on disk, so `sendfile` transfers them straight from the page cache to the socket. With TLS, the broker must copy and encrypt the bytes first.

- Why not A: The page cache still holds recent data; TLS only prevents sending raw cached bytes directly.
- Why not B: Consumers still receive batches; the broker simply cannot bypass its own memory to encrypt them.
- Why not C: TLS affects network transport encryption, not how often Kafka flushes appends to disk.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#3-why-writing-to-disk-is-fast-enough), https://kafka.apache.org/44/operations/hardware-and-os/

</details>

### Q-CCDAK-010 · D1 Apache Kafka Fundamentals · difficulty 3 · scenario

A low-traffic topic uses `cleanup.policy=delete`, `retention.ms=86400000` (1 day), and keeps the default `segment.ms` (7 days) and `segment.bytes` (1 GiB). A few small records arrive every hour. Four days later, records from day 1 are still present in `kafka-dump-log.sh`. Why, and how long can those records remain?

- A) Retention deletes whole segments based on their largest timestamp, so the open segment stays for up to `segment.ms` plus `retention.ms` (about 8 days).
- B) The broker only deletes records when a consumer commits offsets past them; they stay forever until read.
- C) The default `file.delete.delay.ms` keeps renamed `.deleted` segments on disk for up to 7 days.
- D) The topic uses version 2 batches, which prevent deletion until `segment.bytes` reaches 1 GiB.

<details><summary>Answer</summary>

**A.** Kafka never removes single records under `cleanup.policy=delete`. Because new records keep arriving every hour, the active segment's largest timestamp stays fresh until the segment rolls at `segment.ms` (7 days), and then it waits another `retention.ms` (1 day) before deletion.

- Why not B: Consumers do not influence retention; unread data is deleted on schedule.
- Why not C: `file.delete.delay.ms` defaults to one minute, not seven days.
- Why not D: Segments also roll when their age exceeds `segment.ms`, not only when they hit `segment.bytes`.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#5-retention-deleting-old-segments), https://kafka.apache.org/44/configuration/topic-configs/

</details>

### Q-CCDAK-011 · D1 Apache Kafka Fundamentals · difficulty 3 · scenario

A service mirrors a customer table from a `cleanup.policy=compact` topic with the default `delete.retention.ms` (1 day) and active traffic rolling segments daily. The service runs once a week and updates its local database without clearing it first. After a customer is deleted with a tombstone, that customer still appears in the local database next week. What happened?

- A) The cleaner ignored the tombstone because `min.cleanable.dirty.ratio` deletes tombstones immediately.
- B) Log compaction only skips older values and never removes tombstones from closed segments.
- C) The tombstone expired after `delete.retention.ms` between runs, so the weekly job never saw the deletion.
- D) A tombstone cannot be stored in a compacted topic because keys must have non-null values.

<details><summary>Answer</summary>

**C.** When the cleaner first keeps a tombstone in a closed segment, it sets a delete horizon at `delete.retention.ms` (1 day by default). Because the job ran a week later without clearing its local state, it missed the tombstone and kept the deleted customer.

- Why not A: `min.cleanable.dirty.ratio` decides when cleaning runs, and kept tombstones remain for `delete.retention.ms`.
- Why not B: The cleaner removes a tombstone after `delete.retention.ms` passes from when it was first kept.
- Why not D: A tombstone is explicitly a record with a key and a `null` value in a compacted topic.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#6-compaction-keeping-the-latest-value-of-each-key), https://kafka.apache.org/44/configuration/topic-configs/

</details>

### Q-CCDAK-012 · D1 Apache Kafka Fundamentals · difficulty 2 · scenario

A topic has replication factor 3 and `min.insync.replicas=2`. Two follower brokers fail, leaving only the leader in the ISR. What happens when a producer writes with `acks=1`?

- A) The broker promotes an offline follower into the ISR automatically so the write commits.
- B) The leader advances the high watermark alone so consumers read the record right away.
- C) The leader accepts and confirms the write, but the high watermark stops so consumers cannot read it.
- D) The leader rejects the write immediately with `NOT_ENOUGH_REPLICAS` until a follower returns.

<details><summary>Answer</summary>

**C.** When the ISR falls below `min.insync.replicas`, the high watermark stops advancing regardless of `acks`. A producer with `acks=1` receives a confirmation from the leader, yet consumers cannot see those records and they are lost if the leader crashes.

- Why not A: A follower must be alive and caught up to join the ISR.
- Why not B: The high watermark stops whenever the ISR is smaller than `min.insync.replicas`, regardless of `acks`.
- Why not D: Only producers using `acks=all` receive `NOT_ENOUGH_REPLICAS` when ISR is below `min.insync.replicas`.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#2-when-a-record-is-committed), https://kafka.apache.org/44/configuration/broker-configs/

</details>

### Q-CCDAK-013 · D1 Apache Kafka Fundamentals · difficulty 3 · ordering

A partition has replication factor 3, `min.insync.replicas=2`, and `broker.session.timeout.ms=9000`. Its leader crashes and later restarts. What is the correct order of events during recovery?

- A) Controller marks leader dead after 9 seconds without heartbeats → controller elects a living ISR (or ELR) member with `leader epoch` + 1 → returning broker compares epochs and truncates diverging records → returning broker fetches missing records as a follower
- B) Controller marks leader dead after 9 seconds → controller elects any living replica including non-ISR members → returning broker becomes preferred leader immediately → returning broker truncates diverging records
- C) Controller increments `leader epoch` and picks a new leader → leader misses heartbeats for 9 seconds → returning broker fetches as a follower → returning broker truncates diverging records
- D) Returning broker truncates diverging records → controller marks leader dead after 9 seconds → controller elects a living ISR member → new leader counts old follower log lengths to advance the high watermark

<details><summary>Answer</summary>

**A.** After 9 seconds without heartbeats, the controller records a new leader from the living ISR (or ELR) and raises the leader epoch. When the old leader returns, it compares epochs, cuts off any diverging unconfirmed tail, and fetches from the new leader as a follower.

- Why not B: By default the controller elects only from ISR (or ELR), and returning brokers rejoin as followers first.
- Why not C: The controller waits for the 9-second timeout before electing a new leader, and truncation happens before fetching.
- Why not D: A crashed broker cannot truncate before returning, and a new leader only counts what followers fetch from it.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#3-choosing-a-new-leader), https://kafka.apache.org/44/design/design/

</details>

### Q-CCDAK-014 · D1 Apache Kafka Fundamentals · difficulty 2 · multi

Which two statements about KRaft controllers and cluster metadata are accurate? Select **TWO**.

- A) Metadata changes are committed when a majority of controllers has stored them.
- B) A single `process.roles=broker,controller` node is recommended for critical production clusters.
- C) If a majority of controllers is down, existing partition leaders stop serving reads and writes immediately.
- D) Four controllers tolerate two simultaneous controller failures because KRaft uses in-sync replicas.
- E) If a majority of controllers is down, existing leaders keep serving while elections, ISR changes, and topic creation wait.

<details><summary>Answer</summary>

**A, E.** KRaft controllers commit metadata records to `__cluster_metadata` using a Raft majority vote. If a majority goes down, running brokers still serve existing partition leaders, but leader elections, ISR changes, and topic changes stall until the majority returns.

- Why not B: Kafka advises against the combined role for critical deployments because roles cannot be restarted or scaled separately.
- Why not C: Running brokers keep serving existing leaders; only elections, ISR changes, and topic changes wait.
- Why not D: Metadata uses a Raft majority vote, so four controllers survive only one failure, just like three.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#4-the-controllers-and-kraft), https://kafka.apache.org/44/design/design/

</details>

## Domain 2: Apache Kafka Application Development

### Q-CCDAK-015 · D2 Apache Kafka Application Development · difficulty 1 · single

A Kafka topic has 12 partitions, and a Java 4.4 producer hashes record keys with `murmur2`. One customer generates half of all events using their customer ID as the key, overloading one partition. Which change reduces that hot partition?

- A) Double the topic from 12 partitions to 24 partitions while keeping the same key.
- B) Use a finer key such as customer ID plus order ID, or give that customer a separate topic.
- C) Lower `linger.ms` from 5 to 0 in the producer so records leave the client immediately.
- D) Switch the producer `compression.type` from `none` to `zstd` for smaller batches.

<details><summary>Answer</summary>

**B.** A key hash spreads keys evenly, not records. Splitting the hot key with a finer key or moving the large customer to a separate topic spreads the load.

- Why not A: Adding partitions does not split one key because every record with that key still hashes to a single partition.
- Why not C: Changing `linger.ms` alters batching delay, not which partition receives records for that key.
- Why not D: Compression shrinks batch bytes on the wire but sends all records of the key to the same partition.
- Ref: [modules/03-producers-partitioning-batching-and-idempotence.md](../modules/03-producers-partitioning-batching-and-idempotence.md#2-choosing-a-partition), https://kafka.apache.org/44/configuration/producer-configs/

</details>

### Q-CCDAK-016 · D2 Apache Kafka Application Development · difficulty 2 · scenario

A topic is created with `ReplicationFactor: 1` and `min.insync.replicas=2`. A Java 4.4 producer writes to it with `acks=all`. What happens to each write?

- A) Writes fail immediately with `NotEnoughReplicas` until two more replicas are added.
- B) Writes block until `delivery.timeout.ms` expires and then return an unknown result.
- C) The producer downgrades `acks` to `1` and logs a fatal configuration error at startup.
- D) Writes succeed because the broker lowers the effective `min.insync.replicas` limit to 1.

<details><summary>Answer</summary>

**D.** The broker reduces `min.insync.replicas` to the number of replicas the partition actually has. With replication factor 1, `min.insync.replicas=2` does nothing and writes with `acks=all` succeed on the single leader.

- Why not A: The broker lowers `min.insync.replicas` to the partition's replication factor, so a single replica still satisfies it.
- Why not B: The single in-sync leader acknowledges the write immediately instead of blocking for a missing replica.
- Why not C: No startup error occurs because the broker enforces `min.insync.replicas` capped at the replication factor.
- Ref: [modules/03-producers-partitioning-batching-and-idempotence.md](../modules/03-producers-partitioning-batching-and-idempotence.md#what-the-producer-waits-for), https://kafka.apache.org/44/configuration/topic-configs/

</details>

### Q-CCDAK-017 · D2 Apache Kafka Application Development · difficulty 3 · scenario

An idempotent Java 4.4 producer has already had batches with sequences 0 through 5 appended to a partition leader within the same epoch. A delayed retry of batch 0 then reaches the leader. What does the leader return, and which setting prevents this situation?

- A) It appends batch 0 again as a new offset; set `acks=all` on the producer.
- B) It returns success with the original base offset; keep `retries` set to its default value.
- C) It returns `OutOfOrderSequence`; keep `max.in.flight.requests.per.connection` at 5 or below.
- D) It returns `INVALID-PRODUCER-EPOCH`; raise `delivery.timeout.ms` above 2 minutes.

<details><summary>Answer</summary>

**C.** The partition leader remembers only the newest five batches for each producer ID and epoch, so batch 0 is no longer recognised as a duplicate after batches 1 through 5 arrive. Keeping `max.in.flight.requests.per.connection` at 5 or below ensures an unconfirmed batch stays inside the remembered window.

- Why not A: An idempotent leader never appends a sequence older than the tracked window as a new record; it rejects it.
- Why not B: The leader remembers only the newest five batches, so batch 0 is evicted once batches 1 through 5 are stored.
- Why not D: The error is `OutOfOrderSequence` within the same epoch, and a longer timeout does not expand the five-batch window.
- Ref: [modules/03-producers-partitioning-batching-and-idempotence.md](../modules/03-producers-partitioning-batching-and-idempotence.md#how-an-idempotent-producer-solves-it), https://kafka.apache.org/44/configuration/producer-configs/

</details>

### Q-CCDAK-018 · D2 Apache Kafka Application Development · difficulty 2 · multi

A team runs producers using Java 4.4, librdkafka (`confluent-kafka` 2.16), and `@platformatic/kafka` 2.24 with default settings. Which two statements describe the real defaults? Select **TWO**.

- A) `@platformatic/kafka` 2.24 defaults to `acks` equal to `1` unless idempotence is turned on.
- B) `@platformatic/kafka` 2.24 allows up to 5 requests in flight per partition with idempotence on.
- C) librdkafka has idempotence off by default unless `enable.idempotence=true` is set.
- D) librdkafka defaults to `acks=1` to match `@platformatic/kafka`.
- E) Java 4.4 sets `linger.ms` to 0 by default so each `send` leaves immediately.

<details><summary>Answer</summary>

**A, C.** Unlike Java 4.4, librdkafka leaves idempotence off by default, and `@platformatic/kafka` 2.24 leaves both idempotence off and `acks` at `1`. Advice written for Java defaults does not apply automatically to other clients.

- Why not B: `@platformatic/kafka` allows only 1 request in flight per partition when idempotence is enabled.
- Why not D: librdkafka defaults to `acks=all`, matching Java 4.4.
- Why not E: Kafka 4.0 raised the Java `linger.ms` default from 0 to 5 milliseconds.
- Ref: [modules/03-producers-partitioning-batching-and-idempotence.md](../modules/03-producers-partitioning-batching-and-idempotence.md#6-settings-that-differ-between-clients), https://kafka.apache.org/44/configuration/producer-configs/

</details>

### Q-CCDAK-019 · D2 Apache Kafka Application Development · difficulty 1 · single

A consumer in a Kafka group finishes processing record at offset 41. Which offset must it commit to `__consumer_offsets` so a restart continues with the next unread record?

- A) Offset 41, because Kafka commits the last processed record.
- B) Offset 42, because the committed offset is the next offset to read.
- C) Offset 40, because the broker increments the committed value on restart.
- D) Offset 43, because Kafka skips one offset as a commit marker.

<details><summary>Answer</summary>

**B.** The committed offset stored in `__consumer_offsets` represents the next offset the consumer should read. After processing record 41, committing 42 ensures the next read starts at 42.

- Why not A: Committing 41 makes a restarted consumer read record 41 again instead of moving on.
- Why not C: The broker does not increment committed offsets when a consumer restarts.
- Why not D: Normal consumer commits do not write a marker to the data partition.
- Ref: [modules/04-consumers-groups-offsets-and-rebalancing.md](../modules/04-consumers-groups-offsets-and-rebalancing.md#1-the-read-loop), https://kafka.apache.org/44/configuration/consumer-configs/

</details>

### Q-CCDAK-020 · D2 Apache Kafka Application Development · difficulty 2 · scenario

A consumer processes records 10, 11, and 12 from the same partition in parallel using a commit tracker starting at position 10. Records 11 and 12 finish, while record 10 is still running. What is the safe offset to commit now, and what happens once record 10 finishes?

- A) Stay at 10 until record 10 finishes, then advance the committed offset to 13.
- B) Commit 13 now, and keep a separate list of failed offsets to retry later.
- C) Commit 12 now because two of three records completed, then commit 13.
- D) Commit 11 now, then advance to 12 when record 10 finishes.

<details><summary>Answer</summary>

**A.** A Kafka consumer group stores a single offset per partition, meaning every offset below it is considered done. The commit tracker holds the position at 10 while record 10 is running, then releases all contiguous completed records at once to 13.

- Why not B: Kafka stores only one committed offset per partition per group, so committing 13 drops record 10 on a crash.
- Why not C: A commit covers every record below that offset, so record 10 must finish before the offset passes 10.
- Why not D: Committing 11 while record 10 is unfinished skips record 10 if the consumer crashes.
- Ref: [modules/04-consumers-groups-offsets-and-rebalancing.md](../modules/04-consumers-groups-offsets-and-rebalancing.md#4-processing-records-in-parallel), https://kafka.apache.org/44/configuration/consumer-configs/

</details>

### Q-CCDAK-021 · D2 Apache Kafka Application Development · difficulty 2 · single

In Apache Kafka 4.4, how does the KIP-848 consumer protocol (`group.protocol=consumer`) differ from `group.protocol=classic`?

- A) Clients keep configuring `session.timeout.ms`, `heartbeat.interval.ms`, and custom assignors locally.
- B) It is the default protocol in Kafka 4.4 and uses `range` as its default assignor.
- C) One elected consumer computes the assignment, and all members still pause together during changes.
- D) The broker computes assignments (`uniform` by default or `range`) and moves only affected partitions via heartbeats.

<details><summary>Answer</summary>

**D.** Under `group.protocol=consumer`, the broker computes assignments using `uniform` (balanced and sticky) by default or `range`, and reassigns only moved partitions through heartbeats. Client-side `partition.assignment.strategy`, `session.timeout.ms`, and `heartbeat.interval.ms` do not apply.

- Why not A: In the consumer protocol heartbeat and session times are set on the broker, and custom client-side assignors do not apply.
- Why not B: `classic` is still the default in Kafka 4.4, and `consumer` defaults to `uniform`, not `range`.
- Why not C: Consumer-side assignment and stop-the-world pauses describe the classic protocol with eager assignors.
- Ref: [modules/04-consumers-groups-offsets-and-rebalancing.md](../modules/04-consumers-groups-offsets-and-rebalancing.md#classic-and-new-protocol), https://kafka.apache.org/44/configuration/consumer-configs/

</details>

### Q-CCDAK-022 · D2 Apache Kafka Application Development · difficulty 3 · scenario

A Java 4.4 consumer group uses default `session.timeout.ms` (45 s) and `max.poll.interval.ms` (5 min). Each `poll` returns 500 records, and each record calls a slow API taking 0.8 seconds (400 seconds total). The process stays alive and sends heartbeats, yet logs repeat "member left" and lag stops moving. What is the cause, and which first fix is recommended?

- A) The group has too few members; add more consumers while keeping `max.poll.records` at 500.
- B) Heartbeats missed `session.timeout.ms`; raise `session.timeout.ms` to 10 minutes first.
- C) Static membership is missing; set `group.instance.id` so the coordinator ignores slow polls.
- D) The batch exceeds `max.poll.interval.ms` (400 s > 300 s); speed up or parallelize work and lower `max.poll.records` before raising the interval.

<details><summary>Answer</summary>

**D.** 500 records at 0.8 seconds each take 400 seconds, exceeding the 5-minute `max.poll.interval.ms` limit even though heartbeats continue. Process records faster or in parallel and reduce `max.poll.records` first; raising the interval hides genuinely stuck consumers for longer.

- Why not A: More consumers do not stop a single batch of 500 slow records from taking 400 seconds on one member.
- Why not B: Heartbeats are still arriving, so `session.timeout.ms` is not the timeout that triggered removal.
- Why not C: Static membership avoids rebalances during short restarts within `session.timeout.ms`, not slow batch processing.
- Ref: [modules/04-consumers-groups-offsets-and-rebalancing.md](../modules/04-consumers-groups-offsets-and-rebalancing.md#6-staying-in-the-group), https://kafka.apache.org/44/configuration/consumer-configs/

</details>

### Q-CCDAK-023 · D2 Apache Kafka Application Development · difficulty 2 · ordering

What is the correct order of steps for a transactional read-process-write loop with manual commits?

- A) initialize transactional ID → begin transaction → write output records → send offsets to transaction → commit transaction
- B) begin transaction → initialize transactional ID → write output records → send offsets to transaction → commit transaction
- C) initialize transactional ID → begin transaction → send offsets to transaction → commit transaction → write output records
- D) initialize transactional ID → write output records → begin transaction → send offsets to transaction → commit transaction

<details><summary>Answer</summary>

**A.** The producer first registers its transactional ID with the coordinator to obtain a producer ID and epoch. It then begins the transaction, produces output records, attaches consumer offsets with group metadata, and commits so the coordinator writes commit markers.

- Why not B: The producer must initialize its transactional ID with the coordinator before beginning a transaction.
- Why not C: Output records must be written before committing the transaction so the commit marker covers them.
- Why not D: After it has registered its transactional ID, the Java producer refuses to send outside a transaction and throws `IllegalStateException`.
- Ref: [modules/06-transactions-and-exactly-once-processing.md](../modules/06-transactions-and-exactly-once-processing.md#2-how-a-transaction-runs), https://kafka.apache.org/44/configuration/producer-configs/

</details>

### Q-CCDAK-024 · D2 Apache Kafka Application Development · difficulty 1 · single

An empty partition receives three Kafka transactions one after the other. Each contains one data record and commits before the next one begins. At which offsets are the three data records stored?

- A) 0, 3, and 6, because each transaction writes both a commit marker and an offset record.
- B) 0, 2, and 4, because each commit marker consumes an offset in the partition.
- C) 1, 3, and 5, because each transaction starts with a begin marker at the even offset.
- D) 0, 1, and 2, because transaction markers are stored only in `__transaction_state`.

<details><summary>Answer</summary>

**B.** Transaction commit markers are stored in the partition log and consume offsets. Three single-record transactions, one after the other, therefore place records at offsets 0, 2, and 4, with markers at 1, 3, and 5.

- Why not A: Consumer offsets go to `__consumer_offsets`, not into the output data partition.
- Why not C: Kafka writes markers at the end of a transaction (commit or abort), not at the beginning.
- Why not D: The coordinator writes a commit or abort marker directly into each partition touched by the transaction.
- Ref: [modules/06-transactions-and-exactly-once-processing.md](../modules/06-transactions-and-exactly-once-processing.md#2-how-a-transaction-runs), https://kafka.apache.org/44/design/design/

</details>

### Q-CCDAK-025 · D2 Apache Kafka Application Development · difficulty 3 · scenario

A partition holds offset 0 (committed transaction), offset 1 (open transaction), offset 2 (plain non-transactional record), and offset 3 (committed transaction). Two consumers read from offset 0 with default settings: one uses Java 4.4 and the other uses librdkafka. What does each consumer read right now?

- A) Both read only offset 0 because both clients stop at the last stable offset.
- B) Java reads offsets 0, 1, 2, and 3; librdkafka reads only offset 0 and waits at offset 1.
- C) Java reads offsets 0, 1, 2, and 3; librdkafka skips offset 1 and reads offsets 0, 2, and 3.
- D) Java reads offsets 0, 2, and 3; librdkafka reads offsets 0, 1, 2, and 3.

<details><summary>Answer</summary>

**B.** Java defaults to `read_uncommitted`, which reads up to the high watermark including open and aborted records. librdkafka defaults to `read_committed`, which stops at the last stable offset (offset 1) and holds back even plain and committed records after it until the open transaction ends.

- Why not A: Java 4.4 defaults to `read_uncommitted` and does not stop at the last stable offset.
- Why not C: A `read_committed` consumer cannot skip past an open transaction because it stores only one position per partition.
- Why not D: Java defaults to `read_uncommitted` (seeing open offset 1), while librdkafka defaults to `read_committed` (stopping at offset 1).
- Ref: [modules/06-transactions-and-exactly-once-processing.md](../modules/06-transactions-and-exactly-once-processing.md#3-reading-only-committed-records), https://kafka.apache.org/44/configuration/consumer-configs/

</details>

### Q-CCDAK-026 · D2 Apache Kafka Application Development · difficulty 2 · multi

Which two rules apply when choosing a `transactional.id` for producer fencing? Select **TWO**.

- A) Keep the ID stable across restarts of the same service instance so the replacement aborts the old open transaction and fences it.
- B) Generate a new random ID on every process restart so old epochs never conflict with new ones.
- C) Give all live replicas of the service the same ID so they share one transaction coordinator entry.
- D) Keep the ID unique among simultaneously running instances, such as deriving it from a stable instance ordinal.
- E) Reuse the consumer group ID as the transactional ID across all consumer instances.

<details><summary>Answer</summary>

**A, D.** Fencing relies on the coordinator aborting an old producer and bumping the epoch when a replacement initializes the same ID. Therefore, each running instance needs its own unique ID that stays stable across restarts.

- Why not B: A random ID loses fencing protection and leaves a crashed instance's open transaction blocking readers until timeout.
- Why not C: Two live instances with the same ID continually raise the epoch and fence each other forever.
- Why not E: Every consumer instance in the group would share one transactional ID and fence the other instances.
- Ref: [modules/06-transactions-and-exactly-once-processing.md](../modules/06-transactions-and-exactly-once-processing.md#fencing-only-one-producer-may-continue), https://kafka.apache.org/44/configuration/producer-configs/

</details>

### Q-CCDAK-027 · D2 Apache Kafka Application Development · difficulty 1 · single

A service updates a row in PostgreSQL and must also publish an event to Kafka. Why are Kafka transactions not enough to make both changes atomic?

- A) Kafka transactions require `read_uncommitted` consumers on the database side.
- B) PostgreSQL is outside the Kafka cluster, so it is not part of a Kafka transaction; use an outbox table in the database transaction.
- C) An outbox sends events exactly once with no need for event IDs on consumers.
- D) Kafka transactions support only one topic and cannot include external brokers.

<details><summary>Answer</summary>

**B.** Kafka's exactly-once guarantee ends at the border of the Kafka cluster and cannot include PostgreSQL. Writing the change and the event to an outbox table in one database transaction, then publishing from it with at-least-once delivery, bridges the two systems.

- Why not A: Isolation levels control Kafka consumers only and cannot enroll PostgreSQL in a Kafka transaction.
- Why not C: An outbox publishes at least once, so consumers still need a business event ID to handle duplicates.
- Why not D: Kafka transactions cover multiple topics and partitions, including `__consumer_offsets`, inside one cluster.
- Ref: [modules/06-transactions-and-exactly-once-processing.md](../modules/06-transactions-and-exactly-once-processing.md#6-when-not-to-use-transactions), https://kafka.apache.org/44/design/design/

</details>

### Q-CCDAK-028 · D2 Apache Kafka Application Development · difficulty 1 · single

In the standard Schema Registry framing for an Avro record value, what do the first five bytes contain, and how is a tombstone framed?

- A) Bytes 0 to 3 hold the little-endian schema ID, byte 4 is the magic byte, and a tombstone keeps the five-byte prefix.
- B) Byte 0 is the magic byte, bytes 1 to 4 hold the big-endian schema ID, and a tombstone is `null` with no five-byte prefix.
- C) Byte 0 is the magic byte, bytes 1 to 4 hold the partition count, and a tombstone contains five zero bytes.
- D) Byte 0 is the compression type, bytes 1 to 4 hold the schema version number, and a tombstone carries only byte 0.

<details><summary>Answer</summary>

**B.** Each Avro record value starts with magic byte `0` followed by a 4-byte big-endian schema ID before the encoded bytes. A tombstone record has a `null` value without those five bytes and must be handled before decoding.

- Why not A: The magic byte comes first, the schema ID is big-endian, and tombstones have a `null` value with no prefix.
- Why not C: Bytes 1 to 4 carry the schema ID, not the partition count, and tombstones are `null` rather than zero bytes.
- Why not D: The first byte is the format magic byte, bytes 1 to 4 carry the global schema ID, and tombstones are `null`.
- Ref: [modules/08-schemas-avro-protobuf-and-json-schema.md](../modules/08-schemas-avro-protobuf-and-json-schema.md#3-the-registry-and-the-five-bytes), https://kafka.apache.org/44/design/design/

</details>

### Q-CCDAK-029 · D2 Apache Kafka Application Development · difficulty 2 · ordering

In what order does an Avro producer and consumer interact with Schema Registry and Kafka on the first message for a new schema?

- A) producer registers schema → registry returns schema ID → consumer fetches writer schema by ID → producer writes payload to Kafka → consumer skips translation
- B) producer registers schema → registry returns schema ID → producer writes magic byte, ID, and payload to Kafka → consumer fetches writer schema by ID → consumer translates to reader schema
- C) producer writes magic byte, ID, and payload to Kafka → consumer registers schema → registry returns schema ID → producer caches schema
- D) producer sends bytes to Kafka → broker registers schema → consumer reads bytes → consumer decodes with its own schema

<details><summary>Answer</summary>

**B.** The producer registers the schema and receives an ID, then writes magic byte `0`, the 4-byte ID, and the encoded value to Kafka. The consumer reads the ID, fetches the writer schema from the registry, caches it, and translates it to its reader schema.

- Why not A: The consumer cannot know which schema ID to fetch until it reads the framed record from Kafka.
- Why not C: The producer must obtain the schema ID from the registry before framing and sending the record.
- Why not D: The broker is not involved with Schema Registry and stores bytes without registering or validating schemas.
- Ref: [modules/08-schemas-avro-protobuf-and-json-schema.md](../modules/08-schemas-avro-protobuf-and-json-schema.md#3-the-registry-and-the-five-bytes), https://kafka.apache.org/44/design/design/

</details>

### Q-CCDAK-030 · D2 Apache Kafka Application Development · difficulty 3 · scenario

An Avro subject uses the default compatibility rule `BACKWARD`. Version 1 has `id`. Version 2 adds `currency` with default `EUR`. Version 3 removes the default from `currency`. All three pass registration, yet a new consumer running version 3 fails when reading from offset 0. Why, and which setting prevents this?

- A) `BACKWARD` checks only against the latest version, so v3 reads v2 but not v1; use `BACKWARD_TRANSITIVE` or `FULL_TRANSITIVE`.
- B) Avro ignores field defaults on topics older than seven days; turn off `auto.register.schemas`.
- C) `BACKWARD` checks forward compatibility only, so v3 cannot read older schemas; switch the rule to `FORWARD`.
- D) The registry accepted v3 only because `currency` was a union; change the subject strategy to `RecordNameStrategy`.

<details><summary>Answer</summary>

**A.** `BACKWARD` compares each new schema only with the immediately preceding latest version: v2 reads v1 and v3 reads v2, so all pass. Because v1 records without `currency` remain in the topic, a v3 consumer fails at offset 0 unless `BACKWARD_TRANSITIVE` or `FULL_TRANSITIVE` enforces compatibility with every earlier version.

- Why not B: Avro always applies reader defaults when translating; the failure occurred because v3 removed the default.
- Why not C: `BACKWARD` checks new readers against old data, and `FORWARD` checks old readers against new data.
- Why not D: The subject naming strategy changes how subjects are grouped, not which prior versions compatibility checks compare against.
- Ref: [modules/08-schemas-avro-protobuf-and-json-schema.md](../modules/08-schemas-avro-protobuf-and-json-schema.md#4-compatibility-rules), https://kafka.apache.org/44/design/design/

</details>

### Q-CCDAK-031 · D2 Apache Kafka Application Development · difficulty 2 · single

You add an optional `note` field of type string to a JSON Schema object. How do open objects (default) and closed objects (`"additionalProperties": false`) behave under compatibility checks?

- A) Both open and closed objects are backward compatible but neither is forward compatible.
- B) Closed objects allow `FULL` compatibility because old records cannot contain `note`.
- C) Open objects allow `FULL` compatibility because unknown fields are always ignored safely.
- D) Open objects are forward compatible but not backward compatible; closed objects are backward compatible but not forward compatible.

<details><summary>Answer</summary>

**D.** In an open JSON Schema object, old records may already carry a `note` field of another type, so adding optional string `note` breaks `BACKWARD` but keeps `FORWARD`. Setting `"additionalProperties": false` guarantees old records lack `note` (keeping `BACKWARD`) but makes old readers reject new records containing `note` (breaking `FORWARD`).

- Why not A: Open objects are not backward compatible when adding an optional typed field.
- Why not B: A closed object allows `BACKWARD` but rejects `FORWARD` because old readers reject the new `note` field.
- Why not C: An open object rejects `BACKWARD` because old records might already contain a `note` field with a non-string type.
- Ref: [modules/08-schemas-avro-protobuf-and-json-schema.md](../modules/08-schemas-avro-protobuf-and-json-schema.md#6-avro-protobuf-or-json-schema), https://kafka.apache.org/44/design/design/

</details>

## Domain 3: Apache Kafka Streams

### Q-CCDAK-032 · D3 Apache Kafka Streams · difficulty 1 · single

In a Kafka Streams 4.4 application using the Java interface, which required setting names the group that shares input partitions, prefixes internal topics, and names the local state directory?

- A) `application.id` serves all three roles and changing it starts a fresh application without state.
- B) `group.id` prefixes internal topics and must be set separately from the local state directory.
- C) `bootstrap.servers` identifies the broker list and automatically derives the state directory name.
- D) `state.dir` sets the prefix for internal changelog topics and the consumer group name on the broker.

<details><summary>Answer</summary>

**A.** `application.id` is the group name that shares input partitions, the prefix for every internal topic the library creates, and the name of the local state directory. Changing it starts a new application with no saved state or input position.

- Why not B: Kafka Streams uses `application.id` rather than a plain consumer `group.id` for those three roles.
- Why not C: `bootstrap.servers` only points the library to the cluster and does not name groups, topics, or local directories.
- Why not D: `state.dir` only sets the local filesystem directory where task state stores live.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#1-a-program-between-topics), https://kafka.apache.org/44/streams/developer-guide/dsl-api/

</details>

### Q-CCDAK-033 · D3 Apache Kafka Streams · difficulty 2 · single

A Kafka Streams 4.4 topology reads one topic with 4 partitions, calls `selectKey` to change the key, and then counts records per new key. How many tasks does the topology have in total?

- A) 4 tasks, because `selectKey` runs inside the same sub-topology as the count step.
- B) 8 tasks, because the repartition topic splits the graph into two sub-topologies with 4 tasks each.
- C) 2 tasks, one for each sub-topology regardless of how many partitions the input topic has.
- D) 16 tasks, because Kafka Streams creates separate read and write tasks for every single partition.

<details><summary>Answer</summary>

**B.** `selectKey` marks the stream as having a new key, so the following count forces a repartition topic. That cuts the topology into two sub-topologies of 4 partitions each, resulting in 8 tasks.

- Why not A: Changing the key before a stateful step creates a repartition topic and splits the topology into two sub-topologies.
- Why not C: Each sub-topology creates one task per partition, not a single task for the whole part.
- Why not D: Kafka Streams creates one task per partition in each sub-topology, giving 2 times 4 tasks.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#the-way-of-a-key), https://kafka.apache.org/44/streams/developer-guide/dsl-api/

</details>

### Q-CCDAK-034 · D3 Apache Kafka Streams · difficulty 2 · scenario

A Kafka Streams 4.4 application runs on 3 brokers with replication factor 3 for all topics and sums order amounts using the default `processing.guarantee`. After every crash the sum is higher than the real total, though a clean restart is always exact. Which change fixes this?

- A) Keep `at_least_once` and raise `num.standby.replicas` to 1 so state restores from another instance.
- B) Keep `at_least_once` and set `enable.transactional.statestores=true` to keep the local store aligned.
- C) Set `processing.guarantee=exactly_once_v2` and configure downstream readers with `isolation.level=read_committed`.
- D) Set `processing.guarantee=exactly_once` and configure downstream readers with `isolation.level=read_uncommitted`.

<details><summary>Answer</summary>

**C.** The default `at_least_once` writes changelog and output records before committing the input offset, so records processed before a crash are read and added again. With 3 brokers and replication factor 3, `exactly_once_v2` commits changelog, output, and offset in one transaction every 100 ms, and `read_committed` hides uncommitted data from readers.

- Why not A: Standby replicas speed up recovery, but `at_least_once` still writes the changelog before committing the offset.
- Why not B: Transactional state stores only avoid rebuilding the local disk after a crash with `exactly_once_v2`.
- Why not D: Kafka 4.0 removed the old `exactly_once` mode, and `read_uncommitted` exposes aborted transaction records.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#3-state-that-survives-a-crash), https://kafka.apache.org/44/streams/developer-guide/dsl-api/

</details>

### Q-CCDAK-035 · D3 Apache Kafka Streams · difficulty 2 · ordering

In Kafka Streams 4.4, order the lifecycle steps of a 1-minute tumbling window (`10:00:00` to `10:01:00`) with a 10-second grace period as stream time advances.

- A) window starts at `10:00:00` → window ends at `10:01:00` → late record for `10:00:55` accepted at stream time `10:01:05` → window closes and record for `10:00:55` dropped at stream time `10:01:10`
- B) window starts at `10:00:00` → window ends at `10:01:00` → window closes and record for `10:00:55` dropped at stream time `10:01:10` → late record for `10:00:55` accepted at stream time `10:01:05`
- C) window starts at `10:00:00` → late record for `10:00:55` accepted at stream time `10:01:05` → window closes and record for `10:00:55` dropped at stream time `10:01:10` → window ends at `10:01:00`
- D) window ends at `10:01:00` → window starts at `10:00:00` → late record for `10:00:55` accepted at stream time `10:01:05` → window closes and record for `10:00:55` dropped at stream time `10:01:10`

<details><summary>Answer</summary>

**A.** After the window ends at `10:01:00`, it still accepts late records until stream time reaches the end plus the grace period (`10:01:10`). At stream time `10:01:05` the `10:00:55` order is counted, while at stream time `10:01:10` it is dropped and `dropped-records-total` grows.

- Why not B: Once stream time reaches `10:01:10` the window is closed and can no longer accept earlier late records.
- Why not C: The window end at `10:01:00` happens before the grace period starts and before stream time reaches `10:01:05`.
- Why not D: A tumbling window starts at `10:00:00` and ends at `10:01:00`, never the reverse.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#4-time-and-windows), https://kafka.apache.org/44/streams/developer-guide/dsl-api/

</details>

### Q-CCDAK-036 · D3 Apache Kafka Streams · difficulty 2 · scenario

A Kafka Streams 4.4 application performs a windowed inner join between two streams. Both topics have 6 partitions and use string order IDs as keys, and the application starts with no errors. However, one topic was written by a producer with a custom partitioner, and the join emits no results. Why, and how do you fix it?

- A) Stream-stream joins ignore key bytes when timestamps differ; raise `max.task.idle.ms` to align both topics.
- B) The library rejects mismatched partitioners only on tables; convert both streams with `toTable()` first.
- C) Inner joins require identical partition counts and a `GlobalKTable`; replace both inputs with global tables.
- D) The library only validates partition counts, not partitioners; call `repartition()` on both streams before joining.

<details><summary>Answer</summary>

**D.** Co-partitioning requires the same key type and bytes, the same partition count, and the same partitioning rule. Kafka Streams only checks the partition count and fails silently on the other two, so calling `repartition()` on both streams rewrites them with the library's own partitioner.

- Why not A: `max.task.idle.ms` makes a task wait for delayed records, not move matching keys into the same partition.
- Why not B: Kafka Streams does not check partitioner equality at all, and converting to tables does not fix key placement.
- Why not C: `GlobalKTable` is for small lookup tables joined with a stream, not for windowed stream-stream joins.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#5-joins), https://kafka.apache.org/44/streams/developer-guide/dsl-api/

</details>

### Q-CCDAK-037 · D3 Apache Kafka Streams · difficulty 1 · multi

In Kafka Streams 4.2 and later, which two statements are true about using a dead-letter topic with `errors.dead.letter.queue.topic.name`? Select **TWO**.

- A) It is supported only when using the classic group protocol with Java 17.
- B) The dead-letter topic does not work for global tables.
- C) You must create the dead-letter topic yourself and monitor it.
- D) The library automatically creates and compacts the dead-letter topic on startup.
- E) It replaces `setUncaughtExceptionHandler` for every broker network timeout.

<details><summary>Answer</summary>

**B, C.** Since Kafka 4.2, the built-in exception handlers can route unreadable or failing records to the topic named in `errors.dead.letter.queue.topic.name`. You must create and monitor that topic yourself, and it does not work for global tables.

- Why not A: The dead-letter queue feature is a built-in handler setting added in Kafka 4.2 without that restriction.
- Why not D: Kafka Streams requires you to create the dead-letter topic yourself and watch it.
- Why not E: The dead-letter queue handles bad records in the built-in exception handlers, not uncaught thread deaths.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#6-records-that-cannot-be-processed), https://kafka.apache.org/44/streams/developer-guide/dsl-api/

</details>

### Q-CCDAK-038 · D3 Apache Kafka Streams · difficulty 3 · scenario

On Kafka Streams 4.4, a team adds a `filter` step before an unnamed count, sets `ensure.explicit.internal.resource.naming=true` only in the `config` passed to `KafkaStreams`, and deploys. The program starts with no error or warning, yet all counts restart from zero. Why did the safeguard fail, and what fixes it?

- A) The check only runs during `topology.describe()`; call that method before `streams.start()` and keep the default store names.
- B) Unnamed resources are checked while building the topology; pass the config to `StreamsBuilder` via `TopologyConfig(StreamsConfig(config))` and name every stateful step.
- C) Adding a `filter` always forces a repartition topic; replace `filter` with `mapValues` and leave `ensure.explicit.internal.resource.naming` on `KafkaStreams` only.
- D) The setting was deprecated in Kafka 4.4; rename `application.id` on each release so old changelog numbers stay valid.

<details><summary>Answer</summary>

**B.** Without explicit names, Kafka Streams numbers internal stores and topics, so adding a step in front shifts the number and points the app at a new empty changelog topic with no error. Because `ensure.explicit.internal.resource.naming=true` is checked during topology construction, passing it only to `KafkaStreams` silently does nothing; you must pass it to `StreamsBuilder` via `TopologyConfig(StreamsConfig(config))` and name all state.

- Why not A: The check runs while building the topology in `StreamsBuilder`, not when calling `topology.describe()`.
- Why not C: `filter` does not change keys or cause a repartition; it only shifted the generated number of the unnamed store.
- Why not D: Changing `application.id` starts a completely new application with empty state, and the setting is still active in 4.4.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#name-everything-that-has-state), https://kafka.apache.org/44/streams/developer-guide/dsl-api/

</details>

## Domain 4: Kafka Connect

### Q-CCDAK-039 · D4 Kafka Connect · difficulty 1 · single

In Kafka Connect 4.4 running in distributed mode, where are the positions of a sink connector stored?

- A) As consumer offsets in the consumer group `connect-<name>`.
- B) In the compacted internal topic `offset.storage.topic`.
- C) In a local offset file stored on each worker disk.
- D) In the compacted internal topic `status.storage.topic`.

<details><summary>Answer</summary>

**A.** A sink connector behaves like a consumer group named `connect-<name>` and stores its positions as normal consumer offsets. This lets standard consumer lag tools monitor how far behind the sink connector is.

- Why not B: `offset.storage.topic` stores positions for source connectors, not sink connectors.
- Why not C: Local offset files are only used in standalone mode, not distributed mode.
- Why not D: `status.storage.topic` stores connector and task states rather than record positions.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#1-workers-connectors-and-tasks), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCDAK-040 · D4 Kafka Connect · difficulty 1 · single

You add a new connector plugin to a distributed Kafka Connect 4.4 cluster with three workers. Where must the plugin Java code be installed?

- A) On the client machine that submits the REST `PUT` configuration.
- B) Inside the Kafka broker plugin directory on every broker node.
- C) On every worker in a directory configured in `plugin.path`.
- D) On one worker only, which sends the code through `config.storage.topic`.

<details><summary>Answer</summary>

**C.** Any worker in a distributed Connect cluster may be assigned tasks for a connector. Because each worker runs tasks in its own Java process, the plugin files must exist in `plugin.path` on every worker.

- Why not A: The REST client only sends JSON configuration and does not execute connector code.
- Why not B: Kafka brokers do not run connector tasks, so Connect workers need the plugin.
- Why not D: `config.storage.topic` holds connector configurations, not executable plugin code.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#1-workers-connectors-and-tasks), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCDAK-041 · D4 Kafka Connect · difficulty 2 · scenario

A sink connector on Kafka Connect 4.4 sets `value.converter.schemas.enable=true` in its configuration, but omits `value.converter`. The worker uses a different default value converter. What happens when the connector runs?

- A) Connect ignores `value.converter.schemas.enable` without warning and uses the worker converter.
- B) Connect applies `value.converter.schemas.enable=true` to the worker default converter.
- C) Connect rejects the connector configuration with an HTTP 400 validation error.
- D) Connect switches the connector to `JsonConverter` because the option is JSON-specific.

<details><summary>Answer</summary>

**A.** In Kafka Connect, connector-level converter settings require the matching `value.converter` (or `key.converter`) property to be set on the connector. Without it, Connect silently ignores the extra setting and uses the worker default converter.

- Why not B: Converter settings in a connector only apply when that connector also sets the converter.
- Why not C: Connect does not fail validation when converter sub-settings lack an explicit converter.
- Why not D: Connect does not infer the converter class from a converter-specific setting.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#2-the-path-of-a-record), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCDAK-042 · D4 Kafka Connect · difficulty 2 · scenario

On Kafka Connect 4.4, `GET /connectors/events-sink/status` shows `connector.state` as `RUNNING` and `tasks[0].state` as `FAILED` after a brief network error. Consumer lag in `connect-events-sink` keeps growing. What should you know and do?

- A) Pause and resume the connector with `PUT /connectors/events-sink/pause` and `PUT /connectors/events-sink/resume` to clear the failed task state.
- B) Raise `tasks.max` by one so Connect replaces the failed task while keeping the failed task entry for inspection.
- C) Connect keeps the connector `RUNNING` and will not restart the failed task; call `POST /connectors/events-sink/restart?includeTasks=true&onlyFailed=true`.
- D) Connect automatically retries failed tasks every five minutes when `scheduled.rebalance.max.delay.ms` expires, so no action is needed.

<details><summary>Answer</summary>

**C.** The connector and each task maintain separate states, so a connector stays `RUNNING` even after a task moves to `FAILED`. Connect does not restart failed tasks automatically, so you must monitor task states and call `POST /connectors/events-sink/restart?includeTasks=true&onlyFailed=true`.

- Why not A: Pausing and resuming interrupts work while keeping connections open; it does not restart a failed task.
- Why not B: Adding a task does not automatically repair the failed task or clear its failed state.
- Why not D: `scheduled.rebalance.max.delay.ms` applies when a worker disappears, not when a task fails.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#3-working-with-the-rest-interface), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCDAK-043 · D4 Kafka Connect · difficulty 2 · multi

You want to keep passwords out of connector JSON files and restrict which Kafka client properties connectors may override on Kafka Connect 4.4. Which two worker settings should you configure? Select **TWO**.

- A) Register a configuration provider such as `FileConfigProvider` via `config.providers` so connectors use `${file:...}` references.
- B) Leave the REST interface open because it enforces authentication automatically in Kafka Connect 4.4.
- C) Set `errors.log.enable=true` on the worker so passwords are removed from stored connector configurations.
- D) Set `connector.client.config.override.policy=Allowlist` together with `connector.client.config.override.allowlist`.
- E) Switch the cluster to standalone mode so connector passwords stay inside `config.storage.topic`.

<details><summary>Answer</summary>

**A, D.** A configuration provider loads secrets from an external file when the connector starts, keeping plaintext passwords out of the REST configuration. Setting `connector.client.config.override.policy=Allowlist` with `connector.client.config.override.allowlist` limits which client settings a connector may change, which Kafka recommends since version 4.2.

- Why not B: The Kafka Connect REST interface has no login enabled by default.
- Why not C: `errors.log.enable` controls logging of record processing errors, not configuration secrets.
- Why not E: Standalone mode does not use `config.storage.topic`, which belongs to distributed mode.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#3-working-with-the-rest-interface), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCDAK-044 · D4 Kafka Connect · difficulty 2 · scenario

You configure a sink connector on a single-broker Kafka 4.4 cluster with `errors.tolerance=all` and `errors.deadletterqueue.topic.name=events-sink-dead`. You omit `errors.deadletterqueue.topic.replication.factor`, and the topic does not exist yet. Why does topic creation fail?

- A) Dead-letter topics require at least 5 partitions by default, matching `status.storage.topic`.
- B) Connect creates missing dead-letter topics with replication factor 3 by default, which exceeds 1 broker.
- C) Dead-letter topics can only be used with source connectors, not sink connectors.
- D) Connect refuses to create a dead-letter topic automatically unless `errors.log.enable=true` is also set.

<details><summary>Answer</summary>

**B.** When the configured dead-letter topic is missing, Kafka Connect creates it with a replication factor of 3 by default. A single-broker cluster cannot satisfy replication factor 3, so you must set `errors.deadletterqueue.topic.replication.factor=1`.

- Why not A: The default failure on a single broker comes from the replication factor of 3, not partition count.
- Why not C: Only sink connectors support a dead-letter topic in Kafka Connect.
- Why not D: `errors.log.enable` only turns on error logging and does not control dead-letter topic creation.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#4-records-that-cannot-be-processed), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCDAK-045 · D4 Kafka Connect · difficulty 2 · single

In a distributed Kafka Connect 4.4 cluster using default settings, one worker stops unexpectedly. What happens to the tasks that were running on that worker?

- A) They move to surviving workers immediately, stopping every task across the whole cluster during the change.
- B) They remain stopped on the missing worker until `scheduled.rebalance.max.delay.ms` elapses (5 minutes by default).
- C) They switch to standalone mode and write offsets to a local file on the surviving workers.
- D) They stay paused permanently until an operator runs `POST /connectors/<name>/restart` for each connector.

<details><summary>Answer</summary>

**B.** When a worker disappears, Kafka Connect waits for `scheduled.rebalance.max.delay.ms`, which defaults to 5 minutes, because many workers restart quickly. During that delay the affected tasks do not run, and a shorter delay can move tasks twice if a restart is slow.

- Why not A: Stopping all tasks on every change was the behavior before Kafka 2.3, and Connect also delays moving tasks.
- Why not C: Workers in distributed mode do not switch to standalone mode or local offset files.
- Why not D: Connect automatically reassigns the tasks after the rebalance delay expires without a manual restart.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#1-workers-connectors-and-tasks), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCDAK-046 · D4 Kafka Connect · difficulty 3 · ordering

You want to enable exactly-once source support on an existing distributed Kafka Connect 4.4 cluster whose source connector supports it. In what order should you perform these steps?

- A) Set `exactly.once.source.support=preparing` on every worker and roll-restart → Set `exactly.once.support=required` on the source connector → Set `exactly.once.source.support=enabled` on every worker and roll-restart
- B) Set `exactly.once.source.support=preparing` on every worker and roll-restart → Set `exactly.once.source.support=enabled` on every worker and roll-restart → Set `exactly.once.support=required` on the source connector
- C) Set `exactly.once.support=required` on the source connector → Set `exactly.once.source.support=preparing` on every worker and roll-restart → Set `exactly.once.source.support=enabled` on every worker and roll-restart
- D) Set `exactly.once.source.support=enabled` on every worker and roll-restart → Set `exactly.once.source.support=preparing` on every worker and roll-restart → Set `exactly.once.support=required` on the source connector

<details><summary>Answer</summary>

**B.** An existing distributed cluster transitions to exactly-once source support with two rolling restarts: first `exactly.once.source.support=preparing`, then `enabled`. After workers run with `enabled`, configure `exactly.once.support=required` on the connector and use `isolation.level=read_committed` on consumers (including `consumer.isolation.level=read_committed` on Connect workers running sinks).

- Why not A: The connector should require exactly-once only after every worker has rolled to `enabled`.
- Why not C: Enabling `exactly.once.support=required` on the connector before workers are enabled fails the requirement check.
- Why not D: An existing cluster must roll through `preparing` before moving to `enabled`.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#6-delivery-guarantees), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCDAK-047 · D4 Kafka Connect · difficulty 3 · scenario

A sink connector on Kafka Connect 4.4 is configured with `errors.tolerance=all`, `errors.deadletterqueue.topic.name=events-sink-dead`, and `errors.deadletterqueue.topic.replication.factor=3` on a multi-broker cluster. The target system goes down for 10 minutes, and the connector reports failed writes to the Connect error handler. What is the main risk?

- A) Connect drops all records written during the outage without metrics because `errors.tolerance=all` ignores target errors.
- B) Connect pauses the connector automatically and keeps connections open until the target system recovers.
- C) Connect writes thousands of valid records to `events-sink-dead` because an outage is treated like bad records.
- D) Connect ignores `errors.deadletterqueue.topic.name` because converter and transformation errors are the only ones routed there.

<details><summary>Answer</summary>

**C.** A target outage is not a bad record. If a connector reports target write failures to the framework while `errors.tolerance=all` is enabled, thousands of good records can be diverted to the dead-letter topic instead of stopping the task.

- Why not A: When a dead-letter topic is configured, reported errors go to that topic instead of being dropped silently.
- Why not B: Connect does not automatically pause a connector when errors are tolerated with `errors.tolerance=all`.
- Why not D: If the connector itself reports write errors to the framework, those errors are also routed under `errors.tolerance=all`.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#4-records-that-cannot-be-processed), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

## Domain 5: Application Testing

### Q-CCDAK-048 · D5 Application Testing · difficulty 1 · single

A Java developer tests a Kafka Streams 4.4 topology using `TopologyTestDriver`. Which capability does `TopologyTestDriver` provide?

- A) Setting the timestamp of each input record to test windows without waiting.
- B) Triggering consumer group rebalances when an instance joins or leaves.
- C) Detecting co-partitioning mismatches across multiple input partitions.
- D) Simulating broker crashes and record cache flush delays automatically.

<details><summary>Answer</summary>

**A.** `TopologyTestDriver` runs the real topology in memory without a broker and lets you assign the timestamp of each record. That lets you test time windows immediately without sleeping.

- Why not B: `TopologyTestDriver` runs the topology in memory without a broker and performs no rebalances.
- Why not C: `TopologyTestDriver` uses one partition per topic, so it cannot catch co-partitioning errors.
- Why not D: `TopologyTestDriver` has no cache delay and does not simulate crashes.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#test-the-topology-without-a-broker), https://kafka.apache.org/44/streams/developer-guide/dsl-api/

</details>

### Q-CCDAK-049 · D5 Application Testing · difficulty 2 · multi

A developer writes integration tests against a real Apache Kafka 4.4 broker running in a container. Which practices keep those tests reliable when they run at the same time? Select **TWO**.

- A) Keep the default `auto.offset.reset=latest` and add a five-second sleep.
- B) Create topics explicitly and set `auto.offset.reset=earliest` for each new group.
- C) Delete and recreate the same topic name before each test begins.
- D) Leave automatic topic creation enabled so typos fail immediately.
- E) Use a new topic and a new consumer group for every test case.

<details><summary>Answer</summary>

**B, E.** Giving each test its own topic and group prevents interference between concurrent runs and leftover records. Creating topics explicitly avoids silent typos, and `auto.offset.reset=earliest` ensures the new group reads records written before it finished joining.

- Why not A: With `latest`, a record written before the group is ready is skipped no matter how long the test sleeps.
- Why not C: Deleting a topic takes a moment, so recreating the same name immediately can fail.
- Why not D: Automatic creation turns a typo into a new empty topic, causing the test to wait forever.
- Ref: [modules/14-testing-event-driven-patterns-and-version-history.md](../modules/14-testing-event-driven-patterns-and-version-history.md#tests-with-a-real-broker), https://kafka.apache.org/44/configuration/consumer-configs/

</details>

### Q-CCDAK-050 · D5 Application Testing · difficulty 2 · ordering

In an Apache Kafka 4.4 integration test with a real broker, you want to prove that an unwanted record was never written to an output topic without using a fixed sleep. What is the correct order of steps?

- A) record the topic end → send a marker event → wait for the marker result → read up to that end and check
- B) send a marker event → record the topic end → wait for the marker result → read up to that end and check
- C) wait for the marker result → send a marker event → read up to that end and check → record the topic end
- D) send a marker event → wait for the marker result → record the topic end → read up to that end and check

<details><summary>Answer</summary>

**D.** Sending a marker event and waiting for its result proves the program under test has finished processing. Only then should you capture the topic end and read up to it to confirm the unwanted record is absent.

- Why not A: Recording the end before sending the marker can miss records written before the program finishes.
- Why not B: Recording the end before the marker result appears may stop reading before the program writes its output.
- Why not C: The marker result cannot appear before the marker is sent, and the end must be known before reading.
- Ref: [modules/14-testing-event-driven-patterns-and-version-history.md](../modules/14-testing-event-driven-patterns-and-version-history.md#tests-with-a-real-broker), https://kafka.apache.org/44/configuration/consumer-configs/

</details>

### Q-CCDAK-051 · D5 Application Testing · difficulty 2 · scenario

A developer runs `kafka-producer-perf-test.sh --bootstrap-server broker:9092 --topic load --num-records 1000000 --record-size 500 --throughput -1 --command-property acks=all` from a laptop and sees a 2-second average latency. What should the developer change to measure realistic latency?

- A) Change `--command-property acks=all` to `acks=1` while keeping `--throughput -1` on the laptop.
- B) Set `--throughput` to the expected rate, run near the brokers, and inspect the 99th percentile.
- C) Use random generated letters instead of `--payload-file` and trust only the first warmup run.
- D) Keep `--throughput -1`, raise `--num-records` to 5000000, and check only the average latency.

<details><summary>Answer</summary>

**B.** `--throughput -1` pushes records as fast as possible, so records queue inside the producer and distort latency measurements. Measure at the expected rate from a separate machine near the brokers, and look at the 99th percentile.

- Why not A: With `--throughput -1` records still queue in the producer, and a slow laptop measures the laptop.
- Why not C: Random letters compress differently from real payloads, and the first run is slower while Java warms up.
- Why not D: Sending as fast as possible makes records wait in producer memory, and averages hide slow requests.
- Ref: [modules/14-testing-event-driven-patterns-and-version-history.md](../modules/14-testing-event-driven-patterns-and-version-history.md#3-measuring), https://kafka.apache.org/44/configuration/producer-configs/

</details>

### Q-CCDAK-052 · D5 Application Testing · difficulty 3 · scenario

A Java test uses `MockProducer` 4.4.0 with `autoComplete=false` to check how code handles a write that fails late. The code under test calls `send()`, then `flush()`, and then `get()` on each returned `Future`. No error is ever reported. Why?

- A) `MockProducer` ignores `acks=all` and treats every `send()` call as fire-and-forget on a single thread.
- B) `flush()` retries failed writes inside `MockProducer` until the in-memory log accepts every record.
- C) With `autoComplete=false`, `MockProducer` silently discards pending records whenever `flush()` is called.
- D) `flush()` of `MockProducer` completes all open writes as successful, so each `Future` returns a result.

<details><summary>Answer</summary>

**D.** With `autoComplete=false` the writes stay open until the test completes them, but `flush()` completes them all as successful. For a late failure, override `flush()` in the test and call `errorNext` there. `sendException` is no substitute, because then `send()` itself throws.

- Why not A: The test passes because `flush()` resolves open writes successfully, not because of `acks=all`.
- Why not B: `MockProducer` does not simulate broker retry loops; `flush()` directly completes open writes as successful.
- Why not C: `flush()` completes pending writes as successful rather than discarding them.
- Ref: [modules/14-testing-event-driven-patterns-and-version-history.md](../modules/14-testing-event-driven-patterns-and-version-history.md#mocks-of-the-client), https://kafka.apache.org/44/configuration/producer-configs/

</details>

## Domain 6: Application Observability

### Q-CCDAK-053 · D6 Application Observability · difficulty 1 · single

Why is checking only whether a Kafka Streams 4.4 JVM process is running insufficient as a health check?

- A) A JVM process exits automatically whenever a task enters `REBALANCING`.
- B) Kafka Streams stops publishing JMX metrics after entering the `RUNNING` state.
- C) The client reports `OFFLINE` instead of `ERROR` whenever RocksDB opens a store.
- D) A live JVM process can remain up while its Streams client state is `ERROR`.

<details><summary>Answer</summary>

**D.** A Kafka Streams application process can stay alive even after its client transitions to `ERROR`. A health check must inspect the client state (`RUNNING`, `REBALANCING`, or `ERROR`) rather than checking only process liveness.

- Why not A: `REBALANCING` is a normal transient state and does not exit the JVM process.
- Why not B: JMX metrics remain available while the client runs in the `RUNNING` state.
- Why not C: Kafka Streams has no state called `OFFLINE`, and opening a store is part of a normal start.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#watch-it), https://kafka.apache.org/44/streams/developer-guide/dsl-api/

</details>

### Q-CCDAK-054 · D6 Application Observability · difficulty 3 · scenario

A containerized Kafka Streams 4.4 application with several stateful stores is repeatedly killed for exceeding its container memory limit, even though JVM heap usage stays well below the heap maximum. What explains this, and which setting addresses it?

- A) Producer batches bypass the JVM heap during `exactly_once_v2` commits; raise `num.standby.replicas`.
- B) The Kafka Streams record cache leaks off-heap memory per task; set `processing.guarantee` to `at_least_once`.
- C) The `suppress` operator stores buffers in native C++ memory per partition; lower `state.dir` capacity.
- D) RocksDB allocates memory outside the JVM heap per store and partition; configure a shared fixed cache via `rocksdb.config.setter`.

<details><summary>Answer</summary>

**D.** By default, Kafka Streams uses embedded RocksDB for local state stores, and RocksDB allocates memory outside the Java heap for each store and partition. A container sized only for the JVM heap gets killed; implementing `rocksdb.config.setter` lets all stores share one fixed-size cache.

- Why not A: Adding standby replicas increases state copies and memory consumption rather than reducing it.
- Why not B: The default 10 MiB record cache is not the off-heap RocksDB allocation, and switching to `at_least_once` risks double counting.
- Why not C: `suppress` keeps waiting results on the Java heap, and `state.dir` controls the disk directory.
- Ref: [modules/10-kafka-streams.md](../modules/10-kafka-streams.md#watch-it), https://kafka.apache.org/44/streams/developer-guide/memory-mgmt/

</details>

### Q-CCDAK-055 · D6 Application Observability · difficulty 1 · single

For a Java consumer running against Kafka 4.4, what does a `poll-idle-ratio-avg` value close to `0` indicate?

- A) The consumer group has stopped committing offsets to `__consumer_offsets`.
- B) The consumer spends nearly all its time waiting for new records from brokers.
- C) The broker is throttling the consumer because of a `consumer_byte_rate` quota.
- D) The consumer spends nearly all its time executing application code.

<details><summary>Answer</summary>

**D.** The `poll-idle-ratio-avg` metric measures the fraction of time the consumer spends waiting in `poll()`. Values near `0` show that your own processing code consumes almost all the time between polls, whereas values near `1` show the consumer is idle waiting for records.

- Why not A: `poll-idle-ratio-avg` measures poll wait time versus processing time, not offset commits.
- Why not B: A value near `1`, not `0`, means the consumer is mostly waiting for records.
- Why not C: Quota throttling is reported by `fetch-throttle-time-max` rather than `poll-idle-ratio-avg`.
- Ref: [modules/12-operations.md](../modules/12-operations.md#metrics-of-your-application), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCDAK-056 · D6 Application Observability · difficulty 2 · multi

A Java producer writing to Kafka 4.4 produces faster than the cluster accepts records. Which two producer metrics show that the memory for waiting records runs out? Select **TWO**.

- A) `buffer-available-bytes`
- B) `record-retry-rate`
- C) `produce-throttle-time-max`
- D) `record-error-rate`
- E) `bufferpool-wait-time-ns-total`

<details><summary>Answer</summary>

**A, E.** `buffer-available-bytes` and `bufferpool-wait-time-ns-total` show when a Java producer writes faster than Kafka accepts records. The free memory drops first. When the waiting time grows, `send()` is already blocking, and after `max.block.ms` it fails.

- Why not B: `record-retry-rate` signals transient instability during sending rather than buffer exhaustion.
- Why not C: `produce-throttle-time-max` indicates broker quota throttling instead of client buffer exhaustion.
- Why not D: `record-error-rate` counts records that were already given up after failure, not buffer pressure.
- Ref: [modules/12-operations.md](../modules/12-operations.md#metrics-of-your-application), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCDAK-057 · D6 Application Observability · difficulty 2 · scenario

A Java producer on Kafka 4.4 sends continuously to a cluster with a `producer_byte_rate` quota of `10000` bytes per second. After `delivery.timeout.ms` (`2` minutes), the `Future` that `send()` returned fails with a timeout error that does not mention quotas. What happened, and which metric confirms it?

- A) The broker closed the TCP socket immediately on quota breach; check `connection_creation_rate`.
- B) The producer dropped batches silently when the quota filled; check `record-retry-rate`.
- C) The broker delayed reading from the connection until the timeout expired; check `produce-throttle-time-max`.
- D) The broker returned `NOT_ENOUGH_REPLICAS` after throttling; check `UnderMinIsrPartitionCount`.

<details><summary>Answer</summary>

**C.** For byte-rate quotas, the broker answers immediately with a throttle delay and stops reading from the connection until the delay passes. Because no quota error is returned, a wait longer than `delivery.timeout.ms` surfaces as a plain timeout, so you must inspect `produce-throttle-time-max`.

- Why not A: Byte-rate quotas do not close connections; the broker answers with a delay and pauses reading.
- Why not B: Quota delays cause waiting rather than silent drops, and retries do not identify throttling.
- Why not D: Quotas never return `NOT_ENOUGH_REPLICAS` and are unrelated to replica in-sync counts.
- Ref: [modules/12-operations.md](../modules/12-operations.md#what-happens-above-the-limit), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCDAK-058 · D6 Application Observability · difficulty 2 · scenario

A consumer group has a lag of `900000` records. Producers write `1000` records per second and the consumer group reads `1200` records per second. Assuming both rates stay constant, how long will it take the group to catch up?

- A) `12.5` minutes
- B) `75` minutes
- C) `15` minutes
- D) `6.8` minutes

<details><summary>Answer</summary>

**B.** Catch-up time equals the waiting lag divided by the difference between the consume rate and the produce rate. Here the net drain rate is `1200 - 1000 = 200` records per second, so `900000 / 200 = 4500` seconds, or `75` minutes.

- Why not A: Dividing by `1200` ignores the `1000` new records arriving every second.
- Why not C: Dividing by `1000` uses only the incoming rate instead of the net catch-up rate.
- Why not D: Adding the produce and consume rates overstates progress because new records increase the backlog.
- Ref: [modules/12-operations.md](../modules/12-operations.md#6-lag), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCDAK-059 · D6 Application Observability · difficulty 2 · scenario

A team configures an alert to fire when a Java consumer group's `records-lag-max` exceeds `10000`. After a deployment, every consumer instance crashes on startup and stays down all weekend, yet no alert fires. Why did the alert stay silent, and what should replace it?

- A) `records-lag-max` tracks only the broker leader; enable JMX remote access on all brokers.
- B) `records-lag-max` disappears when consumers stop; monitor committed offsets and log ends externally.
- C) `records-lag-max` resets to `0` after crashes; raise `fetch.max.wait.ms` on the consumers.
- D) `records-lag-max` ignores uncommitted records; lower `auto.offset.reset` to `earliest`.

<details><summary>Answer</summary>

**B.** Because `records-lag-max` is emitted by the consumer itself, a dead consumer reports no data and an empty graph never triggers a threshold alert. An external process that queries brokers for committed offsets and log ends catches both dead consumers and lag measured from the last commit.

- Why not A: `records-lag-max` is a Java consumer client metric, not a broker leader metric.
- Why not C: A stopped consumer emits no metric at all, and `fetch.max.wait.ms` only affects active fetch requests.
- Why not D: `records-lag-max` counts from the consumer's reading position, and `auto.offset.reset` applies only when the group has no valid committed offset.
- Ref: [modules/12-operations.md](../modules/12-operations.md#6-lag), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCDAK-060 · D6 Application Observability · difficulty 2 · ordering

Only one consumer group on a Kafka 4.4 cluster is slow while all others are healthy. In what order should you troubleshoot from outside to inside?

- A) Check client throttle time → Check cluster alerts → Inspect client logs, settings, and metrics → Confirm only one client is affected
- B) Confirm only one client is affected → Check cluster alerts → Inspect client logs, settings, and metrics → Check client throttle time
- C) Check cluster alerts → Confirm only one client is affected → Check client throttle time → Inspect client logs, settings, and metrics
- D) Inspect client logs, settings, and metrics → Check client throttle time → Confirm only one client is affected → Check cluster alerts

<details><summary>Answer</summary>

**C.** Diagnostic investigation moves from the outside to the inside. First rule out cluster-level alerts, then confirm whether the issue affects one client or all clients, then check whether that client is throttled by a quota, and finally inspect the client's logs, settings, and metrics.

- Why not A: Cluster-wide alerts should be verified before zooming into an individual client's throttling.
- Why not B: Cluster alerts come first, and throttle time should be checked before diving into client logs and settings.
- Why not D: Starting inside one client skips ruling out cluster-wide faults and quota throttling first.
- Ref: [modules/12-operations.md](../modules/12-operations.md#8-from-symptom-to-cause), https://kafka.apache.org/44/operations/monitoring/

</details>

## Mock exam

Take the mock exam before you work through the domains, because it uses the same 60 questions in another order.

> [!IMPORTANT]
> The vendor publishes the time, 90 minutes, but neither the number of questions nor the passing score. The 60 questions and the 70 % below are study conventions of this track, not facts about the exam.

- 60 questions in **90 minutes**, so 90 seconds for each. Try 65 minutes for the first pass and 25 minutes for the questions you marked.
- One point for each question. A `multi` question counts only when both answers are right.
- Study target: **42 of 60** (70 %). Below that, repeat the modules of your weakest domain.
- No documentation and no running cluster.

### Delivery order

| Position | Question | Position | Question | Position | Question | Position | Question | Position | Question |
| --: | --- | --: | --- | --: | --- | --: | --- | --: | --- |
| 1 | 040 | 13 | 004 | 25 | 008 | 37 | 023 | 49 | 010 |
| 2 | 052 | 14 | 005 | 26 | 029 | 38 | 055 | 50 | 024 |
| 3 | 039 | 15 | 037 | 27 | 007 | 39 | 050 | 51 | 057 |
| 4 | 058 | 16 | 009 | 28 | 025 | 40 | 060 | 52 | 014 |
| 5 | 046 | 17 | 018 | 29 | 030 | 41 | 059 | 53 | 002 |
| 6 | 021 | 18 | 001 | 30 | 026 | 42 | 006 | 54 | 034 |
| 7 | 003 | 19 | 012 | 31 | 044 | 43 | 042 | 55 | 011 |
| 8 | 038 | 20 | 016 | 32 | 036 | 44 | 020 | 56 | 045 |
| 9 | 032 | 21 | 041 | 33 | 022 | 45 | 051 | 57 | 054 |
| 10 | 043 | 22 | 027 | 34 | 033 | 46 | 053 | 58 | 031 |
| 11 | 049 | 23 | 028 | 35 | 047 | 47 | 035 | 59 | 017 |
| 12 | 019 | 24 | 013 | 36 | 015 | 48 | 056 | 60 | 048 |

### Scoring key

Difficulty mix: 16 at difficulty 1, 32 at difficulty 2, 12 at difficulty 3.

| Question ID | Domain | Type | Difficulty | Correct answer | Target module |
| --- | --- | --- | --- | --- | --- |
| Q-CCDAK-001 | D1 Apache Kafka Fundamentals | single | 1 | D | Module 01 |
| Q-CCDAK-002 | D1 Apache Kafka Fundamentals | single | 1 | A | Module 01 |
| Q-CCDAK-003 | D1 Apache Kafka Fundamentals | scenario | 2 | C | Module 01 |
| Q-CCDAK-004 | D1 Apache Kafka Fundamentals | scenario | 2 | C | Module 01 |
| Q-CCDAK-005 | D1 Apache Kafka Fundamentals | single | 1 | A | Module 01 |
| Q-CCDAK-006 | D1 Apache Kafka Fundamentals | scenario | 2 | D | Module 01 |
| Q-CCDAK-007 | D1 Apache Kafka Fundamentals | multi | 2 | C, E | Module 01 |
| Q-CCDAK-008 | D1 Apache Kafka Fundamentals | ordering | 2 | B | Module 02 |
| Q-CCDAK-009 | D1 Apache Kafka Fundamentals | single | 1 | D | Module 02 |
| Q-CCDAK-010 | D1 Apache Kafka Fundamentals | scenario | 3 | A | Module 02 |
| Q-CCDAK-011 | D1 Apache Kafka Fundamentals | scenario | 3 | C | Module 02 |
| Q-CCDAK-012 | D1 Apache Kafka Fundamentals | scenario | 2 | C | Module 05 |
| Q-CCDAK-013 | D1 Apache Kafka Fundamentals | ordering | 3 | A | Module 05 |
| Q-CCDAK-014 | D1 Apache Kafka Fundamentals | multi | 2 | A, E | Module 05 |
| Q-CCDAK-015 | D2 Apache Kafka Application Development | single | 1 | B | Module 03 |
| Q-CCDAK-016 | D2 Apache Kafka Application Development | scenario | 2 | D | Module 03 |
| Q-CCDAK-017 | D2 Apache Kafka Application Development | scenario | 3 | C | Module 03 |
| Q-CCDAK-018 | D2 Apache Kafka Application Development | multi | 2 | A, C | Module 03 |
| Q-CCDAK-019 | D2 Apache Kafka Application Development | single | 1 | B | Module 04 |
| Q-CCDAK-020 | D2 Apache Kafka Application Development | scenario | 2 | A | Module 04 |
| Q-CCDAK-021 | D2 Apache Kafka Application Development | single | 2 | D | Module 04 |
| Q-CCDAK-022 | D2 Apache Kafka Application Development | scenario | 3 | D | Module 04 |
| Q-CCDAK-023 | D2 Apache Kafka Application Development | ordering | 2 | A | Module 06 |
| Q-CCDAK-024 | D2 Apache Kafka Application Development | single | 1 | B | Module 06 |
| Q-CCDAK-025 | D2 Apache Kafka Application Development | scenario | 3 | B | Module 06 |
| Q-CCDAK-026 | D2 Apache Kafka Application Development | multi | 2 | A, D | Module 06 |
| Q-CCDAK-027 | D2 Apache Kafka Application Development | single | 1 | B | Module 06 |
| Q-CCDAK-028 | D2 Apache Kafka Application Development | single | 1 | B | Module 08 |
| Q-CCDAK-029 | D2 Apache Kafka Application Development | ordering | 2 | B | Module 08 |
| Q-CCDAK-030 | D2 Apache Kafka Application Development | scenario | 3 | A | Module 08 |
| Q-CCDAK-031 | D2 Apache Kafka Application Development | single | 2 | D | Module 08 |
| Q-CCDAK-032 | D3 Apache Kafka Streams | single | 1 | A | Module 10 |
| Q-CCDAK-033 | D3 Apache Kafka Streams | single | 2 | B | Module 10 |
| Q-CCDAK-034 | D3 Apache Kafka Streams | scenario | 2 | C | Module 10 |
| Q-CCDAK-035 | D3 Apache Kafka Streams | ordering | 2 | A | Module 10 |
| Q-CCDAK-036 | D3 Apache Kafka Streams | scenario | 2 | D | Module 10 |
| Q-CCDAK-037 | D3 Apache Kafka Streams | multi | 1 | B, C | Module 10 |
| Q-CCDAK-038 | D3 Apache Kafka Streams | scenario | 3 | B | Module 10 |
| Q-CCDAK-039 | D4 Kafka Connect | single | 1 | A | Module 09 |
| Q-CCDAK-040 | D4 Kafka Connect | single | 1 | C | Module 09 |
| Q-CCDAK-041 | D4 Kafka Connect | scenario | 2 | A | Module 09 |
| Q-CCDAK-042 | D4 Kafka Connect | scenario | 2 | C | Module 09 |
| Q-CCDAK-043 | D4 Kafka Connect | multi | 2 | A, D | Module 09 |
| Q-CCDAK-044 | D4 Kafka Connect | scenario | 2 | B | Module 09 |
| Q-CCDAK-045 | D4 Kafka Connect | single | 2 | B | Module 09 |
| Q-CCDAK-046 | D4 Kafka Connect | ordering | 3 | B | Module 09 |
| Q-CCDAK-047 | D4 Kafka Connect | scenario | 3 | C | Module 09 |
| Q-CCDAK-048 | D5 Application Testing | single | 1 | A | Module 10 |
| Q-CCDAK-049 | D5 Application Testing | multi | 2 | B, E | Module 14 |
| Q-CCDAK-050 | D5 Application Testing | ordering | 2 | D | Module 14 |
| Q-CCDAK-051 | D5 Application Testing | scenario | 2 | B | Module 14 |
| Q-CCDAK-052 | D5 Application Testing | scenario | 3 | D | Module 14 |
| Q-CCDAK-053 | D6 Application Observability | single | 1 | D | Module 10 |
| Q-CCDAK-054 | D6 Application Observability | scenario | 3 | D | Module 10 |
| Q-CCDAK-055 | D6 Application Observability | single | 1 | D | Module 12 |
| Q-CCDAK-056 | D6 Application Observability | multi | 2 | A, E | Module 12 |
| Q-CCDAK-057 | D6 Application Observability | scenario | 2 | C | Module 12 |
| Q-CCDAK-058 | D6 Application Observability | scenario | 2 | B | Module 12 |
| Q-CCDAK-059 | D6 Application Observability | scenario | 2 | B | Module 12 |
| Q-CCDAK-060 | D6 Application Observability | ordering | 2 | C | Module 12 |

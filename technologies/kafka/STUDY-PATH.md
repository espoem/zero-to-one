# Apache Kafka Study Path

Navigation for [the Kafka track](README.md). Read the modules in order the first time. Each module says what you need before it.

## Ordered Route

```mermaid
flowchart TD
    M01["01 Event log and first cluster"] --> M02["02 Storage"]
    M02 --> M03["03 Producers"]
    M03 --> M04["04 Consumers"]
    M04 --> M05["05 Replication and KRaft"]
    M05 --> M06["06 Transactions"]
    M06 --> M07["07 Share groups"]
    M07 --> M08["08 Schemas"]
    M08 --> M09["09 Kafka Connect and CDC"]
    M09 --> M10["10 Kafka Streams"]
    M10 --> M11["11 Security"]
    M11 --> M12["12 Operations"]
    M12 --> M13["13 Tiered storage, data centres, capacity"]
    M13 --> M14["14 Testing, patterns, versions"]
```

| Stop | Module | You are ready to go on when you can |
| --: | --- | --- |
| 1 | [01 Event Log, First Cluster and Tools](modules/01-event-log-first-cluster-and-tools.md) | start the broker, write five records and explain the lag of a group |
| 2 | [02 Storage](modules/02-storage-segments-indexes-retention-and-compaction.md) | say why a record older than the retention time can still exist |
| 3 | [03 Producers](modules/03-producers-partitioning-batching-and-idempotence.md) | name a duplicate that an idempotent producer does not prevent |
| 4 | [04 Consumers](modules/04-consumers-groups-offsets-and-rebalancing.md) | say what a crash does before and after the commit |
| 5 | [05 Replication](modules/05-replication-in-sync-replicas-and-kraft.md) | predict what happens when one and when two of three brokers fail |
| 6 | [06 Transactions](modules/06-transactions-and-exactly-once-processing.md) | explain why an open transaction stops all `read_committed` readers |
| 7 | [07 Share groups](modules/07-share-groups-and-queues.md) | say which guarantees you give up when you turn a topic into a queue |
| 8 | [08 Schemas](modules/08-schemas-avro-protobuf-and-json-schema.md) | predict which readers a schema change breaks |
| 9 | [09 Kafka Connect and CDC](modules/09-kafka-connect-and-change-data-capture.md) | find a failed task and say what a forgotten replication slot does |
| 10 | [10 Kafka Streams](modules/10-kafka-streams.md) | say why the last window gives no result and what a crash does to a count |
| 11 | [11 Security](modules/11-security.md) | give a program its smallest set of rights and remove a user who is still connected |
| 12 | [12 Operations](modules/12-operations.md) | say what must be true before the next broker stops, and why a small lag can be worse than a large one |
| 13 | [13 Tiered storage, data centres and capacity](modules/13-tiered-storage-replication-and-capacity.md) | say which records a group reads twice after a move, and which resource limits your cluster |
| 14 | [14 Testing, patterns and versions](modules/14-testing-event-driven-patterns-and-version-history.md) | prove that a record did not arrive, and repeat a failed event without breaking the order of its key |

After stop 14 run the [demo project](examples/demo/README.md), break one of its rules and see which test fails. Then take the mock exam that fits your work: [CCDAK for developers](exams/ccdak.md#mock-exam) or [CCAAK for administrators](exams/ccaak.md#mock-exam).

**Practice after each stop.** Run the hermetic tests of the module, change one rule in the library file and see which test fails:

```bash
mise exec -- node --test examples/01-partition-log.test.ts
mise exec -- node --test examples/02-storage.test.ts
mise exec -- node --test examples/03-producers.test.ts
mise exec -- node --test examples/04-consumers.test.ts
mise exec -- node --test examples/05-replication.test.ts
mise exec -- node --test examples/06-transactions.test.ts
mise exec -- node --test examples/07-share-groups.test.ts
mise exec -- node --test examples/08-schemas.test.ts
mise exec -- node --test examples/09-connect.test.ts
mise exec -- node --test examples/10-streams.test.ts
mise exec -- node --test examples/11-security.test.ts
mise exec -- node --test examples/12-operations.test.ts
mise exec -- node --test examples/13-large-clusters.test.ts
mise exec -- node --test examples/14-testing-and-patterns.test.ts
mise exec -- scala test examples/streams
```

## Mastery Ladder

| Module | Fundamental | Advanced | Expert / niche edge | Study case focus |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-event-log-first-cluster-and-tools.md) | Topic, partition, offset, group | Listeners, start position, partition count | [Lost position, empty fetch, automatic topics](modules/01-event-log-first-cluster-and-tools.md#expert-and-niche-boundary-cases) | [Unreachable broker, missed history](modules/01-event-log-first-cluster-and-tools.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-storage-segments-indexes-retention-and-compaction.md) | Segments, retention, compaction | Record batch, sparse index, page cache | [Tombstone horizon, CRC range, active segment](modules/02-storage-segments-indexes-retention-and-compaction.md#expert-and-niche-boundary-cases) | [Late deletion, returning customer](modules/02-storage-segments-indexes-retention-and-compaction.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-producers-partitioning-batching-and-idempotence.md) | Partition choice, batching, `acks` | Idempotence, retries, client differences | [Old retry, powers of two, new partitions, wrap-around](modules/03-producers-partitioning-batching-and-idempotence.md#expert-and-niche-boundary-cases) | [Split key, useless safety setting, double payment](modules/03-producers-partitioning-batching-and-idempotence.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-consumers-groups-offsets-and-rebalancing.md) | Position, commit, group | Parallel work, KIP-848, timeouts, dead letters | [Slow record, range skew, new partition, expired offsets](modules/04-consumers-groups-offsets-and-rebalancing.md#expert-and-niche-boundary-cases) | [Lost orders, endless batch, full dead-letter topic](modules/04-consumers-groups-offsets-and-rebalancing.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-replication-in-sync-replicas-and-kraft.md) | Leader, ISR, minimum ISR | High watermark, election, ELR, KRaft quorum | [Unreadable records, wrong copy, last brokers, ELR reset](modules/05-replication-in-sync-replicas-and-kraft.md#expert-and-niche-boundary-cases) | [Loss with three replicas, blocked maintenance, unclean election](modules/05-replication-in-sync-replicas-and-kraft.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-transactions-and-exactly-once-processing.md) | Atomic writes, isolation level, markers | Fencing, last stable offset, batch size | [Offset gaps, held plain records, shared ID, expired ID](modules/06-transactions-and-exactly-once-processing.md#expert-and-niche-boundary-cases) | [Double counts, blocked readers, lost input](modules/06-transactions-and-exactly-once-processing.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-share-groups-and-queues.md) | Shared partitions, single acknowledgement | Locks, delivery limit, dead-letter topic | [Late accept, full window, changed order, aborted records](modules/07-share-groups-and-queues.md#expert-and-niche-boundary-cases) | [Vanished jobs, double work, emptied queue](modules/07-share-groups-and-queues.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-schemas-avro-protobuf-and-json-schema.md) | Writer and reader schema, registry | Compatibility rules, open and closed JSON Schema | [Wrong writer schema, enum symbols, large numbers, missing prefix](modules/08-schemas-avro-protobuf-and-json-schema.md#expert-and-niche-boundary-cases) | [Failed replay, wrong order, unplanned version](modules/08-schemas-avro-protobuf-and-json-schema.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-kafka-connect-and-change-data-capture.md) | Worker, connector, task, converter | Snapshot, watermarks, exactly once, outbox | [Lost large values, returning rows, remembered position](modules/09-kafka-connect-and-change-data-capture.md#expert-and-niche-boundary-cases) | [Failed task, full disk, silent gaps](modules/09-kafka-connect-and-change-data-capture.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-kafka-streams.md) | Topology, stream, table, state store | Repartitioning, exactly once, windows, joins | [Wrong clock, last window, closed limit, unused disk](modules/10-kafka-streams.md#expert-and-niche-boundary-cases) | [Double turnover, lost counters, missing minutes](modules/10-kafka-streams.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-security.md) | Listeners, TLS, login, access rules | SCRAM, tokens, session limit, moving a running cluster | [Wide prefix, visible topic, accented password, expired certificates](modules/11-security.md#expert-and-niche-boundary-cases) | [Anonymous super user, first rule, former supplier](modules/11-security.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-operations.md) | Settings, quotas, alerts, lag | Request times, configuration providers, two halves of an upgrade | [Large requests, generous rule, stuck partition, blocked restart](modules/12-operations.md#expert-and-niche-boundary-cases) | [Quota for each broker, impatient script, silent alert](modules/12-operations.md#study-cases-common-failure-modes-vs-production-practice) |
| [13](modules/13-tiered-storage-replication-and-capacity.md) | Remote segments, zones, mirror, sizing | Offset translation, moving and returning, reassignment | [Open transaction, small zone, many readers, endless move](modules/13-tiered-storage-replication-and-capacity.md#expert-and-niche-boundary-cases) | [No saving, two buildings, double invoices](modules/13-tiered-storage-replication-and-capacity.md#study-cases-common-failure-modes-vs-production-practice) |
| [14](modules/14-testing-event-driven-patterns-and-version-history.md) | Kinds of test, kinds of event, version table | Retry in order, sagas, building views again | [Overtaking, standing key, forgiving mock, more partitions](modules/14-testing-event-driven-patterns-and-version-history.md#expert-and-niche-boundary-cases) | [Friday test, 40,000 e-mails, shipped after cancelling](modules/14-testing-event-driven-patterns-and-version-history.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-be-Done Routes

- **My client cannot connect.** [Module 01, § 4](modules/01-event-log-first-cluster-and-tools.md#4-start-a-cluster).
- **Old data does not disappear, or new data does.** [Module 02, § 5](modules/02-storage-segments-indexes-retention-and-compaction.md#5-retention-deleting-old-segments) and [§ 6](modules/02-storage-segments-indexes-retention-and-compaction.md#6-compaction-keeping-the-latest-value-of-each-key).
- **I see duplicates or lost records.** [Module 03, § 4](modules/03-producers-partitioning-batching-and-idempotence.md#4-acknowledgements-retries-and-idempotence).
- **My consumer repeats or skips work.** [Module 04, § 2](modules/04-consumers-groups-offsets-and-rebalancing.md#2-when-to-commit) and [§ 3](modules/04-consumers-groups-offsets-and-rebalancing.md#3-make-repetition-harmless).
- **Will I lose data when a broker dies?** [Module 05, § 2](modules/05-replication-in-sync-replicas-and-kraft.md#2-when-a-record-is-committed) and [§ 3](modules/05-replication-in-sync-replicas-and-kraft.md#3-choosing-a-new-leader).
- **My output contains duplicates after a crash.** [Module 06, § 4](modules/06-transactions-and-exactly-once-processing.md#4-a-read-process-write-loop) and [§ 6](modules/06-transactions-and-exactly-once-processing.md#6-when-not-to-use-transactions).
- **I need a queue of independent jobs.** [Module 07, § 2](modules/07-share-groups-and-queues.md#2-a-worker) and [§ 6](modules/07-share-groups-and-queues.md#6-choosing).
- **I must change the format of my events.** [Module 08, § 1](modules/08-schemas-avro-protobuf-and-json-schema.md#1-two-versions-at-once) to [§ 4](modules/08-schemas-avro-protobuf-and-json-schema.md#4-compatibility-rules).
- **I must copy a database table to Kafka.** [Module 09, § 5](modules/09-kafka-connect-and-change-data-capture.md#5-the-first-copy-of-a-table) and [§ 8](modules/09-kafka-connect-and-change-data-capture.md#8-do-not-fill-the-disk-of-the-database).
- **A database change must also produce an event.** [Module 09, § 7](modules/09-kafka-connect-and-change-data-capture.md#7-events-from-an-outbox-table).
- **I must count, sum or join events.** [Module 10, § 3](modules/10-kafka-streams.md#3-state-that-survives-a-crash) to [§ 5](modules/10-kafka-streams.md#5-joins).
- **I must secure a cluster.** [Module 11, § 1](modules/11-security.md#1-the-three-checks), and [§ 6](modules/11-security.md#6-securing-a-running-cluster) if it already runs.
- **My program gets an authorization error.** [Module 11, § 5](modules/11-security.md#5-what-may-you-do).
- **I must test a program that uses Kafka.** [Module 14, § 2](modules/14-testing-event-driven-patterns-and-version-history.md#2-testing).
- **I must connect several services through events.** [Module 14, § 5](modules/14-testing-event-driven-patterns-and-version-history.md#5-patterns-between-services), then [Module 09, § 7](modules/09-kafka-connect-and-change-data-capture.md#7-events-from-an-outbox-table).
- **I must upgrade an old cluster.** [Module 14, § 6](modules/14-testing-event-driven-patterns-and-version-history.md#6-version-history), then [Module 12, § 7](modules/12-operations.md#7-restarts-and-upgrades).
- **I must plan the size of a cluster.** [Module 13, § 5](modules/13-tiered-storage-replication-and-capacity.md#5-how-many-brokers).
- **I must survive the loss of a data centre.** [Module 13, § 3](modules/13-tiered-storage-replication-and-capacity.md#3-zones-one-cluster-in-several-buildings) and [§ 4](modules/13-tiered-storage-replication-and-capacity.md#4-distant-data-centres-two-clusters).
- **My program is slow and I do not know why.** [Module 12, § 8](modules/12-operations.md#8-from-symptom-to-cause).
- **I must restart or upgrade a cluster.** [Module 12, § 7](modules/12-operations.md#7-restarts-and-upgrades).
- **One team slows down all others.** [Module 12, § 4](modules/12-operations.md#4-quotas-one-client-must-not-stop-the-others).
- **The group rebalances all the time.** [Module 04, § 6](modules/04-consumers-groups-offsets-and-rebalancing.md#6-staying-in-the-group).
- **Events of one key arrive in the wrong order.** [Module 03, § 2](modules/03-producers-partitioning-batching-and-idempotence.md#2-choosing-a-partition).
- **I must decide whether to use Kafka.** [Module 01, § 8](modules/01-event-log-first-cluster-and-tools.md#8-when-to-use-kafka).

## Ownership Boundaries

This track owns the behaviour of Kafka itself: clients, storage, groups, administration, Connect, Streams and operations. The general theory behind it is optional reading: [data-systems](../../architecture/data-systems/README.md) for logs and stream processing, and [distributed-systems](../../architecture/distributed-systems/README.md) for consensus and delivery guarantees.

## Navigation Hygiene

- Links inside the track use relative paths and section anchors.
- A link that leaves the track is marked as optional reading.
- New modules get a row in the ladder, a stop in the route and links from their neighbours in the same change.

# Kafka Exam Coverage

Two Confluent exams cover Apache Kafka. Facts below were checked on 2026-12-23 against the official exam guides dated 2025-04-14.

| Exam | Official page | Format | Kafka version |
| --- | --- | --- | --- |
| CCDAK, for developers | [Exam guide](https://assets.confluent.io/m/26d0f06b432e68e9/original/20250414-DS-Certified_Developer_Apache_Kafka.pdf) | 90 minutes; number of questions and passing score not published | Not named |
| CCAAK, for administrators | [Exam guide](https://assets.confluent.io/m/725871503f2ffd29/original/20250414-DS-Certified_Administrator_Apache_Kafka.pdf) | 90 minutes; number of questions and passing score not published | Not named |

**Exam delta.** The guides are older than Kafka 4.1 to 4.4. Expect ZooKeeper to matter less than in old practice tests, and do not expect share groups or the Streams rebalance protocol.

## Confluent Certified Developer (CCDAK) coverage matrix

Questions and mock exam: [ccdak.md](ccdak.md).

| Domain | Weight | Questions | Modules | Status |
| --- | --: | --: | --- | :-: |
| Apache Kafka Fundamentals | 23 % | 14 | [01](../modules/01-event-log-first-cluster-and-tools.md), [02](../modules/02-storage-segments-indexes-retention-and-compaction.md), [05](../modules/05-replication-in-sync-replicas-and-kraft.md) | ✅ |
| Apache Kafka Application Development | 28 % | 17 | [03](../modules/03-producers-partitioning-batching-and-idempotence.md), [04](../modules/04-consumers-groups-offsets-and-rebalancing.md), [06](../modules/06-transactions-and-exactly-once-processing.md), [08](../modules/08-schemas-avro-protobuf-and-json-schema.md) | ✅ |
| Apache Kafka Streams | 12 % | 7 | [10](../modules/10-kafka-streams.md) | ✅ |
| Kafka Connect | 15 % | 9 | [09](../modules/09-kafka-connect-and-change-data-capture.md) | ✅ |
| Application Testing | 8 % | 5 | [14](../modules/14-testing-event-driven-patterns-and-version-history.md), [10](../modules/10-kafka-streams.md) | ✅ |
| Application Observability | 13 % | 8 | [10](../modules/10-kafka-streams.md), [12](../modules/12-operations.md) | ✅ |

The published weights add up to 99 %.

## Confluent Certified Administrator (CCAAK) coverage matrix

Questions and mock exam: [ccaak.md](ccaak.md).

| Domain | Weight | Questions | Modules | Status |
| --- | --: | --: | --- | :-: |
| Apache Kafka Fundamentals | 15 % | 9 | [01](../modules/01-event-log-first-cluster-and-tools.md), [02](../modules/02-storage-segments-indexes-retention-and-compaction.md), [05](../modules/05-replication-in-sync-replicas-and-kraft.md) | ✅ |
| Apache Kafka Security | 15 % | 9 | [11](../modules/11-security.md) | ✅ |
| Deployment Architecture | 12 % | 7 | [05](../modules/05-replication-in-sync-replicas-and-kraft.md), [12](../modules/12-operations.md), [13](../modules/13-tiered-storage-replication-and-capacity.md) | ✅ |
| Kafka Connect | 12 % | 7 | [09](../modules/09-kafka-connect-and-change-data-capture.md) | ✅ |
| Apache Kafka Cluster Configuration | 22 % | 13 | [02](../modules/02-storage-segments-indexes-retention-and-compaction.md), [05](../modules/05-replication-in-sync-replicas-and-kraft.md), [12](../modules/12-operations.md) | ✅ |
| Observability | 10 % | 6 | [12](../modules/12-operations.md) | ✅ |
| Troubleshooting | 15 % | 9 | [12](../modules/12-operations.md), and the study cases of every module | ✅ |

The published weights add up to 101 %.

## Out of scope in both exams

The CCDAK guide excludes components of Confluent and connectors for single systems. The CCAAK guide excludes components of Confluent and projects outside Apache Kafka. The questions on Kafka Connect are therefore about Connect itself. Debezium and the outbox are in [Module 09](../modules/09-kafka-connect-and-change-data-capture.md) because you need them at work.

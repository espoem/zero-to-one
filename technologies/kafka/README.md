# Apache Kafka 4.4

Learn Kafka from the first record to operating a cluster. The track stands on its own: it explains every idea it uses, and links to other tracks are optional reading.

Verified against Apache Kafka 4.4.0, `@platformatic/kafka` 2.24.0, `confluent-kafka` 2.16.2, Node.js 26.15.1, TypeScript 7.1.2, Python 3.15.3, Scala 3.10.1, Debezium 3.8.0 and PostgreSQL 18.7 on 2026-12-23.

> [!NOTE]
> All 14 modules, both question banks and the [demo project](examples/demo/README.md) are written and reviewed. The author's final read-through is open.

## Prerequisites

- You can read TypeScript or Python and use a terminal.
- For the live examples: Docker or Podman with about 1 GiB of free memory, or 3 GiB for module 09.

You do not need Java. A small Scala part checks our code against the official Java client.

## Syllabus

| # | Module | What you learn |
| --: | --- | --- |
| 01 | [Event Log, First Cluster and Command-Line Tools](modules/01-event-log-first-cluster-and-tools.md) | The model, a running broker, lag |
| 02 | [Storage: Segments, Indexes, Retention and Compaction](modules/02-storage-segments-indexes-retention-and-compaction.md) | Files, record batches, when data disappears |
| 03 | [Producers: Partitioning, Batching and Idempotence](modules/03-producers-partitioning-batching-and-idempotence.md) | Partition choice, confirmation, duplicates |
| 04 | [Consumers: Groups, Offsets and Rebalancing](modules/04-consumers-groups-offsets-and-rebalancing.md) | Commit order, both rebalance protocols, failing records |
| [05](modules/05-replication-in-sync-replicas-and-kraft.md) | Replication and KRaft | In-sync replicas, leader election, controllers |
| [06](modules/06-transactions-and-exactly-once-processing.md) | Transactions | Exactly-once processing |
| [07](modules/07-share-groups-and-queues.md) | Share groups | Queues and dead-letter topics |
| [08](modules/08-schemas-avro-protobuf-and-json-schema.md) | Schemas | Avro, Protobuf, JSON Schema, compatibility |
| [09](modules/09-kafka-connect-and-change-data-capture.md) | Kafka Connect | Connectors, change data capture, outbox |
| [10](modules/10-kafka-streams.md) | Kafka Streams | State, windows, joins, recovery |
| [11](modules/11-security.md) | Security | TLS, SASL, access control |
| 12 | [Operations](modules/12-operations.md) | Settings, quotas, alerts, lag, restarts, upgrades, finding causes |
| 13 | [Tiered storage, several data centres and capacity](modules/13-tiered-storage-replication-and-capacity.md) | Remote segments, zones, MirrorMaker, sizing, adding and removing brokers |
| 14 | [Testing, event-driven patterns and version history](modules/14-testing-event-driven-patterns-and-version-history.md) | Mocks and real brokers, retry in order, sagas, views, upgrades from old versions |

The order, checkpoints and shorter routes are in [STUDY-PATH.md](STUDY-PATH.md). Terms are in [GLOSSARY.md](GLOSSARY.md) and commands in [CHEATSHEET.md](CHEATSHEET.md).

## Certifications & Exams

| Exam | Vendor | Status | Format |
| --- | --- | --- | --- |
| Confluent Certified Developer for Apache Kafka (CCDAK) | Confluent | Active; guide dated 2025-04-14 | 90 minutes |
| Confluent Certified Administrator for Apache Kafka (CCAAK) | Confluent | Active; guide dated 2025-04-14 | 90 minutes |

The guides publish neither the number of questions nor the passing score, and they name no Kafka version. [exams/README.md](exams/README.md) maps every domain to the modules. Each exam has 60 original questions and a mock exam: [CCDAK](exams/ccdak.md) and [CCAAK](exams/ccaak.md).

## Demo project

[Orders and payments](examples/demo/README.md) puts the parts together: an outbox read by Debezium, a consumer that handles every event once, events that wait in order while a provider is down, and a dead-letter topic with replay. One command starts it, kills the consumer in the middle of its work, checks the result and removes everything:

```bash
mise exec -- npm run demo:e2e
```

## Running the examples

```bash
mise install
mise exec -- npm ci
(cd examples/python && mise exec -- uv sync)
mise exec -- npm test             # no broker needed
mise exec -- npm run typecheck
```

The live tests need a broker. They skip with a message if none is running. The profile `schemas` also starts the registry for module 08, and the profile `connect` starts PostgreSQL and a Connect worker for module 09. The other modules work without them.

```bash
docker compose --profile schemas --profile connect up -d --wait
mise exec -- npm run test:integration
docker compose --profile schemas --profile connect down -v
```

The failover test stops and starts brokers, so it has its own cluster of three. Run it alone:

```bash
docker compose -f docker-compose.cluster.yml up -d --wait
mise exec -- npm run test:cluster
docker compose -f docker-compose.cluster.yml down -v
```

The security tests need a broker with TLS and access rules, and OpenSSL to create the certificates:

```bash
mise exec -- node examples/security/make-credentials.ts
docker compose -f docker-compose.security.yml up -d --wait
mise exec -- npm run test:security
docker compose -f docker-compose.security.yml down -v

# Module 12: one broker in the middle of an upgrade.
docker compose -f docker-compose.operations.yml up -d --wait
mise exec -- npm run test:operations
docker compose -f docker-compose.operations.yml down -v

# Module 13: two clusters with a mirror. Download the plug-in first, see the module.
docker compose -f docker-compose.large.yml up -d --wait
mise exec -- npm run test:large
docker compose -f docker-compose.large.yml down -v
```

With Podman, use `podman compose` and set `CONTAINER_CLI=podman` for the tests that read files inside the container or stop a broker.

| Path                                  | Content                                                 |
| ------------------------------------- | ------------------------------------------------------- |
| `examples/lib/`                       | Data structures and algorithms in TypeScript            |
| `examples/*.test.ts`                  | Tests without a broker                                  |
| `examples/integration/`               | Tests against a real broker                             |
| `examples/python/`, `examples/scala/` | Ports and checks against librdkafka and the Java client |
| `examples/tla/`                       | Bounded model checks                                    |

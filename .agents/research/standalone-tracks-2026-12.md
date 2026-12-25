# Research Dossier: Standalone Technology Tracks (accessed 2026-12-23)

This dossier supports [the standalone tracks program brief](../briefs/standalone-tracks.md). Facts are labelled confirmed, inference or unconfirmed. Versions must be checked again when a track is authored.

## Repository gaps

| Topic | Present coverage | Gap | Proposed action |
| --- | --- | --- | --- |
| Kafka | Theory in `architecture/data-systems` M11, `architecture/distributed-systems` M10 and `architecture/system-design` M18 | No command-line work, Connect, Streams API, security setup or client code against a real broker | New track |
| Valkey | Difference notes inside `technologies/redis` | No own track; most Valkey-specific claims have no test that runs on Valkey, and the suite was not executed on Valkey | New track |
| MongoDB | Mentions only | No teaching module | New track |
| NestJS | Four mentions | No teaching module | New track |
| FastAPI | `languages/python` M15 with 16 tests | No SQLAlchemy, migrations, OAuth2/JWT flow, settings, multi-file layout, worker deployment or observability code | New track |
| Redis, PostgreSQL, SQLite | Complete tracks | No demo application; Redis and PostgreSQL pins are behind | Refresh and demo |

## Direct spot checks

These claims were read from the primary source a second time, separately from the research pass.

| Claim | Result | Source |
| --- | --- | --- |
| Kafka 4.4.0 was released on 2026-10-22 | Confirmed | https://kafka.apache.org/community/downloads/ |
| KIP-848 is generally available in 4.0 and share groups are production-ready in 4.2 | Confirmed | https://kafka.apache.org/44/getting-started/upgrade/ |
| Valkey 9.2 is maintained until 2029-11-19 | Confirmed | https://valkey.io/topics/releases/ |
| Data files from Redis 7.4 and later are not compatible with Valkey | Confirmed | https://valkey.io/topics/migration/ |
| `DELIFEQ` exists since Valkey 9.0.0 | Confirmed; `technologies/redis` M07 line 258 is wrong | https://raw.githubusercontent.com/valkey-io/valkey/unstable/src/commands/delifeq.json |
| Redis 8.12.2 was published on 2026-12-08 | Confirmed | https://api.github.com/repos/redis/redis/releases/latest |
| PostgreSQL 19.0 and 18.7 are current | Confirmed | https://www.postgresql.org/support/versioning/ |
| MongoDB 9.0.10 was released on 2026-12-16 | Confirmed | https://www.mongodb.com/docs/manual/release-notes/9.0.md |
| nest-cli PR 3820 for TypeScript 7.1 is open and unmerged | Confirmed | https://api.github.com/repos/nestjs/nest-cli/pulls/3820 |

## Local measurements

| Check | Result |
| --- | --- |
| NestJS 12.7.6 with TypeScript 7.1.2 and Node 26.15.1 | `tsc` exits 0. One test passes: constructor injection by type, an HTTP request and an OpenAPI document with explicit `@ApiProperty` |
| Same project through `nest build` | Exits 1 and asks for TypeScript 6 |
| Same source through Node type stripping | Fails with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` on parameter properties |
| Ten Python libraries on Python 3.15.3 | All install from wheels and import; no broker or database was contacted |
| Container engine | Docker socket absent; Podman machine stopped, 2 CPUs and 2 GiB of memory |

## Conflict to resolve

`technologies/redis/README.md` lists the Redis Certified Associate Developer exam as active, with an official guide verified on 2026-11-06. A Redis blog banner updated on 2026-12-02 says the certification was taken down temporarily. The certification page itself was not read in this pass, so the status is unconfirmed.

## Findings

## A. Registry facts (CONFIRMED; fetched 2026-12-23 from npm/PyPI JSON APIs)

### npm (https://registry.npmjs.org/<pkg>)

- kafkajs latest 2.2.4, 2023-02-27 (beta 2.3.0-beta.3 same day; no release since) https://registry.npmjs.org/kafkajs
- @confluentinc/kafka-javascript latest 1.11.1, 2026-12-03 https://registry.npmjs.org/@confluentinc/kafka-javascript
- @platformatic/kafka latest 2.24.0, 2026-12-22 (v-1.x line 1.35.0, 2026-08-31) https://registry.npmjs.org/@platformatic/kafka
- @nestjs/core latest 12.7.6 (2026-12-22); legacy (v11) 11.2.15 (2026-12-22); old (v10) 10.4.19 (2025-06-09) https://registry.npmjs.org/@nestjs/core
- @nestjs/microservices latest 12.7.6 (2026-12-22) https://registry.npmjs.org/@nestjs/microservices
- @nestjs/cli 12.1.0 (2026-12-22) https://registry.npmjs.org/@nestjs/cli
- @nestjs/swagger 12.2.0 (2026-12-22); legacy 11.4.8 https://registry.npmjs.org/@nestjs/swagger
- @nestjs/schematics 12.1.0; @nestjs/config 12.1.2; @nestjs/mongoose 12.0.3; @nestjs/typeorm 12.0.4 (all 2026-12-22) https://registry.npmjs.org/@nestjs/mongoose
- typescript 7.1.2 (2026-12-17); rc 7.1.1-rc; next 7.2.0-dev https://registry.npmjs.org/typescript
- @swc/core 1.16.32 (2026-12-20) https://registry.npmjs.org/@swc/core
- mongodb (Node driver) latest 8.0.0 (2026-12-21); 6x 6.22.0 https://registry.npmjs.org/mongodb
- mongoose 9.13.6 (2026-12-15); 8x 8.24.15 https://registry.npmjs.org/mongoose

### PyPI (https://pypi.org/pypi/<pkg>/json); requires-python + cp315 wheel check

- fastapi 0.168.4 (2026-12-21), >=3.11, classifiers 3.11-3.15 https://pypi.org/pypi/fastapi/json
- starlette 1.11.2 (2026-12-19), >=3.11, to 3.15 https://pypi.org/pypi/starlette/json
- pydantic 2.14.4 (2026-11-19), >=3.10, to 3.15; pydantic-core 2.50.5 ships cp315 wheels https://pypi.org/pypi/pydantic-core/json
- uvicorn 0.58.0 (2026-12-16) https://pypi.org/pypi/uvicorn/json
- confluent-kafka 2.16.2 (2026-11-18), cp315 wheels present (macOS, manylinux_2_28, win; no musllinux) https://pypi.org/pypi/confluent-kafka/json
- aiokafka 0.15.0 (2026-10-28), >=3.11, cp315 wheels; 0.16.0 unreleased; full-file grep of CHANGES.rst for KIP-848/KIP-932/share group/consumer protocol returned 0 hits => no evidence of support (Inference: classic protocol only) https://raw.githubusercontent.com/aio-libs/aiokafka/master/CHANGES.rst
- SQLAlchemy 2.1.10 (2026-12-04), >=3.11, cp315 wheels https://pypi.org/pypi/SQLAlchemy/json
- alembic 1.20.1 (2026-10-22), 3.15 classifier https://pypi.org/pypi/alembic/json
- asyncpg 0.32.0 (2026-10-06), cp315 wheels (classifier lists only to 3.14) https://pypi.org/pypi/asyncpg/json
- psycopg 3.3.10 / psycopg-binary 3.3.10 (2026-12-08), cp315 wheels https://pypi.org/pypi/psycopg-binary/json
- pymongo 4.20.3 (2026-12-10), >=3.11, cp315 wheels; includes async API (AsyncMongoClient) - check docs in section MongoDB https://pypi.org/pypi/pymongo/json
- motor 3.7.1 (2025-05-14), classifiers to 3.13 only https://pypi.org/pypi/motor/json
- redis (redis-py) 8.2.1 (2026-12-14), 3.15 https://pypi.org/pypi/redis/json
- valkey (valkey-py) 6.2.0 (2026-10-12) https://pypi.org/pypi/valkey/json
- valkey-glide 2.7.0 (2026-12-15), cp315 wheels (macOS/manylinux only listed) https://pypi.org/pypi/valkey-glide/json
- sqlmodel 0.0.51; pytest 9.2.0; hypothesis 6.177.3 (cp-agnostic)

### Local experiments

- all ten Python libs install+import on 3.15.3; NestJS 12.7.6 + TS 7.1.2 works via plain tsc, `nest build` fails (needs TS6 compiler API); @nestjs/microservices 12.7.6 has kafkajs peer dependency.

## B. Docker Hub tags + Kafka downloads (CONFIRMED 2026-12-23)

- Kafka supported releases: 4.4.0 (released 2026-10-22), 4.3.2 (2026-10-23), 4.2.2 (2026-09-29); 4.3.1 2026-06-25 archived; project goal 3 releases/yr. Images apache/kafka:4.4.0 and apache/kafka-native:4.4.0. https://kafka.apache.org/community/downloads/
- Docker Hub apache/kafka tags: 4.4.0 pushed 2026-10-22, 4.3.2, 4.2.2; `latest` last updated 2026-06-24 (== 4.3.1, NOT 4.4.0: pin explicit tag) https://hub.docker.com/v2/repositories/apache/kafka/tags?ordering=last_updated ; also 3.9.3-rc1 pushed 2026-12-09.
- Docker Hub official mongo: `latest` and `9.0` pushed 2026-12-11; tag `9.0.10` does NOT exist (HTTP 404 from https://hub.docker.com/v2/repositories/library/mongo/tags/9.0.10 on 2026-12-23) so the newest image is 9.0.9; also 8.3.18, 8.0.40, 7.0.50 (2026-12-16) https://hub.docker.com/v2/repositories/library/mongo/tags?ordering=last_updated
- valkey/valkey: 9.2.2 (latest, 2026-12-22), 8.0.14 also pushed https://hub.docker.com/v2/repositories/valkey/valkey/tags?ordering=last_updated
- official redis: latest = 8.12.2 (2026-12-23); also 8.8.6, 8.6.10, 8.4.10, 8.2.13 patch lines https://hub.docker.com/v2/repositories/library/redis/tags?ordering=last_updated
- official postgres: latest = 19.0 (2026-12-22); 18.7, 17.12, 16.16, 15.20 https://hub.docker.com/v2/repositories/library/postgres/tags?ordering=last_updated
- PLAN-CHANGING: repo pins Redis 8.10.3 / Valkey 9.1.3 / PG 18.6; Docker Hub shows Redis 8.12.2, Valkey 9.2.2, PG 18.7 + 19.0. Confirm against primary release pages below (Docker Hub = official-image publisher, tag pushes not release notes).

## C. PostgreSQL / Valkey / Redis (CONFIRMED)

- PostgreSQL 19.0 released 2026-11-19; 18.7 released 2026-11-12 (home page shows 19.0 / 18.7 current). Support: 5 years per major, new major about yearly. https://www.postgresql.org/ , https://www.postgresql.org/support/versioning/ => repo pin 18.6 is stale (18.7 exists); PG 19 is newer major.
- Valkey: latest 9.2.2 released 2026-12-09; supported lines 9.2.2, 9.1.5, 9.0.9, 8.1.13, 8.0.14, 7.2.17 (all 2026-12-09) https://valkey.io/download/ and tags https://api.github.com/repos/valkey-io/valkey/tags . Repo pin 9.1.3 stale (9.1.5 / 9.2.2).
- Redis: GitHub latest release 8.12.2 published 2026-12-08 https://api.github.com/repos/redis/redis/releases/latest (https://github.com/redis/redis/releases/tag/8.12.2). Docker Hub also lists 8.8.6, 8.6.10, 8.4.10, 8.2.13 patch lines. Repo pin 8.10.3 stale.
- Redis docs state release notes for current releases live only in GitHub repos https://redis.io/docs/latest/operate/oss_and_stack/stack-with-enterprise/release-notes/

## D. MongoDB versions (CONFIRMED)

- MongoDB 9.0 = "Current Stable Release (9.0-series)"; previous stable 8.3, 8.0, 7.0; 9.1 listed "Upcoming" https://www.mongodb.com/docs/manual/release-notes/
- Lifecycle: 9.0 released September 2026, EOL Oct 31 2031 (major); 8.0 Oct 2024, EOL Oct 31 2029; 7.0 Aug 2023, EOL Aug 31 2027 https://www.mongodb.com/legal/support-policy/lifecycles (8.3 is a rapid release; lifecycle table row for 8.x rapid not parsed: Unconfirmed detail)
- Git tags (api.github.com/repos/mongodb/mongo/tags) showed r9.0.9 newest; docs release notes list 9.0.10 (2026-12-16) as newest patch, so the tag list lagged or was unsorted (Inference). Docker image newest = 9.0.9 (see Section B).
- Node driver `mongodb` 8.0.0 (2026-12-21); PyMongo 4.20.3 (2026-12-10) per Section A.

## E. KAFKA certifications (CONFIRMED, official sources fetched 2026-12-23)

Source pages: https://www.confluent.io/certification/ (lists 3 certs; exams are 90-minute proctored (Honorlock), multiple-choice/multiple-response/matching/build-list; expire after 2 years; 7-day retake wait; no reference materials), course pages https://training.confluent.io/learn/courses/1102/confluent-certified-developer-for-apache-kafka-r (USD 150, 90 min, complete within 12 months of purchase), https://training.confluent.io/learn/courses/1032/confluent-certified-administrator-for-apache-kafka-r (90 min), https://training.confluent.io/learn/courses/1103/confluent-cloud-certified-operator (USD 150 on suggestion cards, 90 min). Pages are JS-rendered; read via browser. Passing score and question count NOT published in any of the three PDFs (Unconfirmed).

- CCDAK Confluent Certified Developer for Apache Kafka; exam guide PDF dated 2025-04-14: https://assets.confluent.io/m/26d0f06b432e68e9/original/20250414-DS-Certified_Developer_Apache_Kafka.pdf . Domains: Fundamentals 23%, Application Development 28%, Kafka Streams 12%, Kafka Connect 15%, Application Testing 8%, Application Observability 13%. Out of scope: Confluent RBAC/ksqlDB/CFK, system-specific connectors, plugins, networking, administer/deploy Kafka, infra provisioning. Guide mentions Java/Python/C#, Avro/JSON/Proto, EOS, Kafka Streams. Guide names no Kafka version.
- CCAAK Confluent Certified Administrator for Apache Kafka; guide PDF 2025-04-14: https://assets.confluent.io/m/725871503f2ffd29/original/20250414-DS-Certified_Administrator_Apache_Kafka.pdf . Domains: Fundamentals 15, Security 15, Deployment Architecture 12, Kafka Connect 12, Cluster Configuration 22, Observability 10, Troubleshooting 15. Mentions KRaft as consensus protocol (ZooKeeper not named). Requires 6-12 months hands-on. Out of scope: tune clients, Flink, Confluent-specific components, k8s setup.
- CCAC Confluent Cloud Certified Operator (Confluent Cloud-specific, not core Kafka): guide https://assets.confluent.io/m/dc9c47998433d49/original/20250102-DS-Confluent_Cloud_Certification.pdf ; Domains: Cloud Core Concepts 17, Kafka Operations 17, Static Ops 14, Dynamic Ops 16, Streaming Pipelines 11, Data Governance 13, Resilience 11 (sums to 99).
- Free: "Confluent Apache Kafka Fundamentals Course & Accreditation", "Apache Flink Fundamentals" (digital-badge accreditations, not certifications) https://www.confluent.io/certification/
- Confluent Certification "not affiliated with the Apache Software Foundation" https://www.confluent.io/certification/
- Inference: no Apache-foundation certification exists (Confluent states its certification is not affiliated with the ASF). Question bank must be original (AGENTS.md rule 5; Confluent certification agreement). NOTE official domain weights do not sum to 100: CCDAK 23+28+12+15+8+13 = 99; CCAAK 15+15+12+12+22+10+15 = 101; CCAC = 99. Carry them as published and flag in the coverage matrix.
- Unconfirmed: whether exam is aligned to any Kafka version (guide states none); official CCDAK/CCAAK refresh for 4.x/KIP-848 (guide dated Apr 2025 predates Kafka 4.1+); passing score / question count.

## F. MONGODB certifications

- Confirmed: learn.mongodb.com pages are JS-only shells (curl returns "enable javascript") https://learn.mongodb.com/pages/certifications . Retrieval via browser pending (below).
- Confirmed (browser-rendered): MongoDB University certification program lists FOUR exams: Associate Developer, Associate Data Modeler, Associate Atlas Administrator, Associate Database Administrator https://learn.mongodb.com/pages/certification-program . Delivery online proctored (ProctorU), English, no prerequisites, Credly badge; 50% off exam after completing a Learning Path.
  - Associate Developer: 53 multiple-choice questions, 75 min, $150, language variants Node.js/Python/Java/PHP/C# https://learn.mongodb.com/courses/mongodb-associate-developer-exam-python
  - Associate DBA: 66 multiple-choice, 90 min, $150 https://learn.mongodb.com/courses/database-administrator-certification-exam
  - Associate Data Modeler: 75 questions (multiple choice), 110 min, $150 USD https://learn.mongodb.com/courses/mongodb-associate-data-modeler-exam
  - Associate Atlas Administrator: 70 multiple-choice, 95 min, $150 USD, available since 2024-05-02 https://learn.mongodb.com/courses/mongodb-associate-atlas-administrator-exam
  - Study guides (objectives + domain weights) are behind MongoDB University sign-in: https://learn.mongodb.com/courses/mongodb-associate-developer-exam-study-guide ("Get the Guide", sign_in redirect). Passing score not published on exam pages.
- Unconfirmed: domain names and weights per exam, passing score (sources tried: exam course pages, certification-program page, WebSearch; third-party sites claim 6 domains for Developer, not official); which MongoDB server version each exam targets; whether old C100DEV / C100DBA retired (search results only show forum posts).

## G. MongoDB docs TOC, versions, behaviour changes (CONFIRMED; markdown via ".md" suffix per https://www.mongodb.com/docs/llms.txt)

- Current patch: 9.0.10 released 2026-12-16; 9.0.0 released 2026-09-28; 9.0.9 2026-12-08 https://www.mongodb.com/docs/manual/release-notes/9.0.md . Lifecycle page says 9.0 "September 2026". Docker image for 9.0.10 does not exist yet (404), pin mongo:9.0.9 or re-check.
- Manual top-level syllabus (9.0 sidebar): Overview; Documents; Databases & Collections; Sample Data; Client Libraries; Connect to a Cluster; Database Users; CRUD Operations; Indexes; Data Modeling; Aggregation Operations; Search; Vector Search; Time Series; Change Streams; Transactions; Data Federation; In-Use Encryption; Development Checklist; Replication; Sharding; Performance; Charts; Reference; Support; Build AI Applications; Streaming Data (Atlas Stream Processing, Triggers); Release Notes; Management; Client Libraries; Tools; Atlas Architecture Center https://www.mongodb.com/docs/manual/ (and https://www.mongodb.com/docs/manual.md)
- 9.0 changes (https://www.mongodb.com/docs/manual/release-notes/9.0.md , https://www.mongodb.com/docs/manual/release-notes/9.0-compatibility.md): per-operation memory limit (default max(1 GB, 20% of RAM); ExceededMemoryLimit); maxConcurrentMultiDocumentTransactions cap default 10000; server-side JavaScript ($function/$accumulator/$where/mapReduce) now on a WASM engine, local Date ops evaluated in UTC, unavailable on ppc64le; Queryable Encryption prefix/suffix/substring GA, incompatible with 8.2/8.3 preview (prefixPreview etc removed); mongocryptd deprecated (use Automatic Encryption Shared Library); queries can fail with QueryKilledError when indexed field becomes multikey; change streams enforce readPreference after elections (error 11602 resumable); $group errors on empty accumulator field names; cross-db renameCollection takes exclusive locks; audit log directRemote field.
- 8.0 changes https://www.mongodb.com/docs/manual/release-notes/8.0.md , https://www.mongodb.com/docs/manual/release-notes/8.0-compatibility.md : new bulkWrite command, time-series block processing, Queryable Encryption range queries, sharding: moveCollection/unshardCollection, config shards, resharding improvements; compat: null queries no longer match undefined fields, cannot connect directly to shard and run commands (directShardOperations), write concern majority change, oplog buffers, upgraded TCMalloc.
- 8.3 (rapid/preview line, "previous stable" in docs): $scoreFusion GA, array/string/object conversion enhancements, remove-shard changes, DDL on sharded clusters only via mongos https://www.mongodb.com/docs/manual/release-notes/8.3.md ; 9.1 listed "Upcoming".
- Lifecycle (https://www.mongodb.com/legal/support-policy/lifecycles, Enterprise Advanced table): 9.0 Sep 2026 EOL 2031-10-31; 8.3 May 2026 EOL 2029-10-31; 8.2 Sep 2025 EOL 2026-07-31; 8.0 Oct 2024 EOL 2029-10-31; 7.0 Aug 2023 EOL 2027-08-31; 6.0 EOL 2025-07-31. Atlas Auto Upgrade row: 8.3 EOL 2026-10-31. CORRECTS earlier inference: 8.3 is a rapid release but carries an EA lifecycle to 2029-10-31 equal to 8.0.

## H. KAFKA version + behaviour (CONFIRMED from official upgrade notes https://kafka.apache.org/44/getting-started/upgrade/ and https://kafka.apache.org/community/downloads/)

- Current stable: Apache Kafka 4.4.0, released 2026-10-22; also supported 4.3.2 (2026-10-23) and 4.2.2 (2026-09-29). Project cadence 3 releases/year. Artefacts: kafka_2.13-4.4.0.tgz, Docker apache/kafka:4.4.0, apache/kafka-native:4.4.0. https://kafka.apache.org/community/downloads/
- ZooKeeper: removed in 4.0 ("only supports KRaft mode"); upgrade to 4.x requires KRaft with software+metadata >= 3.3.x; from ZK clusters go via 3.9.x first. 4.0 upgrade notes https://kafka.apache.org/44/getting-started/upgrade/
- KIP-848 next-gen consumer rebalance protocol: GA in 4.0, auto-enabled on server when 4.0 upgrade is finalized; downgrade restricted once used (same page).
- KIP-890 transactions server-side defense (new protocol, producer epoch bump per transaction, TransactionAbortableException): enabled with 4.0 finalization (same page).
- KIP-966 part 1 Eligible Leader Replicas: in 4.0 notes; "enabled by default on new clusters" noted in 4.1 section; broker-level min.insync.replicas removed once ELR enabled, set at cluster level (same page).
- KIP-932 Queues for Kafka / share groups: preview in 4.1; "production-ready in Apache Kafka 4.2"; <3 brokers needs share.coordinator.state.topic.replication.factor/min.isr=1; share-group DLQ (KIP-1191) and kafka-share-groups.sh offset init (KIP-1323) in 4.4; critical KIP-932 deadlock fixed in 4.2.1 (same page).
- KIP-1071 Streams rebalance protocol: Early Access in 4.1 (disabled), production-ready core feature set in 4.2; 4.4 adds broker-side custom task assignors (KIP-1357) (same page).
- Java: clients/Streams need Java 11 minimum, brokers/Connect/tools Java 17 (from 4.0, KIP-750/KIP-1013) (same page).
- 4.0 removals: old protocol API versions (<2.1 brokers/clients unsupported), MirrorMaker 1, log.message.format.version, DefaultPartitioner/UniformStickyPartitioner classes, config/kraft dir consolidated into config/.
- 4.3/4.4: kafka-streams-scala deprecated (removed in 5.0); broker.id deprecated for node.id (KIP-1232, removed 5.0); group.coordinator.rebalance.protocols deprecated (5.0: all protocols always on, feature versions group.version/streams.version/share.version); tiered storage redundancy-reduction configs remote.copy.lag.* (KIP-1241) and cordoning log dirs (KIP-1066).
- Docker: apache/kafka `latest` tag still points at 4.3.1 (last_updated 2026-06-24) on 2026-12-23 => pin 4.4.0 explicitly https://hub.docker.com/v2/repositories/apache/kafka/tags?ordering=last_updated
- Docs top-level nav (https://kafka.apache.org/44/): Get Started (Introduction, Quickstart, Use Cases), Docs: Key Concepts, APIs, Configuration, Design, Implementation, Operations, Security, Clients, Kafka Connect, Kafka Streams. Detailed section list below if retrieved.
- Tiered storage: production-ready in Kafka 3.9 per official 3.9 upgrade notes ("Tiered storage is now a production ready feature"; KIP-950 dynamic disable/re-enable, KIP-956 quotas; JBOD support still early access) https://kafka.apache.org/39/getting-started/upgrade/ . Unconfirmed: Kafka formal support/EOL policy beyond "supported releases" list (downloads page).
- Kafka 4.4 docs TOC (syllabus source) https://kafka.apache.org/44/ : Getting Started (Introduction, Use Cases, Quick Start, Ecosystem, Upgrading, KRaft vs ZooKeeper, Compatibility, Docker); API (Internal API Checker); Configuration (Broker, Topic, Group, Producer, Consumer and Share Consumer, Connect, Streams, Admin, MirrorMaker, System Properties, Tiered Storage, Configuration Providers); Design (Design, Protocol); Implementation (Network Layer, Messages, Message Format, Log, Distribution); Operations (Basic Ops, Datacenters, Geo-Replication, Multi-Tenancy, Java Version, Hardware and OS, Monitoring, KRaft, Tiered Storage, Consumer Rebalance Protocol, Transaction Protocol, Eligible Leader Replicas); Security (Overview, Listener Configuration, SSL, SASL, Authorization and ACLs, Running-cluster changes, Security Model, Connect/Streams Security Models); Kafka Connect (Overview, User Guide, Connector Development Guide, Administration); Kafka Streams (Intro, Quick Start, Write a streams app, Core Concepts, Architecture, Upgrade Guide, Developer Guide: DSL, Processor API, naming operators, serdes, testing, interactive queries, memory, running, topics, security, reset tool, Streams Rebalance Protocol, Streams Groups tool, Topology Description Plugin, Scala->Java migration).

## I. Kafka clients (CONFIRMED)

- kafkajs 2.2.4, last published 2023-02-27; GitHub tulios/kafkajs last push 2024-08-02, not archived https://registry.npmjs.org/kafkajs , https://api.github.com/repos/tulios/kafkajs => effectively unmaintained (Inference).
- @confluentinc/kafka-javascript 1.11.1 (2026-12-03) is librdkafka-based; README mapping table: 1.10.1 -> librdkafka 2.15.1, 1.11.0 -> 2.16.0 (1.11.1 row not shown: Unconfirmed). Changelog "Unreleased" section (after 1.11.x): prebuilt binaries for Node 26 and dropping Node 18/20/21 are NOT yet in a release; offers KafkaJS-compatible promisified API https://raw.githubusercontent.com/confluentinc/confluent-kafka-javascript/master/CHANGELOG.md , https://raw.githubusercontent.com/confluentinc/confluent-kafka-javascript/master/README.md
- @platformatic/kafka 2.24.0 (2026-12-22), pure Node.js; README: supports both consumer group protocols (classic and KIP-848) and Share Groups (KIP-932); requires Node 22.22+/24.6+/26+; has KafkaJS migration guide https://raw.githubusercontent.com/platformatic/kafka/main/README.md
- confluent-kafka (Python) 2.16.2 (2026-11-18) is "based on librdkafka 2.16.0"; KIP-932 share consumer "Preview" since 2.15.0 (not for production); cp315 wheels on macOS/manylinux_2_28/win (no musllinux); unreleased changelog drops Python 3.9 https://raw.githubusercontent.com/confluentinc/confluent-kafka-python/master/CHANGELOG.md , https://pypi.org/pypi/confluent-kafka/json
- librdkafka latest v2.16.0 (2026-10-06) https://api.github.com/repos/confluentinc/librdkafka/releases/latest ; KIP-848 `group.protocol=consumer` production-ready since librdkafka 2.12.0, NOT default (defaults to `classic`); KIP-932 share consumers "Preview" since 2.15.0 (not for production; public interfaces may change) https://raw.githubusercontent.com/confluentinc/librdkafka/master/CHANGELOG.md . Which librdkafka the Python/JS client bundles: Unconfirmed per-version (JS README has table; not parsed).
- aiokafka 0.15.0 (2026-10-28), >=3.11, cp315 wheels; repo aio-libs/aiokafka, unreleased 0.16.0 changelog active (bugfixes) https://raw.githubusercontent.com/aio-libs/aiokafka/master/CHANGES.rst ; KIP-848/share-group support: Unconfirmed (no mention found in CHANGES.rst/README).
- @nestjs/microservices 12.7.6: kafkajs is a peer dependency (confirmed locally); NestJS Kafka transport therefore uses kafkajs 2.2.4 (unmaintained) => KIP-848/share groups unusable via official transport (Inference; custom strategy needed for @platformatic/kafka or kafka-javascript).

## J. NestJS + TypeScript 7 (CONFIRMED via nestjs GitHub)

- Official issue "Support TypeScript 7: adapt CLI to work without the programmatic Compiler API" nestjs/nest-cli#3479 (closed 2026-12-21): with typescript@7.0.2 all compiler-dependent CLI commands (`nest build/start/start --watch`, tsc and SWC builders) fail because the npm `typescript` module no longer exports the programmatic API; workaround = plain `tsc`; TS 7.1 reintroduces an API under `typescript/sync` https://github.com/nestjs/nest-cli/issues/3479 (PR #3478 added an "install TypeScript 6" guard error).
- PR nestjs/nest-cli#3820 "support TypeScript 7.1 with watch mode, paths and plugins": state OPEN (not merged) on 2026-12-23. Says: with TS 7.1 no TS 6 needed for tsc/swc/rspack/webpack builders, incl. watch, paths and @nestjs/swagger + @nestjs/graphql plugins (Node >=22.15); `typescript` becomes a peer dep of the CLI; `nest generate` fails on TS7-alone until nestjs/schematics#2590 is released; other (non-swagger/graphql) plugins error on TS7-alone https://github.com/nestjs/nest-cli/pull/3820 . Supersedes #3554 (closed, tsc builder only; "TypeScript 7 accepts no custom transformers", microsoft/TypeScript#64861) https://github.com/nestjs/nest-cli/pull/3554
- @nestjs/cli latest 12.1.0 (2026-12-22): depends on typescript ~6.0.2 (npm registry package.json) => a bare `nest build` still needs TS 6 https://registry.npmjs.org/@nestjs/cli/12.1.0 ; release notes list no TS7 feature https://github.com/nestjs/nest-cli/releases/tag/12.1.0 . Matches the local result.
- @nestjs/swagger 12.2.0 (2026-12-22): peerDependencies typescript "^5.5.0 || ^6.0.0 || ^7.0.0" (PR nestjs/swagger#4383 "allow typescript 7 in the optional peer range", merged 2026-12-22) https://registry.npmjs.org/@nestjs/swagger/12.2.0 , https://github.com/nestjs/swagger/pull/4383
- @nestjs/core/@nestjs/microservices 12.7.6: engines node >=20; peerDeps @nestjs/common ^12; kafkajs optional peer "*" https://registry.npmjs.org/@nestjs/microservices/12.7.6
- @nestjs/cli 12.1.0 optional peers: @swc/core ^1.15.18, @swc/cli ^0.8.0, webpack ^5.105.4, @rspack/core ^1.7.7||^2.1.10, ts-loader ^9.5.4; engines node >=20.11 https://registry.npmjs.org/@nestjs/cli/12.1.0
- SWC + emitDecoratorMetadata under TS7: Unconfirmed (no official statement found; PR #3820 claims swc builder works with type-checking on TS 7.1 but SWC itself does decorator metadata independent of tsc). TS7 `typescript/sync` API shape is from the PR text only.
- Inference: for a track pinned to TypeScript 7.1.2, teach `tsc`+`node --watch` (or wait for nest-cli #3820 release); flag as a "Then vs now" / pending-upstream note; re-check before merge.

## K. NestJS version, docs TOC, changes, certification (CONFIRMED)

- Current: @nestjs/core 12.7.6 (2026-12-22); v12.0.0 GitHub release 2026-08-27; v11.0.0 2025-01-20; v11 still patched (11.2.15 on 2026-12-22, npm tag `legacy`); v10 npm tag `old` last 10.4.19 2025-06-09 https://api.github.com/repos/nestjs/nest/releases , https://registry.npmjs.org/@nestjs/core . Formal support/EOL window: Unconfirmed (no policy page found; docs have a "Version compatibility" page in FAQ).
- Official migration guide v11->v12 https://docs.nestjs.com/migration-guide : v12 packages ESM-only (CJS apps rely on require(esm): Node >=20.19 or >=22.12; Lambda disables require(esm) by default); generated ESM projects default to Vitest (Jest only loads ESM v12 packages on Node >=24.9); @nestjs/schematics v12 requires TypeScript 6 peer; new `schema` option on @Body/@Query/@Param/@RawBody for Standard Schema libs (Zod, Valibot, ArkType) + StandardSchemaValidationPipe + StandardSchemaSerializerInterceptor (ValidationPipe/class-validator remain supported); Rspack default bundler for monorepos, --webpack flags deprecated for --builder rspack; bun supported package manager; angular schematic removed; NATS transport targets NATS v3 (@nats-io/transport-node); @fastify/static and @fastify/multipart v10 only; Terminus health indicators must return up()/down() (throwing no longer reports unhealthy); route-order options to stop @Get(':id') shadowing @Get('me'); built-in @nestjs/observe SDK; `nest upgrade` command; Hint: older than v11 migrate to v11 first.
- Docs TOC (https://docs.nestjs.com/ sidebar): Introduction (Overview, First steps, Controllers, Providers, Modules, Middleware, Exception filters, Pipes, Guards, Interceptors, Custom decorators); Fundamentals (Custom providers, Async providers, Dynamic modules, Injection scopes, Circular dependency, Module reference, Lazy-loading, Execution context, Lifecycle events, Discovery service, Platform agnosticism, Testing); Application (Configuration, Validation, Serialization, Logging, Events, Task scheduling, Queues, HTTP client, i18n, Mail, File storage); Data (TypeORM, Drizzle, MongoDB, Prisma, MikroORM, Sequelize, Caching); Security (Authentication, Authorization, Encryption/Hashing, Security headers, CORS, CSRF, Rate limiting); HTTP (Versioning, Cookies, Session, File upload, Compression, Streaming, SSE, MVC, HTTP adapters, Webhooks); Observability; Reliability (Resilience, Idempotency keys, Transactional outbox, Durable workflows, Distributed locks, Health checks); Tutorials; GraphQL; WebSockets; MCP; AI; Microservices (Overview, Redis, MQTT, NATS, RabbitMQ, Kafka, gRPC, Custom transporters, Exception filters, Pipes, Hooks, Guards, Interceptors, Deployment, Standalone apps); CLI; OpenAPI; Recipes (REPL, CRUD generator, SWC, Passport, Hot reload, Router module, CQRS, Serve static, Next.js, Supabase, Commander, ALS, Socket activation); Coming to Nest (from Express/Fastify/Spring Boot/ASP.NET/Django/FastAPI/Laravel); FAQ; Devtools. (The docs site includes a "From FastAPI" page: useful cross-link.)
- Certification: NONE exam-based. Official paid courses at https://courses.nestjs.com/ (Fundamentals 80 lessons/5h, Microservices 20/2h, Auth&Authz 19/2h, Advanced Architecture 21/2.5h) advertise an "official certificate of completion", not a proctored exam; no domains/weights/passing score published. Interview-format prep (backend/system-design loop) is the AGENTS.md fallback.

## L. FastAPI (CONFIRMED)

- Current: 0.168.4, released 2026-12-21 (GitHub release + PyPI); requires Python >=3.11 (PyPI classifiers 3.11-3.15); core deps starlette>=1.6.0, pydantic>=2.9.0, anyio>=4.1.0, opentelemetry-api>=1.44.0 (now a core dep); standard extra includes httpx + httpx2, uvicorn[standard], fastapi-cli, jinja2, python-multipart https://pypi.org/pypi/fastapi/json , https://api.github.com/repos/fastapi/fastapi/releases/latest . Starlette 1.11.2 (1.0.0 released 2026-03-22) https://pypi.org/pypi/starlette/json . Pydantic 2.14.4 (2026-11-19).
- Versioning: still 0.x.x, "each version could potentially have breaking changes"; docs say pin the version https://raw.githubusercontent.com/fastapi/fastapi/master/docs/en/docs/deployment/versions.md . No published EOL/support window (Unconfirmed beyond that).
- Release-notes breaking/behaviour milestones (https://raw.githubusercontent.com/fastapi/fastapi/master/docs/en/docs/release-notes.md, each with its own heading): 0.126.0 (2025-12-20) dropped Pydantic v1 (temporary pydantic.v1 shim); 0.129.0 (2026-02-12) dropped Python 3.9; 0.131.0 (2026-02-22) deprecated ORJSONResponse/UJSONResponse; 0.132.0 (2026-02-23) strict_content_type: JSON requests must carry a JSON Content-Type by default; 0.133.0 (2026-02-24) Starlette 1.0.0+ support; fastapi-slim discontinued; 0.136.0 (2026-04-16) free-threaded 3.14t support; 0.137.0 (2026-06-14) include_router preserves APIRouter/APIRoute instances so router.routes is a tree, not a flat list; 0.143.0 (2026-10-08) automatic OpenTelemetry exporter setup now opt-in; 0.145.0 (2026-10-18) removed deprecated openapi_prefix and **extra from FastAPI(); 0.146.0 (2026-10-18) FastAPI(root_path=) deprecated in favour of `fastapi run --root-path`; 0.147.0-0.151.0 (2026-10-19/20) form/body default handling changes (omitted boolean form fields = False, empty scalars = missing in form models, unselected file inputs = missing, JSON null distinguished from omitted); 0.155.0 (2026-10-20) removed deprecated **extra kwargs from Path/Query/Header/Cookie/Body/Form/File (use json_schema_extra; unknown kwargs raise TypeError); 0.160.0/0.162.0 (2026-10-22/23) parameter-model extra config and omitted-boolean form field fixes; 0.162.3 (2026-11-10) Python 3.15 support added; 0.162.6 (2026-11-13) dropped Python 3.10.
- Docs TOC (mkdocs nav https://raw.githubusercontent.com/fastapi/fastapi/master/docs/en/mkdocs.yml ; site https://fastapi.tiangolo.com/): Learn (Python types, async, Tutorial: first steps, path/query params, body, validations, query/cookie/header param models, body fields/nested, extra models, response model/status, forms/files, error handling, encoder, dependencies (classes, sub, decorators, global, yield), security (OAuth2 + JWT), middleware, CORS, SQL databases, bigger applications, stream JSON lines, server-sent events, background tasks, metadata, static files, testing, debugging); Advanced (stream data, custom responses, additional responses, advanced dependencies, OAuth2 scopes, HTTP basic, request directly, dataclasses, middleware, sub-applications, behind a proxy, templates, websockets, lifespan, opentelemetry, testing websockets/lifespan/dependencies, async tests, settings, OpenAPI callbacks/webhooks, WSGI, generate clients, advanced python types, json base64 bytes, strict content-type, request body limits); FastAPI CLI; Editor support; AI development; Deployment (versions, FastAPI Cloud, HTTPS, manual, concepts, cloud, server workers, docker); How-to (migrate Pydantic v1->v2, GraphQL, custom request/route, conditional/extending OpenAPI, separate OpenAPI schemas, custom docs UI, Swagger UI config, testing database, auth error status code); Reference.
- Certification: NONE found. No certification/exam in the FastAPI docs nav or features page (searched mkdocs nav and docs/en/docs/features.md: 0 hits for "certif"); no vendor/foundation exam located. Recognised substitute per AGENTS.md: Python backend/API interview loop (and Python-generic: PCAP/PCPP by Python Institute - Unconfirmed, not fetched).
- Related libs for FastAPI track (PyPI 2026-12-23, see section A): SQLAlchemy 2.1.10, Alembic 1.20.1, psycopg 3.3.10, asyncpg 0.32.0 (classifiers to 3.14 but cp315 wheels shipped), pymongo 4.20.3 with AsyncMongoClient; Motor 3.7.1 deprecated: "Motor will be deprecated on May 14th, 2026 ... critical bug fixes until May 14th, 2027; migrate to the PyMongo Async driver" https://pypi.org/pypi/motor/json ; redis-py 8.2.1; valkey-py 6.2.0; valkey-glide 2.7.0.

## M. VALKEY (CONFIRMED)

- Current: 9.2.2 (release 2026-12-09); lines 9.2 (initial 2026-11-19), 9.1 (2026-05-19, latest 9.1.5), 9.0 (2025-10-21, 9.0.9), 8.1 (8.1.13), 8.0 (8.0.14), 7.2 (7.2.17) https://valkey.io/download/ , https://valkey.io/topics/releases/ . Docker valkey/valkey:9.2.2 (+ -trixie/-alpine/-alpine3.25) https://valkey.io/download/ . Licence BSD-3-Clause https://api.github.com/repos/valkey-io/valkey . Repo pin 9.1.3 stale (9.1.5, 9.2.2).
- Support policy (official): one stable major per year, minors as needed; maintenance (patches+security) 3 years from a minor's first release; extended security support for latest minor of each major 5 years. Table: 9.2 init 2026-11-19 maint end 2029-11-19 security 2031-11-19; 9.1 2026-05-19/2029-05-19/2031-05-19; 9.0 2025-10-21/2028-10-21/2028-10-21; 8.1 2025-03-31/2028-03-31/2030-03-31; 8.0 2024-09-15/2027-09-15/2027-09-15; 7.2 2024-04-16/2027-04-16/2029-04-16 https://valkey.io/topics/releases/
- Docs TOC (https://valkey.io/topics/): 1 Introduction (what is Valkey, quick start, Valkey Bundle, FAQ); 2 Developer Guide (data types, commands, pipelining, transactions, expires, pub/sub, keyspace notifications/management; patterns: LRU cache, client-side caching, distributed locks, secondary indexes); 3 Extending Valkey (programmability, EVAL, Functions, Lua API, debugging Lua; modules API); 4 Administration (installation, downloads, valkey-cli, Valkey Admin, server, configuration, persistence, signals, connections, migration, releases/versioning; Deployment topology: replication, Sentinel, Cluster tutorial/spec, atomic slot migration, forkless operations; Security: ACL, TLS; platform: ARM, RDMA); 5 Performance & Troubleshooting (memory optimization, hot key tracking, latency monitoring, benchmark, profiling, debugging, latency diagnosis, mass insertion); 6 Low-level internals (protocol, key specs, command tips/arguments); alphabetical topic index (Bitfields, Bitmaps, Bloom filters, ...).
- Changes by major (blog posts): 9.0 (https://valkey.io/blog/introducing-valkey-9/): atomic slot migration (whole-slot via AOF format, replaces key-by-key MIGRATE), hash field expiration (HEXPIRE/HGETEX/HSETEX/HTTL...), numbered databases in cluster mode (breaks from Redis), reply copy avoidance for large objects. 9.1 (https://valkey.io/blog/valkey-9-1-delivers-improvements-in-security-performance-and-more/): per-database ACL (db=0,1), Lua scripting moved into a module (can be disabled), TLS cert expiry in INFO + auto reload, main/IO thread usage metrics, `log-format json`, up to 44% less per-key memory for strings (https://valkey.io/blog/9.1-memory-efficiency/). 9.2 (https://valkey.io/blog/valkey-9.2-release/): forkless RDB snapshots/full sync (opt-in), repl-compression and rdbcompression lz4/zstd, B+ tree sorted sets (36-43% less per-member overhead), listpack for small hashes with field expiration, ACL roles, new Path Hash data type, conditional commands.
- Redis divergence: Valkey 7.2.4 forked Redis OSS 7.2.4; compatible with Redis OSS <=7.2; "Redis CE 7.4 and later produce data files not compatible with Valkey" (RDB); RESP2/3 supported, INFO reports redis_version:7.2.4 for compatibility (+ valkey_version/server_name), Lua `server` namespace added, modules via RedisModule_ or ValkeyModule_ API https://valkey.io/topics/migration/ . Valkey Bundle = container with Valkey JSON, Bloom, Search, LDAP modules https://valkey.io/topics/valkey-bundle/ (docker valkey/valkey-bundle). Official client: valkey-glide 2.7.0 (2026-12-15 PyPI; 2026-12-18 GitHub release) .
- Certification for Valkey: none found on valkey.io (topics index and blog index scanned; /topics/valkey-certification/ and /faq/ return 404); WebSearch for Valkey credentials from Linux Foundation/Percona/AWS returned nothing. Treat as "none found".
- Valkey certification: none found (see Section M).

## N. REDIS (for Valkey-vs-Redis comparison) (CONFIRMED)

- Redis latest release 8.12.2 (2026-12-08), security-urgency release (Lua debugger/ACL/Sentinel config-injection/Vector Sets fixes) https://api.github.com/repos/redis/redis/releases/latest
- Licence: Redis 8.0+ tri-licensed RSALv2 / SSPLv1 / AGPLv3 (contributor's choice); Redis OSS 7.2 and earlier remain BSD-3 https://raw.githubusercontent.com/redis/redis/unstable/LICENSE.txt . Valkey = BSD-3-Clause.
- Redis certification: old "Redis Certified Developer" retired; blog banner (updated 2026-12-02): "Redis Developer Certification has been taken down temporarily with plans to be relaunched in 2026" https://redis.io/blog/redis-developer-certification-is-here.md . Redis certificates page https://redis.io/certificates/ and https://redis.io/university/certification/ are JS-rendered, not read (Unconfirmed: any new exam code/format/price; WebSearch snippet says associate-level cert delivered via Kryterion with 2-year validity, per https://redis.io/legal/redis-certification-program-terms-and-conditions/ , not independently verified).

## O. OPTIONAL: MySQL and Cassandra (short)

### MySQL

- LTS tracks: 8.4 LTS latest 8.4.13.1 (2026-11-24; 8.4.13 2026-10-20) https://dev.mysql.com/doc/relnotes/mysql/8.4/en/ ; 9.7 is an LTS series (docs: "8.4.x LTS to 9.7.x LTS"; first LTS release treated as both LTS and Innovation), 9.7.0 released 2026-04-21, latest 9.7.4.1 (2026-11-24; 4-part versioning introduced at 9.7.4) https://dev.mysql.com/doc/relnotes/mysql/9.7/en/ , https://dev.mysql.com/doc/refman/9.7/en/mysql-releases.html ; 8.0 latest 8.0.46 (2026-04-21) https://dev.mysql.com/doc/relnotes/mysql/8.0/en/ (8.0 EOL date: Unconfirmed; Oracle Lifetime Support PDF not read). Support: LTS = 5 years premier + 3 years extended per Oracle Lifetime Support Policy; Innovation supported until next Innovation release (same mysql-releases page).
- Docker official `mysql` (digests compared): `lts` = 9.7.4.1 = 9.7 = 9.7.4 (digest 099b0e1f..); `8.4` = 8.4.13.1 = 8.4.13 (5f687940..); `latest` = `innovation` = 26.10.0.1 (digest 5e60d95b..). MySQL moved to calendar-style versions for Innovation: release notes list 26.10.0.1 (2026-11-24), 26.10.0 (2026-10-20), 26.7.1, 26.7.0 (2026-07-28), and 27.1.0 Early Access (2026-12-11) https://dev.mysql.com/doc/relnotes/mysql/26.10/en/ , https://hub.docker.com/v2/repositories/library/mysql/tags?ordering=last_updated . => `latest` is NOT the LTS; pin 9.7.4 / 8.4.13 explicitly. (Earlier line saying latest=9.7.4.1 was wrong.)
- Docs TOC 9.7 Reference Manual (https://dev.mysql.com/doc/refman/9.7/en/): General Information; Installing; Upgrading; Downgrading; Tutorial; Programs; Server Administration; Security; Backup and Recovery; Optimization; Language Structure; Character Sets/Collations; Data Types; Functions and Operators; SQL Statements; Data Dictionary; InnoDB; Alternative Storage Engines; Replication; Group Replication; MySQL Shell; Document Store; InnoDB Cluster; InnoDB ReplicaSet; NDB Cluster; Partitioning; Stored Objects; INFORMATION_SCHEMA; Performance Schema; sys Schema; Connectors and APIs; Enterprise Edition; Workbench; Telemetry; FAQ; Errors; Indexes; Glossary.
- Certification: Oracle University catalog lists "MySQL 8.0 Database Administrator | 1Z0-908" (OCP); WebSearch found no official 8.4/9.x DBA exam; other MySQL exam codes (e.g. 1Z0-918 InnoDB Cluster; MySQL Implementation OCA) only from third-party/blog hits. Format numbers (85 q / 140 min) are third-party: Unconfirmed. Official URL to verify: https://oracle.com/a/ocom/docs/ou-certification-catalog.pdf (Not read directly; surfaced by WebSearch only). Status: exam targets 8.0 (Inference: older than 8.4/9.7 => "Exam delta" callout needed).

### Cassandra

- Apache Cassandra 5.0.9 = "Latest GA", released 2026-08-07, maintained until 8.0 release; 4.1.12 previous stable (until 7.0); 4.0.21 older stable (until 6.0); docs list 6.0-alpha2 and 7.0 trees https://cassandra.apache.org/_/download.html . Docker `cassandra:latest` digest 2ab045ea78b1 == 5.0.9 == 5 == 5.0 (checked); `6.0`/`6.0-alpha2` share a different digest (02fd84bc7005) https://hub.docker.com/v2/repositories/library/cassandra/tags?ordering=last_updated . CORRECTS earlier guess.
- Docs TOC (https://cassandra.apache.org/doc/latest/ left nav): Getting Started (Quickstart, SAI Quickstart, Vector Search Quickstart, Installing, Configuring, Inserting and querying, Client drivers, Production recommendations), then Cassandra sections (further nav not extracted: Unconfirmed list).
- Certification: DataStax certifications page still lists Apache Cassandra Developer Associate, Administrator Associate, K8ssandra Associate https://datastax.com/dev/certifications (WebSearch snippet; page JS/not read); exam format/price/version only from third-party sites (conflicting) => Unconfirmed. Vendor is DataStax, not the ASF.
- Cassandra 5.0 docs top-level (https://cassandra.apache.org/doc/latest/): Getting Started; What's new; Architecture (Overview, Dynamo, Storage Engine, Guarantees, Improved Internode Messaging/Streaming); Data Modeling (conceptual, RDBMS design, queries, logical, physical, evaluating, schema, tools); CQL (definitions, data types, DDL, DML, Dynamic Data Masking, operators, indexing: SAI, 2i, SASI; materialized views; functions; JSON; security; triggers; appendices; Changes); Vector Search (overview, concepts, data modeling, quickstart); further sections (operating, tools, managing) not extracted.

## P. Tiered storage (partial)

- Kafka 4.4 docs page lists limitations incl. "No support for compacted topics"; topic-level disable via remote.log.copy.disable / remote.log.delete.on.disable (KRaft only); 4.3.2 fixed two data-loss bugs in tiered-storage size retention and time-index truncation (KAFKA-20732, KAFKA-20979) https://kafka.apache.org/44/operations/tiered-storage/ , https://kafka.apache.org/community/downloads/ . GA version: Unconfirmed (kafka.apache.org/39 documentation fetched, no GA statement extracted).

## Q. CONSOLIDATED UNCONFIRMED (sources tried)

- Passing scores / question counts: CCDAK, CCAAK, CCAC (guide PDFs + course pages silent); MongoDB exams' passing score and domain weights (study guides need sign-in; WebSearch third-party only).
- MongoDB 9.0.10 Docker image availability; 8.3 lifecycle row.
- Redis new certification exam code/format/price (redis.io JS pages not rendered); Valkey certification: none found.
- NestJS formal support/EOL windows; SWC + emitDecoratorMetadata on TS7 official statement; nest-cli#3820 merge status after 2026-12-23.
- aiokafka KIP-848/KIP-932 support; per-version librdkafka bundled in confluent-kafka-python / kafka-javascript.
- MySQL 8.0 EOL date and MySQL 8.4/9.7 certification exam; DataStax Cassandra exam details; Cassandra docs remaining TOC.
- Kafka tiered storage GA version.

## R. ADDITIONS AFTER REVIEW (all CONFIRMED unless labelled)

### R1. Licences and alternatives (item 8)

- MongoDB server: Server Side Public License v1 (SSPL), "VERSION 1, OCTOBER 16, 2018" in LICENSE-Community.txt https://raw.githubusercontent.com/mongodb/mongo/master/LICENSE-Community.txt (GitHub API reports NOASSERTION for the repo licence). SSPL is not OSI-approved (Inference, general knowledge; verify before stating in module).
- FerretDB latest release v2.7.0 (2025-11-10), Apache-2.0, "A truly Open Source MongoDB alternative" https://github.com/FerretDB/FerretDB (via api.github.com/repos/FerretDB/FerretDB) ; DocumentDB (Linux Foundation project repo documentdb/documentdb) latest v1.3-0 (2026-12-21), MIT, "MongoDB-compatible database engine" https://github.com/documentdb/documentdb . Use only for a one-line note; the track should teach real mongod 9.0.
- Redis 8+ is RSALv2/SSPLv1/AGPLv3 tri-licensed; Valkey BSD-3-Clause (Sections M, N). Apache Kafka, Cassandra: Apache-2.0 (Kafka site footer: Apache License v2 https://kafka.apache.org/community/downloads/).

### R2. NestJS 10 -> 11 -> 12 (version page + release notes)

- Compatibility table https://docs.nestjs.com/faq/versions : Nest 12.x Node >=20.19 (or >=22.12 on 22.x), RxJS 7.1+, released August 2026; 11.x Node >=20, January 2025; 10.x Node >=16, June 2023; 9.x July 2022; 8.x July 2021. Page lists no EOL dates (support windows Unconfirmed). Docs for older majors back to v4 stay under /v11, /v10 paths; `nest upgrade` only works from v11 -> v12.
- v11.0.0 release notes https://api.github.com/repos/nestjs/nest/releases/tags/v11.0.0 : Node 16/18 dropped (>=20); Express v5 and Fastify v5 (legacy route path converter added to minimise breaking changes); JSON logger and logger improvements; module opaque key factories (bootstrap perf); microservices transporter `status/unwrap/on` methods; ParseDatePipe; plainToClass deprecated -> plainToInstance; type-narrowed @Inject tokens; NATS queue per handler. (Full v11 migration guide page not retrievable: docs.nestjs.com/v11/migration-guide is SPA; Unconfirmed detail beyond release notes.)
- v12 (2026-08-27): see Section K.

### R3. Python stack behaviour changes

- Pydantic 2.14.0 (2026-10-08): drops Python 3.9, adds Python 3.15; new ordered-dict/counter core schemas; does not mutate model_config; rejects newlines in NameEmail https://raw.githubusercontent.com/pydantic/pydantic/main/HISTORY.md . pydantic-core 2.50.5 ships cp315 wheels (Section A).
- Starlette 1.0.0 released 2026-03-22 (first stable after ~8 years of 0.x); 1.0.0rc1 "removes all deprecated features marked for 1.0.0" https://api.github.com/repos/Kludex/starlette/releases/tags/1.0.0 . Detailed removed-feature list (starlette.io release notes) not fetchable from sandbox: Unconfirmed. FastAPI re-implemented `on_event` for Starlette compatibility (FastAPI release notes) .
- Motor deprecated 2026-05-14, critical fixes to 2027-05-14; use PyMongo Async (Section F/L).

### R4. Valkey 8.x vs Redis 8.x (feature divergence)

- Valkey 8.0 released 2024-09-15, 8.1 2025-03-31 (support table, https://valkey.io/topics/releases/); 8.1.13 (2026-12-09) notes mention dual-channel replication, I/O threads, RDMA https://raw.githubusercontent.com/valkey-io/valkey/8.1/00-RELEASENOTES ; Valkey 8.1 sorted-set/hash-table perf blog https://valkey.io/blog/50-million-zsets/ (title only read). Detailed 8.0/8.1 feature lists: Unconfirmed (GitHub releases API rate-limited).
- Redis Open Source 8.0+ ships core plus bundled Query Engine (RediSearch), JSON, Probabilistic (Bloom etc.), TimeSeries and Vector Sets; 8.0.x -> 8.2.x notes reference all of them https://raw.githubusercontent.com/redis/redis/8.0/00-RELEASENOTES , https://raw.githubusercontent.com/redis/redis/8.2/00-RELEASENOTES (8.2.13 released 2026-12-08). Valkey bundle equivalents: JSON, Bloom, Search, LDAP modules in valkey/valkey-bundle https://valkey.io/topics/valkey-bundle/ .
- Net divergence (Confirmed pieces): data files from Redis CE 7.4+ not loadable by Valkey; Valkey-only: atomic slot migration (9.0), numbered DBs in cluster mode (9.0), per-DB ACL (9.1), forkless snapshots, replication compression, ACL roles, Path Hash (9.2); Redis-only: Vector Sets, Redis Query Engine modules; licences differ.

### R5. Digest checks (Docker Hub API, 2026-12-23)

- apache/kafka `latest` digest ccd1314e47ec == `4.3.1` (not 4.4.0; 4.4.0 = 76af3d0116ab) https://hub.docker.com/v2/repositories/apache/kafka/tags?ordering=last_updated => CONFIRMED pin explicit tag.
- Update to Section Q: items now resolved: tiered storage GA (3.9), MongoDB 8.3 lifecycle, Nest 10->11 (release notes only), Starlette 1.0 (partial), aiokafka KIP-848/932 (no evidence). Still Unconfirmed: exam passing scores/question counts (Confluent), MongoDB exam domains and weights, Redis new exam details, Nest EOL windows, SWC+emitDecoratorMetadata on TS 7, nest-cli#3820 merge, Starlette 1.0 removal list, Valkey 8.0/8.1 and Redis 8.0 feature lists in detail, MySQL 8.0 EOL / 9.7 exam, DataStax exam details.

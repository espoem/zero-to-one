# Program Brief: Standalone Technology Tracks

Status: approved by the operator on 2026-12-23. The contract changes in section 1 are applied; the Kafka pilot is being authored. Evidence for every version and exam fact is in [the research dossier](../research/standalone-tracks-2026-12.md).

## 1. Goal and isolation rule

Each technology gets its own track that a learner can finish without opening another track. Combined systems live in one separate integration project, and no track depends on it.

Proposed wording for AGENTS.md § Knowledge Ownership and Deduplication (applied on 2026-12-23):

> Technology tracks are self-contained. A track explains every concept its reader needs, in the terms of that technology, even when a foundation track owns the general theory. Links to other tracks are optional further reading, never a prerequisite. The owner still holds the general proof; the technology track holds the working explanation, the limits, the runnable example and the glossary terms its reader needs.

Four other places in the contract change with it:

- **Continuity (Topic Depth rule 8).** Owning-module links stay, marked as optional reading.
- **Terminology (scope rule).** A track glossary may repeat a general term its reader needs, with the same definition and translation as the root glossary.
- **Multi-Agent Workflow.** Standard-tier models may draft module prose and demo code for Opus to review. The final gate for these tracks is shared by Opus and a second gate, Antigravity Neon or the Ember council (§ 6); the operator decides if they disagree.
- **OWNERSHIP.md.** Kafka operations move from `architecture/data-systems` to `technologies/kafka`. FastAPI patterns move from `languages/python` to `technologies/fastapi`. Valkey behaviour moves from `technologies/redis` to `technologies/valkey`, with the compatibility matrix kept in both. MongoDB and NestJS are registered. The ORM exclusion stays for `architecture/data-systems` only, because the FastAPI and NestJS tracks teach persistence libraries.

## 2. Tracks

| Track                   | Kind    |     Modules | Certification                                 |
| ----------------------- | ------- | ----------: | --------------------------------------------- |
| `technologies/kafka`    | New     |          14 | Confluent CCDAK and CCAAK                     |
| `technologies/valkey`   | New     |          12 | None found; interview format                  |
| `technologies/mongodb`  | New     |          13 | MongoDB Associate Developer and Associate DBA |
| `technologies/nestjs`   | New     |          13 | None exam-based; interview format             |
| `technologies/fastapi`  | New     |          13 | None found; interview format                  |
| `technologies/redis`    | Refresh | 12 existing | Existing bank; re-check exam status           |
| `technologies/postgres` | Refresh | 13 existing | Existing bank                                 |
| `technologies/sqlite`   | Refresh | 12 existing | Existing bank                                 |

A refresh means a version check, a standalone-reading pass and one demo project. Existing modules are not rewritten. `languages/python` M15 and `architecture/data-systems` M11 stay in place as introductions; ownership of the FastAPI and Kafka mechanics moves to the new tracks.

MySQL and Cassandra are not included. The research covers their versions and documentation, so either can be added as a later track.

## 3. Module plans

The lists give module titles. The coverage table after them assigns the remaining documentation topics.

### Kafka 4.4

1. Event log model, first cluster and command-line tools
2. Storage: segments, indexes, retention and compaction
3. Producers: partitioning, batching, acknowledgements and idempotence
4. Consumers: groups, offsets, the classic protocol and KIP-848
5. Replication: in-sync replicas, Eligible Leader Replicas and KRaft
6. Transactions and exactly-once processing after KIP-890
7. Share groups: queues, acknowledgement and dead-letter topics
8. Schemas: Avro, Protobuf, JSON Schema and compatibility
9. Kafka Connect and change data capture
10. Kafka Streams: state, windows, joins and the Streams rebalance protocol
11. Security: listeners, TLS, SASL and access control
12. Operations: configuration, quotas, monitoring, lag and upgrades
13. Tiered storage, multi-datacentre replication and capacity
14. Testing, event-driven patterns and version history

### Valkey 9.2

1. Architecture, protocol, licence and the fork from Redis 7.2
2. Data types and encodings, including B+ tree sorted sets
3. Expiry, hash-field expiry, eviction and memory
4. Caching patterns and client-side caching
5. Transactions, Lua and Functions
6. Pub/Sub, Streams and queues
7. Locks, rate limits, idempotency and `DELIFEQ`
8. Bundle modules: JSON, Bloom, Search and LDAP
9. Persistence, including forkless snapshots
10. Replication and Sentinel
11. Cluster: atomic slot migration and numbered databases
12. Operations, security, migration from Redis and version history

### MongoDB 9.0

1. Document model, BSON and the server architecture
2. CRUD, bulk writes and cursors
3. Data modeling: embedding, references and schema patterns
4. Indexes and multikey behaviour
5. Query planning and performance
6. Aggregation pipeline
7. Transactions, read concern and write concern
8. Replication and elections
9. Sharding and resharding
10. Change streams and time series
11. Search and vector search
12. Security and Queryable Encryption
13. Operations, backup, testing and version history

### NestJS 12

1. Application model, ESM packages and the TypeScript 7.1 build
2. Controllers, routing and the request lifecycle
3. Providers, dependency injection and scopes
4. Modules, dynamic modules and circular dependencies
5. Pipes, validation and Standard Schema
6. Guards, interceptors, filters and middleware
7. Configuration, logging and lifecycle events
8. Persistence, transactions and the outbox pattern
9. Authentication and authorization
10. Queues, scheduling and caching
11. Microservices: built-in transports and custom transports
12. OpenAPI, WebSockets and GraphQL
13. Testing, observability, deployment and version history

### FastAPI 0.168

1. ASGI, Starlette and the request path
2. Path operations, parameters and routing trees
3. Pydantic models, validation and serialization
4. Dependencies and resource lifetime
5. Async and sync execution boundaries
6. SQLAlchemy sessions, transactions and Alembic
7. Authentication, OAuth2 scopes and JWT
8. Errors, middleware, CORS and request limits
9. Streaming, server-sent events and WebSockets
10. Background tasks, lifespan workers and the limits of in-process work
11. Project structure, settings and OpenAPI clients
12. Testing and observability
13. Deployment, workers, performance and version history

### Topics folded into modules

| Track | Topics and module |
| --- | --- |
| Kafka | Admin API and configuration providers (12); wire protocol and record batches (2); hardware, rack awareness and disk layout (13); troubleshooting (12); Connect administration and transforms (9); Processor API, interactive queries, `TopologyTestDriver` and reset tool (10) |
| Valkey | Pipelining and clients including GLIDE (1); Path Hash (2); secondary indexes (4); keyspace notifications (6); compression (9, 10); per-database access control and roles (12); hot keys, latency diagnosis, benchmarking, profiling and mass insertion (12) |
| MongoDB | Client libraries, connections and PyMongo Async (2); schema validation, views and capped collections (3); `mongosh`, `mongodump` and server tools (13) |
| NestJS | Express and Fastify adapters, versioning, cookies, sessions, uploads, compression, streaming and webhooks (2); serialization (5); events (7); hashing, headers, CORS, CSRF and rate limiting (9); resilience, idempotency, locks and durable workflows (10); Redis, NATS, RabbitMQ, MQTT, gRPC and Kafka transports (11); health checks (13); CLI and builders (1) |
| FastAPI | FastAPI CLI (1); forms and uploads (2); custom responses (3); lifespan (4); strict content type (8); sub-applications, callbacks, webhooks and WSGI (11); proxies and root path (13) |

### Out of scope

| Track | Excluded | Reason |
| --- | --- | --- |
| Kafka | Confluent-only features and the Confluent Cloud Operator exam | Commercial product, not Apache Kafka |
| Valkey | Modules C API, RDMA and ARM tuning | C development and specialised hardware |
| MongoDB | Data Federation, Charts, Stream Processing, Triggers, and the Atlas Administrator and Data Modeler exams | Atlas-only service, or modelling already covered by the two chosen exams |
| NestJS | MCP, AI, mail, internationalisation, server-side views and framework-specific recipes | Integrations outside the framework core |
| FastAPI | FastAPI Cloud, GraphQL and editor support | Hosted service or third-party layer |

## 4. Demo projects

Every track ships one application under `examples/demo/` with a Compose file, seed data, an end-to-end test and an architecture diagram. The demo uses only what that track teaches. A supporting service is started by the same Compose file and explained in the demo's own README. `npm run demo:e2e` starts it, runs the end-to-end test and removes its containers.

| Track | Demo |
| --- | --- |
| Kafka | Order events with a transactional outbox, a payment consumer, a dead-letter topic and replay |
| Valkey | Flash-sale inventory with rate limits, reservations and cache stampede protection |
| MongoDB | Product catalogue with variants, faceted search and change-stream projections |
| NestJS | Booking API with authorization, an outbox and a background worker |
| FastAPI | Document-processing API with uploads, progress streaming and async persistence in PostgreSQL |
| Redis | Leaderboard and session service using the Redis-only query and vector features |
| PostgreSQL | Multi-tenant ledger with row-level security and safe migrations |
| SQLite | Offline-first notes application with a sync log |

The integration project combines NestJS, FastAPI, Kafka, Valkey, PostgreSQL and MongoDB in an order platform. It lives in its own directory, `architecture/order-platform`, with its own dependencies, so no existing track contains it.

It is a project and not a learning track, so the topic module standard does not apply: it has no modules, glossary, exams, cheatsheet or study path, and no Scala version. The rules for formatting, tests, model checking, version pins and links apply in full. It is not in the list of `standalone-check`, because it links to the tracks that teach its patterns.

## 5. Constraints found by experiment

- **NestJS build.** NestJS 12.7.6 compiles with TypeScript 7.1.2 through `tsc`, and dependency injection, HTTP and OpenAPI generation pass. `nest build` fails because `@nestjs/cli` 12.1.0 needs the TypeScript 6 compiler API. The upstream fix, nest-cli PR 3820, was still open on 2026-12-23. The track builds with `tsc`, and the authors check that PR again before the final gate.
- **NestJS and Kafka.** The official transport depends on `kafkajs`, last published in February 2023. Module 11 names this limit and explains the custom transport interface without requiring Kafka knowledge. The integration project uses a custom transport on `@platformatic/kafka`, which supports KIP-848 and share groups.
- **Python 3.15.3.** FastAPI, SQLAlchemy, Alembic, asyncpg, psycopg, confluent-kafka, aiokafka, PyMongo, redis-py and valkey-glide install from wheels and import.
- **Containers.** No container engine was running on 2026-12-23, and the existing Podman machine has 2 GiB of memory. Live integration tests need a running engine. Use 4 GiB and run one track's services at a time, with explicit memory limits and a 512 MiB Kafka heap. Raise it to 6 GiB only if the integration project measurably needs it. PostgreSQL tests can run against a native PostgreSQL 18.6 without the VM.
- **Version drift.** The Redis, Valkey and PostgreSQL pins are behind the current releases (8.12.2, 9.2.2, and 18.7 or 19.0). PostgreSQL moves to 19.0, as the version rule requires, with 18 covered in "Then vs now". The SQLite version was not checked in this pass.
- **Image tags.** `apache/kafka:latest` still points at 4.3.1, and the release notes listed MongoDB 9.0.10 as upcoming on 2026-12-24. Compose files pin exact tags: Kafka 4.4.0 and MongoDB 9.0.9 until a newer image exists.
- **MongoDB features.** Proved on 2026-12-24 with `mongo:9.0.9` (Community) and `mongodb/mongodb-community-search:1.80.0`: transactions, change streams, `$search`, `$vectorSearch`, `$rankFusion`, a sharded cluster with a config shard, and Queryable Encryption with explicit encryption and automatic decryption. Automatic encryption needs Enterprise or Atlas, so Module 12 only describes it. All containers together use about 1.1 GB. A search index needs about 30 s after the start of the search process.
- **Exam facts.** Confluent publishes domain weights but no question count or passing score. MongoDB keeps its domain weights behind a sign-in, so its coverage matrix needs the operator to open the study guides. The Redis exam status is contradictory and must be checked again.
- **Known defect.** `technologies/redis` Module 07 line 258 says `DELIFEQ` arrived in Valkey 8.0. The Valkey command definition says 9.0.0.

## 6. Coordination

| Work | Who |
| --- | --- |
| Syllabus, architecture, contracts, integration, commits | Opus, in this session |
| Inventories, glossary candidates, cheatsheet tables, question drafts, test scaffolding, version tables | Cheap tier through `opencode-go` |
| Module prose and demo code | Standard tier, one track per worktree, reviewed line by line by Opus |
| Adversarial review of claims and tests | A different model family from the author |
| Final gate | Opus and the second gate (Antigravity Neon or the Ember council) independently, then a joint resolution of differences |

- At most three writers run at once, each in its own Git worktree with disjoint paths. Shared files (`OWNERSHIP.md`, `STATUS.md`, root `README.md`, root `GLOSSARY.md`) are edited only by Opus.
- Hub isolation is not used until its sandbox shim works; worktrees are created directly.
- Neon needs several minutes per review, so its reviews run in the background, one module group at a time.
- If the Neon quota is out, the Ember council gives the second verdict (operator decision, 2026-12-24). No other model replaces Neon, and the review file names the gate that gave the verdict. For Git, Ansible, Jenkins and Backstage, Sonnet read first, while no quota was left (operator decision, 2026-12-25). Neon has quota again since the same day and gives the second verdict, at medium effort at most.
- **Ember council:** three isolated runs of `opencode-go/muse-ember-1.1` read each part without tools. One looks at facts, one at code, one at answers and advice. Each run lists the 4 to 10 statements that are most likely wrong, with a confidence. A fourth run sorts the united findings into real, unsure, trivial and wrong.
  - Do not ask the council to report only what it is sure about. With that prompt it passed every known error that was tried on 2026-12-24. With the ranked list it found all eight, three of them seeded.
  - Opus confirms or rejects each real or unsure finding with a source or a live run. Many are false.
  - A part passes when all four runs are complete and no confirmed finding is open. Record the verdict as `Ember 1.1 council (single model family)`.

## 7. Order of work

1. Approve the isolation rule, then generate one brief per track from this file and the dossier.
2. Clear the blockers: a container engine with enough memory, the signed-in MongoDB study guides, and the live Redis exam page.
3. Pilot: Kafka Modules 01–03 with tests, questions and a reviewed gate. Fix the process before scaling.
4. Finish Kafka, then run Valkey, MongoDB, NestJS and FastAPI with at most three writers.
5. Refresh Redis, PostgreSQL and SQLite and add their demos.
6. Build the integration project.
7. Run the joint final gate and report open findings.

Queued after this program: [`instagram-corpus-queue.md`](instagram-corpus-queue.md).

## 8. Definition of done

- `npm run check` exits 0 at the root, and each track's `test` and `typecheck` exit 0.
- Every stateful TypeScript implementation has a bounded model check with a seeded-bug counterpart, or a one-line triage entry. Every algorithm has pseudocode and property tests. Languages follow AGENTS.md § Code Example Languages.
- `test:integration` runs against the pinned images, and its reporter output is parsed so that any skipped test fails the gate.
- `npm run demo:e2e` exits 0 from a clean checkout for every demo.
- Isolation audit: every Interview Drill answer cites a section inside its own track, and every link that leaves the track carries the text "optional reading". A small checker enforces both.
- Mock exams state which figures the vendor does not publish and use a labelled study convention in their place.
- Opus and the second gate (§ 6) each record `verdict: pass` or `verdict: fail` with findings in `.agents/reviews/<track>.md`. A track is done when both say pass. If they disagree, the operator decides.

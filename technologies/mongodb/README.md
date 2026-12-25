# MongoDB 9.0

Learn MongoDB from the first document to operating a sharded cluster. The track stands on its own: it explains every idea it uses, and links to other tracks are optional reading.

Verified against MongoDB Community 9.0.9, MongoDB Community Search 1.80.0, Node.js driver 8.0.0, PyMongo 4.20.3, Node.js 26.15.1, TypeScript 7.1.2, Python 3.15.3 and Scala 3.10.1 on 2026-12-24.

## Prerequisites

- You can read TypeScript or Python and use a terminal.
- For the live examples: Docker or Podman with about 4 GiB of free memory.

You do not need to know another database. Everything runs on the free Community edition. Where a feature needs Enterprise or Atlas, the text says so.

## Syllabus

| # | Module | What you learn |
| --: | --- | --- |
| 01 | [Document Model, BSON and First Server](modules/01-document-model-bson-and-first-server.md) | Documents, BSON types, a running replica set, the storage engine |
| 02 | [Reading and Writing](modules/02-reading-and-writing.md) | Filters, update operators, bulk writes, cursors, repeated writes |
| 03 | [Data Modeling](modules/03-data-modeling.md) | Embedding, references, copies, buckets, validators, changes of structure |
| 04 | [Indexes](modules/04-indexes.md) | Compound indexes, ESR, covered queries, arrays, unique, partial, hidden indexes |
| 05 | [Query Plans and Performance](modules/05-query-plans-and-performance.md) | explain, plan cache, query settings, profiler, cache memory, connections |
| 06 | [Aggregation](modules/06-aggregation.md) | Stages, order, groups, $lookup, windows, $facet, stored reports, limits |
| 07 | [Transactions and Guarantees](modules/07-transactions-and-guarantees.md) | Transactions, conflicts, write skew, write concern, read concern, sessions |
| 08 | [Replication](modules/08-replication.md) | Members, oplog, elections, rollback, read preference, delays, maintenance |
| 09 | [Sharding](modules/09-sharding.md) | Shard key, chunks, router, balancer, moves, resharding, zones |
| 10 | [Change Streams and Time Series](modules/10-change-streams-and-time-series.md) | Change streams, resume tokens, projections, time series, buckets |
| 11 | [Search and Vector Search](modules/11-search-and-vector-search.md) | Full-text search, analyzers, facets, vectors, recall, hybrid search |
| 12 | [Security and Encryption](modules/12-security-and-encryption.md) | Network, login, roles, injection, TLS, encryption of files and fields |
| 13 | [Operations, Backup and Versions](modules/13-operations-backup-and-versions.md) | Backup, point in time, monitoring, new versions, version history |

The order, checkpoints and shorter routes are in [STUDY-PATH.md](STUDY-PATH.md). Terms are in [GLOSSARY.md](GLOSSARY.md) and commands in [CHEATSHEET.md](CHEATSHEET.md).

## Certifications & Exams

MongoDB offers four exams. This track prepares for two of them: Associate Developer (53 questions, 75 minutes) and Associate Database Administrator (66 questions, 90 minutes). MongoDB publishes neither the weights of the topics nor the passing score without a sign-in. [exams/README.md](exams/README.md) maps the topics to the modules. The banks are [Associate Developer](exams/associate-developer.md) and [Associate Database Administrator](exams/associate-dba.md).

## Demo project

[A product catalogue](examples/demo/README.md) puts the parts together: products with variants, a search page with counts, orders in transactions, and a projector that keeps the search data current. One command starts it, kills the projector and then the primary, checks that no piece is lost or sold twice, and removes everything:

```bash
mise exec -- npm run demo:e2e
```

## Running the examples

```bash
mise install
mise exec -- npm ci
(cd examples/python && mise exec -- uv sync)
mise exec -- npm test             # no server needed
mise exec -- npm run typecheck
```

The live tests need a server. They skip with a message if none is running, and they delete the databases that they use:

```bash
docker compose --profile sharding --profile search --profile security up -d --wait
mise exec -- npm run test:integration
docker compose --profile sharding --profile search --profile security down -v
```

Most modules need only `docker compose up -d --wait`. The profile `sharding` is for module 09, `search` for module 11 and `security` for module 12. With Podman, use `podman compose` and set `CONTAINER_CLI=podman`.

| Path                                  | Content                                      |
| ------------------------------------- | -------------------------------------------- |
| `examples/lib/`                       | Data structures and algorithms in TypeScript |
| `examples/*.test.ts`                  | Tests without a server                       |
| `examples/integration/`               | Tests against a real server                  |
| `examples/python/`, `examples/scala/` | The same algorithms in Python and Scala      |
| `examples/tla/`                       | Bounded model checks                         |

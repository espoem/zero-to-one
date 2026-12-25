# Valkey 9.2

Learn Valkey from the first key to operating a cluster. The track stands on its own: it explains every idea it uses, and links to other tracks are optional reading.

Verified against Valkey 9.2.2, Valkey GLIDE 2.7.0, Node.js 26.15.1, TypeScript 7.1.2, Python 3.15.3 and Scala 3.10.1 on 2026-12-24.

## Prerequisites

- You can read TypeScript or Python and use a terminal.
- For the live examples: Docker or Podman with about 1 GiB of free memory.

You do not need to know Redis. If you do, start with [Module 01, § 8](modules/01-model-protocol-and-first-server.md#8-then-vs-now).

## Syllabus

| # | Module | What you learn |
| --: | --- | --- |
| 01 | [Model, Protocol and First Server](modules/01-model-protocol-and-first-server.md) | The model, a running server, the protocol, pipelines |
| 02 | [Data Types and Encodings](modules/02-data-types-and-encodings.md) | Which type for which question, how sorted sets and path hashes work inside |
| 03 | [Expiry, Eviction and Memory](modules/03-expiry-eviction-and-memory.md) | Expiry of keys and fields, eviction policies, fragmentation |
| 04 | [Caching](modules/04-caching.md) | Cache patterns, leases against old values and stampedes, client-side caching, hot keys |
| 05 | [Transactions, Scripts and Functions](modules/05-transactions-scripts-and-functions.md) | `EXEC` with and without conditions, scripts, functions, what is missing without a rollback |
| 06 | [Pub/Sub, Streams and Queues](modules/06-pubsub-streams-and-queues.md) | Pub/Sub, lists and streams, a worker that survives crashes, deletion after confirmation |
| 07 | [Locks, Rate Limits and Idempotency](modules/07-locks-rate-limits-and-idempotency.md) | Locks with an owner, fencing tokens, fixed windows and GCRA, idempotency keys |
| 08 | [JSON, Bloom Filters and Search](modules/08-json-bloom-filters-and-search.md) | Documents with paths, Bloom filters, indexes over keys, vector and hybrid search |
| 09 | [Persistence and Snapshots](modules/09-persistence-and-snapshots.md) | Snapshots with and without `fork()`, the append-only file, backup and restore |
| 10 | [Replication and Sentinel](modules/10-replication-and-sentinel.md) | Asynchronous copies, partial and full synchronization, lost writes, automatic failover with Sentinel |
| 11 | [Cluster](modules/11-cluster.md) | Slots, hash tags, `MOVED`, moving slots, failover in a cluster, hot keys |
| 12 | [Operations, Security and Migration](modules/12-operations-security-and-migration.md) | Users and roles, TLS, numbers to watch, finding a cause, updates and migration |

The order, checkpoints and shorter routes are in [STUDY-PATH.md](STUDY-PATH.md). Terms are in [GLOSSARY.md](GLOSSARY.md) and commands in [CHEATSHEET.md](CHEATSHEET.md).

## Certifications & Exams

We found no certification for Valkey: neither the project nor the Linux Foundation lists one (checked on 2026-12-24). The recognised substitute is the technical interview. Each module ends with an interview drill, and [exams/README.md](exams/README.md) maps the interview topics to the modules.

## Demo project

[A flash sale](examples/demo/README.md) puts the parts together: a page that survives an empty cache, reservations that expire, a limit for each customer, and a worker that sends mails. One command starts it, kills the worker and then the server, checks that every piece is in exactly one place, and removes everything:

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

The live tests need a server. They skip with a message if none is running, and **they delete all data of that server**:

```bash
docker compose up -d --wait
mise exec -- npm run test:integration
docker compose down -v
```

With Podman, use `podman compose` and set `CONTAINER_CLI=podman`.

| Path                                  | Content                                      |
| ------------------------------------- | -------------------------------------------- |
| `examples/lib/`                       | Data structures and algorithms in TypeScript |
| `examples/*.test.ts`                  | Tests without a server                       |
| `examples/integration/`               | Tests against a real server                  |
| `examples/python/`, `examples/scala/` | The same algorithms in Python and Scala      |
| `examples/tla/`                       | Bounded model checks                         |

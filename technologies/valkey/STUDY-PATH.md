# Valkey Study Path

Navigation for [the Valkey track](README.md). Read the modules in order the first time. Each module says what you need before it.

## Ordered Route

```mermaid
flowchart TD
    M01["01 Model, Protocol and First Server"] --> M02["02 Data Types and Encodings"]
    M02["02 Data Types and Encodings"] --> M03["03 Expiry, Eviction and Memory"]
    M03["03 Expiry, Eviction and Memory"] --> M04["04 Caching"]
    M04["04 Caching"] --> M05["05 Transactions, Scripts and Functions"]
    M05["05 Transactions, Scripts and Functions"] --> M06["06 Pub/Sub, Streams and Queues"]
    M06["06 Pub/Sub, Streams and Queues"] --> M07["07 Locks, Rate Limits and Idempotency"]
    M07["07 Locks, Rate Limits and Idempotency"] --> M08["08 JSON, Bloom Filters and Search"]
    M08["08 JSON, Bloom Filters and Search"] --> M09["09 Persistence and Snapshots"]
    M09["09 Persistence and Snapshots"] --> M10["10 Replication and Sentinel"]
    M10["10 Replication and Sentinel"] --> M11["11 Cluster"]
    M11["11 Cluster"] --> M12["12 Operations, Security and Migration"]
```

| Stop | Module | You are ready to go on when you can |
| --: | --- | --- |
| 1 | [01 Model, Protocol and First Server](modules/01-model-protocol-and-first-server.md) | say why a timeout does not mean that a write failed, and why `KEYS` stops everybody |
| 2 | [02 Data Types and Encodings](modules/02-data-types-and-encodings.md) | name the type for a ranking, a routing table and a daily visitor count, and what makes a small hash expensive |
| 3 | [03 Expiry, Eviction and Memory](modules/03-expiry-eviction-and-memory.md) | name the writes that remove an expiry time, and choose a policy for a cache and for a server with locks |
| 4 | [04 Caching](modules/04-caching.md) | draw how an old price can get into the cache after its removal, and close the gap with two commands |
| 5 | [05 Transactions, Scripts and Functions](modules/05-transactions-scripts-and-functions.md) | sell the last piece once with each of the three tools, and say what a failed command leaves behind |
| 6 | [06 Pub/Sub, Streams and Queues](modules/06-pubsub-streams-and-queues.md) | kill a worker in the middle of a job and show where the job is, who gets it next and when it is deleted |
| 7 | [07 Locks, Rate Limits and Idempotency](modules/07-locks-rate-limits-and-idempotency.md) | explain which gap a lock leaves open, and close it with a token in the data |
| 8 | [08 JSON, Bloom Filters and Search](modules/08-json-bloom-filters-and-search.md) | measure the recall of your vector index and say what a wrong yes of your filter costs |
| 9 | [09 Persistence and Snapshots](modules/09-persistence-and-snapshots.md) | name for each setting what a killed process and a power failure lose, and restore a backup |
| 10 | [10 Replication and Sentinel](modules/10-replication-and-sentinel.md) | kill a primary, name the new one, and explain which confirmed write is missing and why |
| 11 | [11 Cluster](modules/11-cluster.md) | choose key names for your program, move a slot under load and prove that no write was lost |
| 12 | [12 Operations, Security and Migration](modules/12-operations-security-and-migration.md) | give a program only the rights it needs, find a slow command, and move to a new version with a way back |

After stop 12 run the [demo project](examples/demo/README.md), break one of its rules and see which test fails. Then take the [mock interview](exams/interview.md#mock-interview-45-minutes).

**Practice after each stop.** Run the hermetic tests of the module, change one rule in the library file and see which test fails:

```bash
mise exec -- node --test examples/01-resp.test.ts
mise exec -- node --test examples/02-data-types.test.ts
mise exec -- node --test examples/03-expiry-eviction.test.ts
mise exec -- node --test examples/04-caching.test.ts
mise exec -- node --test examples/05-transactions.test.ts
mise exec -- node --test examples/06-streams.test.ts
mise exec -- node --test examples/07-coordination.test.ts
mise exec -- node --test examples/08-search-structures.test.ts
mise exec -- node --test examples/09-persistence.test.ts
mise exec -- node --test examples/10-replication.test.ts
mise exec -- node --test examples/11-cluster.test.ts
mise exec -- node --test examples/12-access-rules.test.ts
```

## Mastery Ladder

| Module | Fundamental | Advanced | Expert / niche edge | Study case focus |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-model-protocol-and-first-server.md) | Key, value, main thread | RESP, pipelines, client timeouts | [Byte lengths, errors in results, missing or empty](modules/01-model-protocol-and-first-server.md#expert-and-niche-boundary-cases) | [Blocked shop, voucher used twice](modules/01-model-protocol-and-first-server.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-data-types-and-encodings.md) | Strings, hashes, lists, sets, sorted sets | Path hashes, HyperLogLog, bitmaps, encodings | [Order by bytes, prefixes without separators, distant bits](modules/02-data-types-and-encodings.md#expert-and-niche-boundary-cases) | [Doubled memory, unexplained ranking](modules/02-data-types-and-encodings.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-expiry-eviction-and-memory.md) | Expiry time, `maxmemory`, policies | Background cycle, sampled LRU, LFU counter, lazy freeing | [Old scores, switched policies, stopped cycle, replica memory](modules/03-expiry-eviction-and-memory.md#expert-and-niche-boundary-cases) | [Endless sessions, night export, stopped container](modules/03-expiry-eviction-and-memory.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-caching.md) | Cache-aside, hit ratio, removal after a write | Leases, early refresh, client-side caching, hot keys | [Late reader, message before answer, needless refresh](modules/04-caching.md#expert-and-niche-boundary-cases) | [Wrong price, midnight load, one hot key](modules/04-caching.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-transactions-scripts-and-functions.md) | `MULTI`, `EXEC`, scripts | `WATCH`, conditions of `EXEC`, functions with IDs | [Values that return, errors among replies, expired watch](modules/05-transactions-scripts-and-functions.md#expert-and-niche-boundary-cases) | [Half a transaction, shared connection, endless cleanup](modules/05-transactions-scripts-and-functions.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-pubsub-streams-and-queues.md) | Publish, lists, streams | Consumer groups, taking over, dead letters, `XACKDEL` | [Double work, deleted pending entries, forgotten group](modules/06-pubsub-streams-and-queues.md#expert-and-niche-boundary-cases) | [Lost refund, bad message, blind limit](modules/06-pubsub-streams-and-queues.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-locks-rate-limits-and-idempotency.md) | A lock with an end and an owner, a fixed window | Fencing tokens, GCRA, idempotency keys | [Sleeping holder, border of a window, tokens after a failover](modules/07-locks-rate-limits-and-idempotency.md#expert-and-niche-boundary-cases) | [Wrong lock freed, counter without an end, double payment](modules/07-locks-rate-limits-and-idempotency.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-json-bloom-filters-and-search.md) | JSON paths, `BF.ADD`, `FT.SEARCH` | Size of a filter, field types, `HNSW` against `FLAT`, `FT.HYBRID` | [Full filter, order of filtered vector search, window of the fusion](modules/08-json-bloom-filters-and-search.md#expert-and-niche-boundary-cases) | [Index rebuilt in place, filter too small, silent loss of recall](modules/08-json-bloom-filters-and-search.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-persistence-and-snapshots.md) | `save`, `BGSAVE`, `appendonly` | Copy-on-write, forkless snapshots, rewriting the log, `WAITAOF` | [Write during a snapshot, power failure during a rewrite, cancelled save](modules/09-persistence-and-snapshots.md#expert-and-niche-boundary-cases) | [Killed while saving, empty after turning on the log, full disk](modules/09-persistence-and-snapshots.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-replication-and-sentinel.md) | Primary and replica, `READONLY` | Replication ID and backlog, `WAIT`, quorum and majority | [Old primary with more data, frozen replica, second ID](modules/10-replication-and-sentinel.md#expert-and-niche-boundary-cases) | [Endless full copy, two primaries, reading from a late replica](modules/10-replication-and-sentinel.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-cluster.md) | Slots, `MOVED`, cluster client | Hash tags, `CLUSTER MIGRATESLOTS`, failover by vote | [Writes during a move, empty tag, replica without data](modules/11-cluster.md#expert-and-niche-boundary-cases) | [One tag for everything, client without a map, hot key](modules/11-cluster.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-operations-security-and-migration.md) | Network, users, `INFO` | Roles, TLS, `COMMANDLOG`, update over a replica | [Sets that do not add up, order of rules, way back](modules/12-operations-security-and-migration.md#expert-and-niche-boundary-cases) | [Open port, shared password, update in place](modules/12-operations-security-and-migration.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-be-Done Routes

- **I must decide whether to use Valkey.** [Module 01, § 7](modules/01-model-protocol-and-first-server.md#7-when-to-use-valkey).
- **All clients time out at the same moment.** [Module 01, § 6](modules/01-model-protocol-and-first-server.md#6-one-slow-command-stops-everybody).
- **I want to know what my client really sends.** [Module 01, § 4](modules/01-model-protocol-and-first-server.md#4-what-travels-over-the-connection).
- **I must choose a type.** [Module 02, § 1](modules/02-data-types-and-encodings.md#1-choose-by-the-question).
- **I need a ranking.** [Module 02, § 4](modules/02-data-types-and-encodings.md#4-sorted-sets).
- **I must find the nearest rule for a path.** [Module 02, § 5](modules/02-data-types-and-encodings.md#5-path-hashes).
- **My data needs too much memory.** [Module 02, § 7](modules/02-data-types-and-encodings.md#7-how-it-is-stored).
- **My keys never expire.** [Module 03, § 1](modules/03-expiry-eviction-and-memory.md#1-expiry-times).
- **Writes fail with an `OOM` error.** [Module 03, § 3](modules/03-expiry-eviction-and-memory.md#3-when-the-memory-is-full).
- **The process uses much more memory than the data.** [Module 03, § 6](modules/03-expiry-eviction-and-memory.md#6-where-the-memory-goes).
- **My cache shows old data.** [Module 04, § 3](modules/04-caching.md#3-old-values-and-the-lease).
- **The database collapses when a key expires.** [Module 04, § 4](modules/04-caching.md#4-refresh-before-it-expires).
- **One key gets most of the traffic.** [Module 04, § 7](modules/04-caching.md#7-find-the-hot-keys).
- **Two clients must not sell the same piece.** [Module 05, § 2](modules/05-transactions-scripts-and-functions.md#2-read-decide-write).
- **Everybody gets a `BUSY` error.** [Module 05, § 5](modules/05-transactions-scripts-and-functions.md#5-do-not-stop-the-server).
- **I must choose between a transaction and a script.** [Module 05, § 6](modules/05-transactions-scripts-and-functions.md#6-which-one).
- **I must not lose a job.** [Module 06, § 4](modules/06-pubsub-streams-and-queues.md#4-consumer-groups).
- **My stream grows without end.** [Module 06, § 5](modules/06-pubsub-streams-and-queues.md#5-keep-the-stream-short).
- **I want to know if my workers are fast enough.** [Module 06, § 6](modules/06-pubsub-streams-and-queues.md#6-what-to-watch).
- **Only one server may run this job.** [Module 07, § 1](modules/07-locks-rate-limits-and-idempotency.md#1-a-lock).
- **I must limit requests per customer.** [Module 07, § 4](modules/07-locks-rate-limits-and-idempotency.md#4-rate-limits).
- **A repeated request must not pay twice.** [Module 07, § 5](modules/07-locks-rate-limits-and-idempotency.md#5-do-it-once).
- **A set of seen IDs needs too much memory.** [Module 08, § 2](modules/08-json-bloom-filters-and-search.md#2-bloom-filters).
- **Users should search products by words and filters.** [Module 08, § 3](modules/08-json-bloom-filters-and-search.md#3-an-index-over-your-keys).
- **Vector search returns strange results.** [Module 08, § 4](modules/08-json-bloom-filters-and-search.md#4-vectors).
- **I must know what a crash can lose.** [Module 09, § 1](modules/09-persistence-and-snapshots.md#1-what-can-you-lose).
- **I want to turn on the log on a running system.** [Module 09, § 5](modules/09-persistence-and-snapshots.md#5-which-one).
- **The server is killed during a save.** [Module 09, § 3](modules/09-persistence-and-snapshots.md#3-how-a-snapshot-stays-consistent).
- **I must know which writes a failover can lose.** [Module 10, § 3](modules/10-replication-and-sentinel.md#3-which-writes-can-be-lost).
- **The system must go on without a person.** [Module 10, § 4](modules/10-replication-and-sentinel.md#4-sentinel).
- **A replica copies everything again and again.** [Module 10, § 2](modules/10-replication-and-sentinel.md#2-how-a-replica-catches-up).
- **I get `CROSSSLOT` or `MOVED`.** [Module 11, § 2](modules/11-cluster.md#2-keys-that-belong-together).
- **I must add a server to a running cluster.** [Module 11, § 4](modules/11-cluster.md#4-moving-slots).
- **One server of the cluster is overloaded.** [Module 11, § 6](modules/11-cluster.md#6-hot-slots-and-hot-keys).
- **I must limit what a program may do.** [Module 12, § 2](modules/12-operations-security-and-migration.md#2-users-and-roles).
- **Requests are slow, and I do not know why.** [Module 12, § 5](modules/12-operations-security-and-migration.md#5-finding-the-cause).
- **I must update, or move from Redis.** [Module 12, § 6](modules/12-operations-security-and-migration.md#6-a-new-version).

## Ownership Boundaries

This track owns the behaviour of Valkey: its types, memory, scripts, messaging, persistence, replication, cluster and operations. General theory is optional reading: [data-systems](../../architecture/data-systems/README.md) for storage and caching, and [distributed-systems](../../architecture/distributed-systems/README.md) for replication and locks. Redis Open Source has [its own track](../redis/README.md), also optional reading.

## Navigation Hygiene

- Links inside the track use relative paths and section anchors.
- A link that leaves the track is marked as optional reading.
- New modules get a row in the ladder, a stop in the route and links from their neighbours in the same change.

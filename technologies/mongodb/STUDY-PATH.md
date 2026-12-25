# MongoDB Study Path

Navigation for [the MongoDB track](README.md). Read the modules in order the first time. Each module says what you need before it.

## Ordered Route

```mermaid
flowchart TD
    M01["01 Document Model, BSON and First Server"] --> M02["02 Reading and Writing"]
    M02["02 Reading and Writing"] --> M03["03 Data Modeling"]
    M03["03 Data Modeling"] --> M04["04 Indexes"]
    M04["04 Indexes"] --> M05["05 Query Plans and Performance"]
    M05["05 Query Plans and Performance"] --> M06["06 Aggregation"]
    M06["06 Aggregation"] --> M07["07 Transactions and Guarantees"]
    M07["07 Transactions and Guarantees"] --> M08["08 Replication"]
    M08["08 Replication"] --> M09["09 Sharding"]
    M09["09 Sharding"] --> M10["10 Change Streams and Time Series"]
    M10["10 Change Streams and Time Series"] --> M11["11 Search and Vector Search"]
    M11["11 Search and Vector Search"] --> M12["12 Security and Encryption"]
    M12["12 Security and Encryption"] --> M13["13 Operations, Backup and Versions"]
```

| Stop | Module | You are ready to go on when you can |
| --: | --- | --- |
| 1 | [01 Document Model, BSON and First Server](modules/01-document-model-bson-and-first-server.md) | choose a type for money and long IDs, and say why a filter can miss a price that is stored as text |
| 2 | [02 Reading and Writing](modules/02-reading-and-writing.md) | protect the last ticket without a transaction, and say when a repeated write counts twice |
| 3 | [03 Data Modeling](modules/03-data-modeling.md) | design the documents of a small shop and add a rule to a collection with old data |
| 4 | [04 Indexes](modules/04-indexes.md) | design the index for a query with a filter, a sort and a range, and remove an old index safely |
| 5 | [05 Query Plans and Performance](modules/05-query-plans-and-performance.md) | find the most expensive query of a server, read its plan and repair it |
| 6 | [06 Aggregation](modules/06-aggregation.md) | write a report with a join and a running total, and update it each night without errors |
| 7 | [07 Transactions and Guarantees](modules/07-transactions-and-guarantees.md) | write a transfer that survives conflicts, and say which writes can be undone after a failure |
| 8 | [08 Replication](modules/08-replication.md) | explain why a confirmed write survives a failure, and change the primary without errors in the program |
| 9 | [09 Sharding](modules/09-sharding.md) | choose a shard key for a collection, test it, and say which queries ask one shard |
| 10 | [10 Change Streams and Time Series](modules/10-change-streams-and-time-series.md) | keep a copy current through crashes, and choose the source field of a time series |
| 11 | [11 Search and Vector Search](modules/11-search-and-vector-search.md) | build a search with words and meaning, and measure how good it is |
| 12 | [12 Security and Encryption](modules/12-security-and-encryption.md) | give a program only the rights that it needs, and choose the right kind of encryption |
| 13 | [13 Operations, Backup and Versions](modules/13-operations-backup-and-versions.md) | restore to the moment before a mistake, and change the version without a stop |

After stop 13 run the [demo project](examples/demo/README.md), break one of its rules and see which test fails. Then take a mock exam: [Associate Developer](exams/associate-developer.md) or [Associate Database Administrator](exams/associate-dba.md). **Practice after each stop.** Run the tests of the module, change one rule in the library file and see which test fails:

```bash
mise exec -- node --test examples/01-bson-format.test.ts
mise exec -- node --test examples/01-value-order.test.ts
mise exec -- node --test examples/02-document-update.test.ts
mise exec -- node --test examples/02-retryable-writes.test.ts
mise exec -- node --test examples/03-buckets.test.ts
mise exec -- node --test examples/03-schema-check.test.ts
mise exec -- node --test examples/04-compound-index.test.ts
mise exec -- node --test examples/05-plan-cache.test.ts
mise exec -- node --test examples/06-partial-group.test.ts
mise exec -- node --test examples/06-pipeline.test.ts
mise exec -- node --test examples/07-snapshot-store.test.ts
mise exec -- node --test examples/08-replica-set.test.ts
mise exec -- node --test examples/09-chunk-map.test.ts
mise exec -- node --test examples/09-chunk-move.test.ts
mise exec -- node --test examples/10-projection.test.ts
mise exec -- node --test examples/10-time-buckets.test.ts
mise exec -- node --test examples/11-hybrid-search.test.ts
mise exec -- node --test examples/11-text-index.test.ts
mise exec -- node --test examples/12-encrypted-index.test.ts
mise exec -- node --test examples/12-roles.test.ts
mise exec -- node --test examples/13-point-in-time.test.ts
mise exec -- node --test examples/13-rolling-upgrade.test.ts
```

## Mastery Ladder

| Module | Fundamental | Advanced | Expert / niche edge | Study case focus |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-document-model-bson-and-first-server.md) | Document, collection, `_id` | BSON bytes, order of types, cache and checkpoint | [Field order, integer or double, arrays under a filter](modules/01-document-model-bson-and-first-server.md#expert-and-niche-boundary-cases) | [Changed order number, missing products](modules/01-document-model-bson-and-first-server.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-reading-and-writing.md) | Filter, projection, update operators | Lost updates, numbered writes, cursors and pages | [Late writes, conflicting paths, half a document, no confirmation](modules/02-reading-and-writing.md#expert-and-niche-boundary-cases) | [Payment booked twice, half an import](modules/02-reading-and-writing.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-data-modeling.md) | Embed or refer | Copies, buckets, validators, expand and contract | [Null in a required field, closed schemas, border of a bucket, TTL on text](modules/03-data-modeling.md#expert-and-niche-boundary-cases) | [Popular product, rule that stopped the shop](modules/03-data-modeling.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-indexes.md) | Collection scan, index, compound index | Equality, sort, range, covered queries, multikey, partial | [Range in front, null in a unique index, parallel arrays, first array](modules/04-indexes.md#expert-and-niche-boundary-cases) | [An index for every field, the unused index](modules/04-indexes.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-query-plans-and-performance.md) | Stages of a plan, examined and returned | Race between plans, plan cache, query settings, profiler | [Nine times slower, cheap first query, index at noon, hidden settings](modules/05-query-plans-and-performance.md#expert-and-niche-boundary-cases) | [Slow in the morning, more memory did not help](modules/05-query-plans-and-performance.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-aggregation.md) | $match, $group, $sort, $lookup | Order of stages, partial groups, windows, $facet, $merge | [Limit before filter, empty arrays, average of averages, $push limit](modules/06-aggregation.md#expert-and-niche-boundary-cases) | [The report that adds up, customers disappear](modules/06-aggregation.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-transactions-and-guarantees.md) | withTransaction, session, commit and abort | Snapshots, first writer wins, write concern, read concern | [Write skew, forgotten session, failed write concern, locks of 5 ms](modules/07-transactions-and-guarantees.md#expert-and-niche-boundary-cases) | [The mail that came three times, the counter that stopped the shop](modules/07-transactions-and-guarantees.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-replication.md) | Primary, secondaries, votes, heartbeat | Oplog window, terms, rollback, read preference, flow control | [Two primaries, old writes of a new primary, even number of members, delayed voters](modules/08-replication.md#expert-and-niche-boundary-cases) | [The weekend with a full copy, orders that nobody can find](modules/08-replication.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-sharding.md) | Router, config servers, shards, chunks | Properties of a key, hashed keys, balancer, refine and reshard | [Growing keys, jumbo chunks, orphans, direct connections](modules/09-sharding.md#expert-and-niche-boundary-cases) | [Four shards with one at work, the customer that did not fit](modules/09-sharding.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-change-streams-and-time-series.md) | watch, events, resume token, time series collection | Projection, first copy without a gap, stored images, granularity | [Token before the write, null values, late measurements](modules/10-change-streams-and-time-series.md#expert-and-niche-boundary-cases) | [The search index that became wrong, the compressed collection that grew](modules/10-change-streams-and-time-series.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-search-and-vector-search.md) | mongot, search index, analyzer, compound query | BM25, facets, vector index, recall, rank fusion | [Filters behind a search, analyzers for a language, vectors from two models](modules/11-search-and-vector-search.md#expert-and-niche-boundary-cases) | [The product that support could not find, the assistant that knew other customers](modules/11-search-and-vector-search.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-security-and-encryption.md) | Access control, SCRAM, roles, TLS | Own roles, views, X.509, key vault, Queryable Encryption | [Roles only add, equal bytes, contention, backup of keys](modules/12-security-and-encryption.md#expert-and-niche-boundary-cases) | [The test server on the internet, the encrypted field that everybody could read](modules/12-security-and-encryption.md#study-cases-common-failure-modes-vs-production-practice) |
| [13](modules/13-operations-backup-and-versions.md) | mongodump, snapshots, serverStatus, rolling update | Oplog replay, health numbers, data format, stable API | [Backups that are too new, forgotten members, dumps without the oplog](modules/13-operations-backup-and-versions.md#expert-and-niche-boundary-cases) | [The backup that nobody had restored, the update without a way back](modules/13-operations-backup-and-versions.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-be-Done Routes

- **I must decide whether to use MongoDB.** [Module 01, § 8](modules/01-document-model-bson-and-first-server.md#8-when-to-use-mongodb).
- **Which type do I use for this field?** [Module 01, § 5](modules/01-document-model-bson-and-first-server.md#5-choose-the-right-type).
- **A query or a sort returns something unexpected.** [Module 01, § 6](modules/01-document-model-bson-and-first-server.md#6-how-mongodb-compares-values).
- **Two clients overwrite each other.** [Module 02, § 3](modules/02-reading-and-writing.md#3-two-clients-change-the-same-document).
- **A write failed with a network error. May I repeat it?** [Module 02, § 5](modules/02-reading-and-writing.md#5-when-the-connection-breaks).
- **My list gets slower with each page.** [Module 02, § 6](modules/02-reading-and-writing.md#6-read-large-results).
- **A slow query must stop by itself.** [Module 02, § 7](modules/02-reading-and-writing.md#7-limit-the-time).
- **I must design documents for a new program.** [Module 03, § 2](modules/03-data-modeling.md#2-embed-or-refer).
- **A document or an array gets too large.** [Module 03, § 4](modules/03-data-modeling.md#4-lists-that-grow).
- **The database shall refuse wrong documents.** [Module 03, § 6](modules/03-data-modeling.md#6-rules-that-the-server-checks).
- **I must rename a field without stopping the program.** [Module 03, § 7](modules/03-data-modeling.md#7-change-the-structure-while-the-program-runs).
- **Which index does this query need?** [Module 04, § 3](modules/04-indexes.md#3-equality-sort-range).
- **A unique index refuses documents without the field.** [Module 04, § 6](modules/04-indexes.md#6-rules-and-special-indexes).
- **I search in an array.** [Module 04, § 5](modules/04-indexes.md#5-arrays).
- **Can I remove this index?** [Module 04, § 7](modules/04-indexes.md#7-build-and-remove).
- **A query is slow.** [Module 05, § 1](modules/05-query-plans-and-performance.md#1-read-a-plan).
- **The same query is fast on one day and slow on the next.** [Module 05, § 3](modules/05-query-plans-and-performance.md#3-the-plan-cache).
- **I must stop a query without a new release.** [Module 05, § 4](modules/05-query-plans-and-performance.md#4-choose-the-plan-yourself).
- **The whole server is slow.** [Module 05, § 7](modules/05-query-plans-and-performance.md#7-memory-and-connections).
- **A report is slow or runs out of memory.** [Module 06, § 2](modules/06-aggregation.md#2-the-order-of-the-stages).
- **I must join two collections.** [Module 06, § 4](modules/06-aggregation.md#4-join-collections).
- **I need ranks or running totals.** [Module 06, § 5](modules/06-aggregation.md#5-windows-and-series).
- **A dashboard asks for the same numbers again and again.** [Module 06, § 7](modules/06-aggregation.md#7-store-the-result).
- **Several documents must change together.** [Module 07, § 2](modules/07-transactions-and-guarantees.md#2-write-a-transaction).
- **I see many WriteConflict errors.** [Module 07, § 3](modules/07-transactions-and-guarantees.md#3-two-transactions-at-once).
- **A write disappeared after a failure.** [Module 07, § 4](modules/07-transactions-and-guarantees.md#4-how-safe-is-a-write).
- **A user does not see the own change.** [Module 07, § 6](modules/07-transactions-and-guarantees.md#6-read-your-own-writes).
- **I must plan a replica set.** [Module 08, § 1](modules/08-replication.md#1-the-members).
- **A write is gone after a failure.** [Module 08, § 4](modules/08-replication.md#4-writes-that-disappear).
- **A secondary is behind.** [Module 08, § 7](modules/08-replication.md#7-when-a-secondary-falls-behind).
- **I must update servers without a break.** [Module 08, § 8](modules/08-replication.md#8-change-the-set).
- **One server is too small.** [Module 09, § 1](modules/09-sharding.md#1-do-you-need-it).
- **I must choose a shard key.** [Module 09, § 4](modules/09-sharding.md#4-choose-the-key).
- **One shard has all the work.** [Module 09, § 4](modules/09-sharding.md#4-choose-the-key).
- **The shard key was a mistake.** [Module 09, § 6](modules/09-sharding.md#6-change-the-key).
- **I must keep a search index or a cache current.** [Module 10, § 3](modules/10-change-streams-and-time-series.md#3-a-copy-that-stays-current).
- **The stream cannot continue.** [Module 10, § 4](modules/10-change-streams-and-time-series.md#4-continue-after-a-break).
- **I store measurements.** [Module 10, § 5](modules/10-change-streams-and-time-series.md#5-time-series).
- **I need averages for each hour.** [Module 10, § 6](modules/10-change-streams-and-time-series.md#6-questions-about-time).
- **Users search with words and make mistakes.** [Module 11, § 4](modules/11-search-and-vector-search.md#4-conditions-suggestions-counts).
- **I need search by meaning.** [Module 11, § 5](modules/11-search-and-vector-search.md#5-search-by-meaning).
- **Vectors need too much memory.** [Module 11, § 6](modules/11-search-and-vector-search.md#6-memory-for-vectors).
- **I want words and meaning in one list.** [Module 11, § 7](modules/11-search-and-vector-search.md#7-join-both-lists).
- **I must secure a new server.** [Module 12, § 1](modules/12-security-and-encryption.md#1-the-order-of-the-doors).
- **A password or certificate must be changed.** [Module 12, § 2](modules/12-security-and-encryption.md#2-who-is-there).
- **A program needs few rights.** [Module 12, § 3](modules/12-security-and-encryption.md#3-what-it-may-do).
- **Some fields must be secret even for administrators.** [Module 12, § 6](modules/12-security-and-encryption.md#6-search-in-encrypted-fields).
- **I need a backup that works.** [Module 13, § 1](modules/13-operations-backup-and-versions.md#1-which-backup).
- **Somebody deleted data.** [Module 13, § 2](modules/13-operations-backup-and-versions.md#2-back-to-the-moment-before-the-mistake).
- **What should cause an alarm?** [Module 13, § 3](modules/13-operations-backup-and-versions.md#3-what-to-watch).
- **I must change the version.** [Module 13, § 4](modules/13-operations-backup-and-versions.md#4-a-new-version).

## Ownership Boundaries

This track owns the behaviour of MongoDB: documents, queries, indexes, aggregation, transactions, replication, sharding, change streams, search and operations. General theory is optional reading: [data-systems](../../architecture/data-systems/README.md) for storage engines and replication, and [distributed-systems](../../architecture/distributed-systems/README.md) for consensus.

## Navigation Hygiene

- Links inside the track use relative paths and section anchors.
- A link that leaves the track is marked as optional reading.
- New modules get a row in the ladder, a stop in the route and links from their neighbours in the same change.

# Hello Interview batch C — problems and deep dives (working notes)

Source pages fetched as full Markdown on 2026-12-15; notes below are paraphrased, not copied prose. Dispositions are hypothesised from `architecture/system-design/README.md` module summaries (01–30) and `.agents/OWNERSHIP.md` rows for system-design, data-systems, distributed-systems, networking, redis, elasticsearch, and aws; they were not verified by reading module bodies.

## 1. FB Post Search

URL: https://www.hellointerview.com/learn/system-design/problem-breakdowns/fb-post-search

Core architecture/claims (paraphrased):

- The prompt is a variant where a managed search engine is disallowed, so the candidate must build the index itself: ingest posts/likes, tokenise post text, and maintain keyword → post-id posting lists.
- A query-time scan (e.g. substring match over all posts) is rejected even if sharded/replicated, because work per query stays proportional to corpus size.
- Two parallel orderings are maintained per keyword: append-ordered lists for recency and score-ordered structures for like count, trading roughly double index storage for avoiding request-time fetching and sorting of every match.
- Scaling reads relies on the no-personalisation assumption: identical queries can be cached in a distributed cache with a short TTL tied to the freshness budget, and optionally at a CDN edge via cache-control headers.
- Phrase queries go from set intersection plus text verification (simple, but transfers huge posting lists) to indexing adjacent-word pairs directly (fast lookup, but many more, sparser keys; selective indexing with a frequency sketch is suggested as a mitigation).
- Write scaling separates post creation (buffer/partition via a log, shard index by keyword) from like updates, which dominate volume: batching helps only viral posts, whereas updating the index only at exponential like-count milestones keeps ordering approximately right, then fetching exact counts for a small over-fetched candidate set and re-ranking.
- Storage is bounded by capping posting-list length per keyword and demoting rarely queried keywords from memory to blob storage, accepting extra latency on cold lookups.

Quantitative numbers/assumptions stated: 1B users; ~10k posts/s and ~100k likes/s at 1 post and 10 likes per user per day over 100k s/day; ~10k searches/s; 3.6T posts over 10 years at 1 KiB metadata ≈ 3.6 PB raw; median query under 500 ms; new posts searchable within 1 minute; posts contain roughly 10–1,000 keywords; cache TTL under 1 minute; like batching window example 30 s; per-keyword caps of 1k–10k entries discussed; top-N retrieval over-fetches about 2N candidates for re-ranking.

Pitfalls/failure modes named: unindexed scans and request-time sorting collapse on common keywords with tens of millions of hits; intersection of large posting sets blows the latency budget and the phrase may still not occur adjacently; bigram indexes explode key count; per-like index updates are the write bottleneck; memory-only indexes raise durability questions; naive batching gains little for uniformly liked, non-viral posts.

Terminology candidates: inverted index, tokenisation, posting list, hot/cold data, bigram/shingle, count-min sketch (for selective indexing), two-stage retrieval / approximate-then-rerank, log-scale (powers-of-two) counter updates.

YouTube video: walkthrough placeholder present ("Watch Video Walkthrough / Watch Now") but no video URL or id in the fetched Markdown — no usable id extracted.

Hypothesised disposition: primarily `architecture/system-design` Module 09 (search, geospatial, specialised components), cross-linking Module 05 (caching), Module 06 (scaling reads/writes, sharded counters), Module 12 §6 (autocomplete is a different search shape), and Module 28's Google Search scatter-gather delta; inverted-index theory itself is owned by `architecture/data-systems` per OWNERSHIP.md. Genuine delta/gap candidate: a hand-built (no-Elasticsearch) inverted index with dual recency/like orderings, phrase handling via bigrams, power-of-two like updates with over-fetch re-ranking, and cold-keyword demotion to blob storage — check whether Module 09 covers these mechanisms or only uses Elasticsearch/Postgres as a component.

## 2. Redis

URL: https://www.hellointerview.com/learn/system-design/deep-dives/redis

Core architecture/claims (paraphrased):

- Redis is presented as a single-threaded, in-memory data-structure store (RESP wire protocol) whose speed comes from executing simple commands atomically without locks; newer versions offload I/O/background work but the one-command-at-a-time model is the reasoning tool.
- Durability is deliberately weaker than a relational database by default: snapshot persistence loses everything since the last snapshot, append-only logging with periodic fsync loses up to about a second of acknowledged writes; managed durable variants trade speed for disk durability.
- Cluster mode hashes keys into 16,384 slots owned by nodes; clients cache the slot map and follow redirects, replicas are asynchronous so promoted replicas can lose recently acknowledged writes, and multi-key commands need co-located keys (hash tags force same-slot placement).
- Interview uses follow from the data structures: cache with TTL and sampled-LRU eviction, distributed lock via create-if-absent with expiry and owner-token-checked release (Lua), leaderboards via sorted sets, rate limiting via atomic increment-plus-expiry or timestamped sorted sets, geospatial via geohash-scored sorted sets, streams with consumer groups and reclaim of idle pending entries, and pub/sub for ephemeral fan-out (sharded variants route by slot since Redis 7).
- Redis Streams are positioned for modest durable queues when Redis is already present; a full log platform is justified by long retention, replay for many consumers, or strict no-loss requirements. Native pub/sub is defended against hand-rolled alternatives on hop count, held-open connections, and stale subscriber-directory cleanup.

Quantitative numbers/assumptions stated: 16,384 cluster slots; single node roughly 100k writes/s with microsecond command execution and sub-millisecond network reads; default append-only fsync loss window about 1 s; lock-expiry example 30 s in `SET … NX EX`.

Pitfalls/failure modes named: asynchronous replication loses acknowledged writes on failover, which also lets a second client acquire the "same" lock (Redlock/majority-of-masters discussed as controversial; fencing tokens named as the storage-side defence); paused lock holders acting after expiry; blind lock release deleting another holder's lock; increment and expiry as separate commands leaving a never-resetting counter if the client crashes between them; hot keys concentrating load on one node, with client-side caching, key copies, and replica reads as mitigations (replicas do not help write-hot keys); pub/sub is at-most-once and non-durable; memory cost rules Redis out as system of record for large working sets.

Terminology candidates: hash slot, hash tag, MOVED redirect, TTL/eviction (`allkeys-lru`, approximate LRU), Redlock, fencing token, sorted set, consumer group / pending-entry reclaim (`XCLAIM`/`XAUTOCLAIM`), sharded pub/sub, hot key.

YouTube video: yes — thumbnail embed for `https://www.youtube.com/watch?v=fmT5nlEkl3U` in the Markdown; likely a walkthrough companion, content beyond the page not assessed.

Hypothesised disposition: owned by `technologies/redis` (RESP, encodings, expiry/eviction, Streams consumer groups, cluster slots per OWNERSHIP.md), with system-design compositions in Module 05 (caching/stampede/hot keys), Module 08 (rate limiting via atomic Lua), Module 10 (fencing tokens), Module 21 (leaderboards), and Module 23 (sharded pub/sub). No genuine gap expected; at most verify Module 05/08 cover the Lua-atomic counter pattern, Redlock critique, and hot-key remedies (client cache/key copies) at the depth stated here.

## 3. Elasticsearch

URL: https://www.hellointerview.com/learn/system-design/deep-dives/elasticsearch

Core architecture/claims (paraphrased):

- Client model is documents (JSON objects), indices (collections, like tables), and mappings (schema deciding which fields are searchable and how: whole-value keyword vs tokenised text, nested objects, geo types, analyzers, embeddings).
- Usage shown is REST CRUD plus query DSL: bool/match/range/nested queries, version-checked updates for optimistic concurrency, partial updates, sorting by field, script, nested field, or relevance score (TF-IDF-family), and geo_point/geo_shape queries combined with ordinary filters.
- Pagination escalates from offset/size (simple, degrades for deep pages because all preceding hits are sorted/collected) to `search_after` bookmarks (efficient, forward-only, can skip/duplicate items if documents change between pages) to point-in-time (PIT) snapshots paired with `search_after` for a consistent view at extra overhead.
- Internally Elasticsearch is a distributed layer over Lucene: master, data, coordinating, ingest, and ML node roles (hot/warm/cold/frozen data tiers); indices split into primary/replica shards, each shard being one Lucene index of immutable segments. Writes append new segments, deletes/updates are soft-delete plus insert cleaned up at merge time, which favours caching/compression/concurrency but penalises update-heavy workloads.
- Search executes as a query phase over index structures (inverted index for token→documents, columnar doc values for sorting without reading whole sources, BKD trees for geo_points) plus an optional fetch phase; coordinating nodes plan execution order using field/term statistics, scatter to shards in parallel, and merge results.
- Interview guidance: attach Elasticsearch to an authoritative store via CDC, denormalise for few-query access, expect eventual consistency/staleness, keep sync lag/drift in mind, and avoid it for tiny or rarely changing corpora that the primary store can already serve.

Quantitative numbers/assumptions stated: example index created with 1 shard and 1 replica; deep offset pagination degrades beyond about 10,000 results; not worth it under roughly 100k documents in the page's rule of thumb; shard-level throughput scaling illustrated as replicas multiplying searchable TPS (X × replicas).

Pitfalls/failure modes named: overwriting concurrent updates without version checks; mapping unused fields wastes memory; soft-delete/tombstone buildup until segment merges; update-heavy data (e.g. like counts) fighting the immutable-segment design; stale results under eventual consistency; index/store drift when CDC sync fails; deep-pagination cost; nested-vs-separate-index modelling mistakes (normalisation trade-off).

Terminology candidates: mapping, keyword vs text field, Lucene segment, soft delete on update, segment merge/compaction, doc values, query vs fetch phase, coordinating node, point in time (PIT), `search_after`, hot/warm/cold/frozen tiers, TF-IDF relevance.

YouTube video: yes — thumbnail embed for `https://www.youtube.com/watch?v=PuZvF2EyfBM` in the Markdown.

Hypothesised disposition: owned by `technologies/elasticsearch` (Lucene internals, BM25 realisation, ES|QL, retrievers/RRF per OWNERSHIP.md) with theory owned by `architecture/data-systems` (inverted index, BM25, storage engines) and system-design composition in Module 09 (search), Module 20 (per-user search delta), and Module 22 (geo). Already covered in principle; possible small deltas to verify are PIT consistency semantics vs plain `search_after`, and doc-values/BKD mechanics in the system-design layer rather than the technology track.

## 4. Kafka

URL: https://www.hellointerview.com/learn/system-design/deep-dives/kafka

Core architecture/claims (paraphrased):

- Kafka is a distributed, append-only commit log: producers publish records (value, optional key, timestamp, headers) to topics; brokers store partitions as ordered immutable logs; the key hashes to a partition so related messages stay ordered within that partition only; consumers poll and commit offsets to resume after failure.
- Consumer groups assign each partition to one member at a time, giving parallelism with per-partition order; changing membership triggers rebalancing. The same log serves queue-style work (one group consumes) and stream/pub-sub use (retained, replayable, several independent groups).
- Replication is leader/follower per partition managed by the controller; producer acknowledgement level and replication factor set the durability dial, with in-sync replicas defining the strongly durable set. Delivery defaults to at-least-once: crash after processing but before offset commit means reprocessing, so consumers must be idempotent.
- Interview scaling story centres on partition-key choice and count: enough partitions to use added brokers, keys evenly spread to avoid hot partitions, and messages kept small with payloads referenced from object storage rather than embedded. Throughput levers are producer batching and compression; retention is time/size based (7 days by default in the page).
- Consumer retries are hand-built (retry topic, then dead-letter topic) because Kafka has no built-in consumer retry/DLQ the way managed queues do; producer retries need idempotent producers to avoid duplicates. Offset-commit timing is a correctness choice: commit only after downstream durable effects complete.

Quantitative numbers/assumptions stated: roughly 80% of Fortune 100 use Kafka (vendor claim as cited); keep messages under about 1 MB; one good broker ballparked at ~1 TB stored and up to ~1M messages/s depending on size/hardware; partition formula `hash(key) % num_partitions` (murmur2 default) in the page; replication factor 3 called common; example producer retries 5 with 100 ms initial backoff; default retention 7 days.

Pitfalls/failure modes named: hot partitions from skewed keys (celebrity ad example) with mitigations of no-key/sticky partitioning (loses ordering), random salting, compound keys, and producer backpressure; under-partitioning wastes new brokers; large blobs in Kafka; duplicate processing from retries without idempotence; committing offsets too early loses work on crash; consumer-group rebalancing gaps; "always available, sometimes consistent" framing warning against treating Kafka as a strongly consistent store by default.

Terminology candidates: broker, topic, partition, offset, consumer group, ISR (in-sync replicas), leader epoch (not named; controller role is), at-least-once delivery, idempotent producer, dead-letter queue, sticky partitioner, salting, retention policy, log compaction (mentioned only as a removal mechanism).

YouTube video: walkthrough placeholder present but no video URL/id in the fetched Markdown — no usable id extracted.

Hypothesised disposition: owned by `architecture/data-systems` for stream processing/log/Kafka operations per OWNERSHIP.md, composed from first principles in `architecture/system-design` Module 18, with delivery/idempotency theory owned by `architecture/distributed-systems` and queue/workflow composition in Module 07. Already covered more deeply than this page; verify only that Module 07/18 name the consumer retry-topic/DLQ pattern and hot-partition remedies (salting, compound key, sticky/no-key) explicitly.

## 5. Temporal

URL: https://www.hellointerview.com/learn/system-design/deep-dives/temporal

Core architecture/claims (paraphrased):

- Temporal is explained by constructing it: route every external call through a framework that records completed results in durable history; after a crash, re-run the orchestration function ("replay") substituting recorded results so completed side effects are not repeated.
- Replay requires deterministic workflow code — wall-clock time, randomness, and external reads must go through framework-provided equivalents that reproduce first-run values. Replayable orchestration is the Workflow; side-effecting operations executed and recorded separately are Activities, and activities still need idempotency because a crash between the external success and its recording can cause a retry.
- Waiting is durable: timers persist a fire-at deadline (background timer processing ordered by deadline) so a workflow can idle for days with no process held, and external events wake it via Signals appended to history (e.g. a carrier delivery webhook).
- Internals sketch: stateless Frontend routes clients/workers; History Service owns executions sharded across instances, persisting Event History plus a Mutable State materialisation and, transactionally in the same commit, internal Transfer/Timer tasks (outbox-style) that Matching later turns into Workflow/Activity tasks on named Task Queues polled by workers; workers cache reconstructed workflows, with sticky queues routing follow-up tasks to the cache holder and normal queues as fallback after eviction/crash. Self-hosted persistence can be Postgres/MySQL/Cassandra.
- Positioning: good for multi-step processes with dependent steps, long waits, and partial-failure recovery (video DAG, driver-offer timeout, reservation expiry); a plain queue suffices for one independent job, and Temporal is not a streaming platform. Interview caution: if the question asks you to design durable orchestration itself, invoking Temporal may be disallowed or may skip the intended work.

Quantitative numbers/assumptions stated: none stated as system figures (examples use a 5-day delivery wait, a before-17:00 same-day cut-off, and a 10-second driver-offer timeout in the Uber example); "millions" of open workflows used qualitatively for history-shard motivation.

Pitfalls/failure modes named: double-charging when a crash lands between external success and recording (needs idempotent activities); non-deterministic workflow code diverging from recorded history on replay (clock example); unbounded process-per-waiting-workflow designs; selling Temporal for single jobs or high-volume streams; handler/workflow constraints violated by putting DB/API calls inside workflow code; history-service/database becoming the bottleneck that extra app workers cannot fix.

Terminology candidates: durable execution, workflow vs activity, replay, deterministic execution, Event History, Mutable State, Signal, durable timer, Task Queue, sticky execution/queue, History shard, Transfer Task (transactional outbox), Frontend/History/Matching services.

YouTube video: yes — thumbnail embed for `https://www.youtube.com/watch?v=xKgx4XykUp0` in the Markdown.

Hypothesised disposition: `architecture/system-design` Module 07 (queues, streams, durable workflows) is the owner-composition point, with saga correctness theory owned by `architecture/distributed-systems` and applied compositions in Modules 10/19/24. Likely already covered at component level; genuine delta candidate is internals depth for Module 07 — deterministic-replay rules, sticky execution, Mutable State + Transfer-Task outbox, and timer/signal mechanics — worth checking against Module 07 before treating as a gap.

## 6. API Gateway

URL: https://www.hellointerview.com/learn/system-design/deep-dives/api-gateway

Core architecture/claims (paraphrased):

- An API gateway is the single client-facing entry point that hides internal service topology: validate the request, apply configured middleware, route by path/method/query/headers to a backend, optionally translate protocols (HTTP in, gRPC inside), transform the response back, and optionally cache non-user-specific responses.
- Middleware list is broad (JWT auth, rate limiting/throttling, TLS termination, CORS, IP allow/block lists, request-size limits, timeouts, logging, compression, versioning, service-discovery integration, response caching in memory or Redis), but interview advice is to name routing plus "basic middleware" and move on rather than dwelling.
- Scaling is two-dimensional: stateless instances behind a load balancer for load (with the client→gateway balancer distinguished from gateway→service balancing), and regional deployments with GeoDNS plus config synchronisation for global latency. Managed (AWS/Azure/Google) vs open-source (Kong, Tyk, Express Gateway) products are catalogued.
- Recommendation: propose a gateway for microservices (essential for decoupling clients from service churn), avoid it for monolith/single-client designs where it is needless complexity.

Quantitative numbers/assumptions stated: none stated.

Pitfalls/failure modes named: introducing a gateway and middleware without naming routing (the core purpose); spending interview time on gateway detail instead of the actual system; adding a gateway to simple client-server/monolith designs; client coupling and duplicated auth/routing logic when every service is exposed directly; response caching applied to user-specific results.

Terminology candidates: API gateway, routing table, middleware chain, TLS termination, protocol translation, GeoDNS routing, throttling vs rate limiting, full vs partial response caching.

YouTube video: yes — thumbnail embed for `https://www.youtube.com/watch?v=7-6F3b14baA` in the Markdown.

Hypothesised disposition: `architecture/networking` owns HTTP/L4-L7 balancing/CDN mechanics, `architecture/security-identity` owns auth models, and `architecture/system-design` Module 03 already lists API gateways in its networking/edge syllabus (Module 26 covers 7-layer API defence composition). Already covered; this page is shallower interview framing, no genuine gap.

## 7. Cassandra

URL: https://www.hellointerview.com/learn/system-design/deep-dives/cassandra

Core architecture/claims (paraphrased):

- Cassandra is a partitioned wide-column, eventually consistent store (Dynamo + Bigtable lineage, Facebook inbox-search origin): keyspaces (database-analogous, holding replication config and user types) contain tables of rows/columns where per-row columns may be sparse and every column carries a write timestamp with last-write-wins conflict resolution.
- Primary keys split into partition key (placement) and clustering keys (in-partition sort order), presented as essentially the same model as DynamoDB's partition/sort key. Placement uses a consistent-hash ring with tokens/virtual nodes per physical node; replication walks the ring skipping vnodes on the same physical node, via SimpleStrategy (test/simple) or rack/DC-aware NetworkTopologyStrategy.
- Consistency is tunable per operation from ONE to ALL, with QUORUM (majority on both sides guarantees overlap) as the headline setting; there are no multi-row transactions/ACID — only single-partition-row atomicity/isolation. Any node can coordinate a query using gossip-shared cluster knowledge.
- Storage is an LSM tree optimised for writes: commit log (WAL) → sorted in-memory memtable → flush to immutable SSTables, with Bloom filters to skip files on reads, periodic compaction merging SSTables and dropping tombstones, and sparse index offsets inside files. Deletes write tombstones; updates are new versions resolved at read/compaction.
- Cluster operation uses gossip (generation + version vector-clock-like state, biased toward seed nodes) for membership/schema, a Phi Accrual failure detector to convict silent nodes without rebalancing the ring on transient failures, and hinted handoff (coordinator buffers writes for offline replicas and replays them on return; long absences fall back to rebuild/read repair).
- Modelling is query-driven, not entity-driven: no joins/foreign keys, so tables are built per access pattern with deliberate denormalisation. Worked examples: Discord messages keyed by channel with descending message/time-ordered clustering, later adding a fixed-size time bucket to the partition key once busy channels made partitions too large; Ticketmaster browses split by event+section partitions plus a small denormalised per-section aggregate table tolerating approximate counts. Advanced features listed: storage-attached secondary indexes (global, for low-frequency queries), materialised views (system-maintained denormalisation), and external search indexing plugins.

Quantitative numbers/assumptions stated: quorum illustrated with 3 replicas (2-of-3 read and write); replication examples of 3 replicas total, or 3 in one datacentre and 2 in another; Discord bucket = 10 days aligned to a fixed epoch, with recent reads usually hitting one bucket; Ticketmaster sections per event usually under 100; events with 10,000+ tickets motivate the aggregate table; gossip version increments roughly every second (page wording).

Pitfalls/failure modes named: oversized/unbounded partitions from hot or ever-growing partition keys (the Discord busy-channel failure); scatter-gather queries when access patterns do not match the partition key; tombstone accumulation and update cost until compaction; last-write-wins data loss under clock skew (implied by timestamp resolution); convicted-node contention if topology churns on transient failures; hint expiry for long-down nodes needing rebuild/read repair; using Cassandra where strict consistency or joins/ad-hoc aggregation are required.

Terminology candidates: keyspace, wide-column, partition key vs clustering key, token/vnode, NetworkTopologyStrategy vs SimpleStrategy, tunable consistency/QUORUM, LSM tree, memtable, SSTable, tombstone, compaction, gossip + seed nodes, Phi Accrual failure detector, hinted handoff, storage-attached index (SAI), materialised view, query-driven denormalisation.

YouTube video: yes — thumbnail embed for `https://www.youtube.com/watch?v=TD3-INhm60Q` in the Markdown.

Hypothesised disposition: composed in `architecture/system-design` Module 16 (Dynamo/Cassandra/DynamoDB rings, LSM paths, quorums, gossip/Phi Accrual, hinted handoff), with LSM/replication theory owned by `architecture/data-systems`, consistent-hashing/Bloom math by `algorithms/dsa`, and CAP/clocks by `architecture/distributed-systems`. Already covered; verify only the application-level deltas — fixed time-bucket partition keys for unbounded partitions, and denormalised aggregate tables with tolerated approximation (Ticketmaster pattern) — if Module 16 stops at store mechanics.

## 8. DynamoDB

URL: https://www.hellointerview.com/learn/system-design/deep-dives/dynamodb

Core architecture/claims (paraphrased):

- DynamoDB is a managed, schemaless key-value/document store: tables of items (max 400 KB stated) made of optionally heterogeneous attributes; no declared schema and no physical-format exposure, so attribute validation is the application's job. The page advises asking the interviewer whether DynamoDB is allowed at all (vendor lock-in vs open-source expectations).
- Access is key-driven: partition key (hashed for placement via a central partition-map/placement service that splits/merges automatically — contrasted with a peer-to-peer hash ring) plus optional sort key (B-tree inside the partition for range/sorted queries). Monotonically increasing, sortable ids (per-partition counters, UUIDv7 preferred over v1, Snowflake, ULID) are recommended over raw timestamps for sort keys because timestamps collide within a millisecond.
- Secondary indexes: GSI = separate partitions/replicas, asynchronous maintenance, eventually consistent reads only, addable any time; LSI = co-located with the base partition, synchronous, strongly consistent reads available, but fixed at table creation and size-limited. Query (key-conditioned) is the efficient path; Scan reads everything and is to be avoided; projection reduces network bytes but not charged read size.
- Consistency is per-read, not per-table: default eventually consistent reads from any replica, strong reads routed to the leader at double RCU cost; ACID transactions across up to 100 items/multi-table now exist. Internally a partition is a 3-node Multi-Paxos leader group across AZs, quorum-acknowledged WAL (2-of-3), leader-served strong reads — data replicated across three AZs by default, Global Tables for cross-region.
- Economics are presented as architecture: on-demand vs provisioned RCU/WCU (1 RCU = 4 KB strong / 2× eventually consistent per second, 1 WCU = 1 KB/s; per-partition ceilings 3,000 RCU / 1,000 WCU), with a worked example showing view-counter writes needing ~10,000 partitions at 10M writes/s and a five-figure daily provisioned cost ballpark. DAX is a microsecond read/write-through cache with separate item and query caches, but writes bypassing DAX stay stale until TTL/eviction and strong reads are never cached. Streams provide CDC for search indexing (e.g. Elasticsearch sync), analytics pipelines (via Kinesis/Lambda intermediary), and notifications. Encryption at rest by default, TLS in transit, IAM/VPC-endpoint controls are noted briefly.

Quantitative numbers/assumptions stated: 400 KB max item size; LSI limited to 10 GB per partition key; up to 20 GSIs and 5 LSIs per table; transactions up to 100 items; 1 RCU per 4 KB strongly consistent (0.5 RCU eventually consistent sizing in page terms per read unit description) and 1 WCU per 1 KB written, rounded up; per-partition 3,000 RCU (≈12 MB/s reads) and 1,000 WCU (≈1 MB/s writes); example pricing figures ($1.12/million reads, $5.62/million writes, ~$0.00065/WCU-hour us-east-1) and the 10M-views/s ≈ $156k/day provisioned illustration; 3 replicas per partition.

Pitfalls/failure modes named: timestamp sort keys colliding; Scan operations on large tables; reading whole items when only a few attributes are needed (normalise instead — Yelp reviews example); GSI staleness and async index lag; LSI irreversibility after creation; strong-read cost/latency and GSI exclusion; DAX staleness for direct-to-DynamoDB writes; per-request pricing blowups at high write volume; frequent GSI/LSI dependence signalling a relational fit (Postgres); vendor lock-in in interviews.

Terminology candidates: partition key / sort key, GSI vs LSI, RCU/WCU, provisioned vs on-demand capacity, PartiQL, Global Tables, DAX (item/query cache), DynamoDB Streams (CDC), Multi-Paxos partition group, quorum write.

YouTube video: walkthrough placeholder present but no video URL/id in the fetched Markdown — no usable id extracted.

Hypothesised disposition: AWS-specific modelling is owned by the provider track (`technologies/aws`, mindful of lock-in framing) with the distributed composition in `architecture/system-design` Module 16 and theory in `architecture/data-systems`. Largely covered; possible deltas to verify outside Module 16 are the pricing/partition-ceiling arithmetic, DAX bypass-staleness, and GSI-eventual/LSI-creation-only constraints in whichever track teaches DynamoDB operations.

## 9. Proximity Search

URL: https://www.hellointerview.com/learn/system-design/deep-dives/proximity-search

Core architecture/claims (paraphrased):

- The root problem: a B-tree sorts one dimension, so latitude/longitude ranges return strips that must be filtered row-by-row by exact distance; flattening 2D closeness onto 1D necessarily breaks neighbourhoods. Every practical structure instead generates a small candidate set for exact post-filtering.
- Two families: custom spatial trees for geometric data (points, lines, polygons; containment/intersection) vs encoded sortable keys for constantly moving points, chosen by data shape and write churn.
- Trees progress by failure mode: quadtrees (recursive quadrant splitting, density-adaptive, but midpoint splits make dense areas deep/slow and pointer layout is disk-hostile) → k-d trees (alternate dimensions, median splits keep balance at log depth regardless of clustering, still pointer-based) → BKD trees (page-sized blocks, batch-built/write-once; this is Elasticsearch's geo_points backing) → R-trees (minimum bounding rectangles nesting to a balanced, page-sized, B-tree-like tree supporting shapes; rectangles overlap, so insertion quality matters — R*-tree heuristics in practice; PostGIS GiST, SQLite/Oracle variants).
- Encoded keys reuse ordinary indexes: geohash interleaves bits into a space-filling curve (prefix ≈ proximity; 5 chars ≈ 5 km, 9 ≈ 5 m in the page; Redis GEO stores a 52-bit interleaved score in a sorted set) but suffers cell-boundary misses fixed by querying the 3×3 neighbour ring and post-filtering; S2 projects the sphere onto a cube for roughly equal-area cells and antimeridian-correct polygons (MongoDB 2dsphere); H3 uses hexagons whose six neighbours are equidistant, trading curve-order range scans for explicit ring-cell `IN` lookups, suited to dispatch over moving drivers.
- Selection rule: spatial tree (PostGIS default) for shapes/zones despite pricier writes and BKD write-once limits; encoded cells for moving points where a write is one integer update and millions/sec are feasible, accepting point-only data and ring queries.

Quantitative numbers/assumptions stated: 2 km rider/driver example; geohash alphabet of 32 cells (5 bits/char), 5-character ≈ 5 km and 9-character ≈ 5 m cells; 52-bit Redis geohash score; 64-bit hierarchical ids for S2/H3; longitude degree ≈111 km at equator shrinking to zero at poles (`60°N` style shrinkage described qualitatively here, quantified in repo Module 22); driver writes scalable to millions per second claimed for encoded keys; H3 example cell ≈200 m.

Pitfalls/failure modes named: composite (lat, lon) B-trees still sorting effectively on one column; quadtree depth/latency varying by region density; pointer-chasing random disk reads for in-memory trees at database scale; R-tree rectangle overlap forcing multi-branch descent; BKD write-once unsuitability for churn; geohash boundary straddling (nearest driver in the adjacent cell missed by a single-prefix scan); square-cell corner/edge neighbour asymmetry; flat-grid distortion near poles/antimeridian; trusting index output without exact distance/geometry post-filter.

Terminology candidates: space-filling curve, quadtree, k-d tree, BKD tree, R-tree / R*-tree, minimum bounding rectangle, GiST, geohash (prefix scan, 3×3 neighbourhood), S2, H3 hexagon ring, candidate generation + post-filtering, antimeridian.

YouTube video: walkthrough placeholder present but no video URL/id in the fetched Markdown — no usable id extracted.

Hypothesised disposition: owned compositionally by `architecture/system-design` Module 09 (geospatial primitives) and Module 22 (read-heavy proximity composition), with moving-target evolution in Module 23; PostGIS/Redis realisations cross-link to their technology tracks. Already covered at greater depth than this page (Module 22 per README includes geohash 9-cell lookup, adaptive quadtree, S2 coverer, H3, PostGIS GiST/GEOSEARCH, Haversine post-filter); only finer deltas to verify are BKD write-once limits, R*-tree overlap heuristics, and H3's non-curve ring-lookup property.

## 10. Vector Databases

URL: https://www.hellointerview.com/learn/system-design/deep-dives/vector-databases

Core architecture/claims (paraphrased):

- Embeddings map items (text, images, users, products) to fixed-length numeric vectors so semantic similarity becomes geometric closeness; the embedding model defines what "similar" means (generic pretrained similarity vs task-trained, e.g. co-purchase intent), and for most infra designs the model is an expensive black-box function.
- Similarity metrics: Euclidean (L2, direction + magnitude), cosine (angle, magnitude-free, standard for normalised embeddings), dot product (unnormalised cosine variant), Hamming (binary vectors, XOR-popcount, LSH-friendly). KNN asks for the K closest vectors to a query; exact search is linear scan (~6B flops illustrated for 1M × 1536-dim) mitigated by SIMD/GPU but normally replaced by approximate search (ANN), judged by recall (fraction of true neighbours found) against latency and memory.
- Index families: HNSW multi-layer navigation graphs (skip-list intuition; greedy descent from sparse top layers to dense base layer; ~95%+ recall claimed, ~2× raw-vector memory, expensive builds/inserts) — the production default; IVF k-means clustering with `nprobe` probing nearest centroids (cheaper builds/inserts/memory, recall suffers at cluster edges/high dimensions); LSH random-hyperplane hashing into shared buckets across multiple tables (fast builds/streaming, weaker recall/latency than HNSW in practice); Annoy forests of random-projection trees over a memory-mappable file (shared/super-RAM indexes, but immutable — rebuild to change).
- Filtering is the hard product problem: post-filtering top-N then filtering can starve results under selective predicates; pre-filtering can forfeit the ANN index; systems hybridise (page notes pgvector's planner choosing index execution vs brute force on filtered rows, Elasticsearch filtered kNN traversal with BM25 hybrid, Pinecone metadata inverted indexes with tunable filter effort). Hybrid keyword+vector search is a parallel pattern.
- Write/read asymmetry: inserts degrade graph quality/cluster fit over time, updates are delete+insert with soft deletes lingering until rebuild; standard maintenance is a small hot index (even an exhaustive list) merged into the cold index by periodic/rolling rebuilds, possibly parallel to the live one. Guidance is to start with extensions (pgvector, Elasticsearch kNN, Redis vectors, S3 Vectors) handling millions of vectors, and reach for purpose-built stores (Pinecone, Weaviate, Milvus, Qdrant, Chroma) around 100M+ vectors; interview patterns are separate-service retrieval, hybrid search, and two-stage candidate→reranker (top ~1000 reranked).
- Operational gotchas: vector store is an index, not the source of truth; embedding-model changes invalidate all stored vectors (drift/versioning); cold-start users have no behaviour to embed; dimensionality trades nuance vs memory/latency; index builds take hours at 10M scale; exact-id lookup is not a vector-search operation.

Quantitative numbers/assumptions stated: embedding widths 128–1536 typical (3072 for one named large model; 384/768 common open-source sizes); float32 ≈4 bytes/dimension, 1536-dim ≈6 KB/vector, 1M vectors ≈6 GB raw (~2× with HNSW overhead); exact search ≈6B flops for 1M×1536; recall targets 95% acceptable, 99% costly; query latency sub-10 ms, 1–5 ms common; tens of thousands QPS per in-memory node claimed; IVF example 1,000 clusters searching 10 eliminates 99% of comparisons; Annoy forest 10–100 trees, leaf ~100 vectors; Pinecone metadata up to 40 KB/vector; purpose-built threshold rule of thumb >100M vectors; HNSW build over 10M vectors "an hour or more".

Pitfalls/failure modes named: brute-force cost blowup; recall collapse at cluster boundaries (IVF) or single-hyperplane splits (LSH/Annoy) without multi-probe/multi-tree redundancy; graph degradation under insert churn; soft-deleted vectors consuming space and slowing queries; restrictive filters returning fewer than K results; embedding drift forcing full re-embedding; cold-start personalisation; assuming maximal dimensions are needed; multi-hour rebuilds blocking deployment/recovery; using the vector store transactionally/as system of record.

Terminology candidates: embedding/vector, cosine/Euclidean/dot-product/Hamming similarity, KNN vs ANN, recall, HNSW, IVF + `nprobe`, LSH, Annoy (mmap forest), filtered/hybrid search, pre- vs post-filtering, hot/cold index merge, embedding drift, two-stage retrieval/reranking.

YouTube video: no — no thumbnail embed or walkthrough id in the fetched Markdown ("Updated" marker only).

Hypothesised disposition: ANN/index theory (HNSW, IVF, quantisation) is owned by `architecture/data-systems` per OWNERSHIP.md, RAG/hybrid-search composition by `architecture/ai-engineering` (M02–M03, cross-linking data-systems), Elasticsearch retrievers by `technologies/elasticsearch`, and system-design usage would sit in Module 09 (search/hybrid retrieval) / Module 25 (semantic caching). Genuine gap candidate is operational rather than theoretical: filtered-ANN pre/post/hybrid strategies, hot/cold rebuild maintenance, soft-delete cost, and model-version/drift handling in the system-design layer — check data-systems/AI-engineering coverage before adding anything to Module 09.

## 11. Time-Series Databases

URL: https://www.hellointerview.com/learn/system-design/deep-dives/time-series-databases

Core architecture/claims (paraphrased):

- A TSDB exploits workload assumptions — append-mostly, time-ordered, low-cardinality tags, similar neighbouring values — and the page warns that time-shaped data alone does not justify one (Top-K cross-series aggregation is given as a counter-example where a TSDB hurts; stretch Postgres/DynamoDB first).
- Storage path: append-only sequential writes avoid random-I/O seek/read-modify-write cycles; an LSM tree (sorted memtable → immutable SSTables → background compaction merging files and dropping tombstones) turns random writes into sequential flushes at the cost of multi-file reads and write amplification. WAL ahead of the in-memory buffer gives crash recovery.
- Compression exploits regularity: values stored as deltas (varint-sized small differences), timestamps as delta-of-delta (constant intervals collapse toward zero bits; Gorilla result cited), floats by XOR with the previous value retaining only the meaningful bit window (cited ≈1.37 bytes/value average vs 8-byte doubles).
- Organisation: time-based partitioning (chunks per day/week) localises writes to "now", prunes reads to overlapping partitions, and makes retention a partition drop; per-file series→block indexes plus in-memory tag indexes (inverted tag-value→series maps) locate data in about two seeks; block min/max metadata enables skipping blocks; Bloom filters per SSTable (≈10 bits/key, ~1% false positives in the page's tuning) skip files with certainty on misses.
- Query/retention policies: downsampling/rollups pre-aggregate older data at coarser resolutions (min/max/sum/count) trading storage/write amplification for historical read speed, presented as a negotiable requirement in interviews; data model separates measurements, indexed tags (filter dimensions), fields (measured values), and timestamps, with each unique tag set forming a series stored contiguously in compressed blocks.
- Failure centrepiece is cardinality: tags multiply into series (hosts × metrics, then × users = astronomical series counts) exhausting the in-memory series index, so high-cardinality values must be fields, forfeiting indexed-read benefits. Postgres contrast quantified: repeated host/metric strings inflate rows to 50–100 bytes for ~16 bytes of signal, with index maintenance crushing sustained writes.

Quantitative numbers/assumptions stated: motivating load 100,000 servers × 5 metrics / 10 s ≈ 50,000 points/s ≈ 4.3B/day, ~30B/week, 50k writes/s minimum with higher bursts; spinning-disk random ops 100–200/s vs sequential SSD rates in the hundreds of thousands/s; Gorilla figures as cited (timestamps down to ~1 bit/value average, floats ≈1.37 bytes/value); Bloom filter ≈10 bits/key at 1% false-positive rate; rollup example 10 s raw = 8,640 points/day vs 1-min 1,440 and 1-hour 24 (≈288× less data monthly at 5-min resolution in the example); worked multi-tag example compresses 32 raw bytes/series-pair to ~13 stored (~60% reduction); cardinality illustration 1,000 hosts × 50 metrics = 50,000 series vs adding 10M user ids.

Pitfalls/failure modes named: cardinality explosion from high-cardinality tags (user/request ids) breaking the in-memory index; misclassifying filter dimensions as fields (slow queries) or values as tags (explosion); LSM read amplification across many SSTables and compaction write amplification; downsampling precision loss if negotiated resolutions do not meet debugging needs; reaching for a TSDB for cross-series sorting/aggregation workloads it is not shaped for; general-purpose row storage (Postgres) drowning in row count, string repetition, and index upkeep at telemetry rates.

Terminology candidates: append-only storage, LSM tree/memtable/SSTable/compaction, WAL, delta / delta-of-delta encoding, XOR float compression (Gorilla), varint, time-partitioning/chunks, Bloom filter (per-SSTable), downsampling/rollup, block min/max pruning, measurement/tag/field/series, cardinality explosion, tag index (inverted index).

YouTube video: walkthrough placeholder present but no video URL/id in the fetched Markdown — no usable id extracted.

Hypothesised disposition: storage-engine theory (LSM, WAL, compaction) is owned by `architecture/data-systems`, Bloom/sketch math by `algorithms/dsa`, Prometheus/PromQL operations by `technologies/observability`, and system-design composition sits in Module 11 (observability, label-cardinality warnings) plus Module 13 §5 (metrics monitoring, ad-aggregator rollups). Partial gap candidate: Gorilla-style delta/XOR compression numbers, tag-vs-field cardinality discipline, block-level pruning, and downsampling-as-requirement-negotiation as explicit system-design content — verify against Modules 11/13 and data-systems before treating as uncovered.

# Module 31: Canonical Designs V — Quick Commerce, Swipe-Match, Online Judge, Live Comments, Post Search, Lake Point Queries, and Production Deltas

Modules 12–14 and 28 already own twenty-plus canonical designs, from URL shorteners and news feeds to payment switches and brokerage OMS. This module owns only the compositions those designs do not teach, synthesized from six production case studies and four interview breakdowns that had no owning section: **quick-commerce availability** (GoPuff), **mutual swipe-match atomicity** (Tinder), **untrusted-code judging** (LeetCode-style online judge), a **live-commentary regime switch** from push to sampling to CDN snapshot pull (FB Live Comments), a **hand-built inverted index** under a no-managed-search constraint (FB Post Search), and **point queries over a scan-optimised data lake** (Spotify RAP). Four further sections record production deltas against existing canonicals — Figma multiplayer against [Module 14 §4](14-canonical-designs-transactional-and-staff.md#4-collaborative-editing-google-docs), Shopify reservations against [Module 10](10-contention-inventory-and-financial-correctness.md), Slack's job queue against [Module 07](07-asynchrony-queues-streams-and-workflows.md), and Meta's ZGateway against [Modules 05](05-caching-strategies-and-invalidation.md), [06](06-scaling-reads-writes-and-partitioning.md), and [08](08-rate-limiting-load-shedding-and-resilience.md) — followed by compact pointers for Discord/ScyllaDB operations, precise tumbling Top-K maintenance, and vector-index maintenance. The invariants implemented as executable models (§§1–8) are backed by deterministic and property proofs in [`../examples/24-hello-interview-deltas.test.ts`](../examples/24-hello-interview-deltas.test.ts); §§9–11 are production case deltas carried as cited engineering reports, not executable proofs, and §11's compact pointers are attributions to their owning modules.

> [!NOTE]
> **Cross-Track Knowledge Ownership.** Geospatial index internals belong to [Module 09](09-search-geospatial-and-specialized-components.md) and `architecture/data-systems`; partition-key and consistent-hashing mechanics stay in [Module 06](06-scaling-reads-writes-and-partitioning.md) and `algorithms/dsa`; container, seccomp, and cgroup internals belong to `technologies/containers`; CRDT formalisms belong to `architecture/distributed-systems`; Bloom-filter mathematics belongs to `algorithms/dsa`; caching, coalescing, columnar storage, compaction, and isolation theory belong to `architecture/data-systems`; identity and JWT mechanics belong to `architecture/security-identity`; Durable Objects belong to `technologies/cloudflare`; Redis, Elasticsearch, Kafka, and DynamoDB realisations belong to their technology tracks. This module owns only the **novel compositions** below.

---

## 1. GoPuff — Quick Commerce: Union Availability Under a Drive-Time Constraint

Hotel reservations ([Module 19](19-hotel-reservation-system.md)) sell fungible room types from one property; Zomato dispatch ([Module 28 §7](28-canonical-designs-case-studies-iv.md#72-zomato--three-sided-food-delivery-marketplace)) matches couriers to restaurants. **Quick commerce** (GoPuff, Gorillas-style dark stores) is neither: a customer asks _which catalogue items are deliverable within one hour from any nearby micro-fulfilment centre_, and an order can draw units from several centres at once. The load-bearing distinction is **item type vs physical inventory**: the catalogue item is what the customer sees, inventory is a physical unit at a specific centre, and availability at a location is the **sum over all centres close enough to serve that location** — a union, not a single store's stock.

### 1.1 Why Straight-Line Distance and a Distributed Lock Both Fail

Two naive designs collapse. First, haversine distance is a poor proxy for one-hour drive time: a centre 2 km away across a river or ring road can be 40 minutes away by road, while a centre 9 km away on a motorway is 12 minutes away. Second, splitting orders and inventory across two stores behind a distributed lock recreates the classic crash window — the lock holder creates the order, crashes before decrementing stock, and the promised unit is resold; concurrent multi-item baskets locked in different orders deadlock each other. Moving the lock into Redis does not fix the second failure, because the lock and the ledger still live in different systems with no shared atomic commit (the same split-brain quantified in §8 for Shopify).

### 1.2 Core Architectural Invariants

1. **Co-located ACID order path:** Orders and inventory live in one relational store, regionally partitioned (for example by leading postal-code digits so a query touches one or two partitions). Placing an order is one serializable transaction: check summed availability across the candidate centres, decrement each physical unit, insert the order — or fail the whole basket. Partial baskets are rejected by design: a customer who ordered three items and can receive two has a nonsensical order, so all-or-nothing is a feature, not a limitation.
2. **Optimistic-radius pruning, then drive-time verification:** The centre table is small enough to sync into memory in every availability service (refreshed every few minutes). Query flow: prune centres by an optimistic radius (the maximum distance drivable in the promise window, e.g. 60 miles for one hour), then ask a travel-time service only about survivors. Writes re-run the same proximity check on the leader before committing, so a stale centre table can overstate browsing availability but can never cause an undeliverable order.
3. **Reads on lagging replicas, writes on the leader:** Availability reads vastly outnumber orders — at 10M orders/day over a rounded ~100k-second active day (the exact 86,400 s day gives ~23k queries/s — same order of magnitude), with ~10 browsing pages per session and a ~5% purchase conversion, availability load is roughly $10^7 \times 10 / 0.05 / 10^5 \approx 20\text{k}$ queries/s against ~100 orders/s. Reads therefore go to replicas and a short-lived (~1 min) availability cache that the write path expires explicitly; orders always hit the leader. The <100 ms availability target is met from cache/replica, while the strong-consistency requirement applies only to the order commit.

```mermaid
flowchart LR
    CUST["Customer App"] -->|"1. Availability (location, items)"| AV["Availability Service"]
    AV -->|"2. Prune by optimistic radius\n(in-memory centre table)"| NEAR["Nearby Service"]
    NEAR -->|"3. Survivors only"| TT["Travel-Time Service"]
    AV -->|"4. Summed stock by item"| REPL[("Read Replicas + Cache")]
    CUST -->|"5. Place order (multi-centre basket)"| ORD["Order Service"]
    ORD -->|"6. Serializable check + decrement\n+ insert, on leader"| LEAD[("Regional PostgreSQL\n(orders + inventory co-located)")]
```

---

## 2. Tinder — Swipe-Match: Atomicity for a Mutual Action

Proximity ([Module 22](22-proximity-service.md)) answers "which businesses are near me"; dispatch ([Module 13 §3](13-canonical-designs-realtime-geo-and-streams.md#3-geospatial-dispatch-uber-proximity-service--nearby-friends)) matches one rider to one driver. **Dating swipe-match** is a different composition: two users act independently, and a _match_ exists only when both actions land. The candidate stack the user swipes through (age, interest, distance filters over a geospatial index, [Module 09](09-search-geospatial-and-specialized-components.md)) is the easy half; the hard invariant is that two near-simultaneous reciprocal swipes must never miss each other.

### 2.1 The Reciprocal-Swipe Race

With eventual consistency, both users swipe "yes" within the same second. Each transaction reads the other's swipe row _before_ the other's write has replicated, sees nothing, and completes without a match. No error is raised anywhere — the match silently never exists, and neither user can ever recreate the moment, because both swipe rows now say "yes" but no match record was emitted. Periodic reconciliation repairs this minutes later at the cost of the notification moment that is the product's core feedback loop; Cassandra lightweight transactions repair it at consensus round-trip cost on every swipe. The composition that avoids both is **pair co-location plus a conditional single-partition operation**: a canonical sorted-pair partition key $(\min(a,b), \max(a,b))$ places both directions of the relationship in one partition, which _enables_ the second swipe to run its reciprocal check-and-emit as one conditional write (a lightweight transaction / CAS batch, or an atomic script such as Redis Lua over the pair) — co-location alone is necessary but not sufficient, because an application-level read-then-write across servers still races even inside one partition.

### 2.2 Candidate Stack and Seen-Item Suppression

Stack generation is a hybrid with a freshness dial. The common case serves a **precomputed, cached stack** (refreshed when only a few candidates remain, e.g. ~150 of 200 consumed, with a TTL under one hour); the overflow case falls back to a real-time indexed query, accepting index lag via CDC. Filters or location changing after caching produce stale candidates — a correctness bug users see immediately, so stack refresh must key on (filter-version, coarse-location) rather than time alone. Already-seen suppression is server-side by default (a contains-check against swipe history); at very large histories a per-user **Bloom filter** trades a bounded false-positive rate (a candidate wrongly hidden) for memory, with the hard constraint that false negatives are forbidden — a candidate shown twice is a visible defect, a candidate hidden once is not. Bloom rebuild cost after cache loss must be budgeted as a background job, not a request-path scan.

Quantitatively, the source material is internally inconsistent (100 vs 200 swipes/user/day at 20M DAU ⇒ ~2–4B swipes/day, ~200–400 GB/day raw at ~100 B/swipe); the invariant to state in an interview is the _shape_ — swipe writes dominate the write budget by orders of magnitude, so the swipe store is optimised for append-and-point-lookup while the match partition is optimised for conditional pair updates, and the two must not share a consistency regime.

---

## 3. LeetCode-Style Online Judge — Executing Untrusted Code

Chat servers ([Module 13 §1](13-canonical-designs-realtime-geo-and-streams.md#1-real-time-messaging-chat--whatsapp)) execute only their own code; GitHub's ephemeral runners ([Module 28 §4](28-canonical-designs-case-studies-iv.md#4-github--distributed-code-hosting-git-storage--ephemeral-cicd)) execute _trusted_ repository code. An **online judge** executes arbitrary user submissions against hidden tests and returns a verdict — the composition is a security system first and a compute system second.

### 3.1 The Sandbox Pool Invariant

User code must never run in the API process: an infinite loop, a memory bomb, or an outbound connection attempt is a denial-of-service against the tier that holds session secrets. The production shape is a **pool of reusable per-language containers** on dedicated worker hosts: read-only code filesystem with an ephemeral output directory, CPU and memory caps enforced by the kernel (cgroups — `technologies/containers` owns the mechanics), a hard wall-clock timeout, no outbound network route, and a seccomp syscall allowlist. Full VMs buy stronger isolation at unacceptable cold-start cost per submission; serverless functions buy managed scaling at the cost of platform resource ceilings and cold starts on the verdict path. Identity discipline follows [Module 26](26-secure-by-design-architecture.md) and `architecture/security-identity`: user IDs come from the authenticated session/JWT and timestamps from the server clock, never from client payloads — a forged submission timestamp is a forged leaderboard entry.

### 3.2 Harness, Async Verdict, and Competition Surge Math

Tests are authored once per problem in a **language-neutral serialized form** (typed inputs — a tree as its level-order array, a graph as an adjacency encoding); a thin per-language harness deserializes, invokes the user's function, and compares outputs. This avoids $L$ test suites for $L$ languages and makes test changes a data change, not a code deploy. At competition scale the synchronous verdict flips **async**: submissions enter a queue, language-container workers drain them, and the client polls a verdict endpoint (the pattern real LeetCode uses). The queue is justified even at low volume because it converts worker crashes into retries instead of lost submissions.

The surge arithmetic is the design's centre of gravity. A 90-minute competition with up to 100k users: 10k concurrent submissions × ~100 tests × ~100 ms conservative test time ≈ $10^5$ CPU-seconds of work per wave; draining one wave in 60 s needs $\approx 10^5 / 60 \approx 1{,}667$ cores. That figure assumes 10k simultaneous submissions (10% of the registered pool), a 60 s drain, and full utilisation with zero overhead; 100k simultaneous submissions would need ~16,667 cores for the same drain. No vertical scale-out survives that curve, which is precisely why the queue, the worker pool, and poll-based verdicts exist. The leaderboard is a sorted-set store updated per accepted submission ([Module 21](21-realtime-gaming-leaderboard.md) owns the mechanics) with clients polling every few seconds — WebSocket push is rejected as over-engineering at this fan-out, with the poll interval shortened adaptively near the deadline.

```mermaid
flowchart LR
    CLI["Candidate Client"] -->|"1. Submit (auth from JWT)"| API["Submission API"]
    API -->|"2. Enqueue (problem_id, language, code_ref)"| Q[("Durable Queue")]
    Q -->|"3. Lease to language pool"| WRK["Container Workers\n(caps, seccomp, no network)"]
    WRK -->|"4. Verdict + score"| RES[("Result Store + Sorted Set")]
    CLI -->|"5. Poll verdict (~5 s)"| API
    CLI -->|"6. Poll leaderboard"| LB["Leaderboard Read"]
    LB --> RES
```

---

## 4. FB Live Comments — The Mega-Stream Regime Switch

Chat ([Module 13 §1](13-canonical-designs-realtime-geo-and-streams.md#1-real-time-messaging-chat--whatsapp)) is symmetric: every participant sends and receives. **Live comments** invert the ratio — posting is a low-rate HTTP POST, but millions of viewers receive each comment, and a single hot stream can exceed thousands of comments per second, a rate no human can read. The design therefore has _three regimes_, and naming the switch between them is the key judgment call.

### 4.1 Regime 1: Co-Located Push (SSE)

For ordinary streams, delivery is server push over **SSE** rather than WebSocket: the workload is one-way (server → viewer), so SSE rides plain HTTP infrastructure, resumes with `Last-Event-ID`, and fails over through standard balancers — at the cost of proxy buffering, per-domain browser connection caps, and harder observability ([Module 03](03-networking-edge-and-cdn-composition.md) owns the mechanics). Naive pub/sub wastes work: every edge server processes every comment for every video. The fix is **viewer co-location**: video IDs hash into a bounded channel set, and an L7 consistent-hash router (or a video→server registry) pins all viewers of one video to one server, so each comment is processed once per interested server. History paging uses cursor pagination on comment ID ([Module 04](04-api-design-data-modeling-and-id-generation.md) owns the mechanics); offset paging duplicates and skips rows under concurrent insert/delete.

### 4.2 Regimes 2 and 3: Sampling, Then Snapshot Pull

When velocity passes a threshold (illustratively ~500 comments/s or ~100k concurrent viewers), push stops being the right requirement: at five thousand comments per second, twenty readable slots are replaced in roughly four milliseconds — about a fifth of a millisecond between successive comments — and faithful delivery is unreadable. **Regime 2 is velocity-adaptive sampling** — keep a fraction calibrated to a human-readable rate (~1–2% at 5,000/s), prioritising followed, verified, and high-reaction authors. **Regime 3 abandons push entirely**: a short recent-comments ring buffer (100–200 entries) is snapshotted to a CDN roughly every second and clients poll and animate it, accepting 1–2 s of delay as _correct_ at that scale. Two details make the switch safe: optimistic local insertion of the viewer's own comment (so read-your-own-write survives CDN delay) and **hysteresis** on the mode-flip threshold (without a dead-band, a stream hovering at the boundary flaps between regimes every few seconds). Reconnect replays a bounded window (~100 comments, ~5 min) from a shared recent-history cache with client-tracked last-seen IDs and dedup on merge — unbounded replay is a self-inflicted thundering herd.

---

## 5. FB Post Search — A Hand-Built Inverted Index

[Module 09](09-search-geospatial-and-specialized-components.md) composes search from Elasticsearch as a component, and inverted-index theory (posting lists, tokenisation) is owned by `architecture/data-systems` Module 03; the interview variant here forbids managed search entirely, so the candidate must build the index — the deltas below are only what changes when there is no engine underneath. The prompt's scale is ~1B users, ~10k posts/s and ~100k likes/s (one post and ten likes per user per day), ~10k searches/s, and ~3.6T posts over ten years (~3.6 PB of metadata at ~1 KiB/post), with a <500 ms median search target and new posts searchable within a minute.

### 5.1 Dual Ordering and the Like-Update Problem

A query-time scan is rejected outright: work per query stays proportional to corpus size no matter how it is sharded. Instead each keyword maintains **two orderings**: append-ordered posting lists for recency and a score-ordered structure for like count — roughly double index storage in exchange for never fetching and sorting every match at request time. The write bottleneck is likes, not posts: updating a score-ordered index on every one of 100k likes/s is the trap. The delta that solves it is **log-scale (powers-of-two) updates**: an entry's indexed score changes only when its like count crosses the next power of two, so update volume per post is $O(\log_2 \text{likes})$ instead of $O(\text{likes})$. Queries take all candidates whose milestone bucket is at least the $K$-th candidate's bucket (the boundary bucket is fetched completely — the re-rank pool can far exceed $2N$ when that bucket is large), fetch exact counts, and re-rank — approximate-then-rerank, with exactness guaranteed by bucket completeness rather than by a fixed over-fetch factor. Batching likes in a short window (e.g. 30 s) helps only viral posts; power-of-two milestones help uniformly liked posts, which is where the volume actually is.

### 5.2 Phrases, Cold Keywords, and Bounded Storage

Phrase queries ("exact phrase") have three options in ascending quality: intersect the two posting lists and verify text (simple, but transfers huge lists and the phrase still may not occur adjacently); index adjacent-word **bigrams** directly (fast, but many more, sparser keys); or index bigrams selectively, using a frequency sketch to admit only frequent pairs. Per-keyword posting lists are length-capped (~1k–10k entries discussed), which bounds storage and **pushing cold keywords out of RAM into blob storage** — a cold query pays the extra fetch, and the index is best understood as a hot-set cache in front of the corpus, not the corpus itself. Identical queries are not personalised (by stated assumption), so short-TTL distributed caching of whole results is safe and is the first read-scaling lever.

---

## 6. Spotify RAP — Point Queries Over a Scan-Optimised Lake

Module 28 §9's Spotify delta covers playback; this is a different Spotify problem. A data lake of Parquet files in object storage is organised for columnar scans (row groups, pages, footers — mechanics owned by `architecture/data-systems` Modules 02 and 12), which is the exact opposite of a single-user point lookup ("show me this user's plays"). The industry-default fix, copying hot data into a priced KV tier, creates a second rationed system of record. Spotify's **RAP (Random Access Parquet)** instead builds an _external, definitive index_ over the untouched files, converting a scan into an index hit plus small ranged reads, without copying the data or rewriting any pipeline. Hello Interview itself warns that the source documents the design and argues its cost case while publishing **no measured production result**; treat the latency figures below as that argument, not as production measurements.

### 6.1 Prune, Then Resolve — Two Different Index Jobs

The query path is a funnel of three filters with different logical strengths. (1) **Bucketing:** files are laid out by $\text{hash}(\text{user-id}) \bmod 1000$ in the path, so a 90-day query over ~1,000 files/day narrows from 90,000 candidate files to ~90 deterministically. (2) **Pruning:** per-file Bloom filters on the user-ID column (plus Parquet's own min/max statistics) prove _absence_ quickly, narrowing ~90 files to the ~12 days the user was probabilistically active (Bloom survivors are a superset of active files; false positives only add work, never remove a true day) — but pruning can only say where data is _not_. (3) **Resolving:** the RAP index records, per key, which file holds the rows (referenced by a compact ordinal), their row positions, and optionally how many there are — the map itself split across shards by key hash — and answers _exactly where the rows are_ in ~constant time. The dependent chain footer → row-group metadata → key scan → page (~4 MB page for a ~100-byte row) collapses to one index lookup plus parallel ranged reads of a few KB.

### 6.2 Write-Side Fixes and the Covering Index

Two read-size problems are fixed on the write side, where they are free. Sorting by key and **starting a new page at every key change** guarantees a page contains one key's rows, so a ranged read touches one small page instead of scanning a mixed page (~20 B/page-break overhead, standard Parquet preserved). And because the index builder already walks every row, it stores compact payload values and ready-made rollups — a row count, summed listening time — inside each index entry as a **covering index**, so some lookups are answered with no storage read at all. Serving-time construction of a second dimension — seller-keyed, say, over buyer-sorted files — is possible without touching the files, but such lookups touch far more of them; merging neighbouring byte ranges hides part of that scatter, never all of it. Index size scales at roughly TB-of-data → GB-of-index, PB → TB, which is why the index itself is bucket-sharded. Object-storage GET latency (30–100 ms class storage, single-digit ms on newer tiers) is the floor the ranges must beat, and is why _fewer, smaller_ reads matter more than raw index speed.

---

## 7. Production Delta: Figma Multiplayer vs Google Docs Editing

[Module 14 §4](14-canonical-designs-transactional-and-staff.md#4-collaborative-editing-google-docs) covers text editing: OT with a central Jupiter server, or sequence CRDTs (RGA/Yjs) for peer-to-peer convergence. **Figma's canvas is neither text nor peer-to-peer** — every edit already flows through one central server, so ordering can be _defined_ by arrival at that server, and the heavyweight machinery exists to serve a topology Figma does not have.

- **Simplified CRDT (server-ordered LWW):** the document is a tree of objects $\text{Map}\langle\text{ObjectID}, \text{Map}\langle\text{Property}, \text{Value}\rangle\rangle$ where every property is a last-writer-wins register _without timestamps_ — "last" means last to reach the server. Concurrent writes to the same property collapse to a single intact value — character-wise blending of two colours is meaningless, so no merge is attempted; writes to different properties both land. This per-property atomicity is exactly right for visual objects, yet it disqualifies the scheme for concurrent prose — a workload Figma explicitly declined to target.
- **Parent-as-property and fractional positions:** identity survives reparenting because the parent link is an ordinary property on the child, written atomically with its sibling position. Sibling order uses fractional positions stored inside $(0,1)$ — 0 and 1 are reserved boundary sentinels, never assigned to elements (insert between 0.25 and 0.5 → 0.375) — with no renumbering storms. Delete+recreate moves lose concurrent edits; parent-as-property preserves them and makes dual-parenting inexpressible.
- **The one invariant LWW cannot enforce is acyclicity:** A-parent-B simultaneous with B-parent-A passes both per-property registers. The centre vetoes any parent assignment that would close a loop, and each client provisionally conceals objects caught in such a loop pending that verdict. Centralisation buys this global check for free — a peer-to-peer CRDT must encode it in the merge rule.
- **One process per document:** all editors of a document connect to a single server process (the design [Cloudflare Durable Objects](../../../technologies/cloudflare/modules/06-durable-objects-and-actor-model.md) later productised). Reconnect is a fresh download plus replay of unacknowledged edits, so a four-hour plane flight and a four-second tunnel traverse identical recovery logic. The trade is explicit: an algorithms problem (convergence without a centre) becomes an operations problem (process-per-document placement, crash recovery with never-two-writers).

Server-ordered LWW also suppresses optimistic-write flicker: incoming changes conflicting with unacknowledged local writes are discarded until the server's echo confirms ordering, instead of overwriting the local edit and then restoring it on ack.

---

## 8. Production Delta: Shopify Inventory Reservations (Redis Counters to a MySQL Pool)

[Module 10](10-contention-inventory-and-financial-correctness.md) teaches TTL holds and `SKIP LOCKED` pools generically. Shopify's production migration (Redis reservation counters + MySQL inventory ledger → all-MySQL) supplies the concrete mechanics, and its failure analysis is the cleanest split-brain quantification in the literature of this pattern: reserve in Redis, then crash before the ledger write, and the unit is hidden-but-unsold; reverse the order and it is sold-but-unreserved. An outbox can only patch the divergence later, and later is exactly when oversold units have already been promised — during a flash sale, that window _is_ the incident.

The replacement keeps one atomicity domain on two tables: `reservation_units` holds individually claimable units (capped at 1,000 rows per item), while `reserved_quantities` aggregates outstanding holds per item as a quantity with an `expires_at` deadline. A reservation for $N$ units claims $N$ distinct pool rows with `SELECT ... FOR UPDATE SKIP LOCKED` inside the same transaction as the ledger deduction, so hot items no longer serialize every buyer on one counter row. Three InnoDB specifics make it work: (1) the predicate columns are part of the primary key (covering index), so a claim locks the unit rows themselves: a single row lock per claimed unit, with no separate index-entry lock; (2) reservation transactions run at `READ COMMITTED`, because `REPEATABLE READ` range locks where the pool runs dry block the replenishment inserts that refill it (`architecture/data-systems` Module 05 owns isolation theory); (3) locks are acquired in one fixed table order everywhere — the canonical-ordering rule [Module 19](19-hotel-reservation-system.md) uses against multi-night deadlocks — breaking ordering deadlocks. The pool is refilled by a background process, and under rush a reservation refills **inline** under a single-refiller lock and retries — latency rises for that buyer instead of rejecting a sale the ledger says is valid.

Expiry in this design is _derived, not swept_: each hold is a dated row, row locks span only the brief claiming transaction rather than the minutes-long hold, and active holds are defined by the predicate `expires_at > NOW()` — provided every claim and read path evaluates that predicate inside the claiming transaction — so capacity returns at the next refill with no timer infrastructure. A sweeper is then garbage collection, not correctness. This shares the predicate-correctness shape of Module 14 §1's seat expiry but with different reclamation (derived here, swept there); Hello Interview's expiry commentary is its own inference, not Shopify's stated design, and is labelled as such.

---

## 9. Production Delta: Slack's Job Queue — a Disk-Bounded Buffer in Front of a Dispatch Layer

[Module 07](07-asynchrony-queues-streams-and-workflows.md) teaches backpressure and dead-letter queues generically; Slack's 2017 incident is the canonical case where an _unbounded-growth in-memory queue deadlocks instead of lagging_. The entire async job system — backlog, dedup index, in-flight list — lived in Redis RAM. A database slowdown lengthened job execution, the backlog grew to `maxmemory`, and then enqueue failed _and_ dequeue failed (moving a job to the processing list needs free memory), so the queue stayed stuck after the database recovered. At peak the system carried >1.4B jobs/day (~16k jobs/s average, ~33k jobs/s peak); the outage was capacity, not durability — enabling Redis persistence would not have helped, because the dataset still had to fit in RAM.

The fix was a **minimum viable change**: keep Redis and its application-visible semantics, and front it with Kafka used strictly as a retention-bounded durable buffer. Two stateless services bridge the halves: Kafkagate accepts enqueues on persistent broker connections and returns an ack from the **leader only**, before replication — an acknowledged-but-unreplicated job is lost if that leader dies, a window the source cluster widened further by running unclean leader election; the tradeoff is safe only for loss-tolerant or idempotent jobs, and JQRelay — one locked instance per topic→cluster pair — writes each job to Redis and commits the Kafka offset **only after the Redis write lands**, retrying indefinitely while Redis is down and re-enqueueing poison jobs back to Kafka. Rebuilding directly on Kafka was rejected because offset-as-position is not per-job state: ack, retry, dedup, and in-flight tracking would all have been new code against unfamiliar delivery semantics. The rollout is the reusable part: load tests at production rates, failure drills (broker loss, forced unclean election, full restart), live traffic written twice — once through a throwaway shadow relay whose output is discarded — with counters at every hop and a one-per-partition-per-minute heartbeat probe, internal-only for weeks, then per-job-type cutover. One gotcha worth naming in interviews: Go and PHP JSON escaping differ (`<`, `>`, `&` vs `/`), so job bytes silently changed between runtimes during migration — serialisation is part of the queue contract.

The transferable rule outlives the implementation: **backlog lives on disk bounded by retention; the fast layer holds only the in-flight dispatch window.** Modern consumer-group queues, managed queues, and durable-execution engines bundle parts of this separation, but the failure mode — burst buffer and dispatch workspace sharing one finite pool — recurs wherever they are fused.

---

## 10. Production Delta: Meta ZGateway — Five Techniques in One Database Proxy

Caches ([Module 05](05-caching-strategies-and-invalidation.md)), batching ([Module 06](06-scaling-reads-writes-and-partitioning.md)), and admission control ([Module 08](08-rate-limiting-load-shedding-and-resilience.md)) are taught as separate mechanisms. Meta's ZGateway composes all of them in one reverse proxy in front of ZippyDB, because >1M internal client machines each minting their own DB connections made the _connection_ the bottleneck: idle connections cost memory, (re)connects cost CPU/auth, and a restart storm queues thundering reconnects ahead of live queries.

| Technique | Bottleneck it removes | Key invariant |
| --- | --- | --- |
| Cross-client connection pooling | Per-app backend pools multiplying idle state at the DB | Clients connect to a few gateway hosts; new clients reuse existing backend connections |
| Batching (distinct keys) | Fixed per-request overhead | Accumulate different keys per shard; flush on timer OR size; lookups stay individual |
| Coalescing (same key) | Repeated identical reads | One in-flight lookup answers all attached callers; needs same-gateway arrival, compatible read requirements, and outstanding-work caps |
| Read-through caching | Repeated reads over time | Retention beyond the in-flight window, per-key fill lock, CDC invalidation (`architecture/data-systems` owns the mechanics) with an agreed staleness bound |
| Per-use-case admission queues | One team's spike starving everyone | Bounded priority queues served in turns under CPU/memory pressure; excess is rejected, callers must back off |

The distinctions that earn marks: **batching ≠ coalescing** (distinct keys sharing one backend request vs identical keys sharing one lookup); coalescing stops helping the moment the lookup finishes, while caching retains it; and every technique trades the first caller's latency for system throughput, so each needs an explicit bound — batch window and in-flight cap, coalescer timeout cleanup, cache staleness bound, queue depth. The framing lesson generalises: diagnose _where_ the shared backend spends resources (connections, repeated reads, or raw overload) before picking a technique, because the five fixes are not interchangeable.

---

## 11. Compact Deltas and Pointers

**Discord message storage (Module 13 §1 colour; schema and ScyllaDB migration already owned there, with the tablet migration in [Module 06](06-scaling-reads-writes-and-partitioning.md)).** Only the operational sequence is new here. Discord fixed traffic _before_ storage: a Rust data-service tier above the store performed **request coalescing** (identical concurrent reads share one in-flight query; finished results are never served, so there is no invalidation problem — deliberately narrower than caching; theory in `architecture/data-systems` Module 09), cutting hot-partition incidents while Cassandra was still primary. The migration then paid for itself in operability (177 → 72 nodes, p99 reads ~40–125 ms → ~15 ms). The pathology worth naming is the **compaction-debt feedback loop** — uncompacted SSTables slow reads, slow reads starve compaction of CPU, the backlog compounds — broken by hand via the "gossip dance" (drain, compact offline, rejoin, replay missed writes, next node). Mechanics stay in [Module 13 §1](13-canonical-designs-realtime-geo-and-streams.md#1-real-time-messaging-chat--whatsapp).

**Precise tumbling Top-K (Modules 09, 13 §4 delta).** Module 09 teaches approximate heavy hitters (Count-Min); the precise contract is different: bounded $K$ (≤1k), tumbling windows anchored to now, shard-local top-$K$ merge is _exact_ under a fixed total tie-break order (the global top-$K$ is always a subset of the union of shard top-$K$s), and sliding windows are maintained by crediting each new minute's batch and debiting the batch from one window earlier. Write volume is cut by micro-batching with a bounded-out-of-orderness watermark (~30 s late-event tolerance against a ≤1 min freshness budget; watermark mechanics in [Module 09 §4.2](09-search-geospatial-and-specialized-components.md#42-lambda-vs-kappa-architecture-and-watermark-reconciliation) and [Module 13 §4](13-canonical-designs-realtime-geo-and-streams.md#4-ad-click-aggregator--real-time-top-k)) before any sketch is considered; sketches enter only when the precise maintenance cost is proven, not assumed.

**Vector stores index maintenance (data-systems delta).** Theory (HNSW, IVF, quantisation, the post-filter anomaly) is owned by `architecture/data-systems` Module 03 and verified there. The operational delta worth one paragraph in any ANN design: inserts degrade graph/cluster quality over time, updates are delete+insert with soft-deleted vectors lingering until rebuild, so production systems merge a small **hot index** into a **cold index** by periodic rolling rebuilds — and an embedding-model change invalidates every stored vector (version the embedding space; rebuild is an $O(N)$ re-embedding job, not a migration).

**Already covered — pointers, deliberately not duplicated.** Temporal's deterministic replay, durable timers/signals, and sticky execution: [Module 07 §7](07-asynchrony-queues-streams-and-workflows.md#7-durable-workflow-engines-temporal). TSDB Gorilla compression and downsampling tiers: [Module 11](11-reliability-slos-observability-and-dr.md). API-gateway surface and L4/L7 placement: [Module 03](03-networking-edge-and-cdn-composition.md) and `architecture/networking`. Redis/Elasticsearch/Kafka/Cassandra/DynamoDB mechanics: `technologies/redis`, `technologies/elasticsearch`, [Module 18](18-distributed-message-queue.md), [Module 16](16-distributed-key-value-store.md), `technologies/aws`. Delivery-phase timings, the 8-item NFR checklist, and estimate-only-at-decision-points: [Module 01](01-framing-requirements-and-delivery.md).

---

## 12. Then vs. Now (2017–2026)

| Domain | Legacy Approach | Modern Standard (2026) | Why It Changed |
| --- | --- | --- | --- |
| Reservations | Redis counter + separate ledger, reconciled after divergence | Co-located bounded pool with derived expiry (§8) | The split-brain window is unsellable during flash sales; one atomicity domain removes it |
| Collaborative editing | General OT/CRDT for every document type | Server-ordered simplified CRDT when a centre already exists (§7) | Arrival order replaces timestamps/tombstones; the global invariant (acyclicity) becomes a server check |
| Job queues | Entire queue state in RAM | Disk-bounded log buffer in front of a dispatch layer (§9) | In-memory overload deadlocks; retention-bounded backlog degrades to lag |
| Lake point queries | Copy hot slices into a priced KV tier | External definitive index over immutable files (§6) | A second rationed copy costs more than the index that resolves rows in place |
| Live commentary | Push everything to everyone, always | Regime switch: co-located push → sampling → CDN snapshot (§4) | Past readable velocity, faithful delivery is the wrong requirement |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The write path revalidates drive time against the same stale cache it was meant to distrust**

- **Naive assumption / failure mode:** §1.2's safety argument — browsing may overstate availability but the leader re-checks before committing — is implemented by re-running the proximity check on the leader using the travel-time service's cached answers.
- **Mechanism and observable signal:** A bridge closure invalidates cached travel times for minutes, so both the optimistic-radius prune and the leader re-check consume the same stale 12-minute figure and the serializable transaction happily commits an undeliverable multi-centre basket — observable as committed orders whose realised drive time breaches the one-hour promise, surfacing only at courier assignment failure downstream.
- **Production practice and trade-off:** Bound travel-time cache freshness well inside the promise slack on the write path (or bypass cache for the committing re-check) and alert on realised-versus-promised drive time — the trade-off is added order-path latency on cache misses against availability that is truthful at browse time but false at commit time.

**Case 2: Synchronised verdict polling manufactures its own deadline spike**

- **Naive assumption / failure mode:** Shortening the poll interval near a competition deadline (§3.2) uniformly improves verdict latency, so every client polls verdict and leaderboard endpoints on the same fixed cadence.
- **Mechanism and observable signal:** Thousands of clients submitted within the same wave wake on aligned poll boundaries, converting a steady-state read load into a periodic thundering herd against the submission API even though the sorted-set leaderboard itself is cheap — observable as API requests-per-second oscillating at the poll period with errors concentrated at deadline minus five minutes.
- **Production practice and trade-off:** Jitter each client's poll interval by a hash of user id, back off exponentially while pending, and snapshot the leaderboard behind a short-TTL cache — the trade-off is per-client verdict latency variance against destroying the API tier with synchronised politeness.

**Case 3: The optimistic own-comment collides with its own CDN snapshot**

- **Naive assumption / failure mode:** Regime 3 (§4.2) merges the viewer's optimistic local comment with the one-second CDN snapshot by position, assuming the snapshot copy and the local copy dedupe themselves.
- **Mechanism and observable signal:** When snapshot lag exceeds the merge window, the same comment (no shared mutation identifier echoed into the snapshot) appears twice — once local, once server — and a subsequent delete flickers it out and back as snapshots refresh — observable as duplicate own-author comment rate in client telemetry concentrated on high-velocity streams.
- **Production practice and trade-off:** Echo a client-generated mutation id into the posted comment and merge optimistic and snapshot copies on that id (union, never positional) — the trade-off is carrying client ids through the ring buffer into every snapshot against a visible duplication defect on the one comment every viewer checks first: their own.

## Expert and Niche Boundary Cases

- **Fractional positions exhaust their gap — Trigger:** repeated inserts between the same two siblings in §7 halve the interval until binary floating point cannot represent a midpoint strictly between neighbours. **Observable signal:** order writes begin rejecting or silently co-locating siblings after dozens of inserts into one gap. **Blast radius:** one heavily edited subtree's ordering, then collaborative edits on it. **Decision/containment rule:** renormalise the sibling range (a background rebalance of that parent's positions) before precision runs out, and treat renumbering as a rare batch operation. Proof: non-executable — repeated-insert midpoint exhaustion has no runtime model in `examples/`; related baseline (not proof): its test `negative: fractional positions require ordered bounds; 0 and 1 are boundary sentinels only` asserts `fractionalBetween(0.25, 0.5)` equals `0.375` and rejects unordered or out-of-range bounds only.
- **Pool cap below peak concurrent holds — Trigger:** a viral item's concurrent reservations exceed the 1,000-row pool cap in §8 while the ledger still shows free stock. **Observable signal:** reservation rejections rise with `available` quantity positive in the aggregate table, a mismatch only visible by joining the two. **Blast radius:** lost sales on exactly the highest-demand items. **Decision/containment rule:** size the pool from measured peak active holds per item (with headroom) and alert when active holds approach the cap. Proof: non-executable — the 1,000-row pool cap mismatching a positive aggregate `available` quantity has no runtime model in `examples/`; related baseline (not proof): its test `negative: rejects non-positive quantities and cap overflow claims` asserts a claim quantity exceeding a small pool's cap returns `null`, not the pool-versus-ledger mismatch.
- **Bucket skew defeats the RAP prune funnel — Trigger:** hash(user-id) modulo 1000 (§6.1) concentrates a celebrity cohort into one bucket, so per-query candidate files stay far above the ~90-file expectation. **Observable signal:** files scanned per point query p95 diverges sharply between ordinary users and the hot bucket. **Blast radius:** ranged-read latency and cost for the bucket's users only. **Decision/containment rule:** split hot buckets by a second hash character at layout time rather than rehashing the whole lake. Proof: non-executable — celebrity bucket skew has no runtime model in `examples/`, whose test `narrows 90k candidate files to 90 by bucket and ~12 by activity` calls `rapPruneChain(1000, 90, 1000, 12)` with hardcoded uniform-bucket inputs and asserts `90` then `12` candidates.
- **Bloom rebuild at swipe-history scale — Trigger:** the seen-item Bloom filter of §2.2 is lost with a cache node and rebuilt by scanning full swipe history on the request path. **Observable signal:** rebuild duration and a transient spike in already-seen candidates (or wrongly hidden ones if the rebuilt filter is undersized for current history). **Blast radius:** every user whose filter is rebuilding, compounding a cache incident into a product defect. **Decision/containment rule:** rebuild asynchronously from the swipe log in the background, size for current cardinality with headroom, and serve the exact contains-check while rebuilding. Proof: non-executable — Bloom-filter loss and full swipe-history rebuild on the request path have no runtime model in `examples/`; see [§2.2 Candidate Stack and Seen-Item Suppression](#22-candidate-stack-and-seen-item-suppression) for the candidate-stack mechanism this case stresses.

## Continuity

- **Previous module:** [Module 30: Design Vocabulary II](30-design-vocabulary-ii-product-interface-ux.md) supplies the presence, polling, and perceptual vocabulary that §4's regime switch exercises at production scale.
- **Next module:** [Module 32: From a Commit to Production, Through an Incident, to Its Causes](32-delivery-incidents-and-causes.md) follows one change to such a design through its release, an outage and the review.
- **Study path:** [STUDY-PATH.md — Stop 7 practice shelf](../STUDY-PATH.md#stop-7-practice-shelf-by-archetype) places this module on the **Case studies and production deltas** archetype route; its mastery-ladder row is in [§2.2](../STUDY-PATH.md#22-practice-shelf-modules-19).
- **Cross-track ownership:** [containers · Module 12 §3: System Call Filtering via Seccomp](../../../technologies/containers/modules/12-security-and-supply-chain.md#3-system-call-filtering-via-seccomp-seccomp2) owns seccomp mechanics for the judge sandbox in §3; this module adds only the pool, harness, and surge composition around it.
- **Cross-track ownership:** [distributed-systems · Module 11 §1: Strong Eventual Consistency (SEC) and the Semilattice Axioms](../../../architecture/distributed-systems/modules/11-conflict-free-replicated-data-types-crdts.md#1-strong-eventual-consistency-sec-and-the-semilattice-axioms) owns CRDT formalism behind §7; this module adds only the server-ordered simplification Figma's topology permits.
- **Cross-track ownership:** [data-systems · Module 03 §2: Inverted Indexes and Text Retrieval: TF-IDF and BM25](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#2-inverted-indexes-and-text-retrieval-tf-idf-and-bm25) owns inverted-index theory behind §5; this module adds only the hand-built dual ordering under a no-managed-search constraint.

## Interview Drill

### 1. A customer can see an item as available from two nearby dark stores combined, but neither store alone has the full basket. How do you model availability and ordering so the basket never partially commits?

<details><summary>Model Answer</summary>

Availability is a union: for each catalogue item, sum physical inventory over every centre that passes the drive-time check for the customer's location (optimistic-radius prune in memory, then travel-time verification on survivors). Ordering co-locates orders and inventory in one regional relational store and runs check-plus-decrement-plus-insert as one serializable transaction on the leader; any shortfall fails the whole basket. Reads may lag on replicas/cache, but the write path re-validates proximity and stock on the leader, so stale browsing availability can never produce an undeliverable order (§1).

</details>

### 2. Two users swipe "yes" on each other within the same second and no match is created. What failed, and what partition design prevents it structurally rather than by repair?

<details><summary>Model Answer</summary>

Each transaction read the other's swipe row before the other's write replicated, so both completed without observing the reciprocal swipe — a read-before-write race under eventual consistency, silent because no error path exists. The structural fix is pair co-location _plus_ a conditional single-partition write: a canonical sorted-pair partition key $(\min(a,b), \max(a,b))$ puts both directions in one partition, enabling check-reciprocal-and-emit as one conditional operation (lightweight transaction/CAS or an atomic script, with retry). Co-location alone is necessary but not sufficient — an application-level read-then-write still races. Reconciliation jobs repair after the fact; the conditional write prevents (§2).

</details>

### 3. Why must user submissions never execute in the API process of an online judge, and how do you size the worker pool for a competition surge?

<details><summary>Model Answer</summary>

User code is adversarial by assumption: infinite loops, memory bombs, and outbound connections in-process DoS the tier holding session authority. Submissions run in reusable per-language container pools with cgroup CPU/memory caps, hard timeouts, no network route, a read-only code filesystem, and a seccomp allowlist; results return asynchronously via a queue and a polling verdict endpoint. Sizing is surge arithmetic, not average load: 10k concurrent submissions × ~100 tests × ~100 ms ≈ $10^5$ CPU-seconds per wave, so draining in 60 s needs ~1,667 cores — which is why the queue and pool exist (§3).

</details>

### 4. A live stream generates 5,000 comments per second. Why is faithful push delivery the wrong requirement, and what replaces it?

<details><summary>Model Answer</summary>

At five thousand comments per second, a readable twenty-comment window is replaced in about four milliseconds; no viewer can read faithful delivery, so the requirement itself changes. Delivery switches regime: first velocity-adaptive sampling calibrated to a readable rate (prioritising followed/verified/high-reaction authors), then — past the mega-stream threshold — a pull model where a 100–200 entry ring buffer snapshots to a CDN every second and clients poll it, accepting 1–2 s delay. Optimistic local insertion preserves read-your-own-write, and hysteresis on the threshold prevents mode flapping (§4).

</details>

### 5. Without a managed search engine, how do you keep like-count updates from becoming the write bottleneck of a post search index?

<details><summary>Model Answer</summary>

Maintain dual orderings per keyword (append order for recency, score order for likes), but update the score ordering only at powers-of-two like-count milestones, so per-post index writes are $O(\log_2 \text{likes})$ instead of $O(\text{likes})$. Queries fetch every candidate in milestone buckets at or above the $K$-th candidate's bucket (boundary bucket complete), fetch exact counts for that pool, and re-rank it — exact answers from an approximate ordering, with the pool size data-dependent rather than a fixed ~2$N$. Phrase queries use selectively admitted bigrams, and cold keywords demote from memory to blob storage behind posting-list caps (§5).

</details>

### 6. What is the difference between pruning and resolving in lake point queries, and why does the distinction matter for cost?

<details><summary>Model Answer</summary>

Pruning (bucket layout, Bloom filters, min/max statistics) proves absence — it eliminates files, but the surviving files must still be opened and scanned. Resolving (the external RAP index) maps the key to exact file ordinals and row numbers, so the read is one index hit plus small ranged reads. The 90-day single-user funnel 90,000 files → 90 (bucket) → ~12 (Bloom) still ends in scans; the definitive index ends it at resolution, and key-change page breaks plus covering entries shrink what little is read (§6).

</details>

### 7. Figma rejects both OT and full CRDTs. What property of its architecture makes a simplified CRDT sound, and which invariant still needs the server?

<details><summary>Model Answer</summary>

Every edit already flows through one central server, so arrival order at that server defines "last" — per-property LWW registers need no timestamps, tombstones, or merge metadata, because there is no centre-less topology to converge without. The invariant per-property LWW cannot express is tree acyclicity (A-parent-B simultaneous with B-parent-A), so the server rejects cycle-forming parent updates while clients optimistically hide cycled objects. One process per document trades the convergence problem for an operations problem (§7).

</details>

### 8. Why did Shopify's Redis-counter + MySQL-ledger design oversell, and what three InnoDB details make the single-store pool version work?

<details><summary>Model Answer</summary>

Reserve and ledger lived in two systems with no shared atomic commit: a crash mid-sequence leaves stock that looks sold yet is free, or stock already sold yet still offered — and any repair runs behind an oversell window. The pool design claims distinct rows with `SKIP LOCKED` inside the ledger transaction. It works because (1) a covering primary key makes each claim take one table-row lock instead of index-plus-row; (2) `READ COMMITTED` drops the gap locks that would block pool replenishment at the empty-range boundary; (3) a fixed lock-acquisition order breaks ordering deadlocks. Expiry is derived from the predicate `expires_at > NOW()` as long as every claim/read path enforces it inside the claiming transaction, so no sweeper sits on the correctness path (this derived-expiry reading is Hello Interview's inference, not Shopify's stated design — §8).

</details>

### 9. Slack's job queue "deadlocked" rather than merely lagging. What fused resource caused it, and what does commit-after-write in the relay protect?

<details><summary>Model Answer</summary>

Burst buffer (backlog) and dispatch workspace (in-flight list) shared one finite RAM pool: at `maxmemory`, enqueue failed and dequeue also failed because moving a job to the processing list needs free memory — so recovery of the slow database could not drain the queue. Putting a disk-bounded Kafka buffer in front separates backlog from dispatch. The relay commits its Kafka offset only after the Redis write lands (retrying indefinitely while Redis is down), so a relay crash redelivers instead of losing jobs; committing first would convert every relay crash into silent job loss (§9).

</details>

### 10. "Batching" and "coalescing" are both described as sharing work in a database proxy. What exactly differs, and what bound does each require?

<details><summary>Model Answer</summary>

Batching shares one backend _request_ across distinct keys (lookups stay individual; fixed overhead and rate-limit budget are amortised) and requires a timer-or-size flush bound plus an in-flight cap. Coalescing shares one _lookup_ across identical keys (callers arriving mid-flight attach and share the result) and requires outstanding-work caps and timeout cleanup, or a slow backend accumulates waiters without bound. Coalescing helps only while the lookup is in flight; read-through caching is coalescing plus retention with a per-key fill lock and a CDC staleness bound (§10).

</details>

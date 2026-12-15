# Hello Interview batch A — core concepts and four breakdowns (working notes)

Scope: paraphrased research notes only, no prose copied beyond short technical terms. Dispositions are hypotheses grounded in the module list in `architecture/system-design/README.md` (modules 01–30) and the system-design / data-systems / distributed-systems / networking rows of `.agents/OWNERSHIP.md`; they do not claim the full text of an existing module was re-read. A “delta” below therefore means “check the owning module for this point before treating it as a gap”.

## 1. Networking Essentials

URL: https://www.hellointerview.com/learn/system-design/core-concepts/networking-essentials

Core claims (paraphrased):

- Three layers matter for design interviews: IP routing/addressing, transport, application protocols; lower layers hide wire and routing detail from applications.
- Follow one browser request end to end: name resolution, connection setup, request/response, connection teardown; connection state and setup cost are usually invisible until persistent-connection designs.
- Default transport assumption is the reliable, ordered, flow- and congestion-controlled option; the connectionless, unordered, best-effort option is for loss-tolerant, latency-sensitive traffic such as live media, games, voice, telemetry, and name lookups.
- Modern stream/multiplexed protocols are presented as an evolution of the reliable transport rather than the usual interview default.
- Application protocols are easier to change than kernel-resident lower layers; the web protocol is stateless request/response, with methods, status classes, headers, and body.
- Public APIs default to resource-oriented HTTP/JSON; flexible client-driven fetching suits GraphQL mainly when client needs diverge; binary typed RPC over HTTP/2 suits internal service calls. Do not optimise protocol choice before larger bottlenecks.
- Server push over one HTTP response stream suits one-way updates; full-duplex persistent sockets suit high-frequency two-way exchange, but only when the whole path supports the upgrade and stateful-connection cost is justified.
- Peer-to-peer media needs signalling, NAT discovery, and often a relay fallback; most collaborative-document designs still need a coordinating server, so peer transport is mainly for calls/conferencing in interviews.
- Load can be spread by the client from a registry/name system or by a dedicated balancer. The dedicated path adds a hop but updates quickly. Transport-layer balancing preserves a connection to one backend; application-layer balancing terminates and creates connections and can route on request content.
- Put data and compute near users: edge caching for largely static/global content, regional partitioning where demand is inherently local.
- Treat the network as failure-prone: bounded waits, repeated attempts with growing randomised delays, safe repetition of writes, and fast rejection of calls to a failing dependency.

Quantitative numbers/assumptions stated:

- Header-size contrast: 8 bytes for the connectionless transport versus 20–60 bytes for the reliable one.
- Encoded example: same small record shown as 40 bytes in JSON versus 15 bytes in binary protobuf form; an external benchmark is cited for up to a 10× RPC throughput claim.
- Physics example: roughly 5,600 km New York–London round trip at about 200,000 km/s in fibre, giving a theoretical propagation floor near 56 ms, contrasted with under 1 ms locally and over 80 ms transatlantic in practice.
- Hardware balancers are said to reach hundreds of millions of requests per second; no sizing model for a specific system is given.

Pitfalls/failure modes named:

- Trusting request-body identity fields without server-side validation, even over encrypted transport.
- Choosing the fast lossy transport for browser clients that lack support, or without a fallback path.
- Adopting persistent sockets without justification; proxies, firewalls, and balancers in the path may not support them.
- Long-lived server-push connections being closed by servers, balancers, or middleboxes; some networks buffer streamed chunks.
- Synchronised retries amplifying an outage; repeated non-idempotent writes causing duplicate effects such as double charging.
- Recovery being prevented when retries and users overwhelm a restarting dependency.
- Placing web/UI compute far from its database, so every query pays wide-area latency.

Terminology candidates:

- session traversal / NAT traversal, signalling server, client-side load balancing, dedicated load balancer, health check, exponential backoff with jitter, circuit breaker states, regional partitioning / data locality.

YouTube:

- No video URL or ID in the fetched markdown. A generic walkthrough call-to-action is present, but no specific video can be identified from the markdown.

Hypothesised disposition:

- Primary owner per ownership registry: `architecture/networking` for TCP/IP, UDP, DNS, TLS/QUIC, HTTP versions, WebSockets/gRPC, CDN and layer-4/7 balancing. `architecture/system-design` module 03 owns the composition (edge, CDN, HTTP variants, push transports, gateways), module 04 the API-style choice, and modules 12–14/17/23/28 specific uses such as chat, maps, nearby-friends, and conferencing.
- Genuine delta: probably none as a topic. Possible small interview-framing additions to check in module 03/28: server-push buffering and reconnect-with-last-id behaviour, signalling/STUN/TURN as an interview simplification, DNS rotation and gossip-fed client-side balancing, and a warning against unjustified persistent sockets.

## 2. API Design

URL: https://www.hellointerview.com/learn/system-design/core-concepts/api-design

Core claims (paraphrased):

- Default to resource-oriented HTTP APIs; use a single-endpoint query language when clients genuinely need different shapes, and action-style RPC for internal, performance-sensitive service calls.
- Model nouns (the domain entities) rather than verbs; required relationships belong in the path, optional filters in query parameters, and created/updated payloads in the body.
- Semantics matter: safe retrieval; creation is not repeatable by nature; full replacement is repeatable; partial update repeatability depends on the operation; deletion leaves the same end state on repetition.
- Responses combine a status class with a body; interviewers mainly check the client-error versus server-error distinction.
- Nine judging principles are framed for interviews: resources over actions, consistency, least surprise, stateless requests, retry safety, pagination of unbounded lists, secure-by-default endpoints, non-breaking evolution, and actionable errors. Principles should justify choices in passing, not be recited.
- Pagination can count from the start or resume from a cursor for the last returned record. The counting form is simple but shifts under inserts; the cursor form is stable under inserts but awkward for jumping to a numbered page.
- Filtering and sorting are query-parameter conventions and must use the same names across endpoints.
- For operations where repetition would duplicate an effect, the client supplies a per-operation key; the server stores the first result and replays it for a repeated key.
- Errors should have one envelope everywhere: a stable machine-readable code plus a human message.
- Versioning choices are explicit path versioning versus header versioning; path versioning is recommended for interview clarity.
- Authentication establishes who is calling; authorisation checks this caller against this resource. Application keys suit controlled/server-to-server callers; signed user tokens suit user sessions because any service can verify them without a shared session store. Roles map users to permitted actions.
- Throttling is normally enforced at the gateway or middleware and signalled with the too-many-requests status.

Quantitative numbers/assumptions stated:

- Illustrative endpoint state: a list that works at 50 rows in development but fails at 5 million in production; a page-size cap is urged (the example of a client asking for 100,000 items is given as a hazard).
- GraphQL hazard illustration: 100 parent objects can become 101 database queries in one query versus 2 with batching.
- Illustrative throttle figures only: 1,000 requests/hour per authenticated user, 100/hour per unauthenticated address, 10 booking attempts/minute for an endpoint.
- Process assumption: keep the API portion to about 5 minutes of an interview.

Pitfalls/failure modes named:

- Action-named endpoints and inconsistent parameter names across endpoints.
- Retry of a create/payment operation without a deduplication key, producing duplicate bookings or charges.
- Unbounded list responses and uncapped page sizes.
- Breaking older mobile clients by renaming/removing/redefining fields.
- Treating a success status as an error carrier, or returning errors in inconsistent shapes.
- GraphQL resolver fan-out (the N+1 pattern) and field-level authorisation complexity.
- Spending interview time perfecting API detail instead of reaching the harder design problems.

Terminology candidates:

- idempotency key, cursor pagination, keyset pagination, consistent error envelope, URL versioning vs header versioning, principle of least surprise, secure by default (API sense), role-based access control.

YouTube:

- No video URL or ID in the fetched markdown; only a generic walkthrough call-to-action.

Hypothesised disposition:

- Primary owner: system-design module 04 (REST/gRPC/GraphQL choice, offset versus keyset pagination, idempotency keys, versioning, storage selection) with module 26 owning the secure-by-design treatment (auth taxonomy, token custody, RFC 9457 problem details, API defence layers) and `architecture/security-identity`/`architecture/networking` owning the underlying identity and HTTP mechanics. Module 08 owns the rate-limiting algorithms behind the gateway mention.
- Genuine delta: small at most. Worth checking module 04/26 for the explicit nine-principle interview checklist, the required-path versus optional-query rule, uniform filter/sort naming (including descending-sort convention), and a page-size cap. No new topic.

## 3. Data Modeling

URL: https://www.hellointerview.com/learn/system-design/core-concepts/data-modeling

Core claims (paraphrased):

- Interview scope is a workable schema tied to requirements, not a full normalisation exercise: name core entities early, then sketch fields, keys, relationships, indexes, and possible partitioning alongside the database component.
- Default to a relational database unless requirements clearly point elsewhere; choosing an exotic store to impress is itself a smell.
- Relational tables fit stable entities and ad-hoc joins, and give atomic multi-row guarantees for money/inventory correctness. At scale they still rely on replicas, pooling, caching, and possibly sharding; “does not scale” is treated as overstated.
- Document stores fit frequently changing or deeply nested records by embedding; the cost is whole-document updates and duplicated/denormalised data.
- Key-value stores fit exact-key lookups (cache, sessions, flags, hot paths) and are normally paired with a durable source of truth rather than replacing it; modelling becomes flat, duplicated copies per access pattern.
- Wide-column stores fit append-heavy and time-series workloads keyed by an entity plus time, with deliberate duplication per query pattern.
- Graph stores are argued to be almost never the interview answer: even graph-flavoured products model core relationships relationally, and specialist operations add cost.
- Schema decisions should be traced to three drivers: data volume, access patterns, and consistency needs. API endpoints are the source of the access patterns to support.
- Use stable system-generated identifiers rather than mutable business attributes as primary keys. State one-to-many, many-to-many, and one-to-one relationships; one-to-one often signals tables that should merge. Referential checks and constraints protect integrity but tax writes, and are sometimes dropped at very large scale in favour of application checks.
- Index the columns the hot endpoints actually filter or sort by, including composite indexes that match a query shape.
- Start normalised (each fact stored once) to avoid update anomalies; denormalise narrowly for read-heavy aggregates, audit snapshots, or search-like reads, or put a denormalised view in a cache in front of a clean source of truth.
- When sharding becomes necessary, shard by the dominant access pattern so common queries touch one shard. Time-range sharding is warned against for writes because current writes concentrate on the newest shard; cross-shard reads are the expensive case to design away.

Quantitative numbers/assumptions stated:

- None stated as a capacity model. Only illustrative small tables and qualitative scale words (millions of users/posts).

Pitfalls/failure modes named:

- Complex multi-table joins becoming performance traps under reporting-style queries.
- Denormalised copies drifting when an update misses copies (example: a renamed user left stale on every post row).
- Orphaned rows when referential integrity is absent or unenforced.
- Picking a shard key that forces frequent cross-shard queries, or a time key that creates a write hotspot.
- Over-normalising or over-denormalising before the access pattern is known.

Terminology candidates:

- access pattern, system-generated primary key, referential integrity, composite index, normalisation vs denormalisation, shard key aligned to query pattern.

YouTube:

- No video URL or ID in the fetched markdown; only a generic walkthrough call-to-action.

Hypothesised disposition:

- Primary owner per ownership registry: `architecture/data-systems` (data models, relational algebra/normal forms, SQL-vs-NoSQL matrix, indexing theory, replication/sharding/CDC mechanics). System-design module 04 owns access-pattern-driven store selection and ID generation as design composition, and module 06 owns shard-key choice and partitioning trade-offs.
- Genuine delta: essentially none. Possible interview-heuristic additions to check: “default to Postgres unless signalled otherwise”, “graph database almost never”, drop-foreign-keys-at-scale trade-off, and “denormalised shape belongs in cache, source of truth stays normalised”.

## 4. Caching

URL: https://www.hellointerview.com/learn/system-design/core-concepts/caching

Core claims (paraphrased):

- Caching is introduced only after naming a measured bottleneck (read volume, expensive computation, database CPU, or a latency target); the story should be bottleneck, what to cache, pattern, eviction/expiry, then failure handling.
- Placement options: a shared external in-memory store (the interview default), edge servers close to users for media and other cacheable responses, client/device storage with weaker freshness control, and in-process memory for tiny, hot, rarely changing values. In-process reads avoid a network hop but are unshared and can diverge between instances.
- Patterns: lazy population on miss (default); cache-managed reads where the cache fetches on miss; synchronous write-through where the write completes only after both stores update; asynchronous write-back where the cache flushes later. Write-through still has a dual-write divergence risk and can pollute the cache; write-back risks loss on cache crash.
- Eviction/expiry: recency-based, frequency-based (sometimes approximated), insertion-order, and per-entry time-to-live combined with a capacity policy. Time-to-live is the freshness bound, not by itself a capacity policy.
- Expiry of a popular entry can synchronise many misses onto the database; mitigations named are allowing one rebuild while others wait, and refreshing hot entries before expiry when expiry is time-based.
- Staleness after writes is handled by deleting on write, by short expiry where delay is tolerable, or by accepting eventual convergence for feeds/metrics-style data.
- A single extremely popular entry can overload one cache node despite a healthy overall hit rate; mitigations are replicating the entry, keeping a process-local copy, and throttling abusive callers.
- If the cache itself fails, traffic falls back to the database; protections named are circuit breaking and a small process-local last-resort layer.

Quantitative numbers/assumptions stated:

- Latency contrasts: profile read about 50 ms from disk-backed database versus about 1 ms from memory (framed as a 50× improvement); a transoceanic origin fetch at 250–300 ms versus 20–40 ms from a nearby edge.
- Worked interview illustrations: 10M daily users × 20 requests/day = 200M reads, 20–50 ms queries dropping under 2 ms cached; a 200 ms personalised-feed computation cached for 60 s and served in about 1 ms; database CPU at 80% at peak with caching cutting load by 70–80%; sub-10 ms API target against 30–50 ms database queries; 500 profile queries/second at 30 ms each as a bottleneck example; a 10-minute profile lifetime in the pattern walkthrough; a 60-second homepage lifetime expiring at a fixed clock time as the stampede example.

Pitfalls/failure modes named:

- Cache stampede / thundering herd on expiry of a popular entry, with cascading database overload.
- Stale reads because the database is written before the cache entry is refreshed (profile-picture example).
- Hot-key overload of one node/shard.
- Cache-node failure removing the shield and concentrating load on the database.
- Write-back data loss if the cache crashes before flushing; write-through cache pollution and dual-write divergence; in-process copies diverging across instances.

Terminology candidates:

- cache-aside, read-through, write-through, write-behind/write-back, request coalescing (single-flight), cache warming, cache stampede, hot key, in-process cache, client-side cache.

YouTube:

- No video URL or ID in the fetched markdown; only a generic walkthrough call-to-action.

Hypothesised disposition:

- Primary owner per ownership registry: `architecture/data-systems` for caching theory (patterns, LRU/LFU/W-TinyLFU, TTL, CDC-driven invalidation, coalescing, stampede). System-design module 05 is the composition owner and is deeper than this page (more patterns, jittered expiry, probabilistic early refresh, stale-while-revalidate serving, stale-write race and lease-based fix, hot-key mitigation, Redis command pitfalls). `technologies/redis` owns the realisation; module 03 owns CDN composition.
- Genuine delta: none expected at topic level. Smallest candidates to verify in module 05: the in-process cache as an explicitly named interview layer for config/flags/hot values, client-side cluster-metadata caching, and the “introduce caching only after quantifying the bottleneck” delivery script.

## 5. Sharding

URL: https://www.hellointerview.com/learn/system-design/core-concepts/sharding

Core claims (paraphrased):

- Terminology: splitting rows/columns inside one instance is partitioning; spreading subsets across machines is sharding. Interviewees should state which they mean rather than fight over the word.
- Shard choice has two parts: the shard key (grouping field) and the distribution rule (range, hash, or directory lookup).
- A good key has many distinct values, spreads evenly, and matches the dominant query scope, ideally so common queries hit one shard. Boolean-ish keys cap the shard count; popularity-skewed keys (one country, premium flag) unbalance shards; a creation-time key piles all current writes onto the newest shard.
- Range assignment is simple and supports range scans, and can fit multi-tenant ID allocations, but real traffic rarely spreads evenly over ranges.
- Hash assignment spreads new keys evenly and is the default assumption, but changing the divisor remaps almost everything; consistent placement (next page) bounds movement.
- Directory assignment (stored key-to-shard mapping) is the most flexible, including isolating a celebrity tenant, but adds a lookup to every request and makes the directory a critical dependency.
- Hot spots persist even with even key spread when one entity is inherently far hotter than the rest; options named are dedicated shards for hot tenants, compound keys that spread one entity over time, and automatic split/migrate of oversized ranges in some products (with operator-driven resharding contrasted for another).
- Cross-shard queries fan out, wait for all shards, and merge locally; the cost grows with shard count. Mitigations are caching the aggregate, denormalising related data together, precomputing in background, or accepting the fan-out only for rare/admin queries.
- Cross-shard atomic transactions lose single-database guarantees. Coordinated commit is slow and fragile; the preferred designs are keeping an entity and its related rows on one shard, compensating-step sagas when coordination is unavoidable, or accepting brief divergence.
- Modern managed/open systems hide most mechanics, but not identically: token-ring partitioning with virtual nodes in one family, internal hash partitioning with automatic split/merge in another, range chunks over the key (or its hash) with a background balancer in another. Sharded SQL layers and cloud distributed SQL also exist; naming the product and key is usually enough in an interview.
- Delivery advice: prove a single instance is insufficient with capacity maths first; premature sharding is called out as the most common interview mistake.

Quantitative numbers/assumptions stated:

- Single-instance ceiling example: a large managed relational service maxing around 256 TiB.
- Partitioning example: a 500-million-row, 2 TB orders table where only the relevant partition should be scanned.
- Illustrative sizing: 500M users × 5 KB each = 2.5 TB on one instance, with a 10× growth trigger; 50K writes/second and 100M daily users as example thresholds where one instance is argued insufficient.
- Fan-out illustration: a global top-10 over 64 shards costs 64× the calls/latency, cacheable for about 5 minutes; starting a design at 64 shards is suggested as headroom.
- Celebrity shard illustrated at about 1,000× a normal entity’s traffic.

Pitfalls/failure modes named:

- Low-cardinality or skewed shard keys; time-ordered keys creating a perpetual write hotspot.
- Resharding storms when the hash divisor changes (modulo remapping).
- Directory service as a single point of failure and per-request latency tax.
- Hot shard negating the benefit of added machines; global queries forced into scatter-gather with local merging.
- Cross-shard consistency holes: order-created-but-inventory-not-decremented style partial effects under naive locking/coordination, and stuck coordinated transactions when a participant or coordinator fails.
- Introducing sharding before capacity maths justifies it.

Terminology candidates:

- shard key, range/hash/directory-based sharding, horizontal vs vertical partitioning, hot spot / hot partition, cross-shard query, resharding, compound shard key.

YouTube:

- Yes, a video thumbnail reference is present in the markdown: `https://i.ytimg.com/vi/L521gizea4s/maxresdefault.jpg` (video ID `L521gizea4s`). Whether its content goes beyond the page cannot be verified from the markdown alone.

Hypothesised disposition:

- Primary owners per ownership registry: `architecture/data-systems` (replication mechanics, sharding/rebalancing, CDC) and `algorithms/dsa` (consistent-hashing algorithms). System-design module 06 owns the design composition (shard-key selection, hot-partition avoidance, remapping storms, denormalisation, counters), module 16 the distributed-KV composition, and module 10/07 the transaction/saga side.
- Genuine delta: check module 06/16 for three specifics before calling a gap: (a) the intra-instance partitioning vs cross-machine sharding wording, (b) directory-based sharding and its failure/latency cost, (c) the corrected modern-product contrast (token ring vs internal partition split/merge vs range-chunk balancer, and operator-driven SQL resharding). These are notes, not a new module.

## 6. Consistent Hashing

URL: https://www.hellointerview.com/learn/system-design/core-concepts/consistent-hashing

Core claims (paraphrased):

- Simple hash-modulo placement breaks on membership change: adding or losing one node changes the divisor and remaps almost every key, causing a data-movement and load spike.
- Ring placement fixes the blast radius: hash keys and nodes onto a circle and assign a key to the next node clockwise. Adding a node only steals the arc preceding it; removing a node only moves its own arc to the successor.
- A single point per node leaves the successor overloaded after a failure. Multiple virtual points per node (hashing name variants) interleave ownership, so a failed node’s load spreads over many survivors and a new node absorbs slices from many neighbours. More virtual points smooth balance further.
- Even key placement does not fix traffic skew: a viral key still hammers one node. Structural imbalance (too few virtual points) is distinguished from workload imbalance, handled by replicating hot keys, salting hot keys into several physical keys that aggregate on read, or adaptive movement of hot ranges.
- In production, replication usually absorbs failures without moving data (promote a replica); movement is mainly for planned membership/restore changes, and ring placement bounds the fraction that must move.
- Ring-style placement is associated with token-ring stores and, loosely, with large managed KV partitioning and CDN edge assignment. A fixed-slot alternative is contrasted: a constant number of hash slots assigned in ranges to nodes, simpler to reason about but needing coordination to rebalance.
- Terminology caution: several real systems marketed under this label actually use hash partitioning with fixed ranges; the transferable principle is bounded movement on membership change.
- Interview guidance: name the mechanism inside managed products rather than implementing it, unless the prompt is to design the distributed store/cache/broker itself.

Quantitative numbers/assumptions stated:

- Toy ring of 100 positions with nodes at 0/25/50/75; adding a node at 90 moves only the 75–90 arc (about 60% of the predecessor’s arc, roughly 15% of all keys in the example).
- Real hash space stated as 0 to 2^32−1.
- Fixed-slot contrast: 16,384 slots via a CRC16-based slot computation in the named in-memory cluster product.
- Replication example: each partition replicated across three availability zones in the named managed KV product.
- Hot-event illustration: one concert generating about 100× the reads of a typical event.

Pitfalls/failure modes named:

- Modulo remapping storms on node addition/removal, causing load spikes and slow/unavailable reads during movement.
- Successor overload after a node loss when each node owns one arc.
- Hot keys defeating even placement; salting trades single-key reads for scatter-and-aggregate.
- Assuming placement teleports data: failures still need replicated copies and a promotion mechanism.
- Over-claiming the exact textbook ring for products that use slot ranges or internal partitioning.

Terminology candidates:

- hash ring, virtual node, bounded/minimal movement on membership change, key salting, fixed hash slots, structural vs workload imbalance.

YouTube:

- No video URL or ID in the fetched markdown; only a generic walkthrough call-to-action.

Hypothesised disposition:

- Primary owner per ownership registry: `algorithms/dsa` (consistent-hashing algorithms: ring, jump, rendezvous). System-design module 06 owns the composition (virtual nodes vs naive modulo remapping) and module 16 the Dynamo/Cassandra-style ring composition; `architecture/networking` owns load-balancer distribution algorithms including consistent hashing/Maglev as a cross-link.
- Genuine delta: small. Worth verifying modules 06/16 and the Redis track cover: the 16,384-slot contrast, the “loosely used term / bounded movement is the principle” caveat, salted hot keys with aggregation cost, and replication-first failure handling (promotion without movement). Jump/rendezvous variants already belong to the DSA owner, so no new system-design content.

## 7. CAP Theorem

URL: https://www.hellointerview.com/learn/system-design/core-concepts/cap-theorem

Core claims (paraphrased):

- The three properties are same-time agreement across nodes, a response from every live node, and continued operation despite lost messages/partitioned links.
- The interview simplification: partitions will happen, so tolerance is mandatory and the real decision is the degraded behaviour during a partition — refuse/stale-reject to protect correctness, or answer with possibly older data.
- Correctness-first examples: seat booking, last-item inventory, and trading order books, where duplicated effects or stale prices are unacceptable.
- Availability-first examples: profile/display-name updates, catalogue descriptions, and opening hours, where a brief stale view beats an error.
- The framing question for requirements is whether a reader must always see the latest write; catastrophic-if-stale decides consistency, otherwise availability/eventual convergence.
- Consistency-first designs sketch as distributed transactions, a single source of truth, or products run in their strong mode. Availability-first designs sketch as async replicas, change-data-capture propagation, or products run for multi-zone availability. Many products offer both modes per deployment.
- The choice is per feature, not per system: booking/matching paths take the correctness side while browsing/profile paths take the availability side in the ticket and dating examples.
- Consistency is a spectrum: all reads see the latest write; causal ordering of related events; a writer sees its own updates immediately while others may lag; eventual convergence with temporary divergence.

Quantitative numbers/assumptions stated:

- None stated as capacity numbers. Convergence delay is described only qualitatively (“seconds or minutes” scale), with a two-server transatlantic example.

Pitfalls/failure modes named:

- Double-booking a seat or overselling the last inventory unit during a partition.
- Trading on a stale order book.
- Confusing this consistency notion with single-database ACID consistency.
- Treating the choice as binary and system-wide instead of per operation/data class.

Terminology candidates:

- partition tolerance as mandatory assumption, per-feature CAP choice, causal consistency, read-your-own-writes, eventual consistency.

YouTube:

- No video URL or ID in the fetched markdown; only a generic walkthrough call-to-action.

Hypothesised disposition:

- Primary owner per ownership registry: `architecture/distributed-systems` (system models, FLP, CAP/PACELC as formal results; clocks and consistency hierarchy; consensus/locks/fencing). System-design touches it only as composition: module 01 requirements trade-offs, module 06 read/write scaling, module 16 tunable quorums and why strict quorums still break linearizability.
- Genuine delta: none as theory. Only the interview delivery framing is a candidate cross-link: state the partition-first simplification, then give the per-feature split (booking vs browsing) in module 01/14. The simplified “pick two of three” wording should not displace the formal treatment owned by distributed-systems.

## 8. Bitly (URL shortener)

URL: https://www.hellointerview.com/learn/system-design/problem-breakdowns/bitly

Core claims (paraphrased):

- Core scope: create a short code for a long URL (optional custom alias and expiry), then redirect visitors to the original. Accounts and click analytics are explicitly placed below the line for the basic design.
- Service shape: a validating primary/write service stores code-to-URL mappings; a read path looks up the code and issues a redirect, returning a gone status for expired entries and sweeping expired rows in the background.
- Redirect flavour matters: a permanent redirect is cached by browsers and bypasses the service later; a temporary redirect keeps every visit on the service, preserving control, expiry, and future click counting. The page recommends the temporary form.
- Reusing one code per long URL is optional dedup; distinct codes per requester are also legitimate because expiry, alias, and analytics can differ per code.
- Code generation options compared: prefix truncation fails uniqueness. Hashing the canonicalised URL and encoding the digest in a URL-safe alphabet is compact and deterministic, with collisions handled by a uniqueness constraint plus bounded retries with a salt/nonce; the collision chance for the next code is framed as codes-in-use over code-space size. A shared atomic counter encoded the same way guarantees uniqueness without collision handling, but needs coordination across writers and yields guessable sequential codes (obfuscation or accepting public enumerability are the mitigations).
- Write scaling: split read and write services; writers obtain counter values from a single-threaded atomic store, optionally in leased batches to cut round trips; losing unreplicated counter values is harmless because only uniqueness matters and the database constraint is the backstop. Per-region disjoint counter ranges avoid cross-region coordination for multi-region writes.
- Read scaling: index/primary-key the code to avoid scans; put hot mappings in memory in front of disk storage; optionally answer redirects at edge locations with redirect logic pushed to the edge, trading cost and operational complexity for latency. Cache lifetimes must not outlive link expiry.
- Storage sizing conclusion: the mapping table is small enough for a single ordinary relational instance at the stated target; database choice is presented as low-stakes once reads are offloaded and writes are rare.

Quantitative numbers/assumptions stated:

- Targets: redirect under 100 ms, 99.99% availability with availability over consistency, scale to 1B shortened URLs and 100M daily active users; read-to-write illustration of about 1,000 clicks per creation.
- Code space: 8 base62 characters ≈ 62^8 ≈ 218 trillion codes; 1B counter values need only 6 base62 characters, 62^6 ≈ 56B codes before 7 characters are needed (62^7 over 3.5 trillion).
- Latency/volume ladder: memory ≈100 ns, SSD ≈0.1 ms at ≈100K IOPS, HDD ≈10 ms at 100–200 IOPS; 100M users × 5 redirects/day ≈ 5,787 redirects/second average, with a 100× spike allowance taking the design point to roughly 600K reads/second.
- Row/storage estimate: about 200 bytes per mapping, rounded to 500 bytes with metadata, so 1B rows ≈ 500 GB; creation load estimated at about 100K new URLs/day ≈ 1 write/second.
- Counter batching example: 1,000 values per lease; the counter store is credited with 100K+ operations/second; retry bound example of 3–5 attempts on collision.

Pitfalls/failure modes named:

- Prefix codes colliding for URLs sharing a head; hash codes colliding as the space fills, and hash determinism enabling guessability/pre-image reuse without a salt.
- Custom aliases colliding with future generated codes unless namespaces or a reserved character separate them.
- Sequential codes being enumerable by an attacker.
- Full table scans on the redirect path; disk-only reads unable to absorb peak redirect volume.
- Cache entries outliving link expiry; cache warm-up misses; edge-cache invalidation and edge-function limits/cost.
- Single global counter becoming a coordination bottleneck or single point of failure across horizontally scaled writers and regions.

Terminology candidates:

- short code / alias namespace, canonicalise URL before hashing, permanent vs temporary redirect caching behaviour, expired-link gone status, counter batching / counter-range allocation, base62 code space.

YouTube:

- No video URL or ID in the fetched markdown; only a generic walkthrough call-to-action.

Hypothesised disposition:

- Primary owner: system-design module 12 §1 (URL shortener, per the 30-case index entry for Bitly) with module 04 owning distributed ID generation and module 05/06 the cache and write-scaling composition.
- Genuine delta: topic itself is already owned. Specifics to verify in module 12 before claiming coverage: temporary-redirect rationale tied to expiry/analytics, reserved-namespace handling for custom aliases, counter-value batching and per-region disjoint ranges, “lost counter values are acceptable, uniqueness constraint is the backstop”, and the quantified storage conclusion that one relational instance suffices at 1B rows. If present, this page adds nothing.

## 9. Dropbox (file storage and sync)

URL: https://www.hellointerview.com/learn/system-design/problem-breakdowns/dropbox

Core claims (paraphrased):

- Core scope: upload from any device, download anywhere, share with named users, and keep devices converged. In-place editing, preview without download, per-user quotas, versioning, and malware scanning are below the line here.
- Split control from data: a metadata service and store (name, size, type, owner, status, chunk state) coordinate, while bytes live in object storage. The preferred flow keeps application servers out of the byte path: request a short-lived authorised upload location, transfer directly to object storage, then let a completion notification flip metadata from uploading to uploaded. Downloads mirror this with direct or CDN-served authorised locations.
- Single-server byte storage fails on reliability and growth; proxying bytes through the service doubles transfer cost and latency. Metadata-without-bytes and bytes-without-metadata divergence must be handled by ordering/status transitions.
- Sharing modelled three ways: a share list embedded in file metadata (simple, but “files shared with me” needs a scan); an inverted cache from user to shared files (fast lookup, dual-write synchronisation burden); a normalised join table keyed by user then file (one extra index query, no dual-copy sync). Authorisation must come from the validated session/token, never from a client-supplied user field.
- Sync is bidirectional with the remote store as source of truth. Local changes are detected by filesystem events and queued for upload; remote changes reach clients by polling a since-timestamp change feed, by pushed notifications over a persistent connection, or best by both (push for immediacy, periodic poll as the safety net for dropped connections). Edit conflicts are resolved last-writer-wins in this treatment.
- Large-file handling: client-side chunking (not server-side) enables progress display and resume. Chunk state is tracked per file; resuming starts by identifying prior attempts via a content fingerprint (hash of file, and per-chunk hashes), distinct from the file record’s own identifier. Parallel chunk transfer and adaptive sizing use available bandwidth; downloading uses byte-range requests once the object is assembled and does not need chunk awareness.
- Trust-but-verify chunk tracking: a client merely reporting chunk success can lie, so server-side verification against the object store’s part list/ETags is proposed, with client reports used only for live progress. Multipart completion is a distinct step: parts are assembled into one object first, and completion events fire only at that point, unlike single-object uploads.
- Speed extras: sync only changed chunks, which requires content-defined boundaries (rolling-hash chunking) because fixed-size chunks shift after an early edit and destroy delta detection; compress on the client before transfer where the ratio pays (text-like data) and skip it where it does not (already-compressed media), keeping the service out of the data path. Compression must precede encryption.
- Security stack: encrypted transport, encryption at rest in object storage, the share/ACL check before issuing locations, and short-lived signed locations for downloads. Signed locations are bearer artefacts — anyone holding an unexpired one can fetch — so lifetime is the main control, with optional binding to caller context for stricter cases. CDN delivery uses signed URLs validated by the edge.

Quantitative numbers/assumptions stated:

- File-size ceiling: 50 GB. At 100 Mbps that is 50×8/0.1 ≈ 4,000 seconds ≈ 1.11 hours for one unbroken transfer.
- Platform limit cited: a managed API gateway request-body ceiling of 10 MB, making single-request upload of large files impossible in the depicted stack.
- Chunk size guidance: 5–10 MB pieces.
- Signed download location lifetime example: about 5 minutes. Polling safety-net cadence example: every few minutes.
- Compression illustration: a PNG gains only a few percent, while a 5 GB text file may compress to about 1 GB or less. No overall DAU/QPS/storage-total estimate is given.

Pitfalls/failure modes named:

- Losing bytes/metadata consistency between object store and metadata store (orphaned or phantom files).
- Single-request uploads timing out, hitting payload limits, restarting from zero on network loss, and giving the user no progress signal.
- Clients forging chunk-completion reports; assuming per-part completion events exist; conflating content fingerprint with file identity.
- Fixed-size chunking nullifying delta sync after small early edits; compressing incompressible media or after encryption.
- Shared/download links leaking beyond intended recipients because signed locations are bearer tokens; trusting client-supplied identity instead of the session.
- Polling-only sync being slow and wasteful; push-only sync losing events when connections drop.

Terminology candidates:

- presigned/signed URL, multipart upload, part ETag verification, content fingerprint vs file ID, content-defined chunking, delta sync, compress-before-encrypt, change feed with since-timestamp, hybrid push-plus-poll sync.

YouTube:

- Yes, a video thumbnail reference is present in the markdown: `https://i.ytimg.com/vi/_UZ1ngy-kOI/maxresdefault.jpg` (video ID `_UZ1ngy-kOI`). Whether its content goes beyond the page cannot be verified from the markdown alone.

Hypothesised disposition:

- Primary owner: system-design module 12 §4 (Dropbox/Google Drive: chunking, dedupe, sync) with module 09 owning large-blob multipart/resumable direct uploads via presigned URLs and module 14 §5 the S3-like object-storage composition. Ownership registry also assigns content-defined chunking to system-design (modules 09/10/12/14 cross-linked).
- Genuine delta: topic already owned, including chunking/dedupe/sync at summary level. Specifics to verify in modules 09/12 before claiming a gap: ETag/ListParts server-side verification of client-reported chunks, per-part presigned URLs and complete-multipart semantics, content-defined chunking as the delta-sync prerequisite, hybrid push-plus-poll change feed, normalised share join-table versus embedded share list, and bearer-token limits of signed URLs. These read as candidate additions to existing sections, not a new module.

## 10. GoPuff (local delivery service)

URL: https://www.hellointerview.com/learn/system-design/problem-breakdowns/gopuff

Core claims (paraphrased):

- Core scope is deliberately narrow: given a customer location, report which items are deliverable within one hour, and place multi-item orders without selling the same physical unit twice. Payments, routing/delivery execution, catalogue search, cancellations, and returns are below the line.
- Entity distinction is load-bearing: an item type (the catalogue concept a customer sees) versus inventory (a physical unit at a specific fulfilment site), plus the fulfilment centre and the order. Availability for a location is the summed inventory, by item, over all centres close enough to serve it.
- Read path: find candidate centres near the customer, then aggregate their inventory. Writes must re-check that same proximity constraint before committing.
- Ordering path: atomicity is the central hazard. A two-store design with a distributed lock is presented as fragile (crash between order creation and stock decrement can resell a promised unit; overlapping multi-item orders can deadlock when each side holds part of the set). The preferred design co-locates orders and inventory in one relational store and transacts check-plus-decrement-plus-order under serializable isolation, so a conflicting order simply fails. The cost is coupled scaling and giving up per-concern store choice; all-or-nothing failure of a basket is accepted over a partial nonsensical order.
- Nearby-centre refinement: straight-line distance (even haversine) is a bad proxy for one-hour drive time (rivers, borders, traffic). Calling a travel-time service for every centre is wasteful; instead cache/sync the centre table in memory, prune by an optimistic radius, and only ask the travel-time service about surviving candidates.
- Read scaling: availability reads vastly outnumber orders. Options are a short-lived cache in front of inventory (with write-side expiry of affected entries) and regional partitioning plus read replicas — reads tolerate lag and go to replicas, orders always hit the leader. Partitioning suggestion given is grouping centres by the leading digits of their postal code so a query touches one or two partitions.
- Service split in the assembled design: availability service, orders service, and a shared nearby service, over a regionally partitioned relational store.

Quantitative numbers/assumptions stated:

- Service targets: deliverable within 1 hour; availability answers under 100 ms; strong consistency for ordering (never two buyers for one physical unit).
- Scale assumptions: support target of 10K fulfilment centres and 100K catalogue items across centres; order volume of order-10-million orders/day; the real-world framing cites 500+ micro fulfilment centres.
- Back-of-envelope read load: 10M orders/day over ~100K seconds/day, ×10 browsing pages each, ÷5% purchase conversion ≈ 20K availability queries/second.
- Pruning illustration: a fixed 60-mile optimistic radius (the most one could drive in an hour) before travel-time evaluation; centre table synced to memory about every 5 minutes; availability cache lifetime example of 1 minute.

Pitfalls/failure modes named:

- Double-selling one physical unit across concurrent customers.
- Distributed-lock failure modes: crash between order and decrement leaving stock resellable, and deadlock on overlapping baskets locked in different orders.
- Straight-line distance misclassifying centres across barriers or in traffic; evaluating travel time against every centre in the estate.
- Cache/scaling answers that present inventory a concurrent order has just consumed, unless writes expire affected entries and orders re-validate on the leader.
- Replica/partition imbalance and the need to size replicas to regional query load.

Terminology candidates:

- micro-fulfilment / distribution centre, item vs inventory (type vs physical instance), union-of-nearby-centres availability, optimistic-radius pruning then travel-time check, drive-time isochrone proxy.

YouTube:

- No video URL or ID and no thumbnail reference in the fetched markdown.

Hypothesised disposition:

- No dedicated module among 01–30 is a GoPuff/quick-commerce design. Closest owners: module 10 (contention, inventory reservations, TTL holds, atomicity) and module 19 (room-type inventory modelling, the same type-vs-instance split, deadlock-ordered locking); module 22/module 13 for proximity reads (static nearby search, geohash/quadtree/S2/H3, dispatch); module 28 §7.2 Zomato for a three-sided food-delivery marketplace delta; module 06 for read-replica plus partitioning mechanics.
- Genuine delta: this is the strongest gap candidate in the batch, but narrow. What the neighbouring modules do not obviously own is the composed problem: union-of-nearby-micro-centre availability under a drive-time (not distance) constraint, optimistic-radius pruning before a travel-time service, in-memory centre-table sync, and the all-or-nothing multi-item order against summed multi-centre stock. Hypothesised treatment is a compact case delta alongside modules 10/22 or a Zomato-style section in module 28, after checking module 28 §7.2 and module 22 for overlap — not a standalone module.

## 11. Ticketmaster (ticket booking)

URL: https://www.hellointerview.com/learn/system-design/problem-breakdowns/ticketmaster

Core claims (paraphrased):

- Core scope: view an event (including a live seat map), search events, and book tickets. Own-bookings view, event creation, and dynamic pricing start below the line.
- Entities: event, performer, venue (with its seat map as rendered by combining static layout and per-ticket status), ticket (one per seat, generated when an event is created), and a separate booking grouping the tickets in one purchase under one price/status.
- The system runs two consistency regimes: browsing/search optimise for availability; booking must never sell one ticket twice. A shared relational store across the event/booking services is defended on coupling and atomicity grounds over a strict database-per-service split.
- Naive booking UX failure: a user completes payment entry only to learn the seat was taken meanwhile. Reservation-before-payment is the fix, with abandonment releasing the seat.
- Reservation mechanisms compared: long-lived interactive database transactions holding row locks across checkout are rejected (resource strain, contention/deadlocks, indeterminate state on crash, users erroring instead of queueing). A status-plus-expiry column with a sweeper job is better but releases late and depends on the sweeper running. The implicit-expiry form evaluates availability as available-or-reserved-but-expired inside a short transaction, so correctness survives a delayed sweeper, which becomes cosmetic cleanup only. A distributed lock with a short time-to-live in an in-memory store is the other recommended form: atomic set-if-absent acquisition, automatic release on timeout, value identifying the reserving user.
- Multi-ticket reservations complicate locking: acquire per ticket and release what was taken on any failure, or make acquisition atomic where tickets share a node. If a lock expires mid-payment, the final database transaction (optimistic or row locking) is the backstop that lets only one writer win, with an automatic refund for the payment-side loser; generous or extendable lifetimes minimise the window.
- Read-path consequence of lock-in-memory: the seat map must reflect reservations without phantom seats. A plain set of reserved IDs leaves ghost entries when locks expire, so an expiry-scored sorted set is proposed (membership counted only while its score is in the future, stale members trimmed lazily), accepting an extra cache round trip on reads; write-through of reserved status to the database is the alternative.
- Payment completion is webhook-driven: card details are tokenised client-side so raw numbers never reach the service, a payment intent is created, and the confirmation webhook (carrying the booking reference) atomically marks ticket sold and booking confirmed. The handler must tolerate vendor retries idempotently; in-progress bookings exist before payment completes.
- View scaling: cache rarely-changing event/venue/performer data aggressively with per-class lifetimes and write-triggered invalidation, balance across stateless instances, and scale horizontally.
- Demand shaping: for sell-out events a pushed live seat map still produces a bad experience (seats vanishing instantly). The stronger answer is an admin-gated virtual waiting room in front of booking: ordered queue with pushed position/wait feedback over a persistent one-way connection, admission marked server-side with a lifetime, and the booking service rejecting non-admitted sessions.
- Search scaling: wildcard substring filters defeat ordinary indexes and scan the table. Steps up are tuned relational indexes/queries, in-database full-text indexes (token-vector/GIN style without an external engine), then a dedicated inverted-index search engine fed by change-data-capture from the relational store, gaining typo-tolerant matching at the cost of sync and cluster complexity. Repeated searches add another cache layer keyed by every result-affecting parameter, with lifetime/invalidation care, plus engine-internal query/request caches and edge caching only for non-personalised results.

Quantitative numbers/assumptions stated:

- Targets: 10 million users contending for one event; search/view latency target under 500 ms; read-to-write ratio of 100:1; deep-dive framing of tens of millions of concurrent requests on popular-event view paths.
- Reservation lifetime used in the walkthrough: 10 minutes, including the worked lock-expiry-during-payment scenario; the payment-form effort is illustrated at about 5 minutes.
- Search-cache illustration: a parameterised result key (keyword plus date window) with a 24-hour lifetime (86,400 s). No aggregate QPS or storage sizing is computed.

Pitfalls/failure modes named:

- Double booking the same seat; users losing a filled payment form to a faster competitor.
- Long-held interactive transactions: lock contention, deadlocks, locks stranded by crashes, and timeout errors shown to users instead of queueing.
- Sweeper-dependent release lagging expiry or failing outright, stranding seats during high-demand events.
- Lock expiring while payment is in flight, letting a second buyer in; the loser needs a refund path.
- Ghost reserved seats on the map from non-expiring reservation records/sets.
- Stale event/seat-map reads under refresh storms; cache-database divergence on frequently updated fields.
- Search degradation from leading-wildcard scans, index write overhead, search-cluster synchronisation lag, and stale or mismatched cached search results (especially fuzzy/personalised ones).
- Inaccurate queue estimates and user frustration in a virtual waiting room without continuous position feedback.

Terminology candidates:

- implicit expiry (available-or-expired predicate), interactive/long-running transaction, virtual waiting room/queue, admitted-session set, expiry-scored reserved set, payment-intent webhook idempotency, database-per-service exception for coupled transactional data.

YouTube:

- Yes, a video thumbnail reference is present in the markdown: `https://i.ytimg.com/vi/fhdPyoO6aXI/maxresdefault.jpg` (video ID `fhdPyoO6aXI`). Whether its content goes beyond the page cannot be verified from the markdown alone.

Hypothesised disposition:

- Primary owner: system-design module 14 §1 (Ticketmaster/flash-sale canonical design, also the index entry shared with BookMyShow) with module 10 owning the primitives (pessimistic locking with skip-locked, optimistic version checks, TTL reservation holds, virtual waiting rooms, fencing tokens, payment idempotency/reconciliation). Module 09 owns the search/inverted-index composition behind the search deep dive; module 03 the push transport.
- Genuine delta: topic and primitives already owned at summary level. Specifics to verify in modules 10/14 before claiming a gap: implicit-expiry predicate making the sweeper cosmetic, expiry-scored sorted set for the seat-map read path (vs ghost-entry set), multi-ticket lock acquire/release discipline, lock-expiry-during-payment refund handling, admitted-session enforcement inside the booking service, and the search progression (wildcard scan → in-database full-text → inverted index via CDC → parameterised result caching). Treat as candidate section-level additions, not a new module.

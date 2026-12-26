# Module 28: Canonical Designs IV — Payment Switches, Multi-Segment Ticketing, Video Conferencing, Code Hosting, Social Graphs, and Brokerage OMS

Modules 12–24 cover twenty canonical distributed systems—from URL shorteners, social feeds, video streaming, file sync, and chat to Maps, Kafka, Hotel Reservations, Email, Leaderboards, Proximity, Nearby Friends, Digital Wallets, and LLM Serving. Ten high-frequency real-world interview archetypes introduce distinct architectural invariants that those twenty designs do not teach: four-party interoperable payment switches (**UPI**), overlapping multi-segment journey inventory (**IRCTC**), real-time UDP media forwarding (**Zoom**), replicated content-addressed version control (**GitHub**), bounded multi-hop social graph traversal (**LinkedIn**), broker-side pre-trade risk and market-data fan-out (**Zerodha Kite**), multi-stage e-commerce checkout (**Amazon**), three-sided marketplace dispatch (**Zomato**), document-partitioned web search serving (**Google Search**), and targeted domain deltas for **Slack**, **Spotify**, and **Airbnb**. Every invariant in this module is backed by deterministic and 1,000-case property proofs in [`../examples/22-case-studies-iv.test.ts`](../examples/22-case-studies-iv.test.ts).

> [!NOTE]
> **Cross-Track Knowledge Ownership.** Storage engines, WAL, MVCC, and inverted-index internals belong to the `architecture/data-systems` track; formal CAP/PACELC, consensus, and saga correctness belong to the `architecture/distributed-systems` track; TLS 1.3, QUIC, UDP, and CDN mechanics belong to the `architecture/networking` track; OAuth 2.1, mTLS, and PCI-DSS/OWASP controls belong to the `architecture/security-identity` track. Within this track, single-event ticketing lives in [Module 10](10-contention-inventory-and-financial-correctness.md) and [Module 14 §1](14-canonical-designs-transactional-and-staff.md#1-high-contention-flash-sales-ticketmaster), merchant payment gateways (Stripe) in [Module 14 §2](14-canonical-designs-transactional-and-staff.md#2-payment-system--digital-wallet), exchange matching engines in [Module 14 §3](14-canonical-designs-transactional-and-staff.md#3-ultra-low-latency-stock-exchange-matching-engine), hotel room-type reservations in [Module 19](19-hotel-reservation-system.md), and digital wallets in [Module 24](24-digital-wallet.md). This module owns only the **novel domain-composition deltas** of the ten archetypes below.

---

## 1. UPI — National Interoperable Real-Time Payment Switch

Unlike a closed-loop digital wallet ([Module 24](24-digital-wallet.md)) or a merchant acquiring gateway like Stripe ([Module 14 §2](14-canonical-designs-transactional-and-staff.md#2-payment-system--digital-wallet)), India's **Unified Payments Interface (UPI)**—like FedNow and SEPA Instant—is a **four-party / five-party interoperable bank-to-bank switch** operated by NPCI. The switch never holds customer funds; it routes signed, asynchronous debit and credit instructions between independent core banking systems (CBS) at national scale (`~500M` users, `~1B` transactions/day, `~11.6k` avg QPS, `~120k` peak QPS during festival/evening spikes, `<= 2 s` end-to-end latency, `>= 99.99%` availability).

### 1.1 Why a Single Synchronous SQL Database Fails

Introductory diagrams often depict UPI as one API Gateway writing to a single PostgreSQL `transactions` table. In production, the **Remitter Bank** (payer's bank) and **Beneficiary Bank** (payee's bank) are separate autonomous institutions across WAN links with heterogeneous latencies and failure modes. Holding a database transaction open across two external bank HTTP calls exhausts connection pools via Little's Law ($L = \lambda W$) within milliseconds whenever any single bank slows down.

```mermaid
flowchart LR
    APP["Payer UPI App\n(Device-Bound + MPIN)"] -->|"1. Signed ReqPay\n(txn_id, VPA)"| PSP["Payer PSP\n(Bank/TPAP)"]
    PSP -->|"2. Async XML/JSON"| SW["NPCI Switch\n(Stateless Router +\nIdempotency Ledger)"]
    SW -->|"3. VPA Lookup"| DIR["VPA Directory\n(Redis + SQL)"]
    SW -->|"4. ReqDebit"| REM["Remitter Bank CBS\n(Debits Payer)"]
    REM -->|"5. RespDebit (OK)"| SW
    SW -->|"6. ReqCredit"| BEN["Beneficiary Bank CBS\n(Credits Payee)"]
    BEN -->|"7. RespCredit / Timeout"| SW
    SW -->|"8. RespPay + Kafka Audit"| PSP
    SW -.->|"On Timeout: ReqChkTxn\n/ Auto-Reversal"| BEN
```

### 1.2 Core Architectural Invariants

1. **Asynchronous Callback Protocol + Durable State Machine:** Every `ReqPay` carries a globally unique `txn_id` (UUIDv7 or NPCI RRN) and receives an immediate `202 Accepted` ACK. State transitions (`INITIATED -> DEBIT_REQUESTED -> DEBITED_CREDIT_PENDING -> SUCCESS | REVERSED | FAILED`) persist in a sharded ACID switch ledger partitioned by `txn_id` or `payer_bank_id`.
2. **Timeout Ambiguity (`DEBITED_CREDIT_PENDING`) and `ReqChkTxn` Reconciliation:** If the Beneficiary Bank times out after the Remitter Bank has debited the payer, the switch **cannot** blindly refund (the beneficiary may have actually credited the payee before the ACK dropped) and **cannot** blindly retry without idempotency. The switch marks the transaction `PENDING_CREDIT`, invokes `ReqChkTxn` (Check Transaction Status) against the beneficiary with exponential backoff, and only issues an automatic debit reversal (`ReqReversal`) once the beneficiary confirms `NOT_FOUND` or `FAILED`. Total money across all bank accounts remains strictly conserved ($\sum B_i = \text{const}$), verified across 1,000 random fault/retry schedules in [`../examples/22-case-studies-iv.test.ts`](../examples/22-case-studies-iv.test.ts).
3. **Strict Idempotency with Payload Hash:** Replaying `ReqPay` with an identical `txn_id` returns the existing state; reusing a `txn_id` with a different `(payerVpa, payeeVpa, amountMinor)` fails closed with an idempotency conflict.
4. **Device Binding and Two-Factor MPIN:** Authentication binds the SIM/hardware fingerprint to the user's Virtual Payment Address (`user@bank`) and encrypts the MPIN inside the NPCI Common Library (CL) directly to the Remitter Bank's HSM public key so neither the TPAP app nor the switch ever sees the plaintext PIN.

---

## 2. IRCTC — Multi-Segment Railway Ticketing & Tatkal Surge

Ticketmaster ([Module 14 §1](14-canonical-designs-transactional-and-staff.md#1-high-contention-flash-sales-ticketmaster)) sells atomic whole-event seats; Hotel Reservations ([Module 19](19-hotel-reservation-system.md)) sell fungible room types across `[checkIn, checkOut)` night intervals. **IRCTC** (Indian Railways) combines **non-fungible numbered berths** with **overlapping multi-segment journey legs** and a synchronized daily **Tatkal** flash-sale spike (`1–2M` concurrent users hitting the platform at 10:00 AM IST for AC classes and 11:00 AM for Sleeper).

### 2.1 Segment-Bitmask Seat Inventory Invariant

Suppose a train visits $S$ stations indexed $0, 1, \dots, S-1$ (giving $S-1$ consecutive route legs). A passenger traveling from station $u$ to station $v$ ($0 \le u < v < S$) occupies the half-open leg set $[u, v)$, represented as a bitmask:

$$\text{mask}(u, v) = \left(2^{v - u} - 1\right) \ll u$$

Two bookings $(u_1, v_1)$ and $(u_2, v_2)$ conflict on the same physical berth if and only if $\text{mask}(u_1, v_1) \mathbin{\&} \text{mask}(u_2, v_2) \neq 0$. A passenger from Delhi to Agra (`[0, 2)`) and another from Agra to Bhopal (`[2, 4)`) share station `2` cleanly with zero bit overlap and **must** be allocatable to the same physical berth to maximize train utilization.

> [!IMPORTANT]
> **Correcting the Redis-Lock-Only Simplification.** Relying solely on a Redis TTL lock (`SET seat:42 lock NX EX 300`) fails on multi-segment trains (locking the whole seat blocks valid non-overlapping legs) and suffers from GC-pause lock expiration races ([Module 10](10-contention-inventory-and-financial-correctness.md)). Authoritative inventory must live in a `train_id + journey_date`-sharded ACID database storing each berth's `occupied_mask` as `BIT(64)` for up to 64 legs (a signed PostgreSQL `BIGINT` leaves only 63 non-negative leg shifts, since bit 63 is the sign bit), updated via conditional CAS (`UPDATE berths SET occupied_mask = occupied_mask \| $mask WHERE train_date_id = $1 AND berth_id = $2 AND (occupied_mask & $mask) = 0`), with Redis used strictly as a fast availability read cache and pre-filter.

### 2.2 Tatkal Surge Admission & PNR Waitlist Promotion

- **Virtual Waiting Room + Read/Write Decoupling:** Static train schedules, routes, and fares are cached in Redis/CDN. At 10:00 AM Tatkal opening, a Virtual Waiting Room ([Module 10](10-contention-inventory-and-financial-correctness.md)) meters users into the checkout pipeline at the booking shard's sustainable TPS so the database never enters lock-wait thrashing.
- **RAC / Waitlist (WL) Promotion:** When no berth satisfies `(occupied_mask & mask) === 0`, the booking enters a FIFO queue (`RAC` / `WL`) indexed by `(train_id, journey_date, quota)`. On cancellation of a confirmed PNR, its freed mask (`occupied_mask & ~cancelled.mask`) triggers deterministic FIFO promotion of any waitlisted passenger whose journey mask now fits without overlap (proven across 1,000 random book/cancel sequences in [`../examples/22-case-studies-iv.test.ts`](../examples/22-case-studies-iv.test.ts)).

---

## 3. Zoom — Real-Time Video Conferencing (WebRTC, SFU vs. MCU)

Unlike Netflix or YouTube ([Module 12 §3](12-canonical-designs-read-heavy-and-content.md#3-youtube--netflix-video-streaming)), which tolerate 2–10 seconds of HLS/DASH buffering over TCP/CDN, interactive video conferencing (**Zoom**, Google Meet) requires **sub-150 ms glass-to-glass latency** over **UDP** (`WebRTC` / `SRTP` / `DTLS` / `RTP-RTCP`), where retransmitting a dropped video frame via TCP head-of-line blocking is worse than dropping the frame and requesting a keyframe (`PLI`/`FIR`).

### 3.1 Media Topologies: P2P Mesh vs. SFU vs. MCU

For a meeting of $N$ participants each producing a stream of bitrate $b$ (e.g., `2 Mbps` HD):

| Topology | Client Upload | Client Download | Media Server Egress | Server Decode/Encode CPU | Sweet Spot |
| --- | --- | --- | --- | --- | --- |
| **P2P Mesh** | $(N-1)b$ | $(N-1)b$ | $0$ | $0$ | `2–4` participants (saturates uplink at $N \ge 5$) |
| **SFU (Raw)** | $b$ | $(N-1)b$ | $N(N-1)b$ | $0$ (packet forward only) | `5–25` participants |
| **SFU + Simulcast / SVC** | $\approx 1.4b$ (3 layers: 180p, 360p, 720p) | $k \cdot b + (N-1-k)\cdot 0.15b$ | $N \cdot \text{ClientDown}$ | $0$ (layer select only) | `10–1,000` participants (modern standard) |
| **MCU (Mixer)** | $b$ | $b$ (1 composite video) | $N \cdot b$ | $N$ decodes + $N$ encodes | Legacy SIP/H.323 endpoints, very low-bandwidth clients |

### 3.2 Control Plane vs. Media Plane & Cascading SFUs

```mermaid
flowchart LR
    C1["Client A\n(Simulcast: 720p/360p/180p)"] -->|"Signaling (WSS/gRPC)"| SIG["Meeting Signaling\n& Control Plane (SQL/Redis)"]
    C1 -->|"ICE/STUN/TURN\nSRTP over UDP"| SFU1["Regional Edge SFU 1\n(US-East)"]
    SFU1 -->|"Single Cascaded\nBackbone Stream"| SFU2["Regional Edge SFU 2\n(EU-Central)"]
    SFU2 -->|"Active Speaker 720p\n+ Gallery 180p"| C2["Client B\n(EU)"]
    SFU1 -->|"RTP Tap"| REC["Cloud Recording\nPipeline (S3 + Transcode)"]
```

- **NAT Traversal (ICE / STUN / TURN, RFC 8445):** Clients discover public reflex addresses via STUN and fall back to TURN relays over UDP/443 or TCP/443 when corporate firewalls block direct UDP.
- **Cascading SFUs for 1,000–10,000+ Webinars:** A single SFU node saturates NIC bandwidth around `1,000–2,000` outbound streams. Large or geo-distributed meetings cascade SFUs across regions: each remote SFU pulls **one** copy of active-speaker streams over private backbone links and fans out locally to regional attendees.
- **Congestion Control:** Receivers send RTCP feedback (`TWCC` — Transport-Wide Congestion Control) so the SFU dynamically steps down a congested subscriber from 720p to 360p/180p or audio-only without penalizing other participants in the room.

---

## 4. GitHub — Distributed Code Hosting, Git Storage & Ephemeral CI/CD

A code hosting platform (**GitHub**, GitLab) serves two fundamentally different workloads: **relational collaboration metadata** (users, orgs, issues, PR comments, fine-grained RBAC in PostgreSQL/MySQL) and **massive mutable-ref, immutable-object Git repositories** (`400M+` repos, `1–5B` Git operations/day, `10–50 PB` packfile storage).

### 4.1 Git Storage & Spokes-Style 3-Copy Consensus Replication

> [!NOTE]
> **Correcting the "Store Git Objects Directly in S3" Simplification.** Plain object storage (S3/GCS) lacks POSIX atomic file locks, low-latency random-offset packfile reads, and fast `git-upload-pack` delta negotiation. Production Git hosts (GitHub **Spokes**, GitLab **Gitaly Cluster**) store live repositories as packfiles on **replicated local NVMe/block storage** across 3 storage nodes per repo, using a lightweight **2-phase voting / Raft-backed ref-update coordinator** so `git push` updates a branch ref (`refs/heads/main`) only when a quorum of replicas agrees on the old-OID $\to$ new-OID CAS transition. Object storage (S3/GCS) is reserved for cold archives, Git LFS blobs, release binaries, and CI build artifacts.

- **Monorepo & Fan-Out Read Scaling:** Hot public repositories (e.g., Linux, React) suffer clone storms; read-only replicas and CDN-cached **packfile URIs** (`packfile-uris` Git protocol v2 extension) offload 90%+ of `git clone` bytes to object storage/CDN while the Git server computes only the small delta since the cached bundle.
- **PR Mergeability & Diff Service:** Computing 3-way merge commits (`git merge-tree`) runs asynchronously on dedicated stateless Git compute workers triggered by Kafka `push` events, caching mergeability status and hunk diffs keyed by `(base_sha, head_sha)`.
- **Isolated Ephemeral CI/CD Runners:** Untrusted workflow code executes inside short-lived microVMs (Firecracker / Kata Containers) with zero cross-job filesystem state, short-lived OIDC tokens (from the `technologies/gitlab-ci` track), and strict egress/CPU/wall-clock quotas.
- **Trigram Code Search:** Standard word-tokenizing Elasticsearch indexes fail on substring and regex code queries (e.g., `std::unordered_map` or `fooBarBaz`). Production code search (GitHub Blackbird, Zoekt) builds a **sharded trigram inverted index** over repository snapshots, intersecting 3-character posting lists before running regex verification on candidate files.

---

## 5. LinkedIn — Professional Social Graph & Multi-Hop Discovery

Unlike Twitter/Instagram's directed follow graph ([Module 12 §2](12-canonical-designs-read-heavy-and-content.md#2-news-feed-and-instagram)), **LinkedIn** models a **symmetric, undirected connection graph** (`1B+` members, `500`–`30,000` connections/member) where core product features require **bounded multi-hop queries** ($1^\circ, 2^\circ, 3^\circ$ degree of separation, mutual connections, and People You May Know [PYMK]) at `< 50 ms` p99.

### 5.1 Partitioned Adjacency Lists & Bidirectional BFS

- **Why Naive 3-Hop BFS Explodes:** With average degree $d = 500$, a one-sided 3-hop BFS touches $d^3 = 1.25 \times 10^8$ edges per query. **Bidirectional BFS** expands from both `src` and `dst`, always stepping from the **smaller frontier** ($O(d^{\lceil k/2 \rceil})$ vs. $O(d^k)$). For $k = 3$, expanding 1 hop from `src` ($500$ nodes) and 1 hop from `dst` ($500$ nodes) and checking 1-hop intersection reduces visited edges by orders of magnitude while returning the exact shortest degree (verified via 1,000-graph differential oracle against naive BFS in [`../examples/22-case-studies-iv.test.ts`](../examples/22-case-studies-iv.test.ts)).
- **Adjacency Storage (LinkedIn LIquid / Economic Graph):** Storing sorted `uint64` adjacency arrays per member in an in-memory graph engine (or sharded KV/graph store) enables $O(\min(\|A\|, \|B\|))$ merge-join intersection for **mutual connections** and **2nd-degree counts**.
- **Feed & Job Discovery:** Feed generation reuses hybrid fan-out ([Module 12 §2](12-canonical-designs-read-heavy-and-content.md#2-news-feed-and-instagram)), while Jobs search indexes structured attributes (skills, location, experience level) in Elasticsearch/Lucene with two-tower embedding retrieval + LTR reranking.

---

## 6. Zerodha Kite — Retail Brokerage OMS/RMS & Market Data Fan-Out

[Module 14 §3](14-canonical-designs-transactional-and-staff.md#3-ultra-low-latency-stock-exchange-matching-engine) designs the **Exchange Matching Engine** (NSE/NASDAQ). **Zerodha Kite** is the **broker-side platform** sitting between `30M+` retail traders (`1–3M` concurrent during market open at 09:15 IST) and the exchange: it ingests `1–5M` market ticks/sec, enforces regulatory **pre-trade Risk Management System (RMS)** margin checks in `< 10 ms`, and routes orders over persistent **FIX / native binary exchange lease lines**.

### 6.1 Dual-Path Architecture: Market Data Fan-Out vs. Transactional OMS/RMS

1. **Market Data Pipeline (Read-Heavy, Loss-Tolerant):** Exchange multicast/UDP tick feeds flow into a **Ticker Gateway** $\to$ Kafka/in-memory pub-sub $\to$ regional **WebSocket Quote Edge Servers** (`1–3M` persistent connections, binary compact frames, conflating ticks per `100–250 ms` for retail UIs so slow mobile clients never backpressure the broker). Historical OHLCV candles stream into **ClickHouse / TimescaleDB** for charting.
2. **Order Management & Pre-Trade Risk (Write-Critical, Strongly Consistent):**
   - Every `POST /orders` carries a `client_order_id` idempotency key and routes to the user's **sharded OMS/RMS partition** (pinned by `account_id`).
   - **Atomic Margin Reservation:** The RMS checks `available_margin >= qty * limit_price` (plus VaR/ELM exposure for derivatives) and atomically decrements `available_margin` / increments `blocked_margin` _before_ transmitting the order to the exchange FIX gateway—eliminating race-condition over-leverage when a trader submits two concurrent orders.
   - **Strict Order State Machine:** Orders progress strictly along `OPEN -> PARTIAL -> FILLED | CANCELLED | REJECTED` (driven by exchange `ExecutionReport` callbacks). Canceling a `PARTIAL` order releases only `(qty - filled_qty) * limit_price`, and terminal states (`FILLED`, `CANCELLED`, `REJECTED`) can never be resurrected by out-of-order network replays (proven in [`../examples/22-case-studies-iv.test.ts`](../examples/22-case-studies-iv.test.ts)).
   - **EOD Reconciliation:** Post-market exchange trade files reconcile every fill, brokerage fee, and demat/clearing settlement against the broker's PostgreSQL ledger.

---

## 7. Amazon (E-Commerce) & Zomato (Three-Sided Marketplace Dispatch)

### 7.1 Amazon — E-Commerce Checkout & Order Lifecycle

Amazon (`500M+` users, `100M+` SKUs, `500k–1M` peak QPS) separates **eventual-consistency discovery** from **strongly consistent checkout**:

- **Discovery Path (AP / Read-Heavy):** Catalog metadata in PostgreSQL/DynamoDB streams via CDC into **Elasticsearch** for faceted search (brand, price range, Prime eligibility) and **Redis** for hot product pages and lightning-deal counters.
- **Cart & Checkout Saga (CP / Write-Critical):** Shopping carts live in low-latency KV/DynamoDB with TTL. At checkout, an orchestrated **Saga** ([Module 07](07-asynchrony-queues-streams-and-workflows.md), [Module 10](10-contention-inventory-and-financial-correctness.md)) reserves SKU inventory per fulfillment center (`UPDATE inventory SET available = available - $qty WHERE sku = $1 AND warehouse_id = $2 AND available >= $qty`), authorizes payment via an idempotent PSP call, persists the immutable Order + Outbox event, and triggers warehouse fulfillment/shipment tracking. If payment fails, the compensating transaction releases reserved inventory immediately.

### 7.2 Zomato — Three-Sided Food Delivery Marketplace

Unlike Uber's two-sided rider–driver matching ([Module 13 §3](13-canonical-designs-realtime-geo-and-streams.md#3-geospatial-dispatch-uber-proximity-service--nearby-friends)), food delivery (**Zomato**, DoorDash) optimizes a **three-sided constraint**: **Customer** $\leftrightarrow$ **Restaurant Kitchen Prep Time ($T\_{\text{prep}}$)** $\leftrightarrow$ **Courier Travel & Batching ($T\_{\text{pickup}} + T\_{\text{drop}}$)**.

- **Just-in-Time Courier Dispatch:** Dispatching a courier immediately on order placement wastes courier wait time if $T_{\text{prep}} = 25\text{ min}$ and $T_{\text{pickup}} = 4\text{ min}$. The dispatch engine predicts $T_{\text{prep}}$ from live kitchen load + historical dish prep distributions and schedules courier assignment at $t_{\text{assign}} \approx t_{\text{order}} + T_{\text{prep}} - T_{\text{pickup}}$, optionally batching 2 orders from nearby restaurants heading in the same H3 corridor.
- **Menu & Availability Freshness:** Restaurant POS updates ("item sold out", "kitchen paused") invalidate Redis menu caches via Kafka CDC within seconds to prevent post-checkout cancellations; live order state and courier GPS stream to the customer over SSE/WebSocket.

---

## 8. Google Search — End-to-End Web Search Serving

[Module 12 §5](12-canonical-designs-read-heavy-and-content.md#5-web-crawler) covers polite distributed crawling and [Module 12 §6](12-canonical-designs-read-heavy-and-content.md#6-search-autocomplete--typeahead) covers typeahead tries. Completing **Google Search** (`8–10B` queries/day, `100B+` indexed documents, `10–50 PB` index, `< 200 ms` p99) requires **document-partitioned scatter-gather serving**:

- **Document-Partitioned vs. Term-Partitioned Inverted Index:** Partitioning by _term_ creates hot shards for common words and requires massive network shuffles to intersect multi-word posting lists. Production web search partitions by **document ID** across thousands of index shards (`Index Servers`). A **Query Aggregator (Root)** fans out the parsed query to all shards in parallel, each shard intersects its local posting lists and returns its **local Top-$K$** scored documents (BM25 + static PageRank prior + freshness), and the aggregator merges them into the exact global Top-$K$ (differential equivalence proven across 1,000 random shard layouts in [`../examples/22-case-studies-iv.test.ts`](../examples/22-case-studies-iv.test.ts)).
- **Multi-Stage Ranking Funnel:** (1) L1 inverted-index + dense-vector retrieval narrows `100B` docs $\to$ `~10,000` candidates per query; (2) L2 lightweight GBDT/neural ranker scores `~1,000` candidates; (3) L3 deep cross-encoder + personalization/freshness reranker orders the top `20–50` results and fetches dynamic query-biased snippets from the Document Store.
- **Tail-Latency & Caching Defenses:** Because a 1,000-shard scatter-gather suffers $1 - 0.99^{1000}$ tail amplification ([Module 08](08-rate-limiting-load-shedding-and-resilience.md)), aggregators use **hedged requests**, **early termination** (returning partial results at 99% shard quorum on timeout), and aggressive **query-result caching** for head queries (`~20–30%` of traffic).

---

## 9. Compact Domain Deltas: Slack, Spotify, and Airbnb

Rather than repeating messaging ([Module 13 §1](13-canonical-designs-realtime-geo-and-streams.md#1-real-time-messaging-chat--whatsapp)), adaptive media streaming ([Module 12 §3](12-canonical-designs-read-heavy-and-content.md#3-youtube--netflix-video-streaming)), or hotel reservations ([Module 19](19-hotel-reservation-system.md)), note only the architectural deltas specific to these three platforms:

| Platform | Base Architecture | Domain-Specific Delta Not Covered in Base Module |
| --- | --- | --- |
| **Slack** | WhatsApp Chat ([Module 13 §1](13-canonical-designs-realtime-geo-and-streams.md#1-real-time-messaging-chat--whatsapp)) | **Multi-tenant workspace isolation** (sharded by `workspace_id` via Vitess/MySQL or Cassandra), **channel-level fan-out** (`10k+`-member `#general` channels use pub-sub room servers rather than per-user inbox copies), **ACL-filtered full-text message search** (Elasticsearch per-workspace routing + channel-membership bitset filter), and **at-least-once outbound webhooks / Events API** with HMAC signatures and exponential retry queues. |
| **Spotify** | YouTube / Netflix ([Module 12 §3](12-canonical-designs-read-heavy-and-content.md#3-youtube--netflix-video-streaming)) | **Sub-200 ms audio playback start** via client-side prefetching of the first `5–10 s` (Ogg Vorbis / AAC `96–320 kbps`) of the next queued track, **DRM-encrypted offline device cache** with periodic license lease renewal, **hybrid collaborative + audio-embedding playlist recommendations**, and **exact stream-count royalty accounting** (`>= 30 s` verified play threshold deduplicated in Kafka/Flink into an auditable billing ledger). Rights, playlists, device transfer and failures: [§9.1](#91-spotify-what-audio-changes-in-a-media-design). |
| **Airbnb** | Hotel Reservation ([Module 19](19-hotel-reservation-system.md)) | **Unique-instance property calendars** (each listing is a singleton `unit_count = 1` with no overbooking buffer, unlike fungible hotel room types), **escrow host-payout scheduling** (funds captured at booking, disbursed `24 h` after check-in to mitigate fraud/cancellations), and **simultaneous blind review reveal** (guest and host reviews remain hidden until both submit or the 14-day window expires). |

### 9.1 Spotify: What Audio Changes in a Media Design

Audio needs little bandwidth: 20 million parallel streams at 160 kbps are 3.2 Tbps. The same streams at 5 Mbps of video need 100 Tbps, about 31 times more. The hard parts are therefore rights, the state of playback, playlist edits and personalisation. The linked facts below come from Spotify's public documentation. The internal designs are the usual interview answers, not a description of Spotify's systems.

- **Rights are checked at the start of playback.** One recording can exist as several tracks, each licensed for other countries. The Web API calls the exchange [track relinking](https://developer.spotify.com/documentation/web-api/concepts/track-relinking): the client asks for one track, and the response contains the playable one together with `linked_from`. A search index that filters by country only improves the results. It lags behind a takedown, so the playback service checks country, subscription and licence window again before it signs the audio URL.
- **Playlist edits are merged, not only rejected.** Each change creates a version with a [`snapshot_id`](https://developer.spotify.com/documentation/web-api/concepts/playlists). A remove or a reorder names the version that the client saw. The server applies it to that version and merges the result into the latest one. This works for a version up to 20 changes old; an older one fails. The usual interview answer, `If-Match` with a rejection and a retry ([Module 10 §1.2](10-contention-inventory-and-financial-correctness.md#12-optimistic-concurrency-control-occ-and-retry-storms)), is simpler, but on a busy shared playlist most edits would have to retry.
- **One device owns the playback.** The phone is a remote control, and the speaker fetches the audio itself. The session record holds the owner, the track, the position and an epoch. A transfer increases the epoch and names the new owner. The old device stops when it sees a higher epoch. The server does not apply its late heartbeats; it rejects them and answers with the current epoch. The epoch is a [fencing token](10-contention-inventory-and-financial-correctness.md#15-distributed-locks-and-the-fencing-token-proof) for the session record only. It cannot silence a loudspeaker that has lost its connection. Between heartbeats, the remote control estimates the position.
- **Discover Weekly is a batch job behind a cache read.** The ranking funnel of [Module 09 §7](09-search-geospatial-and-specialized-components.md#7-recommendation-feed-funnel-retrieve--pre-rank--rank--re-rank) runs once a week for each active user, removes tracks that the user already knows, limits repeated artists and stores a finished list. The home page only reads it. Radio and autoplay cannot wait for a batch, because an early skip has to change the next track.
- **Downloads carry a licence that expires.** Spotify asks a device to [go online at least once every 30 days](https://support.spotify.com/us/article/listen-offline/), and gives the reason: it collects play data to compensate artists. The renewal is therefore also the upload of offline plays, which need an ID made on the device so that a repeated upload counts once.

```mermaid
sequenceDiagram
    participant P as "Phone (remote)"
    participant S as Session service
    participant A as "Old speaker (epoch 7)"
    participant B as New speaker
    P->>S: transfer to new speaker
    S->>S: owner = new speaker, epoch = 8
    S->>B: play track at position, epoch 8
    S--xA: stop, epoch 8 (message lost)
    A->>S: heartbeat, epoch 7
    S-->>A: rejected, current epoch is 8
    A->>A: stop the sound
```

When parts fail, the sound stops last. The list is ordered from the first part to give up to the last one:

1. Recommendations fail: show popular and recently played lists.
2. Search fails: show the library and the categories.
3. The playlist service is slow: serve the cached snapshot and accept no edits.
4. The event pipeline lags: buffer the events; the player never waits for them.
5. The session service fails: the current device continues with its local queue as long as it can still get audio URLs, and transfers are not possible.
6. The start of new tracks fails: the current track and the already loaded next track still play.

---

## 10. Then vs. Now (2020–2026)

| Domain | Legacy Approach (2020) | Modern Standard (2026) | Why It Changed |
| --- | --- | --- | --- |
| **Video Conferencing** | Centralized MCU transcoding or single-layer SFU | **Simulcast + AV1/VP9 SVC + Cascaded Edge SFUs** with WebRTC TWCC | Eliminates server-side video transcoding CPU while scaling rooms to `10,000+` attendees across continents |
| **Git Hosting Replication** | NFS shared filers or single-primary + async rsync replicas | **Spokes / Gitaly 3-copy consensus ref voting** + Git protocol v2 `packfile-uris` | Eliminates NFS split-brain and offloads clone storms to CDN/object storage |
| **Web Search Retrieval** | Pure lexical BM25 inverted index | **Hybrid Lexical (BM25) + Dense Vector ANN + Neural Reranking** | Captures semantic intent while retaining exact keyword precision |
| **Real-Time Payment Switches** | Batch ACH/NEFT end-of-day settlement (`T+1`) | **24×7 Async Interoperable Switches** (UPI, FedNow, SEPA Instant) with automated `ReqChkTxn` reconciliation | Sub-2-second settlement finality with strict double-debit immunity under bank timeouts |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Synchronised `ReqChkTxn` polling recreates the spike it was meant to absorb**

- **Naive assumption / failure mode:** Timing-out transfers sit in `PENDING_CREDIT` (§1.2) and poll `ReqChkTxn` with exponential backoff, so the team assumes reconciliation load stays proportional to the pending count.
- **Mechanism and observable signal:** A festival peak times out thousands of beneficiary calls in the same seconds, and identical backoff timers fire together against the slowest beneficiary bank, multiplying its load precisely while it is impaired — observable as `ReqChkTxn` QPS per bank spiking in phase with pending-age p95 rather than with new payment volume.
- **Production practice and trade-off:** Jitter backoff by a hash of `txn_id`, bulkhead per-beneficiary concurrency, and shed reconciliation into a deferred queue with a circuit breaker per bank — the trade-off is slower reversal finality for ambiguous transfers against not converting a switch backlog into a beneficiary outage.

**Case 2: Corporate-firewall TURN fallback turns one client's congestion into keyframe storms**

- **Naive assumption / failure mode:** ICE fallback to TURN over TCP/443 (§3.2) is treated as a transparent transport substitution, so the SFU keeps the same simulcast and feedback policy for relayed clients.
- **Mechanism and observable signal:** TCP head-of-line blocking upstream of the relay produces loss bursts, each triggering `PLI`/`FIR` keyframe requests that the source encoder services at full-frame cost for every viewer — observable as PLI rate and glass-to-glass latency breaching 150 ms concentrated in the relayed cohort while native UDP clients stay clean.
- **Production practice and trade-off:** Cap the relayed client's published layers, coalesce and rate-limit keyframe requests per source, and prefer TURN UDP/443 before TCP — the trade-off is relay bandwidth and slightly longer join times for blocked clients against protecting every other participant's encoder budget.

**Case 3: A quote-edge redeploy replays the market-open subscription surge**

- **Naive assumption / failure mode:** Restarting WebSocket quote edge servers (§6.1) is treated as routine capacity work because connections are stateless at the edge.
- **Mechanism and observable signal:** One to three million clients reconnect and re-subscribe together, the snapshot-and-delta resync competes with live conflated ticks on the ticker gateway, and clients display stale quotes as live — observable as Kafka consumer lag per partition and quote-age metrics jumping in lockstep with the reconnect rate after the deploy.
- **Production practice and trade-off:** Roll edge nodes with jittered client reconnect backoff, serve subscription snapshots from a short-TTL edge cache, and sequence-number ticks so clients can detect and label gaps — the trade-off is slower reconnect convergence during deploys against ticker-gateway survival at the open bell.

**Case 4: A track that left the catalogue still plays from search results**

- **Naive assumption / failure mode:** The search index stores the countries of each track, so the team treats a search result as permission to play (§9.1).
- **Mechanism and observable signal:** A takedown changes the rights record at once, but the index, cached playlists and home shelves follow minutes or hours later — observable as signed URLs issued after the end of a licence window, for tracks that the catalogue already marks as unavailable.
- **Production practice and trade-off:** Check the rights record when the audio URL is signed, keep the URL short-lived, and use the index filter only to hide results — the trade-off is one more read at every start of playback, which a small cache with a short lifetime makes cheap but slightly late.

## Expert and Niche Boundary Cases

- **Bitmask inventory overflows at 64 legs — Trigger:** a route exceeds 64 station-to-station legs, so the `BIT(64)` occupied mask in §2.1 cannot represent the journey (with signed PostgreSQL `BIGINT` the limit is 63 legs, since bit 63 is the sign bit). **Observable signal:** shifted masks wrap and overlapping bookings on one berth are accepted without errors. **Blast radius:** the entire train-date shard double-sells berths. **Decision/containment rule:** widen the mask or switch to per-leg interval rows before onboarding any route past the limit, with a schema check at route creation. Proof: non-executable — `examples/lib/case-studies-iv-models.ts` uses arbitrary-precision `bigint` and `examples/` has no fixed-width overflow case (no `BigInt.asIntN(64, …)` wrap or PostgreSQL `BIGINT` sign-flip model); related baseline (not proof): its test `co-locates non-overlapping legs on the same physical seat and rejects overlapping reuse` asserts in-range mask packing only.
- **Hub-to-hub traversal defeats the smaller-frontier rule — Trigger:** both endpoints of a §5.1 bidirectional BFS are hubs with tens of thousands of connections, so the smaller frontier is still hub-sized. **Observable signal:** latency concentrates in the high-degree bucket while median-degree queries hold the 50 ms budget. **Blast radius:** celebrity-to-recruiter lookups breach p99 exactly for the most valuable queries. **Decision/containment rule:** precompute hub adjacency closures and 2-degree counts, and serve hub lookups from the cached closure with a freshness bound. Proof: non-executable — `examples/` property-tests bidirectional BFS against naive BFS at degree `<= 3` but has no hub-to-hub, tens-of-thousands-of-connections frontier or latency-degradation model.
- **Quorum-written ref read from the lagging replica — Trigger:** a push commits on two of three Spokes replicas (§4.1) and an immediate clone is routed to the third, still-pre-vote replica. **Observable signal:** clone returns the previous branch tip once and succeeds on retry with no error on the push path. **Blast radius:** scripts and CI read a ref that does not yet include the acknowledged push. **Decision/containment rule:** resolve refs from the coordinator quorum (or the leader) and serve `packfile-uris` bundles only after quorum commit. Proof: non-executable — consensus ref voting and Spokes replica lag are not modeled in examples/ (which covers IRCTC, UPI, Zoom, LinkedIn, Zerodha Kite, and Google Search only, with no §4.1 GitHub/Spokes tests).
- **Early termination voids exact Top-K — Trigger:** the aggregator in §8 returns at 99% shard quorum, so shards not yet heard from could hold the true top results. **Observable signal:** partial-result rate rises for tail queries while head queries stay exact from cache. **Blast radius:** ranking correctness for the long tail, the segment hedged requests were meant to protect. **Decision/containment rule:** hedge first, and permit early termination only for cacheable head queries with a degraded marker otherwise. Proof: non-executable — `examples/` asserts shard-local Top-K plus coordinator merge equals centralized global Top-K over all shards, but has no 99%-shard-quorum early-termination case in which unheard shards hold the true top results.

## Continuity

- **Previous module:** [Module 27: Backend Architecture Patterns](27-backend-architecture-patterns.md) supplies the pattern matrix these ten archetypes instantiate; each section here is the domain delta that matrix cannot predict.
- **Next module:** [Module 29: Design Vocabulary I](29-design-vocabulary-i-software-system-architecture.md) compresses the vocabulary used across §§1–9 into checkable primitives for design review.
- **Study path:** [STUDY-PATH.md — Stop 7 practice shelf](../STUDY-PATH.md#stop-7-practice-shelf-by-archetype) places this module on the **Case studies and production deltas** archetype route; its mastery-ladder row is in [§2.2](../STUDY-PATH.md#22-practice-shelf-modules-19).
- **Cross-track ownership:** [data-systems · Module 03 §2: Inverted Indexes and Text Retrieval: TF-IDF and BM25](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#2-inverted-indexes-and-text-retrieval-tf-idf-and-bm25) owns inverted-index theory; this module adds only the document-partitioned scatter-gather composition in §8.
- **Cross-track ownership:** [distributed-systems · Module 09 §5: The Sagas Pattern: Long-Running Distributed Workflows](../../../architecture/distributed-systems/modules/09-distributed-transactions-and-atomic-commit.md#5-the-sagas-pattern-long-running-distributed-workflows) owns saga correctness theory; this module adds only the checkout-saga staging against inventory in §7.1.
- **Cross-track ownership:** [networking · Module 12 §5: Server-Sent Events (SSE) & LLM Token Streaming](../../../architecture/networking/modules/12-realtime-and-rpc.md#5-server-sent-events-sse--llm-token-streaming) owns SSE wire mechanics; this module adds only its placement in the conferencing control plane in §3.2.

## Interview Drill

### 1. Why must a UPI-like payment switch separate `ReqPay` acknowledgement from final settlement, and how does it resolve a Beneficiary Bank timeout?

<details><summary>Model Answer</summary>

Holding synchronous HTTP/DB transactions open across two external bank core systems collapses switch thread and connection pools via Little's Law ($L = \lambda W$) whenever any participating bank slows down. UPI uses an asynchronous callback protocol with a durable state machine keyed by `txn_id`. If the Beneficiary Bank times out after the Remitter Bank has debited the payer, the switch marks the transaction `PENDING_CREDIT` (never blindly refunding, because the beneficiary may have credited before the ACK dropped) and polls `ReqChkTxn` with backoff; it triggers an automatic debit reversal only after the beneficiary confirms `NOT_FOUND` or `FAILED`.

</details>

### 2. Why does a Redis seat lock (`SET NX EX`) fail as the sole concurrency control for IRCTC multi-segment railway booking?

<details><summary>Model Answer</summary>

First, locking an entire physical seat blocks valid non-overlapping journey legs (e.g., `[0, 2)` and `[2, 4)`), destroying train occupancy. Second, a Redis TTL lock can expire during a client/server GC pause or network partition, allowing a second booking to overwrite the same segment unless the authoritative database enforces a fencing token or conditional bitmask CAS (`(occupied_mask & $mask) = 0`).

</details>

### 3. Why do modern conferencing platforms choose SFU + Simulcast over P2P Mesh or MCU for a 50-person video call?

<details><summary>Model Answer</summary>

In a 50-person P2P mesh at `2 Mbps`/stream, every client must upload `49 × 2 = 98 Mbps`, saturating residential uplinks. An MCU keeps client download at `2 Mbps` but forces the server to decode and re-encode 50 HD streams per room (prohibitive GPU/CPU cost and added latency). An SFU with Simulcast forwards packets without transcoding (zero server decode/encode), requires only `~1.4×` client upload (3 quality layers), and forwards HD only for active speakers while sending `180p` thumbnails for gallery tiles.

</details>

### 4. Why don't GitHub or GitLab store live Git packfiles directly in Amazon S3 as their primary serving layer?

<details><summary>Model Answer</summary>

Git's `upload-pack` and `receive-pack` protocols rely on low-latency random-offset reads inside packfiles, atomic ref locks, and fast delta compression. Object stores like S3 have higher per-request latency and no POSIX atomic rename/lock semantics. Production hosts keep 3 live copies on replicated local NVMe/block storage coordinated by consensus ref voting (Spokes/Gitaly) and use S3/CDN for cold archives, LFS blobs, CI artifacts, and pre-built `packfile-uris` clone bundles.

</details>

### 5. How does bidirectional BFS make LinkedIn's 3rd-degree connection lookup feasible at `< 50 ms` p99?

<details><summary>Model Answer</summary>

With average degree $d = 500$, one-sided 3-hop BFS explores up to $d^3 \approx 1.25 \times 10^8$ edges. Bidirectional BFS expands from both `src` and `dst`, always advancing the smaller frontier, cutting the search space to $O(d^{\lceil k/2 \rceil})$ while preserving exact shortest-path degree equivalence. Combined with in-memory sorted `uint64` adjacency arrays, mutual connections reduce to an $O(\min(\|A\|, \|B\|))$ merge join.

</details>

### 6. How does a retail brokerage OMS/RMS prevent a trader from over-leveraging margin via two concurrent buy orders?

<details><summary>Model Answer</summary>

All orders for a given `account_id` route to a single authoritative OMS/RMS shard (or serialize on the account row) that atomically validates `available_margin >= qty * limit_price` and moves funds into `blocked_margin` _before_ forwarding the order over the exchange FIX gateway. Out-of-order exchange callbacks are guarded by a strict order state machine that refuses to mutate terminal states (`FILLED`, `CANCELLED`, `REJECTED`).

</details>

### 7. Why does Google Search partition its inverted index by document ID rather than by term?

<details><summary>Model Answer</summary>

Term partitioning creates severe hot shards for frequent words and forces multi-megabyte posting-list shuffles across the network to compute multi-word intersections. Document partitioning allows each shard to intersect posting lists locally and return only its local Top-$K$ scored documents; the root aggregator merges shard Top-$K$ lists to produce the exact global Top-$K$ while mitigating tail latency via hedged requests and early termination.

</details>

### 8. What is the key architectural difference between Uber's two-sided dispatch and Zomato's three-sided food delivery dispatch?

<details><summary>Model Answer</summary>

Uber matches a ready rider to the nearest available driver immediately. Zomato must synchronize a third stochastic variable—restaurant kitchen preparation time ($T_{\text{prep}}$)—with courier travel time ($T_{\text{pickup}}$). Dispatching too early idles couriers at the restaurant; dispatching too late cools the food. Zomato predicts $T_{\text{prep}}$ using live kitchen load and delays courier assignment until $t_{\text{assign}} \approx t_{\text{order}} + T_{\text{prep}} - T_{\text{pickup}}$, while batching nearby deliveries along shared H3 corridors.

</details>

### 9. A user moves playback from a speaker to a phone, and both play. What is missing in the design?

<details><summary>Model Answer</summary>

The transfer changed the owner in the session record, but nothing forces the old device to notice (§9.1). A stop message can be lost, so it is only an optimisation. The session needs an epoch that grows with every transfer. Each heartbeat carries the epoch of the device; the server rejects an older one, and the device stops on the rejection. A device that cannot reach the server is the remaining case. With a lease, it stops when the lease ends, and the length of the lease limits the double sound. Without one, it plays what it has already stored: the current track, the loaded next track or offline downloads. The design in §9.1 accepts the second result: a short network failure must not stop the music, and double sound is an annoyance, not a double charge. The late play events carry the old epoch, so the accounting can recognise them. A payment system would decide the other way.

</details>

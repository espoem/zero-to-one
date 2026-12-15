# Hello Interview System Design — Coverage Matrix (44 sources)

Consolidated 2026-12-15 from working notes `hi-batch-a-core.md`, `hi-batch-b-problems1.md`, `hi-batch-c-problems2.md`, and `hi-batch-d-wild.md` (paraphrased extractions; no prose copied). Dispositions were spot-verified against module bodies, not only summaries: Module 01 §5.2 owns "estimate only at decision points"; Module 03 owns SSE proxy-buffering and `Last-Event-ID` requirements; Module 06 owns directory-based sharding and key salting; Module 07 §7 owns Temporal deterministic replay; Module 11 owns Gorilla delta-of-delta/XOR compression and downsampling tiers; `architecture/data-systems` Module 03 owns the filtered-ANN post-filter anomaly.

## Decision summary

- **New Module 31** (`31-canonical-designs-v-production-deltas.md`) owns the compositions no existing module owns: GoPuff quick commerce, Tinder swipe-match, LeetCode online judge, FB Live Comments mega-stream regime switch, FB Post Search hand-built index, Spotify RAP point queries, plus production-delta sections for Figma multiplayer, Shopify reservations, Slack job queue, and Meta ZGateway.
- **Compact pointers only** (no new prose duplicated): Discord/ScyllaDB operations, precise tumbling Top-K maintenance, and vector-store hot/cold maintenance are recorded in Module 31 §11 with cross-links to Modules 16, 09/13 §4, and data-systems respectively.
- **Already covered, no delta written**: all theory owned by `architecture/networking`, `architecture/data-systems`, `architecture/distributed-systems`, `algorithms/dsa`, `technologies/redis`, `technologies/elasticsearch`, and `technologies/aws`, plus canonical designs in Modules 12–14 and 28. Interview-conduct heuristics from _In a Hurry_ (phase timings, 8-item NFR checklist, rubric axes) are pointers to Module 01, which already owns delivery, level calibration, and §5.2.

## YouTube decision

Pages embed walkthrough-video thumbnails (e.g. Figma `EX5uZV3Tzss`, "Real-Time Collaboration Explained"). The page text is the complete walkthrough content; the only broader-topic video (Figma collaboration landscape: OT vs CRDT vs Yjs) is already owned by Module 14 §4.5 and `architecture/distributed-systems`. No video adds a load-bearing claim beyond its page, so no Google AI Studio transcription was performed; if a future source revision adds video-only content, transcribe via AI Studio with the saved `transcription+` prompt and re-open this decision.

## Matrix (44/44)

| # | Source | Disposition | Owning module / track |
| :-: | --- | --- | --- |
| 01 | in-a-hurry/introduction | Covered — pointer | Module 01 (rubric axes, level calibration) |
| 02 | in-a-hurry/delivery | Covered — pointer | Module 01 §§3, 5.2 phased delivery; estimate-at-decision-points |
| 03 | in-a-hurry/core-concepts | Covered — pointer | Modules 02–06; owners networking, data-systems, distributed-systems, dsa |
| 04 | in-a-hurry/key-technologies | Covered — pointer | Modules 03–09, 16, 18; technology tracks. Price figures NOT reused (unverified) |
| 05 | in-a-hurry/patterns | Covered — pointer | Pattern layer Modules 06, 07, 09, 10, 22; selection heuristic pointer to Module 01 |
| 06 | core-concepts/networking-essentials | Covered — pointer | `architecture/networking`; composition Module 03 (SSE buffering verified §line 243) |
| 07 | core-concepts/api-design | Covered — pointer (micro-delta candidate: 9-principle checklist) | Module 04; security Module 26 |
| 08 | core-concepts/data-modeling | Covered — pointer | `architecture/data-systems`; composition Modules 04, 06 |
| 09 | core-concepts/caching | Covered — pointer | `architecture/data-systems` theory; composition Module 05 |
| 10 | core-concepts/sharding | Covered — pointer | `architecture/data-systems`; Modules 06 (directory sharding verified), 16 |
| 11 | core-concepts/consistent-hashing | Covered — pointer | `algorithms/dsa`; Modules 06, 16 (salting verified) |
| 12 | core-concepts/cap-theorem | Covered — pointer | `architecture/distributed-systems` formal CAP/PACELC; Modules 01, 16 composition |
| 13 | problem-breakdowns/bitly | Covered | Module 12 §1; IDs Module 04 |
| 14 | problem-breakdowns/dropbox | Covered | Module 12 §4; blobs Module 09 |
| 15 | problem-breakdowns/gopuff | **Gap → Module 31 §1** | Quick-commerce union availability, drive-time pruning, co-located ACID order |
| 16 | problem-breakdowns/ticketmaster | Covered | Module 14 §1; primitives Module 10 |
| 17 | problem-breakdowns/fb-news-feed | Covered | Module 12 §2; fan-out Module 07; hot keys Module 05 |
| 18 | problem-breakdowns/tinder | **Gap → Module 31 §2** | Sorted-pair atomic match; hybrid stack; Bloom suppression |
| 19 | problem-breakdowns/leetcode | **Gap → Module 31 §3** | Online-judge sandbox pool, serialized harness, async verdict |
| 20 | problem-breakdowns/whatsapp | Covered | Module 13 §1; Module 23 pub/sub |
| 21 | problem-breakdowns/distributed-rate-limiter | Covered | Module 08; Module 14 §5 (OWNERSHIP row) |
| 22 | problem-breakdowns/youtube | Covered | Module 12 §3; CDN Module 03 |
| 23 | problem-breakdowns/fb-live-comments | **Gap → Module 31 §4** | SSE co-location; push→sampling→CDN-snapshot regime switch |
| 24 | problem-breakdowns/top-k | Covered + compact delta → Module 31 §11 | Modules 09, 13 §4 precise tumbling maintenance |
| 25 | problem-breakdowns/uber | Covered | Module 13 §3; Modules 22, 23 |
| 26 | problem-breakdowns/web-crawler | Covered | Module 12 §5 |
| 27 | problem-breakdowns/ad-click-aggregator | Covered | Module 13 §4 |
| 28 | problem-breakdowns/fb-post-search | **Gap → Module 31 §5** | Hand-built inverted index; dual ordering; log-scale like updates + rerank; cold demotion |
| 29 | deep-dives/redis | Covered — pointer | `technologies/redis`; Modules 05, 08, 10, 21, 23 |
| 30 | deep-dives/elasticsearch | Covered — pointer | `technologies/elasticsearch`; theory data-systems; Modules 09, 20, 22 |
| 31 | deep-dives/kafka | Covered — pointer | `architecture/data-systems` ops; Module 18; delivery theory distributed-systems |
| 32 | deep-dives/temporal | Covered — pointer | Module 07 §7 (deterministic replay verified); saga theory distributed-systems |
| 33 | deep-dives/api-gateway | Covered — pointer | `architecture/networking`; Modules 03, 26 |
| 34 | deep-dives/cassandra | Covered — pointer | Module 16; LSM theory data-systems |
| 35 | deep-dives/dynamodb | Covered — pointer | `technologies/aws`; composition Module 16 |
| 36 | deep-dives/proximity-search | Covered — pointer | Modules 09, 22, 23 |
| 37 | deep-dives/vector-databases | Covered + compact delta → Module 31 §11 | ANN theory data-systems M03 (post-filter anomaly verified); RAG ai-engineering |
| 38 | deep-dives/time-series-databases | Covered — pointer | Module 11 (Gorilla verified); observability track ops |
| 39 | in-the-wild/shopify-inventory-reservations | Delta → Module 31 §8 | Module 10 base (SKIP LOCKED verified); InnoDB covering-PK/gap-lock/bounded-pool mechanics |
| 40 | in-the-wild/discord-messages-scylladb | Compact delta → Module 31 §11 | Module 13 §1 base (schema + migration already owned there) + Module 06 tablets; coalescing-tier sequencing, compaction-debt loop |
| 41 | in-the-wild/slack-job-queue | Delta → Module 31 §9 | Modules 07, 18 base + Module 28 §9 prior Slack delta; commit-after-write relay, shadow rollout |
| 42 | in-the-wild/figma-multiplayer | Delta → Module 31 §7 | Module 14 §4 base (OT/CRDT verified); simplified-CRDT specifics |
| 43 | in-the-wild/spotify-data-lake-point-queries | **Gap → Module 31 §6** | External definitive index (RAP), key-change page breaks, covering index |
| 44 | in-the-wild/meta-zgateway-zippydb | Delta → Module 31 §10 | Modules 05, 06, 08 base; five-technique proxy composition |

## Claims deliberately not reused

- Hello Interview sizing-table prices (S3 vs DynamoDB per-GB) and vendor usage claims — unverified, excluded.
- Page-internal inconsistencies flagged rather than copied: Tinder swipes/user/day (100 vs 200), YouTube view volumes (100M vs billions), Meta connection counts (direction differs by sentence). Module 31 states its chosen assumption explicitly.
- Shopify expiry commentary is Hello Interview inference, not Shopify's stated design; labelled as such in Module 31 §8.
- Spotify RAP source gives architecture and a cost argument but no measured end-to-end outcome (flagged by Hello Interview itself); Module 31 §6 carries the caveat.

# System Design Study Path

This page is the navigation layer for the System Design track. It preserves the existing 31-module numbering, and adds one ordered first-pass route, role-based routes, visible checkpoints, and explicit boundaries so readers can move from vocabulary to a defensible 45-minute design.

## 1. Ordered Route: Seven Stops, Foundation First

The sequence starts with the request path and data before caching and asynchronous work, and leaves multi-region complexity until the failure and consistency foundations are visible. Stops 1-6 are one-sitting chunks; Stop 7 is a practice shelf that you revisit by design archetype rather than read linearly.

```mermaid
flowchart LR
  S1["1<br/>Basics & estimation<br/>M01-M02"] --> S2["2<br/>Path of a request<br/>M03-M04"]
  S2 --> S3["3<br/>Data & correctness<br/>M06, M09, M10"]
  S3 --> S4["4<br/>Caching & delivery<br/>M05"]
  S4 --> S5["5<br/>Work that can wait<br/>M07, M18"]
  S5 --> S6["6<br/>Staying alive<br/>M08, M11"]
  S6 --> S7["7<br/>Going big & composing<br/>practice shelf"]
```

| Stop | Start here | You should be able to explain | Checkpoint proof |
| :-: | :-- | :-- | :-- |
| 1. Basics, estimation, requirements | [Module 01](modules/01-framing-requirements-and-delivery.md), [Module 02](modules/02-back-of-the-envelope-estimation.md) | Functional vs non-functional requirements, latency/throughput, availability nines, QPS and storage math | [`examples/01-capacity-estimation.test.ts`](examples/01-capacity-estimation.test.ts) |
| 2. Path of a request | [Module 03](modules/03-networking-edge-and-cdn-composition.md), [Module 04](modules/04-api-design-data-modeling-and-id-generation.md) | DNS, CDN, L4/L7, gateway, REST/gRPC/GraphQL/SOAP boundaries, pagination, idempotency, IDs | [`examples/04-ids-pagination-and-geo.test.ts`](examples/04-ids-pagination-and-geo.test.ts) |
| 3. Data and correctness | [Module 06](modules/06-scaling-reads-writes-and-partitioning.md), [Module 09](modules/09-search-geospatial-and-specialized-components.md), [Module 10](modules/10-contention-inventory-and-financial-correctness.md) | Replication vs sharding, indexes, search/geospatial/streaming indexes, transactions, contention, payment correctness | [`examples/03-caching-and-hashing.test.ts`](examples/03-caching-and-hashing.test.ts), [`examples/06-contention-and-payments.test.ts`](examples/06-contention-and-payments.test.ts) |
| 4. Caching and delivery | [Module 05](modules/05-caching-strategies-and-invalidation.md) | Cache-aside, write-through/behind/around, TTL jitter, invalidation, stampede, hot keys | [`examples/03-caching-and-hashing.test.ts`](examples/03-caching-and-hashing.test.ts) |
| 5. Work that can wait | [Module 07](modules/07-asynchrony-queues-streams-and-workflows.md), [Module 18](modules/18-distributed-message-queue.md) | Queues vs logs, delivery semantics, idempotent consumers, outbox, sagas, backpressure | [`examples/12-message-queue.test.ts`](examples/12-message-queue.test.ts) |
| 6. Staying alive | [Module 08](modules/08-rate-limiting-load-shedding-and-resilience.md), [Module 11](modules/11-reliability-slos-observability-and-dr.md) | Token/sliding limiters, retries, breaker states, deadlines, SLO burn rates, RPO/RTO | [`examples/02-rate-limiters.test.ts`](examples/02-rate-limiters.test.ts), [`examples/07-slo-burn-rates-and-health.test.ts`](examples/07-slo-burn-rates-and-health.test.ts), [`examples/25-circuit-breaker-and-recommendation-funnel.test.ts`](examples/25-circuit-breaker-and-recommendation-funnel.test.ts) |
| 7. Going big and composing systems | Practice shelf: core scaling/patterns ([Module 15](modules/15-scale-from-zero-to-millions.md), [Module 27](modules/27-backend-architecture-patterns.md)); AI/security composition ([Module 25](modules/25-reliable-ai-systems.md), [Module 26](modules/26-secure-by-design-architecture.md)); vocabulary reference ([Module 29](modules/29-design-vocabulary-i-software-system-architecture.md), [Module 30](modules/30-design-vocabulary-ii-product-interface-ux.md)); canonical designs ([Modules 12-14](modules/12-canonical-designs-read-heavy-and-content.md): [12](modules/12-canonical-designs-read-heavy-and-content.md), [13](modules/13-canonical-designs-realtime-geo-and-streams.md), [14](modules/14-canonical-designs-transactional-and-staff.md); [16-17](modules/16-distributed-key-value-store.md): [16](modules/16-distributed-key-value-store.md), [17](modules/17-google-maps.md); [19-24](modules/19-hotel-reservation-system.md): [19](modules/19-hotel-reservation-system.md), [20](modules/20-distributed-email-service.md), [21](modules/21-realtime-gaming-leaderboard.md), [22](modules/22-proximity-service.md), [23](modules/23-nearby-friends.md), [24](modules/24-digital-wallet.md); [28](modules/28-canonical-designs-case-studies-iv.md), [31](modules/31-canonical-designs-v-production-deltas.md)) | Compose under requirements; defend trade-offs, failure modes, and evaluation on a whiteboard | [`examples/09-scaling-evolution.test.ts`](examples/09-scaling-evolution.test.ts) plus the canonical-design suites; pick 3-5 designs from the [README Master Index](README.md) rather than reading all at once |

Stop 3 intentionally comes before Stop 4: caching only makes sense after you can describe what data exists, which consistency it requires, and where it is indexed.

## 2. Routes by Job to Be Done

Use the seven-stop route for first-pass study, then choose the route that matches your immediate job. Each route is a different path through the same owned modules; none creates duplicate content.

| Job to be done | Route | Capstone / check |
| :-- | :-- | :-- |
| **Prepare for a senior system-design interview** | Stops 1-2 → [Module 08](modules/08-rate-limiting-load-shedding-and-resilience.md) → canonical designs in Modules 12-14: [12](modules/12-canonical-designs-read-heavy-and-content.md), [13](modules/13-canonical-designs-realtime-geo-and-streams.md), [14](modules/14-canonical-designs-transactional-and-staff.md) | Read [`exams/README.md`](exams/README.md), take the 60-minute mock loop in [`exams/interview.md`](exams/interview.md), and practice phased delivery from [Module 01](modules/01-framing-requirements-and-delivery.md) |
| **Build a backend service** | [Module 04](modules/04-api-design-data-modeling-and-id-generation.md) → [Module 06](modules/06-scaling-reads-writes-and-partitioning.md) → [Module 05](modules/05-caching-strategies-and-invalidation.md) → [Module 07](modules/07-asynchrony-queues-streams-and-workflows.md) → [Module 08](modules/08-rate-limiting-load-shedding-and-resilience.md) → [Module 11](modules/11-reliability-slos-observability-and-dr.md) | Design a multi-tenant order/chat API with idempotency, cache invalidation, and SLOs; verify the invariants in `examples/` |
| **Debug production latency** | [Module 02](modules/02-back-of-the-envelope-estimation.md) → [Module 03](modules/03-networking-edge-and-cdn-composition.md) → [Module 08](modules/08-rate-limiting-load-shedding-and-resilience.md) → [Module 11](modules/11-reliability-slos-observability-and-dr.md) | Trace a request path, distinguish queueing from fan-out, write a burn-rate alert, and propose a bounded retry budget |
| **Design an AI feature** | [AI Engineering Study Path](../ai-engineering/STUDY-PATH.md) → [Module 25](modules/25-reliable-ai-systems.md) → [Module 14 §6](modules/14-canonical-designs-transactional-and-staff.md#6-llm-serving--chatgpt-architecture-modern-2026-staff-design) | Defend the Validator Sandwich, cache accept predicate, atomic RPM+TPM+USD admission, and bounded agent loop |
| **Prepare for a cloud architect exam** | [Module 01](modules/01-framing-requirements-and-delivery.md) → [Module 03](modules/03-networking-edge-and-cdn-composition.md) → [Module 11](modules/11-reliability-slos-observability-and-dr.md) → [cloud tracks](../cloud-foundations/MAPPING.md) | Use [`exams/architect-certs-bridge.md`](exams/architect-certs-bridge.md) and the 70-question bridge bank |

## 3. Transparent Boundaries and Capabilities

| This track owns | Delegated owners | How to use the boundary |
| :-- | :-- | :-- |
| Requirements-to-HLD composition, estimation, component placement, SLO math, canonical designs, reliable-AI and secure-by-design composition | Protocol and storage mechanics ([`networking`](../networking/README.md), [`data-systems`](../data-systems/README.md), [`distributed-systems`](../distributed-systems/README.md)), algorithm proofs ([`dsa`](../../algorithms/dsa/README.md)), provider service semantics ([`aws`](../../technologies/aws/README.md), [`gcp`](../../technologies/gcp/README.md), [`azure`](../../technologies/azure/README.md), [`cloudflare`](../../technologies/cloudflare/README.md)) | Link to the owner for definitions and proofs; add only the composition, selection rationale, and trade-off in this track |
| Interview delivery framework, grading rubrics, mock loops, design vocabulary | Certification domain guides in cloud tracks; exam banks in each owner track | State assumptions, estimates, trade-offs, and failure handling explicitly; cite the owner when a question crosses tracks |
| The 30-case Master Index and canonical-design deltas | Existing [Modules 12](modules/12-canonical-designs-read-heavy-and-content.md), [13](modules/13-canonical-designs-realtime-geo-and-streams.md), [14](modules/14-canonical-designs-transactional-and-staff.md), [16](modules/16-distributed-key-value-store.md)–[24](modules/24-digital-wallet.md), [28](modules/28-canonical-designs-case-studies-iv.md), and [31](modules/31-canonical-designs-v-production-deltas.md) own the deep architectures; [`ml-foundations`](../../algorithms/ml-foundations/README.md) owns fraud/ranking metrics | Use the [README Master Index](README.md) as the reference map; do not create a parallel case list |

## 4. Navigation Hygiene

- Start with the seven-stop table when you are new to the track; jump by role when you have a concrete task.
- Every module ends with an Interview Drill; use the drill before moving to the next stop.
- Keep the [cheatsheet](CHEATSHEET.md) open during practice, and treat the [exams](exams/README.md) matrix as the coverage source of truth.
- If a source adds only a list of questions or another roadmap graphic, record it in a research note instead of creating a duplicate module.

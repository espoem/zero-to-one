# Instagram queue: System Design and Data (sources 65–110)

## Method and scope

- Capture method and limits are as in [`ig-q-ai.md`](ig-q-ai.md#method-and-scope). All sources of this lane were captured. Source 76 joined this lane after its topic was known.
- Comparison: module bodies of `architecture/system-design`, `architecture/data-systems`, `technologies/postgres`, `technologies/kafka` and `technologies/redis` were searched. PostgreSQL gaps were also checked against the local branch `track/gate-postgres` of 2026-12-25, because that track is being edited.
- Long SQL decks (65, 79, 110) were compared by their topic headings, not problem by problem. Primary sources below are still to be verified.

## Sources

| No. | Format | Captured | Topics | Disposition |
| :-: | :-- | :-: | :-- | :-- |
| 65 `DfJ4S4WkyHe` | carousel, 16 | yes | 150 SQL optimisation problems: indexes, plans, predicates, joins, aggregation, subqueries, windows, pagination, design, transactions, large data | Mostly covered by postgres M02–M08 and M11; gaps G1, G2 |
| 66 `DhQYKrtI3j9` | carousel, 20 | yes | Request path, latency, estimation, scaling, caching, SQL and NoSQL, indexes, transactions, replication, sharding, CAP, queues, idempotency, rate limiting, API styles, sign-in, resilience, observability | Covered: system-design M01–M11 and the owning tracks |
| 69 `DhQLw5HEkdA` | carousel, 14 | yes | Monolith, layered, client–server, microservices, event-driven, serverless, hexagonal, clean, CQRS, event sourcing, microkernel | Covered: system-design M27 and M29, event sourcing M24 |
| 72 `DhSeOnWEo5k` | carousel, 8 | yes | 36 data-engineering concepts: ingestion, file and table formats, lake and warehouse, modelling, pipeline reliability, governance | Ingestion and reliability covered (data-systems M09–M11, kafka M09); gaps G4, G5, G6 |
| 76 `DhPgd9kEq7Z` | carousel, 16 | yes | Backend interview handbook: HTTP, REST, servers, SQL, indexes, transactions, auth, security, caching, queues, scaling, distributed systems, microservices | Covered by the owning tracks; no new gap |
| 78 `Dg10yL3hkBY` | reel | caption and poster | Blue-green and canary deployment | Covered: system-design M11, argocd |
| 79 `DhLDV0vGbIy` | carousel, 20 | yes | 180 SQL problems: basics, aggregates, joins, subqueries, windows, performance, partitioning, normal forms | Covered by postgres M02–M07 and M11; gaps G1, G2 |
| 82 `DhJ9RZXgGvi` | 1 image | yes | Fifteen system-design concepts from load balancer to autoscaling | Covered: system-design M03–M08, M27; dsa consistent hashing |
| 85 `DhSnFH9Hw1p` | carousel, 11 | yes (caption in Hindi, slides in English) | 25 rate-limiting questions: algorithms, shared counters, races, Lua, Redis failure, tiers, token limits, 429 headers | Covered: system-design M08 and M25, redis M07 |
| 96 `DhN0Gr5yLzB` | reel | caption and poster | dbt interview questions: models, tests, snapshots, incremental models | dbt is not taught; the ideas fit gap G4. A dbt track or module needs operator approval |
| 97 `DhQTh8Rn0JJ` | carousel, 20 | yes | 18 microservice patterns with use and avoid conditions | All 18 named in system-design M27 and M29 or M08; gap G8 |
| 102 `DhUBxGyOFj-` | reel | caption and poster | Five ways to delete duplicate rows | Not taught; gap G2. `QUALIFY` is not PostgreSQL syntax and is out of scope |
| 110 `DhR331jD1ae` | carousel, 20 | yes | SQL problem patterns: top N, Nth value, duplicates, anti-join, group average, self-join, running totals, LAG, streaks, pivot, shares, cohorts, funnels, relational division, recursion | Mostly covered by postgres M03–M04; gaps G2, G7 |

## Ranked gaps

| Rank | Gap | Owner and place | Suggestion | Primary source to check |
| :-: | :-- | :-- | :-- | :-- |
| G1 | Bitmap scans are not explained: they appear in the glossary, in exam distractors and in one M07 trade-off sentence. BitmapAnd, BitmapOr and a comparison of scan node types are missing | postgres M07 §5 | Add one table of scan nodes and one plan with a bitmap combination, including the lossy recheck. Prove the node types on the pinned version without timing assertions. | PostgreSQL 18 documentation: Using EXPLAIN; Combining Multiple Indexes |
| G2 | Deleting duplicate rows while keeping one is not taught | postgres M03 §7 or M04 | Show the window-function and `USING` forms, a preview query first, batching, and the unique constraint that stops new duplicates. Test with NULL keys. | PostgreSQL 18 documentation: DELETE; window functions; unique constraints |
| G3 | Views and materialised views are not taught; materialised views appear only in passing | postgres M04 (appended section) | Cover plain view expansion, materialised view staleness, `REFRESH ... CONCURRENTLY` with its unique-index need, and when a summary table is better. | PostgreSQL 18 documentation: CREATE MATERIALIZED VIEW; REFRESH MATERIALIZED VIEW |
| G4 | Dimensional modelling is not taught: fact grain, additive measures, slowly changing dimensions. A star schema appears only inside one case (system-design M13) | data-systems (planned M13 pipelines module, or M01) | Add grain, additive measures and an SCD type 2 example built with `MERGE`, with the late-arriving change case. Data Vault needs one line at most. | Kimball Group dimensional modeling techniques; PostgreSQL 18 MERGE |
| G5 | Columnar file and open table format mechanics are only partly shown (gcp M07 has min/max pruning; system-design M13 and M14 name Parquet and Iceberg): row groups, snapshot and manifest commit, small-file compaction are missing | data-systems M02 or M10, with M12 | Explain how statistics skip data and how an atomic metadata swap gives a commit. | Apache Parquet format specification; Apache Iceberg table specification |
| G6 | Data contracts, lineage and catalogue exist only as vocabulary | data-systems M10 | Add what a contract checks, where it fails a pipeline, and lineage as an impact question. | Open Data Contract Standard; OpenLineage specification |
| G7 | "Has all of them" queries (relational division) are not shown | postgres M04 | Add one example with `GROUP BY ... HAVING count(DISTINCT ...)` and the `NOT EXISTS` form. Low priority. | PostgreSQL 18 documentation: aggregate functions |
| G8 | Microservice patterns are named with trade-offs, but most lack a plain "avoid when" condition. Low priority | system-design M29 | Add one short condition to the vocabulary rows that have none, such as gateway, BFF, sidecar and anti-corruption layer. | Source 97 is only a prompt; check Newman, Building Microservices |

## Earlier decisions

Data-engineering pipelines (source 36) are an in-scope candidate that waits for operator approval as data-systems M13; see [`scope-inclusion-candidates-2026-12.md`](scope-inclusion-candidates-2026-12.md). G4, G5, G6 and the dbt reel (96) belong to that decision and should not be built separately.

## Out of scope

- MySQL or warehouse-only syntax (`QUALIFY`), gated PDFs, comment offers and engagement text.
- A separate interview-question list: the tracks already have exam banks.

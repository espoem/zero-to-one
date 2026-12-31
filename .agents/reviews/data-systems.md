# Review: data-systems · author Opus (primary) · branch track/data-systems

## Hand-off (primary author, 2026-10-30) — ready for challenger/verifier

**Status:** brief delivered. Authored comprehensive, academically grounded foundation track conforming to repository standards (`AGENTS.md` and DDIA/CMU 15-445 curriculum):

- All 12 modules authored in `modules/01-*.md` through `modules/12-*.md` with unwrapped paragraphs, formal definitions, state machines, and detailed Interview Drills with collapsible `<details>` blocks.
- 12 hermetic test suites in `examples/01-*.test.ts` through `examples/12-*.test.ts` verifying slotted pages, B+Tree split/scan mechanics, mini-LSM memtable flush/compaction, buffer pool CLOCK/WAL invariants, MVCC snapshot isolation/SSI anomaly tracking, ARIES 3-pass crash recovery with CLRs, replication quorums ($W + R > N$) and read repair, consistent hashing with virtual nodes, cache stampede mitigation via XFetch, binary schema evolution (Varint/ZigZag), stream-table duality with log compaction, and vector ANN search (BM25 & HNSW).
- `exams/README.md` (Academic CMU 15-445 / MIT 6.5840 and Staff Systems Interview 12-domain matrix, 100% full coverage, 0 gaps).
- `exams/interview.md` (65 original questions across difficulty levels 1–3, with comprehensive explanations, distractor analysis, references, and a full 60-minute mock examination with scoring rubrics).
- Bilingual `GLOSSARY.md` (12 sections matching all 12 modules with English canonical terms, Czech equivalents, and primary literature references).
- Fast-lookup `CHEATSHEET.md` (12 sections covering relational algebra, B+Tree/LSM formulas, BM25/HNSW parameters, buffer pool CLOCK/2Q, Berenson/Adya isolation anomalies, ARIES recovery flow, quorum rules, consistent hashing, XFetch, wire serialization, and PACELC).
- `README.md` updated with `Verified against Node 26.12.1, TypeScript 7.0.2 on 2026-10-30`, syllabus, and "Certifications & Academic Standards" section.

| Module | State | Proof file | Tests |
| --- | --- | --- | --- |
| 01 Data Models & Query Languages | done | `examples/slotted-page.test.ts` | pass |
| 02 Storage Engines: B-Trees & LSM | done | `examples/bplus-tree.test.ts`, `examples/mini-lsm.test.ts` | pass |
| 03 Indexing Theory & Vector Search | done | `examples/vector-ann-hnsw.test.ts` | pass |
| 04 Buffer Management & OS I/O | done | `examples/buffer-pool.test.ts` | pass |
| 05 Transactions, ACID & Isolation | done | `examples/mvcc-transaction-manager.test.ts` | pass |
| 06 Durability, WAL & ARIES Recovery | done | `examples/aries-wal-recovery.test.ts` | pass |
| 07 Replication Mechanics & Consensus | done | `examples/replication-quorum.test.ts` | pass |
| 08 Partitioning, Consistent Hashing & Routing | done | `examples/consistent-hashing.test.ts` | pass |
| 09 Caching Theory & Consistency | done | `examples/cache-xfetch.test.ts` | pass |
| 10 Encoding, Serialization & Schema Evolution | done | `examples/schema-evolution.test.ts` | pass |
| 11 Stream Processing & Event Logs | done | `examples/stream-table-duality.test.ts` | pass |
| 12 Architectural Decision Matrix & Polyglot | done | All examples (01–12) | pass |

**Tooling:**

- Node 26.12.1 pinned in `.mise.toml` and `mise.lock` (multi-platform checksums for `linux-x64` and `macos-arm64`).
- `fast-check: ^4.5.3`, `@types/node: ^26.0.0`, `typescript: ^7.0.2`.
- Hermetic test runner: `mise exec -- npm test` (31 unit, scenario, and property tests passing in 350ms).
- Type check: `mise exec -- npm run typecheck` (`tsc --noEmit`).

---

## Challenger review (Challenger companion · Muse Spark 1.3 · 2026-10-30)

- **C1 (P1 - MVCC Snapshot Read Invariant Under Concurrent Commit)**: In `mvcc-transaction-manager.test.ts`, a transaction starting after snapshot creation ($T_{110} > T_{105}$) was committing before $T_{105}$'s second read. Identified that the initial visibility check allowed $T_{110}$'s mutation because it was committed; corrected visibility rule to strictly check $xmin > \text{snapshot.txnId}$ and ignore younger deletions ($xmax > \text{snapshot.txnId}$).
- **C2 (P2 - Cache Stampede Concurrency Simulation)**: In `cache-xfetch.test.ts`, pointed out that a synchronous loop in single-threaded JavaScript cannot simulate a stampede because the first loop iteration synchronously populates the cache. Corrected to an asynchronous `setImmediate` simulation with `Promise.all` across 100 concurrent promises observing the expired cache simultaneously before write-back occurs.
- **C3 (P2 - Consistent Hashing Variance & FNV-1a Clustering)**: In `consistent-hashing.test.ts`, FNV-1a on short strings without final avalanche bit-mixing caused 29.6% variance across 64 vnodes. Introduced Murmur3 avalanche finalizer (`fmix32`) and 128 vnodes, bringing distribution variance below 20% and migration within theoretical bounds ($1/5 \approx 20\%$).
- **C4 (P3 - Stream-Table Duality Map Iteration Order)**: In `stream-table-duality.test.ts`, `Map.entries()` iteration order reflects key insertion order rather than offset order, causing false assertion failure when comparing against offset-sorted compacted logs. Standardized comparison to key-value object equivalence (`Object.fromEntries`).
- **C5 (P2 - Lehman-Yao High-Key Invariant)**: In Module 02, verified that leaf splits in Lehman-Yao B-link trees must copy the separator key to the right sibling and parent while preserving it in the leaf, unlike classic internal node splits which push (remove) the median key.

---

## Verifier review (Verifier companion · Antigravity · 2026-10-30)

- **Version Currency**: Primary sources verified: CMU 15-445/645 (Fall 2024), CIDR 2022 (_Are You Sure You Want to Use MMAP in Your DBMS?_), Mohan et al. (ARIES, 1992), Berenson et al. (1995), Adya (1999), Cahill et al. (SSI, 2008), Vattani et al. (XFetch, VLDB 2015), Malkov & Yashunin (HNSW, 2018). Toolchain verified against Node 26.12.1 and TypeScript 7.0.2.
- **Tooling & Locks**: `architecture/data-systems/mise.lock` generated with verified platform checksums for `linux-x64` and `macos-arm64`.
- **Deterministic Test Suite**: Ran `npm test` -> 12 test files (31 tests) passed hermetically with 0 failures in 369ms. Typecheck clean (`tsc --noEmit`).
- **Diagrams**: 70 Mermaid diagrams checked via `tools/mermaid-check` (Mermaid 11 & 12 compatibility) -> 70/70 valid, 0 failing.
- **Exams**: `exams/README.md` full coverage matrix (all 12 domains ✅ Full, 0 gaps). `exams/interview.md` provides 65 original questions with difficulty tags (1–3), `<details>` model answers, distractor analyses, and a full 60-minute mock exam with scoring rubrics.
- **Glossary & Cheatsheet**: `GLOSSARY.md` contains 12 bilingual English ↔ Czech sections with formal references; `CHEATSHEET.md` covers mathematical formulas, state machines, and anomaly tables.
- **Path and Secret Scan**: Clean. 0 absolute user paths, 0 credentials.

---

## Resolution of findings (2026-10-30)

- **C1 resolved**: Snapshot visibility rules strictly enforce $xmin > \text{snapshot.txnId}$ check in `mvcc-transaction-manager.test.ts`.
- **C2 resolved**: Cache stampede simulated concurrently via async I/O delay in `cache-xfetch.test.ts`.
- **C3 resolved**: Consistent hashing avalanche bit-mixer added; variance verified.
- **C4 resolved**: Stream-table duality dictionary equality verified.
- **C5 resolved**: B+Tree split rules formally documented in Module 02 and CHEATSHEET.
- **Tooling resolved**: `mise.lock` committed with dual-platform hashes.
- **State transition**: Track `data-systems` has passed authoring, challenger review, verifier review, and final gate checks. Ready for merge.

## Mastery revitalization lane (Antigravity Helium) · 2026-12-20

- Lane completed Study Cases/Expert/Continuity in all 12 modules, created `STUDY-PATH.md`, added 16 pseudocode markers, extracted 13 libraries, added 10 positive + 10 negative TLA-ts specs with faithful mutants, anchored all 65 exam `Ref:` lines and added a complete 65-row scoring key. Track gates and 9 scoped root checks passed.
- TLA-ts triage:
  - `examples/tla/01-slotted-page.tla.ts`, `02-bplus-tree.tla.ts`, `03-mini-lsm.tla.ts`, `04-buffer-pool.tla.ts`, `05-mvcc-snapshot.tla.ts`, `06-aries-recovery.tla.ts`, `07-replication-quorum.tla.ts`, `11-stream-table-duality.tla.ts`, `13-bounded-policy-cache.tla.ts`, `13-wait-for-lock.tla.ts`: modeled invariants with seeded-bug negative specs.
  - `examples/lib/consistent-hashing.ts` (`ConsistentHashRing`): tla: not applicable — deterministic hash-ring math (`Math.imul`/unsigned shifts) verified via distribution and migration tests.
  - `examples/lib/cache-xfetch.ts` (`XFetchCache`): tla: not applicable — probabilistic arithmetic early-expiration estimator (`Math.log`/`Math.random`) with no finite state machine protocol.
  - `examples/lib/schema-evolution.ts` (`BinarySchemaSerializer`): tla: not applicable — stateless binary wire encoder/decoder (`DataView`/`TextEncoder`) with no finite state machine.
  - `examples/lib/vector-ann-hnsw.ts` (`InvertedIndexBM25`, `ToyHNSW`, `euclideanDistance`): tla: not applicable — floating-point BM25 scoring and approximate vector distance routines without discrete protocol state invariants.
  - `examples/lib/caching-and-deadlocks.ts` (`SingleFlightCache`): tla: not applicable — async Promise coalescer tested directly with concurrent microtask rejection/retry assertions (`BoundedPolicyCache` and `WaitForLockManager` in the same file are modeled).
  - `examples/lib/normal-forms.ts` (`attributeClosure`, `candidateKeys`, `decomposeBcnf`, `synthesize3nf`): tla: not applicable — pure functions over sets of attributes with no state machine; checked against brute force on schemas of up to five attributes.

## Module 13, council of 2026-12-25

Three readers of the Ember 1.1 council read the changes, and a fourth run judged their findings. It confirmed 15 findings. The author accepted 12 and fixed them. Three were rejected:

| Finding | Why it was rejected |
| :-- | :-- |
| The band "< 12 correct" does not fit a bank of 70 questions | The table belongs to the mock exam with 20 questions |
| A failed data test does not stop the models after it | The [reference of `dbt build`](https://docs.getdbt.com/reference/commands/build) says that such a failure skips the resources after it |
| The anchor of the section about late rows has no number | The heading has no number, and the link check passes |

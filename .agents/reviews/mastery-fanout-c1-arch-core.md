# C1 Fan-out Review — Architecture Core (Ember 1.1, read-only)

- Scope: `architecture/system-design`, `architecture/ai-engineering`, `architecture/functional-programming`, `architecture/cloud-foundations`
- Commit inspected: `a7b4f94a2d2812a94b417c5703dba71ab51a886c` (`feat(curriculum): revitalize mastery layers across all 33 tracks`), branch `track/mastery-revitalization-2026-12`
- Contract: root `AGENTS.md` (Topic Module Standard, §8 Mastery Layers, §9 TLA-ts, Certification, Code Example Languages)
- Method: committed-tree inspection plus repo checkers run scoped to the four tracks. No repo file modified except this report.

## Checker evidence (clean)

- `tools/proof-check/check.mjs` (4 tracks): `66 module(s), 0 issue(s)` — canonical Study Cases (Case headings + exactly the three lead-ins), Expert bullets (Trigger/Observable/Blast radius/Decision + exact-title or `non-executable` Proof), Continuity prev/next + STUDY-PATH links all pass.
- `tools/link-check/check.mjs`: `3005 link(s), 0 broken, 0 to pending tracks` — every exam `Ref:` module anchor and `#anchor` resolves.
- `tools/pseudocode-check/check.mjs`: `4 track(s), 0 issue(s)`; additionally verified every `<!-- algorithm: NAME lib=<path>#<export> -->` marker's lib file exists, contains the named export, and is followed by a ` ```text ` fence whose first line is an ALL-CAPS signature.
- `tools/heading-check` 0 duplicates (92 files), `tools/table-check` 499 tables 0 failing, `tools/wrap-check` 0, `tools/mermaid-check` 211 diagrams 0 failing, `tools/katex-check` 4642 expressions 0 failing, `tools/svg-check` 109 SVGs passed.
- `tools/tla-check/run.mjs --repo .` (repo-wide): `223 positive spec(s), 258 negative spec(s), 0 issue(s)` — exit codes, Bounds/Unmodeled headers, invariant module anchors, and mutant faithfulness gate all pass (scoped re-runs for functional-programming and ai-engineering also 0 issues). Findings C1-ACORE-01/-09 concern coverage/faithfulness beyond what the gate's static checks enforce, verified by direct diff and class inventory.
- `tools/check-questions.ts` (repo-wide): `Audited 2781 questions across 39 files. Detected 0 schema issues.` Independently re-parsed all five banks in scope (158 + 70 SD, 75 AI, 65 FP, 65 CF): sequential IDs, and every `<details>` answer letter matches its scoring-key row (0 mismatches).
- No audience-tier labels (`Beginner`/`Medior`/`Senior`/`Junior`) in any module or STUDY-PATH; no duplicate Study Case or Expert titles within a track; no `/Users/…`, credential, or e-mail leaks (only documented `example.com`/`bank.com`/`gmail.com` fixtures); no assert-less or `assert.ok(true)` vacuous tests found by scan; Cloud Continuity "Stop N of 14" matches module numbers; STUDY-PATH mastery-ladder Expert/Case counts match actual bullet counts where stated.

Counts: **0 blocker, 4 major, 5 minor** (9 findings).

---

## Findings

### C1-ACORE-01 · major · system-design TLA-ts triage leaves 34 stateful classes unmodeled

- Where: `.agents/reviews/system-design.md:315`; e.g. `architecture/system-design/examples/lib/system-design-models.ts:648` (`LruCache`), `:736` (`WTinyLfuCache`), `:510` (`ConsistentHashRing`), `architecture/system-design/examples/lib/message-queue-models.ts:46` (`SegmentedCommitLog`)
- Evidence: "stateful classes in those files not listed above remain a tla: gap for a later hardening pass (`RoundRobinClusterLimiter`, `ConsistentHashRing`, `LruCache`, `WTinyLfuCache`, `SnowflakeGenerator`, `InMemoryFeedTable`, `GutterCache`, `ColdClusterWarmup`, `RemoteMarkerCache`, `GeohashProximityIndex`, `PointQuadtree`, `TwoTierProximityCache`, `HashShardedLeaderboard`, `RangeShardedLeaderboard`, `IdempotentScoreIngestor`, `SegmentedCommitLog`, `LocationCacheWithTtl`, `NearbyFriendsPubSubRouter`, `GeohashRandomDiscoveryRouter`, `SuperTileRoutingIndex`, `SemanticCacheGuard`, `ProviderCircuitBreakerRouter`, `BoundedAgentExecutor`, `ApiDefensePipeline`, `FieldRedactingAuditLogger`, `PolicyEngine`, `LagCompensationBuffer`, `AuthoritativeGameServer`, `PredictedClient`, `MultiSegmentTrainInventory`, `BrokerageOmsRms`, `PostSearchIndex`, `SimplifiedDoc`, `PairMatchStore`)". Verified by grep: all 34 classes exist in `examples/lib/` and none is named in any positive spec under `examples/tla/`.
- Contract: AGENTS.md §9 requires TLA-ts bounded model checks for stateful TypeScript implementations — "state machines, protocols, concurrency, locking, transactions, caches, queues, and invariant-bearing data structures"; only pure/no-state-machine code may be triaged `tla: not applicable`. Caches, queues/logs, and sharded leaderboards above are squarely in the modeled categories. The disclosure is honest, but a recorded gap is not a triage.
- Fix: add positive+negative TLA-ts specs for the invariant-bearing classes (at minimum the caches `LruCache`/`WTinyLfuCache`/`TwoTierProximityCache`/`LocationCacheWithTtl`, the queue `SegmentedCommitLog`, and the sharded leaderboards), importing the real `examples/lib/` implementations; for any class claimed non-stateful, replace its name in the gap list with a one-line `tla: not applicable — <reason>` justification an auditor can check against the class body.

### C1-ACORE-02 · major · functional-programming: entire Scala SUTs live inside `.test.scala` files

- Where: `architecture/functional-programming/examples/scala/AlgebraicLaws.test.scala:9` (`trait Monoid[A]:`), `:34` (`trait Functor`), `:37` (`trait Applicative`), `:50` (`trait Monad`), `:62` (`trait Traverse`), `:83` (`enum Validated`); `architecture/functional-programming/examples/scala/TrampolineAndST.test.scala:9` (`enum TailRec[A]:`), `:89` (`object PureQuicksort:` with `def sort` at `:122`)
- Evidence: the only Scala sources in the track are the two `*.test.scala` files plus `project.scala` (dependencies only); e.g. `TrampolineAndST.test.scala:122` defines the quicksort algorithm the suite then tests, and `AlgebraicLaws.test.scala:13-104` defines the `Monoid`/`Functor`/`Applicative`/`Monad`/`Traverse` instances under test. No non-test Scala source exists to import.
- Contract: AGENTS.md §9/§154 — implementation, data-structure, and protocol logic never live inside test files; the TLA-ts spec and tests must import one shared implementation. The same rule applied to the track's secondary language by the brief ("no implementation logic left in test files").
- Fix: move the type-class/SUT definitions to non-test Scala sources (e.g. `examples/scala/src/AlgebraicLaws.scala`, `TrampolineAndST.scala` in the default package or a named package), leave only the MUnit/ScalaCheck suites in `*.test.scala`, and update `test:scala`/`typecheck` invocation if the layout requires it.

### C1-ACORE-03 · major · ai-engineering: Python SUTs live inside the pytest file

- Where: `architecture/ai-engineering/examples/python/test_mcp_python_realisations.py:80` (`def parse_plan_with_retry(...)`), `:127` (`class FakeModel:`), `:141` (`def run_agent_loop(`)
- Evidence: `run_agent_loop` at `:141-168` is a full agent-loop implementation (stop_reason handling, tool dispatch, allow-list check, transcript pairing) exercised by `test_raw_loop_bounds_tool_calls_and_pairs_results`; `parse_plan_with_retry` at `:80-91` is the bounded-retry logic asserted by `test_pydantic_structured_output_retry_is_bounded`. The file is the track's only Python source.
- Contract: same test-file prohibition as C1-ACORE-02 (AGENTS.md §154; brief scope: no implementation logic left in test files). A pytest file that defines the system under test cannot be imported by any other consumer and the "tests" partly assert their own fixtures.
- Fix: extract `build_official_server`/`host_allows_tool`/`parse_plan_with_retry`/`FakeModel`/`run_agent_loop` (and the `Plan`/`Transcript` models) into a non-test module such as `examples/python/mcp_realisations.py`; keep `test_mcp_python_realisations.py` as imports-plus-assertions only.

### C1-ACORE-04 · minor · cloud-foundations: OIDC validation logic defined inside the test that "proves" it; audience never checked

- Where: `architecture/cloud-foundations/examples/03-iam-evaluation-and-workload-identity.test.ts:83` (`function validateFederation(`), module claim at `architecture/cloud-foundations/modules/03-identity-and-authorization-models.md:197`
- Evidence: the Expert bullet at module line 197 states the rule "Validate issuer, subject/repository, audience, and expiry before exchanging the JWT" and cites the test `"proves OIDC workload identity eliminates static long-lived credentials"`. That test defines `validateFederation` inline (`:83-93`) checking only `iss`, `sub`, `exp` — `aud` is declared in `OidcTokenClaims` (`:79`) and set on the token (`:98`) but never compared — then asserts the helper accepts/rejects. The named proof therefore exercises test-local logic, not any `examples/lib/` implementation (no federation validator exists in `examples/lib/cloud-models.ts`). Same pattern, weaker, at `examples/04-cidr-planning-and-vpc-peering.test.ts:47` (`canRouteDirectly`, asserted false for A–C by construction), cited by `modules/04-virtual-networking.md:193`.
- Contract: AGENTS.md §8 Expert Proof must be an exact test title "and the assertion it proves" against the claimed boundary; §9/§154 forbid implementation logic in test files. A self-defined helper's pass/fail is tautological proof.
- Fix: move `validateFederation` into `examples/lib/` (adding the missing `aud` check and a wrong-audience rejection assertion), import it in the test, and correct the module's Proof sentence to name the audience assertion; either export a peering-reachability helper from `lib/` for M04 or downgrade that bullet's Proof to `non-executable — <reason>` with the prose anchor.

### C1-ACORE-05 · major · cloud-foundations: "Full Mock Exam Scoring Key" ranges mislabel domains and passing targets

- Where: `architecture/cloud-foundations/exams/cloud-architecture-interview.md:1336` (`## Full Mock Exam Scoring Key & Remediation Breakdown`), rows `:1340-1345`
- Evidence: the table claims `Q 001 – 010` = "Domain 1: Resilient & Multi-AZ Architectures" at 8/10, `Q 011 – 020` = Secure Identity, `Q 021 – 030` = Networks, `Q 031 – 040` = Storage/Databases, `Q 041 – 050` = Event-Driven, `Q 051 – 065` = Cost at 11/15, headed "Passing Target (72%)". Actual question headers are 5-per-domain blocks then shuffled: `Q-CLOUD-001`–`005` Resilient (`:9`), `Q-CLOUD-006` Secure Identity (`:113`), `Q-CLOUD-011` Networks (`:218`), `Q-CLOUD-016` Data Systems (`:322`), `Q-CLOUD-021` Event-Driven (`:426`), `Q-CLOUD-026` Cost (`:530`), `Q-CLOUD-031` Secure Identity (`:634`). Every range row except the last names the wrong primary domain for half its questions, and the row targets sum to 51/65 ≈ 78%, not the stated 72% (47/65). The mock section itself is `## Domain Comprehensive Mock Exam (Questions 031–065)` (`:632`, 35 questions), which the range key does not describe.
- Contract: AGENTS.md Certification §4 — mock exam must match the real exam's domain mix "with a scoring key"; a key that misattributes domains and thresholds misdirects remediation.
- Fix: rebuild the table from the actual headers — either per-domain targets computed from the real domain counts in the 031–065 mock set (with the denominator stated), or delete the range table and point to the complete per-item bank key at `:1347` (which is itself correct: all 65 answers match the `<details>` answers). Recompute "72%" as 47/65 or state the percent the rows actually require.

### C1-ACORE-06 · minor · ai-engineering: mock "Scoring Key" contains only readiness bands, no per-item answers

- Where: `architecture/ai-engineering/exams/ai-engineering.md:1634` (`### Scoring Key & Readiness Rubric`), table `:1636-1641`
- Evidence: the 40-question Timed Mock Exam (`:1617`) lists its selected IDs by domain (`:1625-1632`) but its scoring table has only four score-band rows (`36–40`, `30–35`, `24–29`, `< 24`) — no correct answer for any of the 40 items. (The complete 75-row bank key at `:1535` does contain the answers, and all 75 match the `<details>` blocks, but the mock section never references it.)
- Contract: AGENTS.md Certification §4 — mock exam "with a scoring key". Peer tracks in this slice provide per-item mock keys (system-design `interview.md` 50-row and `architect-certs-bridge.md` 60-row keys; FP 30-row key at `fp-interview.md:1381`).
- Fix: add a 40-row per-item mock key (ID → answer, copied from the verified bank key) under the existing rubric, or retitle the heading `### Readiness Rubric` and add an explicit pointer to the complete bank scoring key.

### C1-ACORE-07 · minor · system-design: five exam `Ref:` official-document URLs are Wikipedia articles

- Where: `architecture/system-design/exams/interview.md:533`, `:655`, `:1036`, `:2401`, `:2759`
- Evidence: `https://en.wikipedia.org/wiki/Consistent_hashing`, `…/wiki/Generic_cell_rate_algorithm`, `…/wiki/Count%E2%80%93min_sketch`, `…/wiki/IEEE_754`, `…/wiki/Cache_(computing)` are the second reference in those answers' `Ref:` lines; the module anchors themselves all resolve (link-check clean).
- Contract: AGENTS.md Certification §4 answer format requires "references to the teaching module and the official documentation page" with `<official doc URL>`. Wikipedia is not the official documentation for consistent hashing, GCRA, Count-Min Sketch, IEEE 754, or caching.
- Fix: replace each with the primary source — e.g. Karger et al., "Consistent Hashing and Random Trees" (the module's own §2.2 citation), the GCRA definition in ITU-T I.371 / the module's §2.6 source, Cormode & Muthukrishnan's Count-Min Sketch paper, the IEEE 754 standard page, and a cache-theory primary reference — keeping the already-correct module anchor first in each `Ref:`.

### C1-ACORE-08 · minor · ai-engineering: unsourced precise outcome metrics presented as real case studies

- Where: `architecture/ai-engineering/modules/01-llm-fundamentals-prompt-and-context-engineering.md:141` (`## 6. Case Study: Eliminating Silent JSON Drift…`, metrics at `:143-147`), `architecture/ai-engineering/modules/03-advanced-rag-patterns.md:192` (`:194-196`), `architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md:128` (`:130`), same pattern at `modules/02-rag-pipeline-and-vector-retrieval.md:156` and `modules/04-agent-harness-and-orchestration-engineering.md:304`
- Evidence: M08 `:130` states as fact that a legal-ops team "spent `\$14,200/month`", reached "`96.4%` vs `96.1%`", "cutting monthly serving spend by `79%` and p95 latency from `4.8 s` to `0.65 s`"; M01 `:147` claims a cache fix "yielded an `84%` prefix-cache hit rate and cut input spend by `68%`"; M03 `:196` claims accuracy "+19 points" and tokens "cut… by `72%`". No source, citation, or hypothetical framing accompanies any of these sections — they are headed "Case Study" in past tense. (Contrast system-design M27's explicitly hypothetical "Consider a B2B commerce… platform".)
- Contract: AGENTS.md Version Currency §4 — mark any claim not verified against a primary source with `(unverified)`; Topic Depth §1 requires anchoring claims in primary sources. Precise invented benchmarks teach false calibration.
- Fix: retitle each section "Illustrative composite case study" (or add a one-line framing that figures are synthetic teaching values), or attach a verifiable source/`(unverified)` marker per claim. No test depends on these numbers.

### C1-ACORE-09 · minor · system-design: wallet TLA mutant is not a faithful copy differing only by the seeded bug

- Where: `architecture/system-design/examples/tla/negative/mutants/event-sourced-wallet-bug.ts:1` ("Faithful copy of EventSourcedWalletMachineCore … with one seeded bug") vs `architecture/system-design/examples/lib/24-wallet-core.ts:264`, `:294`, `:333`
- Evidence: beyond the seeded removal of the idempotency guard in `processTransferCommand`, the mutant (131 lines) omits entire real methods present in the lib class: `processShardLegCommand` (`24-wallet-core.ts:264`), `applyReplicatedEvents` (`:294`), `getAllBalances`, and `getBalanceAtSeq` (`:333`) — a 62-line normalized diff against the real class, versus ≤12 changed lines for every other mutant in the four tracks (checked class-by-class). The positive spec (`examples/tla/24-event-sourced-wallet.tla.ts`) only exercises `processTransferCommand`, so the gate still passes, but the mutant file's own header claim is false.
- Contract: AGENTS.md §9 — a negative spec imports "a faithful copy of the implementation … that differs from the real code only by the seeded bug".
- Fix: regenerate the mutant as a full copy of `EventSourcedWalletMachineCore` from `24-wallet-core.ts` with only the idempotency-check removal, and correct the header comment to match; re-run `tools/tla-check` for the wallet specs.

---

## Summary

0 blocker · 4 major (C1-ACORE-01 SD TLA stateful-class gap, -02 FP Scala test-file SUTs, -03 AI Python test-file SUTs, -05 CF mock scoring-key ranges) · 5 minor (-04 CF inline OIDC/peering helpers, -06 AI mock key bands-only, -07 SD Wikipedia Ref URLs, -08 AI unsourced case-study metrics, -09 SD wallet mutant over-simplified).

Everything mechanical is clean at `a7b4f94`: canonical mastery layers in all 66 modules, links/anchors, pseudocode markers, tables, wrap, Mermaid/KaTeX/SVG, and the question-bank schema + answer-to-key agreement pass their checkers, with no tier labels or leaks. The residual risk is concentrated in (a) verification depth — unmodeled stateful classes in system-design and SUTs embedded in Scala/Python test files — and (b) exam-key accuracy in cloud-foundations/ai-engineering mock sections.

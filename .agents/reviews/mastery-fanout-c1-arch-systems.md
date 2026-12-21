# C1 Arch-Systems Fan-Out Review — architecture/* (data-systems, distributed-systems, networking, security-identity)

- Target: commit `a7b4f94a2d2812a94b417c5703dba71ab51a886c` on `track/mastery-revitalization-2026-12` (verified `HEAD` at review start; no tracked files modified by this review except this report).
- Scope inspected: 55 modules (12 + 14 + 14 + 15), `STUDY-PATH.md`, `exams/`, `examples/lib`, `examples/*.test.ts`, `examples/tla` (positive + negative + mutants), `.agents/reviews/<track>.md` TLA triage entries.
- Gates re-run on the slice (all exit 0): `link-check` (1824 links, 0 broken), `proof-check` (55 modules, 0 issues), `pseudocode-check` (4 tracks, 0 issues), `heading-check` (0 duplicates), `mermaid-check` (266 diagrams, 0 failing), `table-check` (202, 0 failing), `wrap-check` (0), `katex-check` (3601 expressions, 0 failing), repo-wide `check-questions` (2781 questions, 0 schema issues — see C1-ASYS-01/02 for a checker-masking gap), per-track `npm test` (data-systems 34 tests + 10/10 TLA; distributed-systems 59 tests + 12/12 TLA; networking 40 tests + 10/10 TLA; security-identity 68 TS + 5 Python tests + 6/6 TLA), per-track `typecheck` (4 OK), root `lint`/`fmt:check` (OK).
- Counts: **10 findings — 0 blocker, 3 major, 7 minor.** No tier labels, no leaks (tracked files), and no stale Expert proof titles were found; the majors are exam scoring-key errors that the repo checkers currently mask or do not cross-check.

## Findings

### C1-ASYS-01 — major — networking interview scoring key gives wrong multi-select answers (3 rows)

- Where: `architecture/networking/exams/interview.md:1324`, `:1338`, `:1350`.
- Evidence:
  - `:1324`: `| Q-INT-010   | Architecture & Models      | multi    |     2      |    A,A,D,B     |` — but the question's own answer at `:218` is `**A and B.**`
  - `:1338`: `| Q-INT-024   | Protocols & Transport      | multi    |     2      |    A,A,D,B     |` — answer at `:503` is `**A and B.**`
  - `:1350`: `| Q-INT-036   | Addressing & Routing       | multi    |     2      |    A,A,D,B     |` — answer at `:755` is `**A and B.**`
- Contract: AGENTS.md Certification §4 requires a mock exam "with a scoring key" and §4 Answers require the correct answer per question; a scoring-key row that disagrees with the question's declared answer is a broken key (the repo checker `tools/check-questions.ts` currently masks this because its `normalizeAnswer` turns the word "and" in `A and B` into letters `A,D`, producing exactly `A,A,D,B`).
- Exact fix: in the Complete Scoring Key table change all three cells `A,A,D,B` → `A,B` (Q-INT-010, Q-INT-024, Q-INT-036). Optionally fix `normalizeAnswer` in `tools/check-questions.ts` to strip the words `AND`/`OR` before splitting, so the gate catches this class.

### C1-ASYS-02 — major — networking N10-009 scoring key gives wrong multi-select answers (5 rows)

- Where: `architecture/networking/exams/n10-009.md:1624`, `:1637`, `:1652`, `:1676`, `:1692`.
- Evidence:
  - `:1624`: `| Q-N10-009-004 | Domain 1.0 | multi    |     2      |    A,A,D,C     |` — answer at `:79` is `**A and C.**`
  - `:1637`: `| Q-N10-009-017 | Domain 1.0 | multi    |     2      |    A,A,D,C     |` — answer at `:337` is `**A and C.**`
  - `:1652`: `| Q-N10-009-032 | Domain 2.0 | multi    |     2      |    A,A,D,B     |` — answer at `:667` is `**A and B.**`
  - `:1676`: `| Q-N10-009-056 | Domain 4.0 | multi    |     2      |    A,A,D,B     |` — answer at `:1165` is `**A and B.**`
  - `:1692`: `| Q-N10-009-072 | Domain 5.0 | multi    |     2      |    A,A,D,B     |` — answer at `:1521` is `**A and B.**`
- Contract: same as C1-ASYS-01 (AGENTS.md Certification §4 scoring key must match each question's declared answer).
- Exact fix: change `:1624` and `:1637` cells to `A,C`; change `:1652`, `:1676`, `:1692` cells to `A,B`.

### C1-ASYS-03 — minor — networking N10-009 mock list links two questions to the wrong anchors

- Where: `architecture/networking/exams/n10-009.md:1713`, `:1738`.
- Evidence:
  - `:1713`: `5. **Domain 1.0 (Concepts)**: [Q-N10-009-010](#q-n10-009-014--domain-10--difficulty-1--single) (TCP TIME_WAIT Rationale)` — link text Q-010 (the TIME_WAIT question at `:187`) points at Q-014's anchor (ECN question at `:267`).
  - `:1738`: `30. **Domain 5.0 (Troubleshooting)**: [Q-N10-009-071](#q-n10-009-070--domain-50--difficulty-2--single) (TCP Window Scale WAN Cap)` — link text Q-071 (window-scale question at `:1490`) points at Q-070's anchor (ICMP question at `:1470`).
  - Both anchors exist (so `link-check` passes), but each target is a different question from the one named and described.
- Contract: AGENTS.md §6 Links Must Resolve requires links to the intended headings; mock-exam item identity (ID + anchor + description) must agree.
- Exact fix: `:1713` anchor → `#q-n10-009-010--domain-10--difficulty-2--single`; `:1738` anchor → `#q-n10-009-071--domain-50--difficulty-2--scenario` (match each target heading's slug exactly).

### C1-ASYS-04 — minor — networking stale test-suite counts (14 suites / 33 tests)

- Where: `architecture/networking/README.md:142`; `architecture/networking/exams/n10-009.md:1747`.
- Evidence:
  - `README.md:142`: `# Run the complete test suite (14 suites, 33 tests)` — actual track state is 15 `examples/*.test.ts` suites and 40 tests (`mise exec -- npm test` reports `tests 40 / suites 15`, all passing).
  - `n10-009.md:1747`: `execute the 14 verification test suites in examples/` — same stale count (15 suites exist, `examples/01-*.test.ts` … `15-load-balancing-algorithms.test.ts`).
- Contract: AGENTS.md Version Currency §1 / Topic Depth §3 (verified, current numbers; stale counts misstate the executable-proof surface the track claims).
- Exact fix: `README.md:142` → `# Run the complete test suite (15 suites, 40 tests)`; `n10-009.md:1747` → `execute the 15 verification test suites in examples/`.

### C1-ASYS-05 — minor — distributed-systems exam README difficulty inventory is stale

- Where: `architecture/distributed-systems/exams/README.md:44-46`.
- Evidence: README claims `Difficulty 1 …: 25 questions`, `Difficulty 2 …: 35 questions`, `Difficulty 3 …: 15 questions`. Counting `difficulty` tags in `exams/interview.md` headings (and identically in its scoring-key table) gives **11 / 46 / 18** (total 75).
- Contract: AGENTS.md Certification §6 Upkeep (inventory must be re-checked and updated in the same change) and Version Currency §1 (verified numbers).
- Exact fix: change lines 44–46 to 11 / 46 / 18 questions respectively.

### C1-ASYS-06 — minor — data-systems MVCC TLA spec Bounds overstate the modeled domain

- Where: `architecture/data-systems/examples/tla/05-mvcc-snapshot.tla.ts:1` (guards at `:27`, `:33`, `:44`; transactions opened at `:15-21`).
- Evidence: header claims `2 fixed rows ('a', 'b'), at most 3 concurrent transactions beyond initial seed T1, at most 5 steps`. In the spec body: row `'b'` never occurs (only `'a'` is inserted/read/updated); only two transactions are opened beyond the seed (`t1Snap`, `t2Snap` at lines 18–21, i.e. 3 `beginTransaction` calls total including seed `t0`); every action guard is `steps >= 4`, so the modeled step counter maxes at 4, not 5.
- Contract: AGENTS.md Topic Depth §9 (Bounds must honestly list each finite domain; "Report bounds honestly. A passing TLA-ts run means no stated invariant was violated inside the enumerated domains").
- Exact fix: rewrite line 1 to `// Bounds: 1 fixed row ('a'), seed transaction plus at most 2 concurrent transactions (T1, T2), at most 4 steps. Unmodeled: …` (keep the existing Unmodeled list). No spec-logic change needed; re-run `test:tla` to confirm green.

### C1-ASYS-07 — minor — networking ARP Expert proof does not exercise the exact-TTL boundary it claims

- Where: `architecture/networking/modules/02-link-layer-and-switching.md:322`; proof test `architecture/networking/examples/02-arp-and-ethernet.test.ts:62-65`; lib `architecture/networking/examples/lib/02-arp-vlan.ts:93`.
- Evidence: bullet title/decision rule claim expiry requires age **strictly greater** than TTL and entries are preserved "at exactly the TTL boundary" (`if (now - entry.timestamp > this.ttlMs)` in lib). The cited test asserts only `t0 + 500` (hit) and `t0 + 1500` (miss) — it never looks up at `t0 + 1000`, so a `>=` mutant would pass this test undetected. (The bounded TLA spec `02-arp-cache.tla.ts` does model the `<= TTL` boundary, but the Expert Proof cites the unit test, not the spec.)
- Contract: AGENTS.md Topic Depth §8 Expert form ("Never cite a whole test file as proof unless its named test actually exercises the claimed boundary").
- Exact fix: in `02-arp-and-ethernet.test.ts` add `assert.equal(arpCache.lookup('10.0.0.1', t0 + 1000), '00:11:22:33:44:55');` between the existing +500 and +1500 assertions (exactly-at-TTL must still hit, and must not evict before the +1500 check), and extend the module Proof tail to mention the exact-boundary assertion.

### C1-ASYS-08 — minor — security-identity hybrid-key Expert proof asserts only one of the two components

- Where: `architecture/security-identity/modules/14-expert-topics.md:306`; proof test `architecture/security-identity/examples/14-envelope-encryption-and-crypto-shredding.test.ts:58-71`; lib `architecture/security-identity/examples/lib/14-envelope.ts:104-112`.
- Evidence: bullet claims the derived key changes "when either component changes" (classical **or** post-quantum). The cited test only replaces the classical secret (`computeHybridSharedSecret(crypto.randomBytes(32), postQuantumMLKEMSecret)` at test lines 66–70) and asserts `notDeepEqual`; it never replaces the post-quantum secret alone. The module's own Proof tail honestly limits itself to "a different output when the classical secret changes", so the bullet's either/or claim is unproven by its cited proof (lib concatenates both inputs at `14-envelope.ts:109`, so this is a proof gap, not a lib bug).
- Contract: AGENTS.md Topic Depth §8 Expert form (named test must actually exercise the claimed boundary).
- Exact fix: in the test, after the classical-change assertion add the symmetric case — `computeHybridSharedSecret(classicalX25519Secret, crypto.randomBytes(32))` — assert `notDeepEqual` against the original hybrid secret; update the module Proof tail to "asserts different outputs when either the classical or the post-quantum secret changes".

### C1-ASYS-09 — major — security-identity mock M-01…M-90 answers omit required distractor analysis and Refs, and have no scoring-key table

- Where: `architecture/security-identity/exams/sy0-701.md:1633-2892` (mock questions), rubric at `:2896-2900`.
- Evidence: pattern for all 90 mock items, e.g. M-01 at `:1633-1646`:
  - Heading `#### M-01 · Domain 1.0 · single` carries no `difficulty <1-3>` tag and no `Q-SY0-701-NNN` ID.
  - Answer block is only `**A.** <one-paragraph explanation>` — no `- Why not B/C/D:` lines and no `- Ref: [modules/…](…#anchor), <official URL>` line. Verified by script: 90/90 M sections contain neither `Why not` nor `Ref:` (the 75 bank questions in the same file all comply).
  - Closing "Scoring Rubric & Grading Key" (`:2896-2900`) gives only a raw-score formula and threshold — there is no per-question M-01…M-90 answerkey table (contrast the complete 75-row bank key at `:1534`).
  - This `#### M-` mock format is unique repo-wide (`git ls-files | xargs grep -ln '^#### M-'` returns only this file); the other three tracks' mocks reuse fully-formatted bank questions.
- Contract: AGENTS.md Certification §4 — every question's `<details>` answer must contain the correct answer, a concise explanation, **why each distractor is wrong**, and references to the teaching module **and** the official documentation page; the mock exam must ship "with a scoring key".
- Exact fix: for each M-01…M-90 answer add per-distractor `- Why not X: …` lines and a `- Ref: [modules/NN-….md](../modules/NN-….md#<exact-anchor>), <official-doc URL>` line (anchors must resolve under `link-check`), add difficulty tags to the M headings, and append a complete `M-01…M-90` scoring-key table (ID | Domain | Type | Answer) after `:2900`. Alternative acceptable fix: rebuild the mock as a sampled subset of the 75 compliant bank questions (with the SY0-701 90-question count then restated honestly), as the other tracks do.

### C1-ASYS-10 — minor — security-identity mock passing-threshold arithmetic is off by one question

- Where: `architecture/security-identity/exams/sy0-701.md:2900`.
- Evidence: `Passing Threshold: ≥ 750 / 900 (Requires at least 73 / 90 correct answers)` under the stated formula `Score = 100 + (Correct/90 × 800)` (`:2899`). But 73 correct → `100 + 73/90×800 = 748.9 < 750`; the minimum passing raw score is 74 (→ 757.8).
- Contract: AGENTS.md Certification §4 (mock must match the real exam's passing standard with a correct scoring key) and Version Currency §1 (verified numbers).
- Exact fix: change `:2900` to `(Requires at least 74 / 90 correct answers)`.

## Checked clean (no finding)

- Canonical mastery layers: all 55 modules have the exact `## Study Cases: Common Failure Modes vs. Production Practice` (2–3 cases, three canonical lead-in bullets each), `## Expert and Niche Boundary Cases` (2–4 canonical bullets with Trigger/Observable/Blast/Decision/Proof), `## Continuity` (numeric prev/next chain, `../STUDY-PATH.md` link with correct stop, cross-track labels with owning-track prefix and §-anchor agreement) and Interview Drill sections; `proof-check` passes with 0 issues, including exact Expert proof test-title resolution (127 executable proofs resolve to declared leaf tests; 41 `non-executable —` proofs each give a specific hermeticity reason). No exact-duplicate case/expert titles within or across the slice modules.
- STUDY-PATH accuracy: ordered-route stop numbers in every Continuity section match the Mastery Ladder Stop column; ladder rows exist for every module and link both Study-Cases and Expert anchors; per-module Expert-case counts in the ladders match the module bullets. (Route-next equals numeric-next in these four tracks, so no separate Route-next line is required — the pass holds under `proof-check`.)
- Pseudocode markers: 95 markers (16 + 18 + 33 + 28) all pass `pseudocode-check`; spot-verified signatures/exports against `examples/lib` (including class-method and re-export cases such as networking `15-load-balancing.ts` → `15-balancing-core.ts`).
- TLA-ts: 38 positive + 38 negative specs pass `tla-check` (exit codes match suffixes, ≥2 reachable states, no skip/narrowing lines); every positive spec starts with `// Bounds:` + unmodeled statement, exports a `(): boolean` invariant with a resolving `// Invariant: [Module …](…#anchor)` link, and imports only its own track's `examples/lib`; negative specs import only `negative/mutants/` copies, and every mutant diffs from its real lib file by only the seeded bug (+1..+3/−1..−7 lines, verified by diff for all 38). Unmodeled lib files are triaged in `.agents/reviews/<track>.md` with `tla: not applicable — <reason>` lines in all four tracks (single exception: C1-ASYS-06 header wording).
- Exams (bank questions): all 351 bank questions (65 + 75 + 60 + 76 + 75) have sequential IDs, difficulty tags, complete Ref lines with resolving module anchors **and** official URLs, hands-on items reference runnable `*.test.ts` files, and complete scoring-key tables — except the networking multi-select cells in C1-ASYS-01/02. Coverage matrices contain no ❌/🟡 gap rows; stated domain weights sum to 100 in all four tracks.
- No tier labels (`Beginner/Medior/Senior/Junior`) anywhere in tracked slice Markdown; no leaks (no `/Users/…`, usernames, real emails, tokens, or private keys in tracked files — only `example.com`/`victim@…` placeholders in test fixtures).
- No lib implementation logic left in `*.test.ts` files: no classes and no algorithm functions are defined in test files; the only test-local logic is harness/oracle scaffolding (e.g. the naive-TTL counterfactual simulator in `data-systems/examples/09-cache-xfetch.test.ts:11-25`, BFF login driver in `security-identity/examples/15-express-auth-bff.test.ts:49-88`, glossary parsers in `15-security-vocabulary-invariants.test.ts`). No vacuous assertions (`assert.ok(true)` etc.) and no skipped/todo tests were found; all four suites pass as listed above.

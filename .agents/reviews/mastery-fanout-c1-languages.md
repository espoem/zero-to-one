# Mastery fan-out review C1 — languages (CSS, JavaScript, TypeScript, Python, Scala)

- Target: branch `track/mastery-revitalization-2026-12`, commit `a7b4f94` (verified with `git rev-parse`).
- Scope inspected as committed files (`git ls-files`): `languages/css` (58 files), `languages/javascript` (91), `languages/typescript` (206), `languages/python` (72), `languages/scala` (36). Untracked local artifacts (`.pyc`, Scala `.class`/`.tasty`, TypeScript hash-named files) were excluded as not committed.
- Method: canonical-form parsers over all 67 modules, exact-title resolution for every Expert `Proof:`, STUDY-PATH stop/ladder checks, pseudocode/TLA/exam cross-checks against implementations and tests, repo checker runs, and targeted test-body reads. No repo file was modified except this report.

## Checker results (all pass — findings below are semantic, not mechanical)

- `node tools/proof-check/check.mjs <5 tracks>` — `67 module(s), 0 issue(s)`
- `node tools/pseudocode-check/check.mjs <5 tracks>` — `5 track(s), 0 issue(s)` (47 markers: CSS 9, JS 11, TS 9, Python 8, Scala 10)
- `node tools/link-check/check.mjs <5 tracks>` — `2181 link(s), 0 broken, 0 to pending tracks`
- `bun tools/check-questions.ts "languages/<track>/exams/*.md"` — 0 schema issues for all five banks (CSS 75, JS 100, TS 75, Python 80, Scala 65 questions)
- `node tools/tla-check/run.mjs languages/<track>/examples/tla` — 0 issues for CSS (2+2), JS (3+4), TS (2+4), Python (5+5)
- Spot test run: `node --test languages/css/examples/15-ui-vocabulary-invariants.test.ts` — 6 pass, 0 fail.

## Verified clean (no finding)

- Canonical sections: all 67 modules have `## Study Cases: Common Failure Modes vs. Production Practice` (≥2 sequential cases, exactly 3 bullets with the three canonical lead-ins), `## Expert and Niche Boundary Cases` (2–4 canonical bullets), `## Continuity` (bidirectional numeric Previous/Next chain, STUDY-PATH link, cross-track labels), and an Interview Drill.
- Expert proofs: 199 bullets total (CSS 45, JS 39, TS 42, Python 45, Scala 28); every executable proof title was resolved verbatim in its cited test file (0 missing). Exceptions are findings C1-LANG-03 (Python blanket `non-executable`) and C1-LANG-10 (quoting format only).
- STUDY-PATH: Mastery Ladder Expert titles match module bullets verbatim in all five tracks; Continuity stop numbers (`stop N of M`) are correct in every module. CSS/JS/Python/TS use `#ordered-route`; Scala uses `#core-route` (heading `## Core Route`), consistently linked.
- Pseudocode: every marker's pseudocode fence starts with `NAME(`, has `// invariant:`, sequential 1-indexed lines, an `**Optimizations:**` paragraph, a Markdown link to the lib file, and a real exported symbol (spot-checked JS `INORDER_ITER` vs `inorderIter`, CSS `DETECT_LAYOUT_THRASHING` vs `PipelineAnalyzer.detectLayoutThrashing` — both faithful). Python/Scala lib files carry disclosed `pseudocode-check symbol shim` / `Export marker` comments because the checker only recognises JS-style `export`; the named Python `def`/`class` and Scala `object`/`class`/`def` symbols do exist.
- TLA mechanics (CSS/JS/TS): positive specs import the real `examples/lib/` implementation, negatives import only `examples/tla/negative/mutants/` copies diff-verified as faithful single-bug mutants, negative count ≥ invariant count, every spec has `// Bounds:`, `// Unmodeled:`, and a module-linked `// Invariant:`. JS/TS/CSS invariants are observations over real state, not restatements of action guards.
- Exams (except findings): Q IDs sequential per series, every `Ref:` anchor resolves (link-check), complete scoring-key tables exist (CSS 75, JS 100 bold rows, TS 75, Python 80, Scala 65), mock sections present in all banks.
- Audience tiers: no `Beginner|Medior|Senior|Junior` label in any track Markdown (modules, STUDY-PATH, exams). Leaks: no absolute paths, usernames, tokens, or real credentials in tracked files; only `example.com`-style placeholders (plus one `matt@totaltypescript.com` fixture at `languages/typescript/examples/11-runtime-boundaries/zod-schema-validation.test.ts:122`, a public-site example address — not counted).
- Scala TLA/proof triage is accurate: per-bullet reasons name the missing scenario (e.g. `languages/scala/modules/02-...md:433` erased `ClassTag` dispatch) and grep of the MUnit suites finds no such test; `.agents/reviews/scala.md:34` correctly states TLA-ts cannot import Scala and `examples/tla` is intentionally absent.
- CSS review residual (`.agents/reviews/css.md:77`, `@property` first-vs-last-wins) is already resolved in the module: §2 (`languages/css/modules/09-...md:117`) and Interview Drill Q3 (`:219`) both say last valid `@property` wins. Not a finding.

## Findings

Counts: **0 blocker, 3 major, 9 minor (12 total).**

### C1-LANG-01 — major — CSS complete scoring key gives wrong answers for all 13 multi-select questions

- `languages/css/exams/interview.md:1645`: `| Q-CSS-004 | Platform Specs | multi | 2 | A, A, D, C | Module 01 |`
- `languages/css/exams/interview.md:80`: `**A and C.**`
- Evidence: every multi-select row in the Complete Question Bank Scoring Key (`:1636`) lists four letters including distractors and a duplicated `A` (e.g. `A, A, D, C`, `B, A, D, C`), while each question's `<details>` answer names exactly two letters. Affected rows: Q-CSS-004, 010, 020, 025, 030, 035, 040, 045, 050, 055, 060, 065, 070 (13/13 multi rows; single/scenario/ordering rows verify clean).
- Contract: AGENTS Certification §4 (complete scoring key; answers with correct letter per question).
- Fix: replace each multi key with the detail-answer letters — 004 `A, C`; 010 `A, C`; 020 `A, C`; 025 `A, B`; 030 `B, C`; 035 `A, B`; 040 `A, B`; 045 `A, B`; 050 `A, B`; 055 `B, C`; 060 `A, B`; 065 `A, C`; 070 `A, B` — then re-run a key-vs-detail diff (as done here) until 0 mismatches.

### C1-LANG-02 — major — Python TLA-ts specs verify TypeScript mirrors, not the Python implementations they claim to model

- `languages/python/examples/tla/10-queue-shutdown.tla.ts:3`: `// Implementation: languages/python/examples/lib/10-queue-state.ts (canPut, canGet, afterGet, afterShutdown) mirrors examples/lib/queue_state.py.`
- `languages/python/examples/tla/15-request-lifecycle.tla.ts:3`: `// Implementation: ... mirrors examples/lib/asgi_boundary.py.`
- `languages/python/examples/lib/15-request-lifecycle.ts:4`: `export type LifecyclePhase = 'init' | 'open' | 'background' | 'closed';` — `languages/python/examples/lib/asgi_boundary.py:38,76` defines only `resolve_route` and `project_response`; it has no lifecycle phases, background, or teardown state to mirror.
- `languages/python/examples/lib/10-queue-state.ts:1`: `// Pure bounded-queue lifecycle mirroring examples/lib/queue_state.py for TLA-ts checks.` — the TS mirror invents a `draining` phase (`10-queue-state.ts:5`) absent from `queue_state.py:19` (`BoundedQueue` with a single `_shutDown` boolean, no draining state), and the `07-import-state.ts` mirror functions are unconditional constants (`cacheAfterFailure(): CacheState { return 'none'; }`), so the specs prove the mirror+spec glue, not the Python code (which pytest tests separately).
- Contract: AGENTS §9 — “The test file and the TLA-ts spec import the exact same implementation; a model never copies, reimplements, or simplifies it.”
- Fix: align Python with the Scala triage (`.agents/reviews/scala.md:34`): record `import_machinery.py`, `queue_state.py`, `orchestrator.py` and the generator/request lifecycles as `tla: not applicable — TLA-ts cannot import Python; pytest/Hypothesis is the proof`, and either delete `examples/lib/{05,07,10,14,15}-*.ts` mirrors + `examples/tla/` specs or relabel every spec/STUDY-PATH claim (`languages/python/STUDY-PATH.md:95`, `.agents/reviews/python.md:72-73`) as abstract protocol sketches of module prose that do **not** verify Python code. Do not keep the current “mirrors `lib/*.py`” Implementation lines.

### C1-LANG-03 — major — all 45 Python Expert proofs are blanket `non-executable` parser excuses, including triggers pytest already asserts

- `languages/python/modules/04-descriptors-metaclasses-and-attributes.md:298`: `Proof: non-executable — interpreter MRO construction requires CPython class creation outside proof-check's TypeScript test parser`
- `languages/python/examples/test_04_descriptors_metaclasses_and_attributes.py:147`: `def test_c3_linearization_inconsistency_rejection() -> None:` with `:163` `with pytest.raises(TypeError, match="Cannot create a consistent method resolution"):`
- `languages/python/modules/08-cpython-internals-and-bytecode.md:193` (`gc.disable()` bullet, `non-executable — collector enablement ... require CPython outside proof-check's TS test parser`) vs `languages/python/examples/test_08_cpython_internals_and_bytecode.py:44` `gc.disable()` and `:60` `assert collected_count > 0` in `test_cyclic_reference_garbage_collection`.
- Evidence: Python is 45/45 `non-executable` (CSS 10/45 with suite-specific reasons, JS/TS 0, Scala 28/28 with suite-specific “has no …” reasons). The stated reason is uniformly the checker parser (`languages/python/STUDY-PATH.md:94`), not absence of a test — yet the C3 bullet is directly asserted by the pytest above, and the GC bullet is partially asserted. The remaining bullets were spot-checked and mostly do lack a matching pytest assertion (e.g. class-scope comprehension `test_02...py:132` tests function-scope isolation, not class scope; reflected-subclass, `frozendict`, `maxsize=0`, `pop_all()` have no test), so the blanket reason is inaccurate in both directions.
- Contract: AGENTS §8 — executable proof is an exact test title; `non-executable — <specific reason>` is for boundaries the suite cannot assert.
- Fix: extend `tools/proof-check` to parse pytest `def test_*` titles in `test_*.py` (mirroring Scala's disclosed limitation instead), convert M04:298 to an executable proof citing `test_c3_linearization_inconsistency_rejection`, add the missing acyclic-free assertion for M08:193 (or narrow the bullet to the cycle behaviour the test proves), and rewrite the other 43 reasons in Scala style (“the pytest suite has no … test”) where the suite truly lacks coverage.

### C1-LANG-04 — minor — JS Mock B falsely claims all 9 Classes-section items are dedicated class questions

- `languages/javascript/exams/interview.md:2362`: `**Coverage:** All 9 items in the Classes section are dedicated class questions from the bank.`
- `languages/javascript/exams/interview.md:2358`: `| Classes and Class-Based Approach (23%) | 9 | 022, 030, 031, 033, 035, 036, 037, 083, 088 |`
- Evidence: `Q-JSI-022` is `· this ·` (`:499`), `Q-JSI-033` is `· Objects and prototypes ·` (`:765`), `Q-JSI-083` is `· Metaprogramming ·` (`:1890`), `Q-JSI-088` is `· Modern ECMAScript ·` (`:1992`). Only 030/031/035/036/037 are `· Classes ·`; the bank has just 8 Classes questions total, so 9 dedicated items cannot exist.
- Contract: AGENTS Certification §4 (mock domain mix must match the real exam).
- Fix: replace `:2362` with “5 of the 9 Classes-section items are dedicated class questions (030, 031, 035, 036, 037); 022 (this), 033 (objects/prototypes), 083 (metaprogramming) and 088 (modern ECMAScript) are cross-domain items”, or swap in the unused Classes items 038–040 and still correct the count claim.

### C1-LANG-05 — minor — TypeScript bank Contents and mock counts are stale (S-035/H-002 vs actual S-040/H-003)

- `languages/typescript/exams/certificates-dev-typescript.md:5`: `Contents: ... [Advanced](#advanced) (S-001–S-035) · [Hands-on](#hands-on-challenges) (H-001–H-002) ...`
- `languages/typescript/exams/certificates-dev-typescript.md:1568`: `**Questions (40):** S-001 to S-035 (all), plus M-005, M-010, M-020, M-030, M-035.`
- `languages/typescript/exams/certificates-dev-typescript.md:1570`: `**Challenges (2):** H-001, H-002.`
- Evidence: Advanced series runs `Q-TSC-S-001`–`Q-TSC-S-040` (40 items, last at `:1505`), hands-on runs `H-001`–`H-003` (`:1529,1540,1551`), the Complete Scoring Key itself says `` `Q-TSC-S-001`–`Q-TSC-S-040` `` and `` `H-001`–`H-003` `` (`:1589`), and `exams/README.md:50` correctly states 35 Mid + 40 Advanced, 3 hands-on. “S-001 to S-035 (all)” is therefore false, and S-036–S-040 are silently excluded from the mock.
- Contract: AGENTS Certification §4 (mock matches real count/domain mix; sequential IDs with no stale ranges).
- Fix: update `:5` to `(S-001–S-040)` and `(H-001–H-003)`; at `:1568` either include S-036–S-040 in the mock selection/domain table or change “(all)” to “S-001–S-035 (subset)” and state S-036–S-040 are excluded carry-over.

### C1-LANG-06 — minor — Scala scoring-key prose falsely says ordering rows use `A` marker

- `languages/scala/exams/scala-epfl-interview.md:1291`: `Every question in the bank has exactly one row below; ordering and hands-on rows use \`A\` as the verified-solution marker because those question types have no multiple-choice option list.`
- `languages/scala/exams/scala-epfl-interview.md:1325`: `| Q-SCALA-031 | ... | ordering | 2 | B | Module 04 |` (also `:1358` Q-SCALA-064 `B`)
- Evidence: ordering questions do have A–D options (e.g. Q-SCALA-031 `:601` with answer `**B.**`) and their scoring rows carry the real letter; only hands-on rows use the `A` marker. All 65 rows were cross-checked against detail answers with 0 mismatches — the rows are right, the sentence is wrong.
- Contract: AGENTS Certification §4 (complete, accurate scoring key).
- Fix: change `:1291` to “hands-on rows use `A` as the verified-solution marker; ordering rows give the correct sequence letter”.

### C1-LANG-07 — minor — Scala LazyList “avoids head retention” test asserts only the millionth value

- `languages/scala/examples/01-AdtsEnumsAndLazyList.test.scala:70`: `"LazyList generated via def avoids head retention across 1,000,000 elements"`
- `languages/scala/examples/01-AdtsEnumsAndLazyList.test.scala:75-76`: `val millionth = naturalsFrom(1).drop(999_999).head` / `assertEquals(millionth, 1_000_000)`
- Evidence: the body asserts traversal correctness only — no `WeakReference`, GC, heap, or retention observation. Exam `Q-SCALA-010` (`languages/scala/exams/scala-epfl-interview.md:193,197`) nevertheless claims the suite proves the traversal happens “without head retention”.
- Contract: AGENTS §3 (executable proofs must actually assert the claimed behaviour; no vacuous placeholder tests).
- Fix: rename the test to `"LazyList generated via def traverses 1,000,000 elements"` and delete “without head retention” from Q-SCALA-010's prompt/answer, or add a deterministic retention assertion (hold/no-hold `val` + `WeakReference`/`System.gc()`) proving the claim.

### C1-LANG-08 — minor — unverified CHAMP speedup multiplier in Scala collection table

- `languages/scala/modules/02-adts-enums-pattern-matching-and-collections.md:219`: `~2–3x faster iteration than Scala 2.12 HAMT`
- Evidence: no benchmark citation, workload, or `(unverified)` marker at the line or in the CHAMP section (`:240-245` cites the OOPSLA paper for layout, which predates the Scala 2.13 implementation and does not measure against Scala 2.12 HAMT).
- Contract: AGENTS Version Currency §4 (mark unverifiable claims `(unverified)`; verify numbers against a primary source).
- Fix: cite the measurement source (benchmark, workload, hardware) for the 2–3× figure, or replace with the qualitative layout claim from `:245` and drop the multiplier.

### C1-LANG-09 — minor — unverified Python toolchain speedup multipliers (×10–100) presented as fact

- `languages/python/modules/07-imports-modules-and-packaging.md:240`: `making installation 10–100x faster.`
- `languages/python/modules/01-execution-model-and-tooling.md:131`: `Ruff["ruff (Linter, import sorter, code formatter - 10-100x faster)"]`
- `languages/python/modules/14-then-vs-now-version-history-and-capstone.md:15`: `| 100x faster Rust toolchain, deterministic locks |`
- Evidence: none of the three lines carries a citation or `(unverified)` marker; the wheels figure in particular is stated as a universal Interview Drill answer with no workload (download vs build, package size, cache state).
- Contract: AGENTS Version Currency §§1,4 (verify versions/numbers against a primary source; mark the rest `(unverified)`).
- Fix: attach the vendor benchmark pages (Ruff/uv documentation) at each line and qualify as vendor-reported with workload, or add `(unverified)` and remove the precise ranges from the drill answer at `07-...md:240`.

### C1-LANG-10 — minor — five Expert proofs deviate from the canonical backticked-title form

- `languages/javascript/modules/06-agents-realms-job-queue.md:387`: `› "resolve reads \`then\` synchronously; ..."`
- `languages/typescript/modules/05-classes-mutability-and-ts-only-syntax.md:736`: `› "#private is a runtime guarantee; ..."`
- `languages/typescript/modules/08-type-derivation-and-template-literals.md:884`: `› "\`string & {}\` keeps literal ..."`
- `languages/typescript/modules/10-type-safe-api-design-patterns.md:771`: `› "only Disposable values ..."` and `:773`: `› "AsyncDisposable requires ..."`
- Evidence: AGENTS §8 canonical form is `` › `"<exact test title>"` `` (quoted title inside backticks); these five use bare `› "<title>"`. All five titles do exist verbatim in their cited test files and `proof-check` accepts the bare form (`tools/proof-check/check.mjs:111` TITLE_RE), so this is format drift only.
- Fix: wrap each title in backticks (`` › `"..."` ``) at the five lines above.

### C1-LANG-11 — minor — four Python mock-exam `Ref:` lines omit the official documentation URL

- `languages/python/exams/interview.md:1814`: `- Ref: [modules/03-...md](...#5-memory-optimization-with-__slots__), [modules/08-...md](...#4-the-cyclic-garbage-collector)` (no URL)
- Same pattern at `:1876`, `:1926`, `:1964` (all inside the Timed Mock Examination scoring keys, `:1746`ff; all 80 main-bank refs do carry URLs and `check-questions` passes).
- Contract: AGENTS Certification §4 Ref format (`[module](#anchor), <official doc URL>`).
- Fix: append the corresponding `https://docs.python.org/3/...` URL to each of the four Ref lines, matching the main-bank pattern.

### C1-LANG-12 — minor — CSS Module 15 uniqueness bullet cites only the well-formedness test

- `languages/css/modules/15-ui-engineering-vocabulary.md:241`: `**Glossary rows must be well-formed and unique — Trigger:** Adding a duplicated term or a row missing ... Proof: [...15-ui-vocabulary-invariants.test.ts...] › \`"keeps every glossary row a well-formed 4-column table row"\` — asserts no row has an empty term, Czech field, definition, or source.`
- `languages/css/examples/15-ui-vocabulary-invariants.test.ts:99`: `it('keeps glossary terms unique', () => {` — the uniqueness assertion exists but is not cited.
- Evidence: the cited test (`:89-97`) checks empty fields only; duplicate detection is the separate uncited test at `:99-109`. The proof sentence itself is accurate for the cited test, but the bullet's trigger/observable signal (duplicated term) is not proved by it.
- Contract: AGENTS §8 (each proof names the exact test asserting the claimed boundary; never cite a test that does not exercise it).
- Fix: chain the second title in the same proof — append `, \`\"keeps glossary terms unique\"\`` (proof-check supports chained titles) — or split the bullet.

## Summary for integrator

Mechanical gates are green across the slice; the actionable debt is concentrated in exam scoring accuracy (C1-LANG-01, -04, -05, -06, -11), Python proof/model honesty (C1-LANG-02, -03), and small factual/format drift (C1-LANG-07–10, -12). Scala's blanket `non-executable` TLA/proof triage was verified accurate and should be the template for the Python fixes.

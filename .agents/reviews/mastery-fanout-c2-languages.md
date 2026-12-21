# Mastery fan-out review C2 — languages (CSS, JavaScript, TypeScript, Python, Scala)

- Target: branch `track/mastery-revitalization-2026-12`, commit `eec404d` (clean tree at review start, verified with `git status --short`, `git branch --show-current`, and `git log --oneline -5`).
- Scope inspected as committed files: `languages/css`, `languages/javascript`, `languages/typescript`, `languages/python`, and `languages/scala`, plus the slice-affecting parts of `.agents/reviews/mastery-fanout-c1-languages.md`, `.agents/reviews/mastery-fanout-c1-crosscut.md`, `.agents/reviews/python.md`, `.agents/reviews/scala.md`, and `.agents/STATUS.md`.
- Method: diff of `a7b4f94..eec404d` for the slice, re-runs of every named checker and every track test/typecheck/lint/format gate, a scripted scoring-key-versus-detail-answer diff for all five banks, mutant-versus-lib diffs for the CSS/JavaScript/TypeScript TLA-ts negatives, pseudocode-versus-implementation reads, and semantic spot-checks of Expert proofs and `non-executable` reasons.
- Verdict: **0 blockers, 0 majors, 5 minors.** Every cycle-1 languages finding (C1-LANG-01 through C1-LANG-12) and every slice-affecting cross-cutting finding is substantively fixed at `eec404d`; the five minors below are documentation-drift residuals, four of them created or left behind by the cycle-1 fixes themselves.

## Checker and gate results at eec404d (all pass)

- `node tools/proof-check/check.mjs` over the five tracks — `67 module(s), 0 issue(s)`; `node tools/pseudocode-check/check.mjs` — `5 track(s), 0 issue(s)`; `node tools/link-check/check.mjs` — `2181 link(s), 0 broken, 0 to pending tracks`.
- `node tools/check-questions.ts` per bank — 0 schema issues for CSS (75 questions), JavaScript (100), TypeScript (75 multiple-choice plus H-001–H-003), Python (80), and Scala (65).
- `node tools/tla-check/run.mjs` per track — CSS 2 positive + 2 negative, JavaScript 3 + 4, TypeScript 2 + 4, all 0 issues; Python and Scala intentionally have no `examples/tla/` directory (triage below).
- Wrap, table, heading, Mermaid, and KaTeX checkers over the slice — 0 wrapped lines, 351 tables, 99 files, 123 diagrams, and 569 math expressions, all passing.
- Track tests — CSS 41 pass plus TLA (Chromium cases skip cleanly without a browser), JavaScript 413 pass plus TLA, TypeScript 178 pass plus TLA, Python 106 pytest pass, Scala 31 MUnit tests in 5 suites pass.
- Track typecheck, lint, and format — CSS, JavaScript, and TypeScript `tsc`/oxlint/oxfmt clean; Python `mypy` (23 files), `ruff check`, and `ruff format --check` clean; Scala `scala compile --test`, `-Werror -Wunused:all` lint compile, and `scala fmt --check` clean.

## Cycle-1 findings verified fixed

- C1-LANG-01 (CSS multi-select scoring key): fixed — all 13 multi rows now list exactly the detail-answer letters (for example `languages/css/exams/interview.md` at the complete-key rows for Q-CSS-004 `A, C` and Q-CSS-030 `B, C`), and my key-versus-detail diff over all 75 CSS rows, all 75 TypeScript rows, all 80 Python rows, all 65 Scala rows, and the 94 non-hands-on JavaScript rows reports 0 mismatches.
- C1-LANG-02 (Python TLA-ts mirrors): fixed in substance — `languages/python/examples/lib/{05-generator-state,07-import-state,10-queue-state,14-orchestrator-state,15-request-lifecycle}.ts`, all five `examples/tla/` positive specs, all five negatives, and all five mutants are deleted, `languages/python/package.json` now runs pytest only with lint/fmt/typecheck scripts, and `languages/python/README.md:111` plus `languages/python/STUDY-PATH.md:95` record the `tla: not applicable — TLA-ts cannot import Python; pytest/Hypothesis is the proof` triage (one stale review-record bullet remains as C2-LANG-02).
- C1-LANG-03 (Python blanket `non-executable`): fixed — proof-check now parses pytest `def test_*` titles, Module 04 cites `` `test_c3_linearization_inconsistency_rejection` `` at `languages/python/modules/04-descriptors-metaclasses-and-attributes.md:298` matching the `pytest.raises(TypeError, match="Cannot create a consistent method resolution")` at `languages/python/examples/test_04_descriptors_metaclasses_and_attributes.py:163`, Module 08 cites `` `test_cyclic_reference_garbage_collection` `` at `languages/python/modules/08-cpython-internals-and-bytecode.md:193` and the test now asserts the acyclic probe is freed under `gc.disable()` before the cycle is collected, and the other 43 reasons now name the specific missing scenario in Scala style (spot-verified against the suites, for example no `frozendict`, `list[int]` `isinstance`, `get_overloads`, namespace-package, or `maxsize=0` test exists where claimed).
- C1-LANG-04 (JS Mock B coverage claim): fixed — `languages/javascript/exams/interview.md:2362` now states that 5 of the 9 Classes-section items are dedicated class questions and names 022, 033, 083, and 088 as cross-domain.
- C1-LANG-05 (TypeScript contents and mock counts): fixed — `languages/typescript/exams/certificates-dev-typescript.md:5` now reads `(S-001–S-040)` and `(H-001–H-003)`, and `:1568` states the mock uses S-001–S-035 plus five named Mid-Level carry-over questions with S-036–S-040 explicitly excluded as extra practice (the mock domain table at `:1574-1583` sums to 40).
- C1-LANG-06 (Scala scoring-key prose): fixed — `languages/scala/exams/scala-epfl-interview.md:1291` now says hands-on rows use `A` while ordering rows give the correct sequence letter, which matches the rows (all 65 re-verified against detail answers).
- C1-LANG-07 (Scala LazyList retention test): fixed — the test is renamed `"LazyList generated via def traverses 1,000,000 elements"` at `languages/scala/examples/01-AdtsEnumsAndLazyList.test.scala:70`, and Q-SCALA-010 at `languages/scala/exams/scala-epfl-interview.md:193` no longer claims a retention proof.
- C1-LANG-08 (Scala CHAMP multiplier): fixed — `languages/scala/modules/02-adts-enums-pattern-matching-and-collections.md:219` drops the 2–3x figure and keeps only the qualitative inline-entries claim.
- C1-LANG-09 (Python speedup multipliers): fixed — the Module 01 diagram at `languages/python/modules/01-execution-model-and-tooling.md:131` drops the 10-100x label, Module 07's drill at `languages/python/modules/07-imports-modules-and-packaging.md:240` is qualitative with an `(unverified)` marker, and Module 14's table at `languages/python/modules/14-then-vs-now-version-history-and-capstone.md:15` marks the toolchain speedup as not benchmarked/unverified.
- C1-LANG-10 (backticked proof titles): fixed — `languages/javascript/modules/06-agents-realms-job-queue.md:387` and the four TypeScript lines in Modules 05, 08, and 10 now use the canonical backticked quoted-title form, and a grep for bare proof titles across CSS/JavaScript/TypeScript modules returns nothing.
- C1-LANG-11 (Python mock Ref URLs): fixed — the four mock Ref lines at `languages/python/exams/interview.md:1814`, `:1876`, `:1926`, and `:1964` now carry the corresponding `docs.python.org` and `peps.python.org` URLs (the `asyncio.Queue.shutdown` anchor was verified live against the current Python docs).
- C1-LANG-12 (CSS Module 15 uniqueness proof): fixed — `languages/css/modules/15-ui-engineering-vocabulary.md:241` now chains both titles, `"keeps every glossary row a well-formed 4-column table row"` and `"keeps glossary terms unique"`, and the proof sentence describes both assertions.
- Slice-affecting cross-cutting fixes verified: pseudocode shim comments are gone from all Python and Scala lib files and the checker resolves real `def`/`class` and Scala definitions; Python ruff/mypy lint/fmt/typecheck scripts exist and pass (C1-XCUT-09); negative TLA-ts specs in CSS/JavaScript/TypeScript now carry Bounds/Unmodeled headers, `: boolean` invariants, and paired-positive anchors, and the mutants are faithful single-bug copies by direct diff (for example the JavaScript inorder right/left swap, the Fisher–Yates overwrite-instead-of-swap, and the TypeScript debounce resurrect fall-through); CSS Q-CSS-072 is retyped to `scenario` in both the question header (`languages/css/exams/interview.md:1513`) and the scoring key (`:1713`) per C1-XCUT-14; the Interview Drill 5–10 range is enforced by proof-check and passes on all 67 slice modules per C1-XCUT-13.

## Verified clean (no new finding)

- Canonical layers: all 67 modules keep the canonical Study Cases (at least two sequential cases, exactly three bullets with the three lead-ins), Expert bullets (2–4), Continuity chain, and Interview Drill, with no bare test-file citations as Study Case proof and no audience-tier labels in any track Markdown.
- Pseudocode fidelity spot-checks beyond cycle 1: Python `QUEUE_SHUTDOWN` matches `BoundedQueue` put/get/shutdown semantics in `languages/python/examples/lib/queue_state.py`, and Scala `FIRST_ELEM_OR_SELF` matches `firstElemOrSelf`/`Elem` in `languages/scala/examples/lib/TypeLevel.scala`; all other markers resolve to real tested exports under the hardened checker.
- TLA-ts honesty for CSS/JavaScript/TypeScript: positive specs import the real `examples/lib/` implementations, invariants are observations over real state, negative counts meet or exceed invariant counts (CSS 2/2, JavaScript 3/4, TypeScript 2/4), and every spec carries Bounds, Unmodeled, and a module-anchored Invariant line.
- Exam structure: sequential IDs with no gaps in all five banks, mock sections with time/count/scoring declarations in all five, no ❌ rows in any matrix, Python difficulty distribution in `languages/python/exams/README.md` (16/43/21) recounts exactly, and JavaScript hands-on tasks H1–H6 are backed by the real `examples/exam-hands-on.test.js` verification script that runs inside `npm test`.
- Leaks: no absolute paths, usernames, tokens, or real credentials in tracked slice files (fixture passwords such as `correct-horse` and the public `matt@totaltypescript.com` example address at `languages/typescript/examples/11-runtime-boundaries/zod-schema-validation.test.ts:122` are placeholders already accepted in cycle 1).

## Findings

Counts: **0 blockers, 0 majors, 5 minors (5 total).**

### C2-LANG-01 — minor — STUDY-PATH files still instruct the now-unpinned `bun` checker entrypoint

- `languages/css/STUDY-PATH.md:33` and `:64`, `languages/python/STUDY-PATH.md:68`, and `languages/scala/STUDY-PATH.md:78` all say to run the question-bank check as `bun tools/check-questions.ts "languages/<track>/exams/*.md"`.
- Mechanism: the cycle-1 fix for C1-XCUT-08 ported the checker to Node (shebang `#!/usr/bin/env node`, `process.argv` entry guard) and root `package.json` now runs it as `node tools/check-questions.ts`, but root `.mise.toml` pins only `node = "26"` and `mise.lock` contains no bun, so the STUDY-PATH command works on this machine only through a globally installed bun (verified: `mise exec -- bun --version` resolves 1.5.0 from the global install) and fails on a clean checkout that installs only the pinned tools.
- Contract: AGENTS.md Isolation §3 (never rely on globally installed tools; pin all tooling in the project mise config) and the C1-XCUT-08 resolution.
- Fix: replace `bun tools/check-questions.ts` with `node tools/check-questions.ts` at the four lines above (the exact form verified green per track in this review).

### C2-LANG-02 — minor — Python review record still lists the deleted TS mirror specs as modelled

- `.agents/reviews/python.md:72`: `Modeled stateful specs (TS mirrors of Python state machines): 05-generator-state, 07-import-cache, 10-queue-shutdown, 14-orchestrator-drain, 15-request-lifecycle.`
- Mechanism: those five specs, their negatives, their mutants, and their lib mirrors were all deleted by the C1-LANG-02/C1-XCUT-03 fix, and the surrounding bullets at `.agents/reviews/python.md:71`, `:73`, and `:74` correctly say the specs were removed and the semantics are triaged to pytest/Hypothesis; a repo-wide grep confirms line 72 is now the only remaining reference to any of the deleted paths, so it reads as a current claim that contradicts its own neighbours.
- Contract: AGENTS.md §9 triage honesty (a recorded triage must not claim coverage that does not exist) and the C1-XCUT-03 fix direction.
- Fix: delete the `:72` bullet or rewrite it as a removal note (for example: the five former TS mirror specs were deleted because TLA-ts cannot import Python).

### C2-LANG-03 — minor — CSS READMEs still advertise hands-on bank items after the sole hands-on question was retyped

- `languages/css/README.md:18` describes the bank as tagged with `Single Choice, Multiple Select, Scenario Analysis, Ordering, Code Inspection, and Hands-on Tasks`, and `languages/css/exams/README.md:45` says the questions span `single-choice, multiple-select, scenario analysis, ordering, and hands-on debugging tasks`.
- Mechanism: the C1-XCUT-14 fix retyped Q-CSS-072, the bank's only `hands-on` item, to `scenario`, so the bank now contains zero items tagged `hands-on` (recount: 41 single, 20 scenario, 13 multi, 1 ordering); a reader following either README to find hands-on debugging tasks with verification will find none, and neither line was updated in the retype commit.
- Contract: AGENTS.md Certification §4 (question types mirror the real format; hands-on items must carry runnable verification) and §4 scoring/bank accuracy as applied in C1-LANG-05.
- Fix: update both lines to drop the hands-on type claim (scenario debugging items remain), or add a genuine hands-on item with an exact-test Verification reference in the Kubernetes pattern cited by C1-XCUT-14.

### C2-LANG-04 — minor — TypeScript Module 12 still claims Solid `latest` is 1.9.17 while the same track teaches and pins the 2.0.3 GA

- `languages/typescript/modules/12-typing-ui-frameworks.md:327`: `Solid 2.0 is at 2.0.0-rc.19 on npm (next tag; latest is still 1.9.17). Everything in this section is pinned to rc.19 and may change before 2.0.0.`
- Mechanism: the track's own verified state contradicts the sentence three ways — `languages/typescript/README.md:5` records `solid-js`/`@solidjs/web` `2.0.0-rc.19` (Module 12) and `2.0.3 GA` (Module 14 web lab) verified on 2026-11-20, `languages/typescript/examples/14-strict-fp-es2024-vs-es6/web/package.json:28,30` pins `2.0.3` for both packages, and `languages/typescript/modules/14-strict-fp-library-es2024-vs-es6.md:214` teaches the 2.0.3 GA APIs; meanwhile Module 12's root pin stays at the release candidate (`languages/typescript/package.json:23-24`) with no note that a GA exists, so the `latest is still 1.9.17` claim is false by the track's own evidence.
- Contract: AGENTS.md Version Currency §§1–3 (target the latest stable release verified against a primary source; release candidates taught only when the track is explicitly about them, which Module 12 §4 is — the defect is the stale latest claim and the unexplained dual pin, not the RC label itself).
- Fix: correct `:327` to acknowledge the 2.0.x GA, and either bump the Module 12 fixture to the current GA pin and re-verify its type assertions (the `Store`/keying claims at `:363` and `:404`) or explicitly frame rc.19 as a historical migration fixture superseded by the Module 14 GA with a Then-vs-now note.

### C2-LANG-05 — minor — STATUS record pins JavaScript to Node 26.13.0 against the track's 26.12.1 pin

- `.agents/STATUS.md:23` describes the JavaScript track as `Node 26.13.0 / ES2026`, while `languages/javascript/.mise.toml:4` pins `node = "26.12.1"`, `languages/javascript/mise.lock` resolves only 26.12.1, and `languages/javascript/README.md:5` and `:40` both record Node 26.12.1 as the verified version.
- Mechanism: this is the same stale-record class as C1-XCUT-12 (which fixed the module/test counts in the same row but not the version); a coordinator reading STATUS would re-verify against a Node patch the track never pinned, and the JavaScript suite was in fact run green under the pinned 26.12.1 toolchain in this review.
- Contract: AGENTS.md Isolation §3 (the committed mise pin is authoritative) and the C1-XCUT-12 upkeep rule for STATUS rows.
- Fix: change `.agents/STATUS.md:23` to Node 26.12.1 (or bump the track pin to 26.13.0, refresh `mise.lock` and the README Verified line, and re-run the suite — the record fix is the smaller change).

## Summary for integrator

All twelve cycle-1 languages findings and the slice-affecting cross-cutting findings are genuinely fixed at `eec404d` — every named checker and every track gate re-runs green, the CSS scoring key is now correct, the Python mirrors are gone with an honest pytest/Hypothesis triage, and the Scala, TypeScript, JavaScript, and CSS proof/exam repairs all verify against the committed tests and detail answers. The remaining debt is five one-line documentation drifts (C2-LANG-01 through C2-LANG-05), each fixable without touching tests, specs, or scoring keys; none blocks the final gate on its own, but C2-LANG-01 and C2-LANG-02 should be fixed before merge because they contradict the very fixes they document.

## Resolution (integrator, cycle 3)

All cycle-2 findings in this lane were verified fixed in [mastery-fanout-c3-languages.md](./mastery-fanout-c3-languages.md); see its cycle-2 disposition for the per-finding evidence and final gate state.

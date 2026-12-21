# Cycle-5 verification: cycle-4 mastery findings and toolchain coherence

- Target: branch `track/mastery-revitalization-2026-12`, HEAD `59bc2944caa64d9ac0822321d00fad105fb7d745` (`fix(curriculum): resolve cycle-4 mastery findings and harden gates`), with parent `d6cc3311e2a77472da14e80da8fe60598ee5fa02` (`chore(tooling): centralize shared TypeScript, oxfmt and oxlint toolchain`).
- Scope: committed tree only, read-only verification of all nine cycle-4 reports (`mastery-fanout-c4-algorithms.md`, `-arch-core`, `-arch-systems`, `-cloud`, `-crosscut`, `-data`, `-frontend`, `-languages`, `-platform`) and the dependency-toolchain state introduced by `d6cc331`.
- Method: `git status --porcelain` was empty before and after every step (HEAD unchanged); raw files and `git show 59bc294` diffs were inspected directly; each check-questions, proof-check and tla-check hardening claim was probed on synthetic scratch copies of the `technologies/panda-css` track under the session temp directory outside the repo; the committed tools were invoked unchanged; root and per-track gate logs were inspected and root `npm run check` was re-run; lockfile and manifest consistency was audited scripted from the tracked tree. No repo file was modified except this report.

## Per-finding verification at HEAD

| Finding | Cycle-4 severity | Status at HEAD | Raw evidence |
| --- | --- | --- | --- |
| C4-XCUT-01 | major | Fixed | `tools/check-questions.ts` adds `hasScoringKeyTable` (`:123`) and synthesizes mock `keySections` for any scoring-key-shaped table in a mock leaf section (`:1391-1401`); `ownTables` sets evidence from own key QIDs only (`:1707-1708`); marked-key rows use `section.text` (`:1715`); `parseDeclaredMockCount` (`:455-493`) abandons pattern-order priority and skips scoring prose (`points/per/each/...`) before returning the earliest candidate. All listed synthetic bypasses now exit 1; see scratch table below. |
| C4-XCUT-02 | minor | Fixed | `tools/proof-check/check.mjs` adds `exprHasSkip`, `bindPatternAsSkip`, `skipReturningFunction`, `localHelpers` and member-chain root resolution (`:315-548`). All six C4-listed destructuring/container forms plus helper-return and helper-parameter forms exit 1 on scratch; active control exits 0; repo-wide `proof-check: 423 module(s), 0 issue(s)`. |
| C4-XCUT-03 | minor | Fixed | `tools/tla-check/run.mjs` collects `differingDeclarations` for FunctionDeclaration/VariableDeclaration/ClassDeclaration/TSEnumDeclaration and fails when more than one differs (`:883-951`). Scratch mutant differing in `ProjectAtomRegistry` plus `unusedHelper` exits 1 naming both; baseline scratch triplet exits 0; full tree run is `268 positive spec(s), 303 negative spec(s), 0 issue(s)`; nodejs `TokenBucket` and redis `ARITY`/`WRITES`/`VersionedRedis` match their libs exactly while only the seeded `CircuitBreaker`/`Connection` mechanisms differ. |
| C4-XCUT-04 | minor | Fixed | `tools/check-questions.ts:1253-1279` rejects duplicate option letters and non-consecutive sequences; `:1328-1336` rejects Why-not letters with no corresponding option. Scratch duplicate-B, missing-C and stray-E variants exit 1; scratch baseline and repo-wide run stay at 0 schema issues. |
| C4-XCUT-05 | minor | Fixed | All nine `mastery-fanout-c2-*.md` files contain a `## Resolution` heading (algorithms/arch-core/arch-systems/cloud/data/frontend/languages appended a cycle-3 Resolution pointer; crosscut and platform already had one). |
| C4-ALG-01 | minor | Fixed | `.agents/reviews/dsa.md:93` lists `` `binary-counter.ts` (pure helper only: `popcount`; `BinaryCounter` modeled via the `01-binary-counter` spec) ``, matching `algorithms/dsa/examples/lib/binary-counter.ts:4,:10` and the `01-binary-counter.tla.ts` Implementation header. |
| C4-ALG-02 | minor | Fixed | `algorithms/ml-foundations/mise.lock` holds only the Python 3.15.3 block (`:24-36`), no 3.14.10 block; `mise lock --dry-run` in the track reports `0 of 8 platform entries would change` and exit 0 (only a lockfile-format v4 upgrade hint). |
| C4-FE-01 | minor | Fixed | `technologies/react/README.md:42,:44` now say TypeScript 7.1.2 and 14 suites; `technologies/nodejs/modules/12-testing.md:120` says 7.1.2; panda Modules 02 and 09 headers say 7.1.2; Module 09 line 83 and `type-cost.test.ts:36` hold the re-measured 2026-12-21 TS 7.1.2 provenance. The pinned `tsc` run reports `Types: 4894, Instantiations: 8499` for `all` and `4099 / 5075` for `minimal` (40.3 % fewer instantiations, matching the -40 % table); `type-cost.test.ts` passes under 7.1.2. |
| C4-CLOUD-01 | minor | Fixed on present-tense lines, with new minor residual | All six Azure Verified lines plus `CHEATSHEET.md:5` and `README.md:7` read TypeScript 7.1.2. The version-history table adds the 2026-12-20 migration row but also rewrites the 2026-11-20 row to 7.1.2, contradicting that row and the Resolution text; see C5-CLOUD-01. |
| C4-LANG-01 | minor | Fixed | `languages/typescript/exams/certificates-dev-typescript.md:1204` cites `#4-import-elision-and-verbatimmodulesyntax`, matching Module 06 `## 4. Import elision and verbatimModuleSyntax` at `:143`. |
| C4-LANG-02 | minor | Fixed | `languages/typescript/CHEATSHEET.md:1` says TypeScript 7.1; `exams/README.md:15` says the track teaches TypeScript 7.1; the orphaned 7.1-preview bullet is removed from `README.md`. |
| C4-DATA-01 | minor | Fixed | `technologies/postgres/modules/01-architecture-process-memory-and-storage.md:225,:247` both cite 2 frames, 3 pages, 5 steps, matching positive and negative `01-clock-sweep` Bounds. |
| C4-DATA-02 | minor | Fixed | All three Elasticsearch `08-aliases` Bounds lines list only `alias names 'seed'`; no `products` remains under `technologies/elasticsearch/examples/tla/`. |
| C4-PLAT-01 | minor | Fixed | GitLab-CI mutant/negative headers describe the Policy level 5 mislabel (mutant `:46` level 5 vs lib `:475` level 1); Kubernetes mutant/negative headers describe the inverted `Math.min(min, ...)` clamp (mutant `:39` vs lib `Math.max(min, ...)`); ArgoCD negative header is a complete sentence naming `appProjectBoundaryHolds` and exit 12. |
| C4-ACORE-01 | minor | Fixed | Ai-engineering M05/M06/M07 case-study headings are `## 6.`, `## 5.`, `## 3.`; no `^#{1,6} [0-9]+\.\.` heading remains in the four arch-core tracks. |
| C4-ACORE-02 | minor | Fixed | `complaintBreakerHaltsMarketingDispatch` is used in positive and negative specs and in the negative seeded-bug header; `complaintBreakerIsolatesPools` occurs only in the historical cycle-4 report. |
| `d6cc331` toolchain coherence | n/a | Coherent at HEAD, with one scope note | 31 track `.mise.toml` files pin `"npm:typescript" = "7.1.2"` and all 31 matching `mise.lock` entries carry version/specifier 7.1.2; the two other tracks (`languages/python`, `languages/scala`) have no TypeScript pin as expected. No track-root `package.json` carries `typescript`, `oxfmt` or `oxlint` devDependencies; `tools/tsc/run.mjs` exists and all 31 track `typecheck` scripts call it (printing `Version 7.1.2` in `technologies/panda-css`). All 35 tracked `package-lock.json` root dependency blocks match their sibling `package.json` manifests (0 mismatches), and no track lock root contains `typescript`/`oxfmt`/`oxlint`. Scope note: the standalone nested demo app `languages/typescript/examples/14-strict-fp-es2024-vs-es6/web/package.json` still has local `typescript: "7.1.2"` and a matching lock; it is not a track manifest and its version is coherent. |

## Synthetic scratch results

Scratch root was a copied `technologies/panda-css` track plus `tools/check-questions.ts` and `tools/official-doc-hosts.json` in the session temp directory; `mise exec -- node tools/check-questions.ts` reported `Audited 60 questions across 1 files. Detected 0 schema issues.` (exit 0) on the unmodified copy before and after variants.

| Scratch variant | Exit | Observed result |
| --- | --- | --- |
| check-questions baseline panda bank | 0 | 60 questions, 0 schema issues |
| Valid 60-row key-shaped table directly under `## Mock exam` (no Scoring key subheading), valid domains | 0 | 60 questions, 0 schema issues (no false positive) |
| `Domain 99` in all 60 rows, header `Q-ID`, direct under mock heading | 1 | 61 issues: 60 `mock domain shorthand 'Domain 99' cannot be verified` + 1 mock section issue |
| `Domain 99` in all 60 rows, header `Question ID`, direct under mock heading | 1 | 61 issues, same 60 shorthand failures |
| Prose list of all 60 QIDs plus 2-row key, no Scoring key subheading | 1 | `declares 60 question(s) ... own scoring key covers only 2` |
| `60-question` + `1 point per question` + 2-row key, no Scoring key subheading | 1 | `declares 60 question(s) ... covers only 2` (declared count is 60, not 1) |
| `1 point per question` only, no explicit count, 2-row key | 1 | mock must declare count: `count=false`, no `declares 1` evidence |
| Mock A with 60 marked `In mock` rows and Mock B declaring 60 with no rows | 1 | `Mock exam B declares 60 question(s) ... covers only 0` (per-section marked rows, not file-global) |
| Relabel option C as second B in Q-PANDA-001 | 1 | `duplicate-option-letter`, `option-sequence`, `why-not-option-mismatch` |
| Delete option C in Q-PANDA-001 | 1 | `option-sequence`, `why-not-option-mismatch` |
| Add stray `- Why not E` in Q-PANDA-001 | 1 | `why-not-option-mismatch` |
| proof-check active control retargeted test callback | 0 | `proof-check: 12 module(s), 0 issue(s)` |
| proof-check ghost title absent from test file | 1 | `Expert test title not declared as an active leaf test ... "ghost title"` |
| proof-check `const [s] = [t.skip]; s();` | 1 | same inactive-title failure (2 issues) |
| proof-check `const a = [t.skip]; const [s] = a; s();` | 1 | same inactive-title failure (2 issues) |
| proof-check `const o = { f: t.skip }; const { f } = o; f();` | 1 | same inactive-title failure (2 issues) |
| proof-check `const o = { inner: { f: t.skip } }; o.inner.f();` | 1 | same inactive-title failure (2 issues) |
| proof-check `const o = { arr: [t.skip] }; o.arr[0]();` | 1 | same inactive-title failure (2 issues) |
| proof-check `const a = [[t.skip]]; const s = a[0][0]; s();` | 1 | same inactive-title failure (2 issues) |
| proof-check `const get = () => t.skip; const s = get(); s();` | 1 | same inactive-title failure (2 issues) |
| proof-check `const run = (fn) => fn(); run(t.skip);` | 1 | same inactive-title failure (2 issues) |
| proof-check `const a = t.skip; const run = (s) => s(); run(a);` | 1 | same inactive-title failure (2 issues) |
| tla-check baseline scratch panda triplet | 0 | `1 positive spec(s), 1 negative spec(s), 0 issue(s)` |
| tla-check mutant differing in `ProjectAtomRegistry` plus one added `unusedHelper` declaration | 1 | `mutant seeds changes in 2 separate top-level declarations (ProjectAtomRegistry, unusedHelper)` |

## Gate and toolchain evidence

- Integrator logs inspected: `/tmp/root-check-c4.log` shows root check green with `fmt:check` on 2742 files, `wrap-check` 0, `table-check` 2718/0, `link-check` 16395/0, `mermaid-check` 1297/0, `proof-check` 423/0, `katex-check` 15859 across 761 files/0, `heading-check` 0 duplicates across 761 files, `check-questions` 2888 across 39 files/0, `svg-check` 230 passed, `pseudocode-check` 33 tracks/0, `tla-check` 268 positive + 303 negative/0. `/tmp/gates-c4-summary.log` has 32 `PASS` lines covering every track except `technologies/nodejs`, which has its own `/tmp/gate-c4-technologies_nodejs.log` showing 345 tests passing, TLA 9+9/0, and clean typecheck/lint/fmt; all 33 tracks are therefore accounted for.
- Independent re-run at HEAD: `mise exec -- npm run check` exited 0 with the same counts as the integrator log; `mise exec -- node tools/tla-check/run.mjs --repo .` exited 0 with `268 positive spec(s), 303 negative spec(s), 0 issue(s)`; `mise exec -- node tools/check-questions.ts` exited 0 with 2888 questions across 39 files and 0 issues; `git status --porcelain` remained empty.
- Scoped checks re-run during verification: scratch proof-check baseline 12 modules/0 and repo panda scoped proof-check 12 modules/0; panda `type-cost.test.ts` passed under pinned TypeScript 7.1.2; `tools/tsc/run.mjs --version` in panda printed `Version 7.1.2`; `algorithms/ml-foundations` `mise lock --dry-run` was clean.
- Toolchain audit details: 33 tracks total; 31 pin `"npm:typescript" = "7.1.2"` in `.mise.toml` with matching `mise.lock` entries; 31 track-root manifests have no `typescript`/`oxfmt`/`oxlint` devDependencies; root `package.json` holds only `oxc-parser`, `oxfmt`, `oxlint`, `tla` (with `tla` still `0.0.23`); all 35 tracked `package-lock.json` root dependency blocks match their manifests; `tools/tsc/run.mjs` resolves the track pin through `mise where`. Nested demo-app exception noted in the table above is coherent with its own lock and is not counted as a blocker or major.

## Findings

### C5-CLOUD-01 · minor · Azure version-history table rewrites the 2026-11-20 baseline row while adding a contradictory 2026-12-20 migration row

- **Where:** `technologies/azure/modules/10-well-architected-finops-and-version-history.md:296-297` and the cycle-4 Resolution in `.agents/reviews/mastery-fanout-c4-cloud.md:46`.
- **Evidence:** at `5d196dd` the 2026-11-20 row read `TypeScript 7.0.2`; commit `59bc294` changed it to `TypeScript 7.1.2` and added the 2026-12-20 row `TypeScript 7.1.2 | Compiler pin migrated from 7.0.2 to 7.1.2 and track gates re-verified`. The same commit's Resolution states "the historical 2026-11-20 row is retained unchanged", which contradicts the diff. The two adjacent rows now claim both that 7.1.2 was the 2026-11-20 verification baseline and that the pin moved from 7.0.2 to 7.1.2 on 2026-12-20, a version history inconsistency under `AGENTS.md` Version Currency §3 (do not silently rewrite history).
- **Impact:** documentation-only; all six present-tense Azure Verified lines and the cheatsheet correctly state 7.1.2, and the Azure pins/gates are unaffected.
- **Fix:** restore the 2026-11-20 row to `TypeScript 7.0.2` (keeping the new 2026-12-20 migration row) and correct the Resolution sentence; no code, test, or spec change needed.
- **Non-counted observation:** several migrated tracks keep their original Verified-against dates beside the 7.1.2 strings (for example `technologies/panda-css/modules/02-installation-and-build-integration.md:3` says 7.1.2 on 2026-10-29), matching the repo-wide migration pattern the cycle-4 cloud review already declined to count; Module 09 correctly records its 2026-12-21 re-measurement. This is recorded for completeness and is not a separate finding.

## Verdict

All cycle-4 majors and minors are genuinely fixed at `59bc2944caa64d9ac0822321d00fad105fb7d745`: the previously demonstrated check-questions, proof-check and tla-check bypasses are rejected by the committed tools, the tree gates are green, and the dependency-toolchain commit is coherent at HEAD. One new documentation-only minor (C5-CLOUD-01) remains in the Azure version-history row and its Resolution record.

0 blockers, 0 majors, 1 minor

## Resolution (integrator, 2026-12-21 · cycle 5)

- C5-CLOUD-01 FIXED — `technologies/azure/modules/10-well-architected-finops-and-version-history.md` now restores the historical 2026-11-20 row to `TypeScript 7.0.2` while keeping the dated 2026-12-20 migration row to `TypeScript 7.1.2`; the cycle-4 cloud Resolution wording matches the diff. All present-tense Azure Verified lines remain 7.1.2. Post-resolution verdict: 0 blockers, 0 majors, 0 minors.

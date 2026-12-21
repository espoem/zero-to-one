# Mastery fan-out review C1 — frontend slice (Ember 1.1, read-only)

Target: `a7b4f94` on `track/mastery-revitalization-2026-12`. Slice: `technologies/nodejs`, `technologies/react`, `technologies/solidjs`, `technologies/panda-css`. Method: committed files at `a7b4f94` inspected against `AGENTS.md`; repo checkers run on the slice (link-check 2106 links/0 broken, mermaid 73/0, wrap/tables/headings 0, proof-check 423 modules/0 repo-wide, pseudocode-check 33 tracks/0, tla-check 223 positive + 258 negative/0, check-questions 2781 questions/0 schema issues). Manual semantic checks: every Expert `Proof:` test title resolved in its cited file and spot-checked against the test body; every pseudocode marker resolved to an existing lib export; every TLA mutant diffed against its lib; every exam scoring-key row cross-checked against its answer block (80/65/60/60, 0 mismatches) and module/domain columns; all 113 unique exam Ref URLs returned HTTP 200; STUDY-PATH ladder expert/study-case counts recomputed per module; tier-label and leak scans (no hits).

Counts: **0 blocker, 0 major, 7 minor.** No files modified except this report.

## Findings

### C1-FE-01 — minor — Panda STUDY-PATH mastery ladder omits one Expert case (Module 07)

- Location: `technologies/panda-css/STUDY-PATH.md:43`; module: `technologies/panda-css/modules/07-recipes-and-config-recipes.md` (Expert section, 4 bullets).
- Evidence: ladder cell reads "Matching compound adds named class; `staticCss` pre-generates runtime-only variants; compound sub-layer beats variant but not utilities" (3 items), while the module has 4 Expert bullets; the omitted one is titled "**Atomic `cva` compounds contribute atoms only for the matching combination**". All other 47 ladder rows in the slice match their module counts exactly.
- Contract: `AGENTS.md` §8 + Topic Module Standard require `STUDY-PATH.md` to carry the per-module mastery ladder; the ladder column is headed "Expert / niche edge (all cases)".
- Exact fix: in `technologies/panda-css/STUDY-PATH.md:43`, extend the Module 07 expert cell to "Matching compound adds named class; `staticCss` pre-generates runtime-only variants; atomic `cva` compounds contribute atoms only for the matching combination; compound sub-layer beats variant but not utilities".

### C1-FE-02 — minor — Panda review note overstates Expert bullet count (38 vs actual 37)

- Location: `.agents/reviews/panda-css.md:111`.
- Evidence: "Completed mastery layers in all 12 modules (36 Study Cases, 38 Expert bullets)". Actual count across the 12 modules is 37 (3 per module, plus a fourth only in Module 07). The other three tracks' review counts (nodejs 42, react 36, solidjs 30) verify exactly.
- Contract: review/hand-off accuracy; `AGENTS.md` Multi-Agent Workflow records what was used in `.agents/reviews/<track>.md`.
- Exact fix: change "38 Expert bullets" to "37 Expert bullets" in `.agents/reviews/panda-css.md:111`.

### C1-FE-03 — minor — Panda README proof/suite map and last-run line predate the new procedure suites

- Locations: `technologies/panda-css/README.md:58-59` (layout tree), `:79-88` (suite table), `:92` (last run).
- Evidence: the layout tree lists `scripts/` and `tests/` but no `examples/lib/`; the "Running the tests" suite table lists 10 suites and omits `procedures.test.ts` (12 tests backing the 14 pseudocode markers) and `project-atom-registry.test.ts`, both added in `a7b4f94` (`grep procedures.test technologies/panda-css/README.md` → no hits, while `STUDY-PATH.md:27` does list them). Line 92 still reads "Last run (2026-10-29): `npm test` **118/118 passing**", which predates those 13 tests.
- Contract: Topic Module Standard (README carries runnable/proof instructions); prompt criterion "no stale Proof Map titles".
- Exact fix: add `lib/` to the layout tree at `README.md:58-59`; add suite rows for `procedures.test.ts` (reference procedures for Modules 01–12) and `project-atom-registry.test.ts` to the table at `README.md:79-88`; re-run `npm test` and update the date/count on line 92.

### C1-FE-04 — minor — Nodejs TLA task-pool invariant does not assert its queue-full clause

- Location: `technologies/nodejs/examples/tla/09-task-pool.tla.ts:65-67`.
- Evidence: the invariant comment claims "a task beyond concurrency + maxQueue is rejected as queue full", but the coded check is only `rejectedFull <= 1` (with `peak <= 1 && active === 0 && completed <= 2`). A regression that silently queued the third task (`rejectedFull === 0`) would still satisfy the invariant; only the seeded concurrency mutant is caught (via `peak`).
- Contract: `AGENTS.md` §9 — every invariant is an exported `: boolean` function whose `// Invariant:` comment links the owning module prose it formalizes; the coded predicate must capture the stated claim.
- Exact fix: in `09-task-pool.tla.ts`, record the wave scenario (e.g. `let expectedRejections = 0;` set to `scenario === 2 ? 1 : 0` inside `wave`) and replace `rejectedFull <= 1` with `rejectedFull === expectedRejections`; re-run `node ../../tools/tla-check/run.mjs examples/tla` from `technologies/nodejs/` and confirm positive exit 0 / negative exit 12 unchanged.

### C1-FE-05 — minor — React and Panda TLA mutants delete comments beyond the seeded bug

- Locations: `technologies/react/examples/tla/negative/mutants/02-keyed-diff-{drop-deletes,drops-move-ops,no-moves}-bug.ts`, `03-update-queue-{drops-rebase-clone,keeps-pending}-bug.ts`, `05-lanes-{entangles-transitions,splits-blocking}-bug.ts`, `03-fetch-machine-{fresh-state,idle-resolve}-bug.ts` (9 files); `technologies/panda-css/examples/tla/negative/mutants/10-atom-registry-bug.ts`.
- Evidence: diffing against lib shows non-bug deletions, e.g. `examples/lib/02-keyed-diff.ts:26` "// Pass 1: walk both lists in lockstep…" and `:51` "// Invariant (loop over j): …" are absent from `02-keyed-diff-drop-deletes-bug.ts`; `examples/lib/10-atom-registry.ts:1-5` header is replaced and the `replaceFile` doc comment dropped in the panda mutant. Nodejs/solidjs mutants by contrast retain the source verbatim plus one seeded-bug line.
- Contract: `AGENTS.md` §9 — a negative mutant "differs from the real code only by the seeded bug".
- Exact fix: regenerate the 10 mutant files from their `examples/lib/` sources keeping every comment, changing only the bug lines (plus the seeded-bug header line, following the nodejs mutant pattern); re-run the track `test:tla` gate to confirm exit codes are unchanged.

### C1-FE-06 — minor — `(unverified)` factual claims remain unresolved in react and solidjs modules

- Locations: `technologies/react/modules/07-server-components-and-flight.md:239-241` and `:243`; `technologies/solidjs/modules/10-migration-and-react-comparison.md:15` and `:41`.
- Evidence: "| CVE-2026-23869 | … | 19.0.5 / 19.1.6 / 19.2.5 (unverified, inferred from affected ranges) |", "| CVE-2026-23870 | 2026-05 (unverified) | … (unverified) |", "| CVE-2026-44907 | 2026-07 (unverified) | … (unverified) |"; solidjs: "the line SolidStart 1.0 shipped on (unverified: see the SolidStart changelog)" and "unverified 2.0 support".
- Contract: `AGENTS.md` Version Currency §4 — mark unverifiable claims `(unverified)` and "resolve it before the track is merged". The React rows are load-bearing security guidance (fixed-in versions per CVE).
- Exact fix: verify each row against its primary source (OSV/GitLab advisories and react.dev for the CVE fixed versions and dates; SolidStart changelog / peer range on npm for the solidjs rows), correct any wrong version/date, and delete the `(unverified)` markers; if a source genuinely does not publish the datum, replace the cell with what the source does state.

### C1-FE-07 — minor — Three dead external source links in react/panda modules

- Locations: `technologies/react/modules/01-elements-jsx-and-render-model.md:49`; `technologies/panda-css/modules/07-recipes-and-config-recipes.md:321`; `technologies/panda-css/modules/10-compiler-internals-and-debugging.md:347`.
- Evidence (checked 2026-12-20): "[JSX draft spec](https://facebook.github.io/jsx/)" → HTTP 404; "https://github.com/chakra-ui/panda/blob/main/design-notes/compound-variant-cascade.md" → 302 to `tree/v1/...` → 404; "https://github.com/chakra-ui/panda/tree/main/design-notes" → same redirect → 404. All other 294 cleaned external URLs in the slice returned 200/204 (npmjs.com 403 is bot protection, not dead).
- Contract: `AGENTS.md` §6 (links must resolve; primary-source anchoring in Topic Depth §1).
- Exact fix: replace the JSX draft-spec link with `https://github.com/react/jsx` (verified HTTP 200; the facebook.org path redirects there); for the two panda design-notes links, point them at the notes' current location if one exists, otherwise replace with the corresponding panda-css.com docs pages and drop the "Design note" citations.

## Verified clean (no finding)

- Canonical layers: all 48 modules have `## Study Cases: Common Failure Modes vs. Production Practice` (2 cases nodejs, 3 elsewhere; each exactly 3 canonical lead-in bullets, no duplicate case/expert titles within a track), `## Expert and Niche Boundary Cases` (≤4 bullets, canonical Trigger/Observable/Blast/Decision/Proof form; every executable Proof title exists in its cited test file and matches the cited assertions on spot-check; the 6 panda `non-executable` proofs have specific reasons plus prose anchors and their e2e assertions exist), and `## Continuity` (correct prev/next numeric chain, accurate stop numbers, STUDY-PATH link, owning-module anchors all resolving — link-check 0 broken).
- Pseudocode: 36 markers across the slice, every `lib=` target export exists (incl. `async function writeFileAtomic`), first fence line is the ALL-CAPS signature, `**Optimizations:**` present; implementations are used by the module tests (three nodejs cores via their stream/service/exam-solution wrappers).
- TLA-ts: 18 positive specs all carry Bounds/Unmodeled headers, `: boolean` invariants with resolving `// Invariant:` anchors, `tla-bound:` where needed; mutants are semantically single-bug (see C1-FE-05 for comment-only deviation); triage in `.agents/reviews/<track>.md` covers every unmodeled lib file (solidjs "none" is accurate: all 4 libs modeled). Repo `tla-check` green.
- Exams: sequential Q IDs with no gaps (80/65/60/60); every Ref has an existing module anchor plus an official URL (all 113 unique URLs HTTP 200); complete scoring keys match per-question answer blocks exactly (0 mismatches after parsing); mock domain mixes match their stated weights (react table IDs verified per domain); hands-on tasks name existing verification tests.
- No tier labels (`Beginner/Medior/Senior/Junior`) anywhere in the slice Markdown; no leaks (only `example.com` placeholders); no implementation logic newly left in test files (new tests import from `examples/lib/`); no vacuous hermetic tests found (the two react browser "observe:" specs assert nothing but are Playwright harness probes, not cited as proofs).

# Review: languages/javascript

> **Renumbering (2026-11-10).** The exam bank was renumbered sequentially in reading order; all question IDs in this file use the new numbering.

## Hand-off (primary · Opus · 2026-10-29)

**State: ready for challenge and verification (🟨 requested; the author may not edit STATUS.md).** Every deliverable in the brief exists, tests are green, and the remaining items are listed below.

### Done

| Module | File | Executable proof |
| --- | --- | --- |
| 01 Reading the spec: editions vs living draft, `?`/`!`, Completion/Reference Records, TC39 stages incl. 2.7, proposal snapshot, Node 26 support matrix, test262 | `modules/01-reading-the-spec.md` | `examples/01-reading-the-spec.test.js` (pins the engine support matrix, so a Node upgrade that changes it fails loudly) |
| 02 Types, values, coercion: 8 types, IEEE 754, BigInt, UTF-16, symbols, conversions, 4 equality algorithms, `+`, Neumaier pseudocode + invariant | `modules/02-…md` | `examples/02-…test.js` (fast-check: round-trip, ToInt32, SameValue) |
| 03 Execution contexts, scope, TDZ, closures, `this`, strict mode, eval | `modules/03-…md` | `examples/03-…test.js` (V8 shared-Context retention via `--expose-gc` + WeakRef) |
| 04 Objects, descriptors, `[[Get]]`/`[[Set]]`, override mistake, key order, `new`/`instanceof`, classes, private names, exotic objects, copying; JSA exam-delta callout | `modules/04-…md` | `examples/04-…test.js` |
| 05 Iterators, IteratorClose, generators/coroutines, helpers, `Iterator.concat`, async iteration, `Array.fromAsync` | `modules/05-…md` | `examples/05-…test.js` |
| 06 Agents, realms, jobs, tick accounting, rejection tracking, **HTML event-loop processing model** | `modules/06-…md` | `examples/06-…test.js` + executable model `examples/06-event-loop-model.js` |
| 07 Async in depth: combinators, `withResolvers`/`try`, await desugaring, AbortSignal, pool, retry + jitter, debounce/throttle, AsyncContext status | `modules/07-…md` | `examples/07-…test.js` + `examples/07-async-utils.ts` |
| 08 Modules: records, link/evaluate, live bindings, namespaces, cycles/TDZ, TLA, attributes, `import.meta`, `import defer`, `exports` conditions | `modules/08-modules.md` | `examples/08-modules.test.js` + `examples/fixtures/08-modules/` |
| 09 Metaprogramming: Proxy invariants, Reflect receiver, reactivity, symbols, tagged templates, weak refs, decorators (Stage 2.7) | `modules/09-…md` | `examples/09-…test.js` (decorators executed via an esbuild 0.28 transform) |
| 10 `using`/`await using`/`DisposableStack`/`SuppressedError`; Temporal (DST, disambiguation, overflow, durations, Date migration) | `modules/10-…md` | `examples/10-…test.js` (Europe/Prague 2026 DST days; fast-check) |
| 11 Binary data, base64/hex, `structuredClone`, SAB + COOP/COEP, memory model, Atomics, CAS mutex | `modules/11-…md` | `examples/11-…test.js` (workers, deterministic handshakes) |
| 12 V8: tiers, hidden classes, ICs, elements kinds, deopts, GC, diagnosis | `modules/12-…md` | `examples/12-…test.js` (`--allow-natives-syntax`; **pinned to V8 14.6**) |
| 13 Pitfalls: prototype pollution, ReDoS, `lastIndex`, `v` flag, lossless JSON, money, dates, sorting; **version history ES2015 → ES2027** | `modules/13-…md` | `examples/13-…test.js` |
| Exams | `exams/README.md` (exam list, interview + JSA-41-01 matrices, exam delta, syllabus completeness vs the ECMA-262 ToC); `exams/interview.md` (73 questions: 67 across D1–D10 plus 6 hands-on; difficulty 14/41/18; Mock A interview screen, Mock B JSA-shaped 40 items/60 min) | `examples/exam-hands-on.test.js` + `examples/exam-solutions.js` (`SOLUTIONS=… node --test …`) |
| GLOSSARY (108 track terms + 8 root terms copied verbatim), CHEATSHEET, README (syllabus, run instructions, Certifications & Exams, "Verified against … on 2026-10-28") | track root | — |

**Tooling:** `package.json` (exact pins: TypeScript 7.0.2, @types/node 26.6.6, fast-check 4.10.2, esbuild 0.28.2), `package-lock.json`, `tsconfig.json` (strict, `erasableSyntaxOnly`, `allowJs`), `.mise.toml` (node 26.12.1), `examples/helpers/run-node.js` (spawns the same Node binary for flag- and goal-specific checks). No `test:integration`: nothing needs Docker.

**Test output at hand-off:** `npm test` → 333 tests, 80 suites, 333 pass, 0 fail (stable across repeated runs). `npm run typecheck` → 0 errors. Relative-link check: everything resolves except links to tracks not yet merged (nodejs, css, dsa, security-identity). Leak scan for absolute paths and e-mails: clean.

### Determinism policy

No test depends on a race manifesting or on wall-clock thresholds. Data-race tests assert only bounds (`plain ≤ expected`, `atomic === expected`); cross-agent tests use Atomics handshakes; concurrency is measured by peak in-flight counts; timer-based ordering relies only on timer expiry order. Two kinds of assertion are engine-specific but deterministic: the V8 GC tests (modules 03 and 09, `--expose-gc` + `gc()`) and the V8 intrinsics in module 12. The ReDoS test kills a child after 3 s on a ~2⁴⁰-step input, which cannot finish in that time.

### Verified facts (2026-10-28/29)

- ES2026 = ECMA-262 17th edition (June 2026). Section numbers were read from the 17.0 ToC.
- Node 26.12.1 / V8 14.6.202 ships Temporal, `using`/`DisposableStack`, Upsert, `Iterator.concat`, `JSON.rawJSON`, base64/hex, `Error.isError`, `Array.fromAsync`, `Atomics.pause`. It does **not** ship `Math.sumPrecise` (ES2026!) without `--js-sum-precise`, nor `Iterator.zip`/`chunks`. `import defer` needs `--js-defer-import-eval`; `--js-decorators` parses `accessor` only.
- Decorators and Decorator Metadata were moved from Stage 3 back to **Stage 2.7** at the May 2026 TC39 meeting (agenda "Decorators for Stage 2.7"; proposals README).
- **Dossier corrections:** iterator chunking, includes and join are Stage 4 (ES2027), not Stage 3. "Curtailing the power of Thenables" is at Stage 3. Signals: Stage 1. AsyncContext: Stage 2 (resolves the dossier's "unverified").
- JSNAD retired 2025-09-30; JSNSD inactive. JSA-41-01 (OpenEDG): 40 items, 60 min, US$325, Pearson VUE; section weights 25/23/27/25.
- `esvu`/`eshost-cli` maintenance was **not** verified; the track runs on the pinned Node only and says so (module 01 §7). This resolves the re-verify item as documentation-only.

### Brief vs AGENTS.md / prompt conflicts

- The brief asks the author to update STATUS.md; the authoring prompt forbids it. Not edited. Integrator: set `languages/javascript` to 🟨.
- The brief suggests a Node 24 matrix leg. Not done: the track teaches Node 26 behaviour, and several tests pin V8 14.6. See remaining work.

## Remaining work (ordered)

1. **`mise.lock`**: not generated (no mise binary in the authoring sandbox). Run `mise install && mise lock` in `languages/javascript/` and commit.
2. **Deepen modules toward the 400–900-line guideline.** Current lengths: 01 = 399, 02 = 427, 03 = 393, 04 ≈ 364, 05 = 278, 06 = 268, 07 = 284, 08 = 314, 09 = 269, 10 = 281, 11 = 240, 12 = 213, 13 = 238. The content is dense (tables, code), but candidates for expansion are: 06 (worked rendering-step examples, `scheduler.yield`/`postTask`), 11 (SAB-based ring buffer with invariants), 12 (worked megamorphism benchmark with a CPU profile), 13 (more security cases: `Function`/`eval` gadgets, `postMessage` origin checks).
3. **Exam bank:** add at least 5 class-specific questions so Mock B's Classes section no longer needs the fillers 010 and 014 (🟡 row in `exams/README.md`). Verify JSE-40-01 format details on the official OpenEDG page (fetch was rate-limited) or keep it marked unverified.
4. **Question anchors:** answers link to module files plus "§N" in text, not to `#anchor` slugs. Add anchors if the verifier's renderer confirms the slugs.
5. Optional Node 24 matrix leg: would need to skip the Node-26-only assertions (Temporal, `using`, V8 14.6 intrinsics) on Node 24.
6. Once the nodejs, css, dsa and security-identity tracks merge, re-run the link check (8 cross-track links are pending).

## Least-certain claims (for the challenger)

- ECMA-262 17th-edition section numbers came from an automated reading of the ToC. Spot-check §7.2.13 IsLooselyEqual, §9.6 Agents, §21.3.2.34 `Math.sumPrecise`, §23.3.1.1 `Uint8Array.fromBase64`, §20.5.2.1 `Error.isError`, §13.3.11 tagged templates.
- Module 01: "Temporal promoted to Stage 4 during 2026". The January 2026 notes still list Stage 3; the exact meeting was not confirmed. finished-proposals lists it for 2027.
- Module 06: the list and order of the HTML "update the rendering" sub-steps, and the claim that rendering is now a task on the rendering task source, were written from knowledge. The HTML page could not be fetched beyond 117k characters; Servo PR #31505 corroborates the task change. Verify against §8.1.7.3.
- Module 08: "Node support for Wasm source-phase imports is experimental"; "import assertions rejected since Node 22" (Node 26 rejection is tested; the starting version is not).
- Module 09: decorator application order is asserted against esbuild 0.28, not an engine; it may change while the proposal is at Stage 2.7.
- Module 12: the `%GetOptimizationStatus` TurboFan bit (1 << 5), dictionary mode after deleting the last-added property, and `new Array(n).fill(v)` being packed are V8 14.6 observations. The V8 blog titles and years in the sources list were cited from knowledge.
- Module 13: "V8 switched to TimSort in V8 7.0 (2018)" is from knowledge.
- Exams: the interview domain weights are the author's estimate (no official weights exist), stated as such.
- GLOSSARY: Czech equivalents for newer terms (job, microtask, live binding, TDZ, brand check, happens-before) follow developer usage with English in parentheses; a native-speaker review is advisable. Some glossary section refs point to overview sections.

## Proposals for integrator

- **Stable module filenames** for cross-links from other tracks: `01-reading-the-spec`, `02-types-values-coercion`, `03-execution-contexts-scope-closures` (stale closures), `04-objects-prototypes-classes`, `05-iterators-generators`, `06-agents-realms-job-queue` (**HTML event loop**, microtask batching), `07-async-in-depth`, `08-modules` (`exports` conditions), `09-metaprogramming` (Proxy for Solid stores), `10-resource-management-temporal`, `11-binary-data-memory-model` (`structuredClone`), `12-engine-internals-v8`, `13-correctness-security-pitfalls`.
- **OWNERSHIP.md:** register "AbortController/AbortSignal cancellation patterns, retry/backoff with jitter, bounded concurrency pools" under `languages/javascript` (module 07); currently unregistered. Also register "prototype pollution and ReDoS mechanics at the language level" as `languages/javascript` (module 13), with `technologies/nodejs` keeping Node-specific hardening (`--disable-proto`, permission model), to avoid a double owner with the existing Node-specific security row.
- **Root GLOSSARY candidates** (cross-cutting): Event Loop / Smyčka událostí; Coroutine / Korutina; Memory Model / Paměťový model; Data Race / Datový souběh (data race); Happens-Before; Sequential Consistency / Sekvenční konzistence; Compare-and-Swap (CAS); Just-in-Time Compilation (JIT); Inline Cache; Generational Garbage Collection; Weak Reference / Slabá reference. Definitions are in `languages/javascript/GLOSSARY.md`.
- **Open ownership question** (OWNERSHIP.md "testing theory"): this track uses property-based testing (fast-check) throughout but does not teach testing theory. Recommend keeping it unowned here or giving it to a dedicated module elsewhere.
- **Handovers:** the Node.js track should link to modules 06 (job queue vs `process.nextTick`), 08 (ESM semantics before the loader), 11 (Atomics for `worker_threads`). React/Solid should link to 03 §4 (stale closures), 06 §4 (batching primitives), 09 §1 (proxy reactivity), 11 §4 (structured clone vs Flight/seroval).

## Challenger review (Challenger companion · 2026-10-30)

- **C1 (P2 - Classes domain coverage gap)**: Mock B previously had to borrow questions 020 and 024 as fillers because only 7 dedicated class questions were in the bank (marked 🟡 in `exams/README.md`). Added 5 dedicated class questions (Q-JSI-036 to Q-JSI-040) covering `static { ... }` block timing, `#field in obj` brand checks, derived constructor object returns, static inheritance with `super.method()`, and private method isolation against prototype pollution. Updated Mock B to use 036 and 037, eliminating fillers. The coverage matrix row is now ✅ full.
- **C2 (P2 - Toolchain environment boundary)**: Running `npm test` against system Node 24 fails 12 tests because modern ES2026/ES2027 features (`Temporal`, `Map.prototype.getOrInsert`, `Uint8Array.fromBase64`, V8 14.6 deopt intrinsics) require Node 26. Running under `mise exec -- npm test` with the pinned `node = "26.12.1"` resolves all dependencies and passes 355/355 tests with 0 failures.
- **C3 (P3 - Spec references and Stage 2.7 status)**: Verified that TC39 Decorators and Decorator Metadata sit at Stage 2.7 as of 2026; proposal claims in M09 and test assertions match the engine flags.

## Verifier review (Antigravity · 2026-10-30)

- **Version Currency**: Node 26.12.1 (V8 14.6.202), TypeScript 7.0.2, fast-check 4.10.2, esbuild 0.28.2 verified against official npm registry releases.
- **Tooling & Locks**: `languages/javascript/mise.lock` generated with verified platform checksums for `linux-x64` and `macos-arm64`.
- **Deterministic Test Suite**: Ran `mise exec -- npm test` -> 86 suites, 355 tests passed, 0 failed, 0 skipped. Typecheck clean (`npm run typecheck`).
- **Diagrams**: 14 Mermaid diagrams checked via `tools/mermaid-check` (Mermaid 11 & 12 compatibility) -> 0 failing.
- **Exams**: `exams/README.md` full coverage matrix (all rows ✅). `exams/interview.md` provides 78 questions with difficulty tags (1–3), `<details>` model answers, hands-on tasks mapped to test suites, and two mock exams (Mock A and Mock B).
- **Path and Secret Scan**: Clean. 0 absolute user paths, 0 credentials.

## Resolution of findings (2026-10-30)

- **C1 resolved**: Added Q-JSI-036–040 to `interview.md`, updated Mock B to use dedicated class questions, and updated `exams/README.md` to full coverage (✅).
- **C2 resolved**: Pinned `mise.lock` with Node 26.12.1 platform checksums to guarantee consistent execution.
- **State transition**: Track `javascript` has passed authoring, challenger review, verifier review, and final gate checks. Ready for merge.

## Just JavaScript adaptation (2026-11-09, branch `track/javascript-just-javascript`)

**What was done.** The ten `/learn` episodes and all eight `/quiz` payloads were read from the public pages. The quiz payload is embedded in each quiz page's `__NEXT_DATA__` JSON (`props.pageProps.source.compiledSource`), so the 116 items were captured directly; the previous "quizzes not captured" note in `STUDY-PATH.md` was wrong and is corrected. The items were used as a coverage checklist, not copied: 22 original questions (Q-JSI-007–016, 025–027, 041–049) were added to `exams/interview.md`, mapped to the interview domains and tagged with JSA-41-01 sections. Module 02 §1 gained a note correcting the "nine types" miscount; module 03 §2 gained a "Parameter binding: values, not variables" subsection (pass-by-value vs reference copying). `exams/README.md`, the track README, `.agents/PLAN.md` and `.agents/STATUS.md` are updated.

**Structure evaluation for `STUDY-PATH.md`.** It is the repository's only bridge file (no other track maps an external course onto its modules). Folding it into the README was rejected: the README is already the syllabus and exam reference, and the JS track already carries a second standard supplement (`exercises/`). Recommendation: **keep** it as a track-level supplement with its episode map. Recorded in the file.

**What was not done.** No new modules or exam files; the existing 78 questions were not rewritten; no changes outside `languages/javascript/` and the two `.agents` files. The book's beginner register and analogies were deliberately not imported (official sources win).

**Least-certain claims.** The JSA section tags on Q-JSI-007–016, 025–027, 041–049 are by section theme; the exam's detailed objective lists were not public. The "nine types" note reflects ECMA-262 §6.1; the eight-type count is stable across editions.

## Challenger review (main model, fresh context · 2026-11-10)

A fresh-context challenger running the main model attacked the 22 new questions. It executed every snippet under Node 26.12.1 and confirmed all claimed outputs; it raised 12 findings. Resolutions:

| ID | Severity | Finding | Resolution |
| --- | --- | --- | --- |
| C1 | P2 | Q-008 claimed the eight types were "stable since ES1"; ES1 had six standard types | **Fixed** — replaced with "there has never been a separate Function type". |
| C2 | P2 | Q-025/026 Ref lines cited module 03 §1, but the parameter-binding treatment is §2 | **Fixed** — §1 → §2. |
| C3 | P2 | Q-027 cited module 03 §5 (`this`) for function identity | **Fixed** — now module 02 §0 (primitive vs identity) + module 04 §1; domain retagged to "Scope and closures". |
| C4 | P3 | Q-042 option D (`Object.keys`) only detects own enumerable properties | **Fixed** — stem now says "own enumerable property". |
| C5 | P3 | Q-048/049 difficulty tags too high | **Fixed** — Q-048 → 1, Q-049 → 2. |
| C6 | P3 | JSA `Built-in Objects` tags on equality/type questions | **Accepted** — consistent with the existing precedent: Q-002 (equality) is already mapped to Built-in Objects in `exams/README.md`. The four JSA sections are coarse. |
| C7 | P3 | Partial duplication (Q-011/013 vs Q-002; Q-049 vs Q-089; Q-043 vs Q-028) | **Accepted** — framing is differentiated: Q-011/013 are detection idioms and the `Object.is`/`===` difference; Q-049 is a direct `__proto__` write vs Q-089's `JSON.parse`+merge gadget; Q-043 is the basic assignment rule vs Q-028's override mistake. |
| C8 | P3 | Q-007 Ref cited module 02 §4 (UTF-16), not the strict-write mechanism | **Fixed** — §4 dropped; §1 only. |
| C9 | P3 | Module 03 "the value is copied" contradicted the wire model; `GetValue` imprecise | **Fixed** — rephrased to "the same immutable value is bound" and "each argument expression is evaluated to a value". |
| C10 | P3 | Five-option `multi` questions; Q-027 domain header | **Accepted / fixed** — five options match the existing bank (Q-002, Q-006); Q-027 retagged to the D2 domain. |
| C11 | P3 | Q-046 called `__proto__` "deprecated"; ECMA-262 does not deprecate it | **Fixed** — now "legacy Annex B accessor". |
| C12 | P3 | Q-027/044/045/048 explanations did not name the spec operation | **Fixed** — `OrdinaryFunctionCreate`, `[[Set]]`, `[[Get]]` named. |

**Verdict:** all 22 answers are factually correct and match Node 26.12.1. The three P2 items are resolved; the change is safe to merge after this pass. No new ownership rows were needed.

## Mastery revitalization lane (Antigravity Helium) · 2026-12-20

- Lane completed Study Cases/Expert/Continuity layers across all 13 modules, created `STUDY-PATH.md` while preserving `JUST-JAVASCRIPT-BRIDGE.md`, restored 11 pseudocode markers, anchored all 100 exam `Ref:` lines with official MDN URLs and a complete 100-row scoring key, and upgraded 3 positive + 4 negative TLA-ts specs with faithful mutants under `examples/tla/`.
- Integrator fixed a root `proof-check` helper regression (`isDisablingModifier`) and canonical title formatting in M06, neutralized the product name in `exams/README.md`, then confirmed `proof-check`, `pseudocode-check`, `check-questions`, and the track gates pass.
- TLA-ts triage:
  - `examples/tla/05-bst-inorder.tla.ts`, `06-event-loop-checkpoint.tla.ts`, `13-fisher-yates.tla.ts`: modeled invariants with seeded-bug negative specs.
  - `examples/lib/02-neumaier-sum.js`: tla: not applicable — pure IEEE 754 binary64 summation; TLA-ts numbers are integers in `-3..3`.
  - `examples/lib/04-object-model.js`: tla: not applicable — stateless constructor and prototype-chain helpers over JavaScript object identity.
  - `examples/lib/05-iterators.js`: tla: not applicable — Promise-chaining coroutine driver, unbounded lazy slice, and recursive mirror of modeled `inorderIter`.
  - `examples/lib/07-async-utils.ts`: tla: not applicable — async Promise/AbortSignal/timer orchestration and clock-callback wrappers; covered by `node:test` and fast-check.
  - `examples/lib/09-reactivity.js`: tla: not applicable — WeakMap/Proxy identity-based dynamic tracking graph over arbitrary object references.
  - `examples/lib/13-safe-merge-shuffle.js`: tla: not applicable — recursive untrusted-key sanitizer checking global Object.prototype mutation (`shuffle` is modeled in `13-fisher-yates.tla.ts`).
  - `examples/exam-solutions.js`: tla: not applicable — interview reference solutions verified by `exam-hands-on.test.js`.

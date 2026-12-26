# Agent Guidelines for Zero-to-One

This document specifies conventions and operating constraints for AI agents maintaining the `zero-to-one` repository. It binds every agent working here: Claude, Claude Code, pi (any model), Antigravity, and any future tool.

## Repository Taxonomy and Layout

Organize all educational materials into four root directories:

- `languages/`: Programming language curricula and type systems (e.g., `languages/typescript/`, `languages/rust/`).
- `technologies/`: Runtimes, databases, platforms, and toolchains (e.g., `technologies/docker/`, `technologies/postgres/`).
- `algorithms/`: Data structures, algorithm design, computational complexity, and problem sets.
- `architecture/`: System design, distributed systems, and architectural patterns.

Coordination material for multi-agent work lives in `.agents/` (see [Multi-Agent Workflow](#multi-agent-workflow)). It is never learning content.

## Topic Module Standard

Every self-contained learning track MUST follow this uniform directory structure:

- `README.md`: Curriculum overview, syllabus, prerequisites, runnable instructions, a **Certifications & Exams** section (see below), and a `Verified against <tool versions> on <YYYY-MM-DD>` line.
- `GLOSSARY.md`: Bilingual English ↔ Czech terminology index.
- `modules/`: Self-contained markdown lesson files ordered numerically (e.g., `01-introduction.md`).
- `examples/`: Runnable, verified code examples and test suites proving concepts.
- `exams/`: Certification and exam coverage matrix plus preparation question banks (see [Certification and Exam Coverage](#certification-and-exam-coverage)).
- `CHEATSHEET.md`: Fast-lookup reference covering key syntax, operators, and rules.
- `STUDY-PATH.md`: Navigation layer with an ordered route, a per-module mastery ladder (fundamental concepts, advanced concepts, expert/niche boundaries, study-case anchors), job routes, ownership boundaries, and navigation hygiene. The `languages/javascript` _Just JavaScript_ bridge is a separate file named `JUST-JAVASCRIPT-BRIDGE.md`.

## Topic Depth and Technical Rigor

Apply these requirements when creating or updating any topic module:

1. **Academic Grounding and Formal Definitions**:
   - Provide formal definitions for core concepts (algebraic, axiomatic, or operational semantics where applicable).
   - Anchor definitions in primary specifications (RFCs, ISO/ECMA standards) and seminal computer science literature.
   - Detail underlying mechanics: abstract syntax trees, compiler lowering, desugaring, runtime memory layout, cache behavior, and hardware or OS boundaries.

2. **Continuous Multi-Tier Progression**:
   - Span the complete spectrum from foundational mechanics to senior-level architectural and operational concerns.
   - Do not partition content by audience tier or insert labels such as "Beginner", "Medior", or "Senior". Structure each topic as a single progressive narrative that deepens naturally.
   - Cover expert topics, niche edge cases, subtle semantics, and production failure modes (such as race conditions, memory leaks, false sharing, and boundary violations).

3. **Executable Proofs and Edge Cases**:
   - Accompany theoretical principles with runnable, deterministic test suites in `examples/`.
   - Provide negative tests and counterexamples demonstrating compiler rejections, runtime exceptions, and subtle anti-patterns.
   - Verify every example with the local compiler and test runner before committing changes.
   - Keep hermetic tests in `test`. Tests that need containers or external services go in `test:integration` (or the language's equivalent), and must skip cleanly with a clear message when the service is unavailable.

4. **Diagrams Must Parse and Preserve Intended Order**:
   - Every Mermaid diagram (` ```mermaid ` fence) must be syntactically valid. It must parse with both Mermaid 11 and Mermaid 12, so it renders on GitHub whichever major GitHub ships.
   - Run `tools/mermaid-check` (`mise exec -- node check.mjs ../..` from that directory, or point it at the track) before every commit that touches Markdown. Never commit a diagram that fails the check.
   - Prefer quoted labels (`A["text (x)"]`, `-->|"label & more"|`) and write `#59;` instead of a literal `;` inside sequence-diagram text.
   - Ensure diagrams with ordered components, pipeline stages, network stack layers, or lifecycle sequences strictly follow the intended chronological, architectural, or memory layout order. Constrain layout explicitly via directed flows (`flowchart TD` / `flowchart LR`) or invisible links (`~~~`) so layout engines cannot permute or invert elements.

5. **Syllabus Completeness**:
   - Before writing, derive the syllabus from current authoritative sources: the official documentation table of contents, official certification exam guides, and recognised university or industry courses.
   - Every topic in those sources must map to a module or be explicitly listed as out of scope, with a reason.
   - End each module with an **Interview Drill**: 5–10 questions an experienced interviewer would ask about the module, with model answers in collapsible `<details>` blocks.

6. **Links Must Resolve**:
   - Every relative link and every `#anchor` must resolve. Run `tools/link-check` before committing Markdown. Anchors follow GitHub's heading-slug rules, so link to headings that actually exist; never guess an anchor.
   - Links into tracks that are planned but not yet written are allowed only through the checker's `LINK_CHECK_PENDING` list, and must be re-checked when that track lands.

7. **Markdown Tables and Escaped Delimiters**:
   - In all Markdown tables, every literal pipe character (`|`) occurring inside cell text, inline code spans (e.g. `A \| B`), math, or descriptions MUST be escaped as `\|` or `&#124;` unless it functions as a table column grid mark.
   - Unescaped pipes inside cells fragment row parsing, creating phantom columns and corrupting table alignment across GitHub and Markdown renderers. Always verify table column count consistency.

8. **Mastery Layers, Study Cases, and Continuity**:
   - Every module MUST include `## Study Cases: Common Failure Modes vs. Production Practice` with at least two concrete situations in this canonical form: `**Case N: <short title>**` followed by exactly three one-line bullets with the lead-ins `**Naive assumption / failure mode:**`, `**Mechanism and observable signal:**`, and `**Production practice and trade-off:**`. Study Cases never cite a bare test file; any test reference must name an exact test title that asserts the specific failure mode, or use a prose section anchor instead.
   - Every module MUST include `## Expert and Niche Boundary Cases` with at most four non-duplicative one-line bullets in this canonical form: `- **<Short title> — Trigger:** ... **Observable signal:** ... **Blast radius:** ... **Decision/containment rule:** ... Proof: ...`. Each Proof is either an exact existing test title with its file in the form `` [`../examples/<file>.test.ts`](../examples/<file>.test.ts) › `"<exact test title>"` `` and the assertion it proves, or `non-executable — <specific reason>` (a prose-anchor reference is only allowed after `non-executable`). Never cite a whole test file as proof unless its named test actually exercises the claimed boundary.
   - Every module MUST include `## Continuity` linking the previous and next modules in track order (numeric module order; ordered-route modules also add a `**Route next:**` line), the track `STUDY-PATH.md` with an accurate stop or shelf position, and exact owning-module anchors prefixed with the owning track name (or an explicit `pending owning-module gap` disclosure when the registry has no owning module yet). In a standalone technology track, mark every link that leaves the track with the words `optional reading`.
   - Do not restate existing sections in these layers or duplicate a Study Case as an Expert case or another module's case. Each case must add a new mechanic, interaction, constraint, or failure reproduction.
   - Every track MUST maintain `STUDY-PATH.md` with an ordered route, the per-module mastery ladder, job-to-be-done routes, ownership boundaries, and navigation hygiene. Never label audience tiers such as "Beginner", "Medior", or "Senior" anywhere in the module or study path.

9. **Bounded Model Checking (TLA-ts) and Alternative-Language Verification**:
   - `node --test` plus `fast-check` stays the mandatory baseline for every TypeScript example, and Hypothesis / `munit-scalacheck` / `proptest` / `nim-proptest` stay the baseline for secondary languages. Add TLA-ts bounded model checks for stateful TypeScript implementations: state machines, protocols, concurrency, locking, transactions, caches, queues, and invariant-bearing data structures or algorithms. Pure arithmetic estimators, type-level tests, and UI rendering examples that have no finite state machine are triaged in `.agents/reviews/<track>.md` with a one-line `tla: not applicable — <reason>` entry instead of a spec.
   - Keep pure state types, transition functions, and classes in `examples/lib/<NN>-<topic>.ts` (or `examples/ts/lib/` on tracks that place TypeScript under `examples/ts/`), with no `node:test` import or top-level test registration. Implementation, data structures, and protocol logic never live inside `*.test.ts` files. The test file and the TLA-ts spec import the exact same implementation; a model never copies, reimplements, or simplifies it and never imports another track's code. Models never import `*.test.ts`.
   - Store specs under `<track>/examples/tla/` (or `examples/ts/tla/`): positive specs are named `<NN>-<subject>.tla.ts`, keep mutable state in top-level `let` bindings, use literal-union parameter types with boundary values (TLA-ts `number` covers only `-3..3`, `string` only `"" | "a" | "b"`, and arrays up to length 3), import real TypeScript files with explicit `.ts` extensions, and split `async` or multi-`await` flows into one exported action per atomic boundary. A deterministic step counter or guard keeps the reachable state space finite; unbounded counter loops exhaust the heap.
   - Every positive spec starts with a `// Bounds:` comment listing each finite domain and a `// Unmodeled:` comment listing what the model omits. Every invariant is an exported zero-parameter function annotated with return type `: boolean`, and its contiguous comment block directly above contains `// Invariant: [Module NN §X](<relative module path>#<exact-anchor>)` linking the owning module's prose anchor. `@constraint`, `@actionConstraint`, `@view`, and `@symmetric` each need a `// tla-bound: <reason>` comment directly on the line above the directive. Never weaken, delete, or rewrite an invariant or an existing test assertion to make a spec pass; fix the implementation or record the finding in `.agents/reviews/<track>.md`.
   - Every modeled invariant needs at least one seeded-bug spec in `examples/tla/negative/` named with its expected failure suffix: `-violates-invariant` (exit 12), `-violates-liveness` (exit 13), `-throws` (exit 14), or `-deadlocks` (exit 11). A negative spec imports a faithful copy of the implementation from `examples/tla/negative/mutants/` that differs from the real code only by the seeded bug; broken copies live only there. A positive spec never imports a negative mutant, a `*.test.*` file, or another track's code. A negative spec must fail with exactly its expected exit code, and the number of negative specs must be at least the number of modeled invariants.
   - Pin `tla` ([`aidenybai/tla-ts`](https://github.com/aidenybai/tla-ts)) exactly at `0.0.25` in the root tooling `package.json` (repository-wide verification tool, never a track runtime dependency) and run specs through `tools/tla-check/run.mjs`; each adopting track exposes `test:tla` and chains it into `test`. A model run is green only when exit codes match, the output reports at least two reachable states for a positive spec, and no `tla-ts calls no`, `tla-ts checks M of N`, or domain-narrowing line appears: TLA-ts exits `0` when it silently skips or narrows an export. Exit 75 means that TLA-ts stopped the check of an exported class after 1,000 states; treat it as a failure. The runner starts TLA-ts with the Node of the repository root, at least 26.15.1: on 26.14 and older, `0.0.25` misses states of async models and still exits `0`. After an upgrade of `tla` or of this Node, run `npm run lint:tla` and compare the state counts with the old version. Run with `-noGenerateSpecTE -workers 1 -strictThrows`; add `-checkDeadlock` only for specs that model deadlock (exit 11) because bounded guards legitimately deadlock when the bound is reached.
   - Report bounds honestly. A passing TLA-ts run means no stated invariant was violated inside the enumerated domains; it is not a proof for all inputs. TLA-ts `0.0.25` is an early research preview with a modified MIT license that restricts use of its source for ML/AI training or evaluation and paid hosted services; do not redistribute it or train on it, and prefer OSI-licensed TLC, Quint, or Apalache for unencumbered protocol specs.
   - Other implementation languages: Python uses Hypothesis (baseline) and optionally CrossHair for pure algorithmic functions; Scala 3 uses `munit-scalacheck` (baseline) and optionally Stainless for pure ADT/recursion proofs; Rust (when added) uses `proptest`, Miri for any `unsafe` code, and Kani for bounded single-threaded checks; Nim (when added) uses `nim-proptest` (never gate CI on experimental DrNim or fuzzing-only `drchaos`); Lua has no mature native verifier, so test with `fengari`/Redis and model multi-key atomicity in TLA-ts or TLC. Verify every tool version against its primary source before adding it.

## Formatting and Linting

1. **One formatter, one linter, repository-wide.** `oxfmt` formats code (JS/TS/JSX/TSX), Markdown, JSON, YAML, TOML and CSS. `oxlint` lints JS/TS. Both are pinned in the root `package.json` (tooling only) and configured once in `.oxfmtrc.json` and `.oxlintrc.json`. Python uses `ruff format` and `ruff check`. Rust (`cargo fmt`, `cargo clippy`) and Nim (`nimpretty`) use their native tools.
2. **No hard-wrapped prose.** Every paragraph, list item and blockquote paragraph is one source line (`proseWrap: "never"`). `tools/wrap-check` enforces this and `--fix` repairs it. GitHub alerts keep their marker alone on its line (`> [!NOTE]`).
3. **Every track exposes the same scripts:** `lint`, `fmt` and `fmt:check` (run against the root configs), next to `test` and `typecheck`.
4. **Gate:** run `npm run check` at the repository root (format check, lint, wrap/table/link/Mermaid checks) before committing. The gate runs only models and diagrams whose inputs changed since they last passed; `node tools/tla-check/run.mjs --no-cache --repo .` runs all models. Of the track tests, run those that the change can affect. Never commit unformatted files or lint errors.
5. **Deliberate anti-patterns.** Examples that demonstrate an anti-pattern on purpose are exempted by a scoped override in `.oxlintrc.json`, or by `// oxlint-disable-next-line <rule> -- <why>`. Never exempt by disabling a rule repository-wide.

## Version Currency

1. Target the latest stable release of every language, runtime, framework, and tool. Verify each version against a primary source (official release notes, the package registry, or upstream tags) at the time of writing. Never rely on model memory for versions. The default targets for new algorithm and general implementations are TypeScript 7.1, Python 3.15 via `uv`, and the latest stable Scala 3 release.
2. Release candidates and previews are taught only when the track is explicitly about them (e.g., a migration track for an announced major version). Label them clearly.
3. **Teach the latest version, and compare with earlier ones where practice changed.** Whenever recommended practice, defaults, APIs, or semantics differ from earlier versions still common in production, add a **"Then vs now"** comparison with:
   - the old approach, the version range it applied to, and why it changed;
   - the current approach, with side-by-side code where useful;
   - migration steps and the pitfalls of mixing old and new.

   Each track's final or migration module also carries a version history table of the major releases relevant to practitioners. Do not silently rewrite history, and do not teach removed APIs as current.

4. Mark any claim that could not be verified against a primary source with `(unverified)`, and resolve it before the track is merged.

## Certification and Exam Coverage

Every track MUST cover the official certifications and exams for its topic. Where none exist, it MUST cover the generally recognised substitutes.

1. **Identify the exams.** List them in the README's **Certifications & Exams** section, with:
   - the exam name and code, the vendor, and a link to the official exam guide;
   - the exam guide version or date verified, plus the product version the exam targets;
   - the status (active, beta, retiring on <date>, retired → successor);
   - the format: question types, performance-based or hands-on tasks, duration, passing score where published.

   **Priority order:**
   1. Official vendor or foundation certifications (e.g., CKA/CKAD/CKS, Terraform Associate, AWS/GCP/Azure exams, Elastic Certified Engineer).
   2. Widely recognised third-party or academic exams (e.g., the OpenJS, Linux Foundation and CNCF catalogue; university course exams such as MIT 6.1210 / 6.5840 problem sets).
   3. Where no certification exists (e.g., SolidJS, Panda CSS), the recognised technical interview format for the topic: senior frontend loop, system-design round, DSA coding round.

   State explicitly when no certification exists.

2. **Map domains to modules.** `exams/README.md` contains a coverage matrix: every exam domain and objective, its official weight, the module(s) and examples that teach it, and its coverage status (✅ full / 🟡 partial / ❌ gap). There must be no ❌ rows at merge time. Any 🟡 row needs a reason.
3. **Exam version deltas.** When an exam targets an older product version than the track (e.g., Terraform Associate → 1.12 while the track teaches 1.17), add an "Exam delta" callout in the affected modules and in `exams/README.md`. The callout states what the exam expects versus current behaviour.
4. **Preparation question banks.** Write one file per exam, `exams/<exam-code>.md` (or `exams/interview.md` for interview-format prep), containing:
   - **Coverage:** at least 5 questions per exam domain, and at least 60 questions per certification overall. Distribute them roughly in proportion to the official domain weights.
   - **Question types that mirror the real format:** single choice, multiple select, scenario-based, ordering, and **hands-on tasks** for performance-based exams (CKA, CKAD, CKS, Red Hat-style). Every hands-on task has a runnable verification script or test in `examples/`.
   - **Difficulty:** each question is tagged 1–3. Every bank includes questions harder than the real exam.
   - **Answers:** in a collapsible `<details>` block, containing the correct answer, a concise explanation, why each distractor is wrong, and references to the teaching module and the official documentation page.
   - **Format** for each question:

     ```markdown
     ### Q-<EXAM>-<NNN> · <Domain> · difficulty <1-3> · <single|multi|scenario|ordering|hands-on>

     <question text>
     - A) …
     - B) …
     <details><summary>Answer</summary>

     **B.** <explanation>

     - Why not A: …
     - Ref: [modules/NN-….md](../modules/NN-….md#anchor), <official doc URL>

     </details>
     ```

   - **Numbering.** Question IDs are sequential in reading order within each bank file (`Q-<EXAM>-001`, `Q-<EXAM>-002`, …) with no gaps and no out-of-order insertions. When adding questions, append them in reading order or renumber the bank in the same change. Never leave a bank with non-sequential IDs.
   - **Mock exam:** at least one full mock exam section that matches the real exam's question count, time limit and domain mix, with a scoring key.
5. **Integrity.** Write only original questions. Never reproduce, paraphrase or solicit actual exam content ("braindumps"); that breaches certification NDAs. Base questions on the public exam guide objectives and the official documentation.
6. **Upkeep.** Re-check exam guides when you update a track. Retirements, renamed codes and changed domain weights update the README, the matrix and the question banks in the same change.

## Code Example Languages

1. **Primary trio (default):** Wherever feasible and sensible, algorithms, data structures, protocols, and general implementations are written in the primary trio: **TypeScript 7.1**, **Python 3.15 via `uv`**, and the **latest stable Scala 3 release** (verify the exact Scala version against a primary source before pinning). Tests and invariants are part of the rule, not an optional extra: every implementation in the trio ships with runnable tests and explicit invariant checks. The rule applies now to existing examples as well as to new additions: migrate existing implementations, tests, and invariants to the trio proactively instead of waiting for a module to be rewritten.
2. **Algorithm presentation (always):** every algorithm, protocol, or data structure appears as (a) CLRS-style **pseudocode** in a ` ```text ` fence whose first non-empty line is the ALL-CAPS procedure signature `NAME(params)`, with stated loop/state invariants (`// invariant:` inside loops) and 1-indexed lines; (b) an `**Optimizations:**` paragraph naming each optimization, its time or space effect, and its trade-off; and (c) a full, tested implementation in the primary trio — TypeScript 7.1 in `examples/lib/` (or `examples/ts/lib/`) is mandatory as the baseline, with Python 3.15 via `uv` and Scala 3 alongside wherever they are feasible and sensible — linked from the module, with property-based tests against a naive oracle where one exists (fast-check for TypeScript, Hypothesis for Python, munit-scalacheck for Scala). Announce each algorithm in Markdown with `<!-- algorithm: NAME lib=<relative path>#<export> -->` directly above its pseudocode and implementation section. Algorithm, data-structure, and protocol implementations never live inside `*.test.ts` files. Type-level tests with no runtime implementation are exempt from pseudocode. `tools/pseudocode-check/check.mjs` validates markers and requires at least one marker per module in `algorithms/*`.
3. **Secondary and exceptions:** add **Rust** or **Nim** only when the language teaches something the primary trio cannot:
   - Rust: ownership, borrowing and memory layout.
   - Nim: value semantics, ARC/ORC, compile-time evaluation and macros.

   Language tracks (e.g., `languages/python`, `languages/rust`, `languages/scala`) use their own language as the primary implementation language. Non-algorithmic configuration, manifest, query, or data samples may use the language the technology requires instead of the trio.

4. Layout: `examples/<language>/…`. Python examples use `uv` with a committed `uv.lock` and run through `mise exec -- uv run`; Scala examples use the mise-pinned latest stable Scala 3 toolchain. Each language has its own mise-pinned toolchain and native test runner (`node --test` with fast-check, pytest with Hypothesis, `munit` with ScalaCheck, `cargo test`, `testament`/`nimble test`). The track's `test` script runs every language present and its invariants.
5. **Mirrored trio source and test layout.** In `algorithms/dsa`, `architecture/distributed-systems`, and `architecture/data-systems`, every algorithm marker unit and every non-marker support helper derives one prefix-free kebab-case slug, and all three languages provide mirrored source and test files in their own naming convention: TypeScript `examples/lib/<slug>.ts` + `examples/<slug>.test.ts`, Python `examples/python/lib/<snake_slug>.py` + `examples/python/test_<snake_slug>.py`, and Scala `examples/scala/lib/<PascalSlug>.scala` + `examples/scala/<PascalSlug>.test.scala`. Each source file has exactly one mirror test file; orphan tests, order-prefixed or duplicate unit slugs, stray files outside the documented allowlists, unregistered modules, lane-prefixed names (`part1_`, `dist01_`, `Part1`, `Data01_`), and test-framework imports inside implementation modules are rejected. Register legitimate shared helpers in `supportUnits` inside `tools/language-mirror-check/check.mjs`, keyed by unit slug with a non-empty reason; every entry is mirrored in all three languages and documented in the tool README, with stale entries rejected. Link the mirrored files from the owning module and update README/STUDY-PATH paths in the same change. Run `npm run lint:mirror` (part of root `npm run check`) and the `language-mirror` `hk.pkl` pre-commit hook so misconduct fails before commit.

## Knowledge Ownership and Deduplication

1. Every concept has exactly one owning track, recorded in `.agents/OWNERSHIP.md`. The owner gives the full treatment. Foundation and language tracks cross-link to it and add only their own delta (names, limits, defaults, pitfalls specific to that technology). Standalone technology tracks follow rule 4.
2. Before writing a section, check `.agents/OWNERSHIP.md`. If the concept is owned elsewhere, link to it instead of re-explaining it, unless rule 4 applies. If the concept is unregistered, register it in the same change.
3. Foundation tracks (`languages/javascript`, `architecture/data-systems`, `architecture/distributed-systems`, `architecture/networking`, `architecture/security-identity`, `architecture/cloud-foundations`) are the default owners of cross-cutting theory.
4. Technology tracks are self-contained. A track explains every concept its reader needs, in the terms of that technology, even when a foundation track owns the general theory. Links to other tracks are optional further reading, never a prerequisite. The owner still holds the general proof; the technology track holds the working explanation, the limits, the runnable example and the glossary terms its reader needs. Combined systems live in a separate integration project that no track depends on. Tracks built to this rule are listed in `.agents/OWNERSHIP.md` § Standalone technology tracks; older technology tracks adopt it when they are refreshed.

## Terminology and Glossary Discipline

Follow these rules when creating or updating any `GLOSSARY.md` file:

1. **Established Terminology Only**: Use standard terms established in official documentation, academic computer science literature, and authoritative reference publications. Never invent neologisms or colloquial translations.
2. **Universal Consistency**: When a concept spans multiple areas (e.g., _Immutability_, _Idempotency_, _Pure Function_, _Covariance_), maintain consistent definitions and translations across all module glossaries and the root glossary.
3. **Bilingual Mapping with English Prose**: Write all explanations, definitions, headings, and notes entirely in English. Present terms with their precise English canonical name, established Czech equivalent, concise English definition, and primary source / reference.
4. **Two-Level Scope**:
   - Repository Root `GLOSSARY.md`: General computer science, systems engineering, and algorithmic concepts.
   - Module `GLOSSARY.md`: Language-specific and technology-specific terms (e.g., TypeScript type-system operators and compiler mechanics). A standalone technology track also repeats each general term its reader needs, with the same definition and translation as the root glossary.

## Isolation and Polyglot Tooling

1. Keep dependencies isolated within each track directory (e.g., `languages/typescript/package.json`). Do not configure a single global package root that couples heterogeneous tech stacks. The root `package.json` is the one exception: it may hold repository-wide tooling only (formatter, linter, Markdown gates, model-checking and pseudocode checkers), never track dependencies.
2. For every project using TypeScript (existing, in-progress, or future), target and use **TypeScript 7.1** (currently 7.1.2, verified against the npm registry on 2026-12-20; pin the latest stable 7.1.x patch). Python examples target **Python 3.15** (currently 3.15.3, verified on 2026-12-20) and run through `uv`; Scala examples target the latest stable Scala 3 release (currently 3.10.1, verified on 2026-12-20).
3. Resolve and pin **all** project tooling locally using a project-level mise configuration (`.mise.toml` within the track directory). Commit `mise.lock`. This covers language runtimes (node, python/uv, Rust, Nim, Go, Java, Scala) and CLIs (kubectl, kind, helm, terraform, opentofu, and so on). Python projects also commit `pyproject.toml` and `uv.lock` and invoke Python through `uv run`. Never rely on globally installed tools or system interpreters.
4. Run every command through the pinned toolchain (`mise exec -- <cmd>`, or mise-activated shells). Container images are pinned by exact tag (and preferably digest) in compose files.
5. Verify all examples before committing. Run deterministic type checks and test scripts within the module directory.

## Multi-Agent Workflow

Several agents work in this repository. **Opus is the primary agent**: it plans, authors, integrates and makes the final call. Every other model is a companion that works under Opus's direction, on cheaper or independent tasks.

### Roles

| Role | Who | Does | Never does |
| --- | --- | --- | --- |
| **Primary (author + integrator)** | Claude Opus: the claude.ai orchestration session (with Opus subagents) and Claude Code CLI running Opus on the Mac (for Docker/mise-heavy tracks) | Owns each track end to end: syllabus, modules, examples, exams, glossary, cheatsheet. Integrates companion output. Final gate. | Merges companion output without reading it |
| **Drafter** | pi · DeepSeek | Bulk first drafts on request from the primary: question-bank drafts, glossary candidates, cheatsheet tables, example boilerplate, test scaffolding | Decides syllabus or structure; commits to `main` |
| **Challenger** | pi · Muse Spark 1.3 | Adversarial review: attacks factual claims, hunts subtle errors and missing gotchas, tries to break tests and exam answers, argues the strongest counter-position | Rewrites content directly (it reports findings) |
| **Verifier** | Antigravity | Independent checks: live docs and version re-verification in the browser, rendering (Mermaid, KaTeX, links), Playwright runs, exam-guide comparison | Changes the syllabus |
| **Organizer** | Antigravity · Helium | Text and file organization on request from the primary: extracting implementations into `examples/lib/`, renaming and moving files, normalizing headings, fences and link targets, filling triage and checklist tables | Changes the syllabus, invariants, test assertions, or technical claims; merges its own output |

Companion output is input to the primary, never final content. The primary reads, corrects and integrates it, and records what was used in `.agents/reviews/<track>.md`. For standalone technology tracks, a standard-tier model may also draft module prose and demo code, which the primary reviews line by line.

### Coordination files

| File                         | Purpose                                                           |
| ---------------------------- | ----------------------------------------------------------------- |
| `.agents/PLAN.md`            | Master plan, phases, decisions                                    |
| `.agents/OWNERSHIP.md`       | Concept → owning track registry                                   |
| `.agents/STATUS.md`          | Board: track, primary, companions, branch, state                  |
| `.agents/briefs/<track>.md`  | Self-contained task brief for a track                             |
| `.agents/REVIEW.md`          | Review checklist derived from this file                           |
| `.agents/reviews/<track>.md` | Hand-off notes, challenger/verifier findings and their resolution |
| `.agents/KICKOFF.md`         | Copy-paste prompts for each role                                  |
| `.agents/research/`          | Research dossiers (versions, syllabi, gotchas)                    |

### Rules

1. **One track, one branch.** Work happens on `track/<name>` (in a dedicated worktree when several agents share a checkout). Never edit another track's branch.
2. **Follow the brief.** Start from `.agents/briefs/<track>.md`. If the brief conflicts with this file, this file wins; record the conflict in the review file.
3. **Every track is challenged and verified** by at least one companion before the final gate. The final gate is always Opus: tests re-run, versions and links verified, glossary and ownership checked. Standalone technology tracks need a passing verdict from Opus and from a second gate: Antigravity Neon, or the Ember council when the Neon quota is out. The rules of the council are in `.agents/briefs/standalone-tracks.md` § 6. The operator decides when the two gates disagree.
4. **Update `.agents/STATUS.md`** when a track changes state.
5. **Commits:** Conventional Commits scoped to the track (e.g., `feat(redis): …`, `fix(postgres): …`), one logical change per commit, tests passing.
6. **No leaks.** Never commit absolute local paths (`/Users/…`, `/home/…`), usernames, e-mail addresses, hostnames, tokens, or real credentials. Use relative links and obvious placeholders (`example.com`, `postgres:postgres@localhost`). Run the secret and path scan before pushing.
7. **Commit authorship.** Author and committer are always the operator's git identity. Never add `Co-Authored-By`, `Claude-Session`, or any other agent, model, or tool trailer to a commit message, and never commit from an agent service account. Record which agent produced what in `.agents/reviews/<track>.md` instead. The operator's e-mail address is permitted in local commit metadata only; it must never appear in tracked file contents.

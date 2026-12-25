# Review: technologies/containers · reviewer Antigravity (Gemini 4 Argon / pro capable tier) · 2026-11-07 · branch track/containers @ 3d7196af2e444904fb89895e5f77a95c247ae43b

## Summary

**Verdict**: **Approved** (all P1, P2, and P3 findings resolved and verified). The curriculum provides high-quality, rigorous systems depth (all 12 modules are ≥400 lines, formal CLRS pseudocode, 47 valid dual-version Mermaid diagrams, 55 passing hermetic unit tests, and 0 broken links).

## Mechanical Verification Log

- `mise exec -- npm test`: Passed (55/55 hermetic tests pass in 10.7s).
- `mise exec -- npm run test:integration`: Passed (skips cleanly with informative message when Docker/Podman is unreachable).
- `mise exec -- npm run typecheck`: Passed (TypeScript 7.0.2 with 0 errors).
- `mise exec -- npm run lint`: Passed (oxlint with 0 errors/warnings on 14 files).
- `mise exec -- npm run fmt:check`: Passed (oxfmt clean on all 36 files).
- `node tools/wrap-check/check.mjs technologies/containers`: Passed (0 wrapped lines across all markdown files).
- `node tools/table-check/check.mjs technologies/containers`: Passed (36/36 tables valid, zero column misalignment or unescaped pipes).
- `node tools/mermaid-check/check.mjs technologies/containers`: Passed (47/47 diagrams parse cleanly under both Mermaid 11 and Mermaid 12).
- `node tools/link-check/check.mjs technologies/containers`: Passed (112/112 links resolve; 0 broken links).
- Security & Sanitation: 0 occurrences of `/Users/`, `file:///`, or `(unverified)` markers; 0 real secrets or host tokens committed.

## Findings

- [x] **P1** `technologies/containers/exams/containers-certification-and-interview.md:638`: Mismatched HTML markup in 32 exam questions (Q-CONT-035 through Q-CONT-065). Lines 638, 658, 678, 697, 715, 735, 756, 774, 792, 811, 830, 848, 887, 905, 923, 943, 962, 980, 998, 1016, 1034, 1054, 1072, 1090, 1108, 1126, 1144, 1162, 1180, 1200, 1218, and 1236 open with `<details><summary>Answer</label>` instead of `<details><summary>Answer</summary>`. This breaks `<details>` folding in standard Markdown parsers and creates invalid HTML DOM. → Replace `</label>` with `</summary>` across all affected questions.
- [x] **P1** `technologies/containers/examples/ts/01-what-a-container-is.test.ts:12`: Test cases contain synthetic literal tautologies instead of evaluating executable logic from `containers-model.ts`. Lines 12–30 (`container vs VM isolation primitives`) define hardcoded object literals with `startupLatencyMs: 50` and `15000` and assert `50 < 15000`. Lines 32–51 (`OCI layered architectural stack`) assert array lengths of hardcoded string arrays. Similar tautology assertions occur in `examples/ts/06-oci-runtime-spec-and-runtimes.test.ts:92-109` (`runc vs crun runtime characteristics comparison`) and `examples/ts/10-docker-vs-podman-buildah-skopeo.test.ts:7-42` (`daemon vs daemonless architecture` and `pod concept`). → Replace synthetic object comparisons with assertions against executable helper models or state transitions in `containers-model.ts` (AGENTS.md § Executable Proofs and REVIEW.md § F).
- [x] **P1** `technologies/containers/README.md:41`: The "Certifications & Exams" section is missing mandatory certification metadata and links required by AGENTS.md § Certification and Exam Coverage. It lists CKAD, CKS, DCA, and Senior Interview in three bullet points, but omits: official exam guide links (e.g. `https://www.cncf.io/certification/ckad/`, `https://www.cncf.io/certification/cks/`), verified guide dates/versions, status, durations (2 hours), passing scores (CKAD 66%, CKS 67%), and hands-on task counts (15–20 tasks). → Expand README § Certifications & Exams with the standardized exam specification block.
- [x] **P2** `technologies/containers/GLOSSARY.md:32`: Glossary drift on shared root concept `Copy-on-Write (CoW)`. Line 32 defines Czech term `**Kopírování při zápisu (CoW)**` and a custom definition referencing `Operating Systems Principles`. Root `GLOSSARY.md:79` specifies `**Kopírování při zápisu (copy-on-write)**`, definition `A resource management optimization where multiple callers or forked processes share identical memory or storage pages until a mutation triggers a private page copy.`, and reference `Operating Systems & Storage Engines`. Per AGENTS.md § Terminology and Glossary Discipline rule 3, shared terms must reuse root definitions verbatim. → Align row 32 in `GLOSSARY.md` with root `GLOSSARY.md:79`.
- [x] **P2** `technologies/containers/exams/README.md:23`: Coverage matrix in `exams/README.md` references non-existent test file paths (`01-kernel-primitives.test.ts`, `04-storage.test.ts`, `08-buildkit.test.ts`, `10-engines.test.ts`, `12-security.test.ts`). → Update column "Examples & Test Suites" with the actual test filenames (`examples/ts/01-what-a-container-is.test.ts`, `04-filesystems-and-storage.test.ts`, `08-building-images-dockerfile-and-buildkit.test.ts`, `10-docker-vs-podman-buildah-skopeo.test.ts`, `12-security-and-supply-chain.test.ts`).
- [x] **P2** `technologies/containers/exams/containers-certification-and-interview.md:1252`: Domain breakdown question counts in the Mock Exam section disagree with the listed question ranges and double-count Q58. D1 claims 13 questions but lists 17 (`Q01–Q13, Q49–Q50, Q56, Q62`). D2 claims 13 questions but lists 16 (`Q14–Q25, Q51, Q57–Q58, Q63`). D3 claims 13 questions but lists 10 (`Q26–Q32, Q52, Q58, Q64`). Q-CONT-058 is tagged `D3` (line 1099) but is listed under both D2 and D3. D4 claims 10 but lists 7. D5 claims 7 but lists 8. D6 claims 9 but lists 8. → Correct the domain tallies to match the actual questions (D1: 17, D2: 15, D3: 10, D4: 7, D5: 8, D6: 8 = 65 total) and remove Q58 from D2.
- [x] **P3** `technologies/containers/modules/06-oci-runtime-spec-and-runtimes.md:531`: Duplicate section number in heading: `## 11. Proof Map and Verification` duplicates preceding `## 11. Interview Drill` (line 475). → Renumber heading at line 531 to `## 12. Proof Map and Verification`.
- [x] **P3** `technologies/containers/modules/`: Minor heading naming inconsistency between module tiers: modules 01–06 use `## Then vs. Now: ...` (with dot) and `## Certification & Exam Callouts`, whereas modules 07–12 use `## Then vs Now: ...` (no dot) and `## Exam Delta: ...`. → Standardize heading styles across modules for uniformity.
- [x] **P3** `technologies/containers/CHEATSHEET.md:103`: In section 6 ("Compose v5 Syntax Highlights"), the example uses mutable tags `image: registry.example.com/api:latest` and `image: postgres:17-alpine`, diverging from the strict immutability rule defined in `examples/_compose/README.md` ("Mutable tags are prohibited"). → Pin the examples or add a comment noting digest pinning best practices.

## Resolution (author fills)

- [x] P1 #1 fixed in `technologies/containers/exams/containers-certification-and-interview.md` (replaced all 32 occurrences of `<details><summary>Answer</label>` with `<details><summary>Answer</summary>`)
- [x] P1 #2 fixed in `technologies/containers/examples/ts/lib/containers-model.ts`, `01-what-a-container-is.test.ts`, `06-oci-runtime-spec-and-runtimes.test.ts`, `10-docker-vs-podman-buildah-skopeo.test.ts` (added executable domain logic `evaluateIsolationBoundary()`, `resolveOciExecutionChain()`, `compareOciRuntimeMemoryFootprint()`, `simulateEngineCrashImpact()`, `createPodNamespaceTopology()` and invoked them in unit test assertions)
- [x] P1 #3 fixed in `technologies/containers/README.md` (expanded Certifications & Exams section with official links for CKAD/CKS/Curriculum, verified 2026-11-07, v1.37/v1.34 target versions, 2-hour durations, 66%/67% passing scores, and 15–20 hands-on CLI task formats)
- [x] P2 #1 fixed in `technologies/containers/GLOSSARY.md` (aligned `Copy-on-Write (CoW)` row verbatim with root `GLOSSARY.md:79`)
- [x] P2 #2 fixed in `technologies/containers/exams/README.md` (updated Examples & Test Suites column with exact test filenames from `01-what-a-container-is.test.ts` to `12-security-and-supply-chain.test.ts`)
- [x] P2 #3 fixed in `technologies/containers/exams/containers-certification-and-interview.md` (corrected Mock Exam domain breakdown question tallies: D1: 17, D2: 15, D3: 10, D4: 7, D5: 8, D6: 8 = 65 total, and removed duplicate Q58 from D2)
- [x] P3 #1 fixed in `technologies/containers/modules/06-oci-runtime-spec-and-runtimes.md` (renumbered second `## 11.` heading to `## 12. Proof Map and Verification`)
- [x] P3 #2 fixed in `technologies/containers/modules/01-*.md` through `06-*.md` (standardized `## Then vs. Now:` to `## Then vs Now:` across all modules)
- [x] P3 #3 fixed in `technologies/containers/CHEATSHEET.md` (pinned Compose v5 images with exact versions and `@sha256:...` digest notation matching `examples/_compose/README.md`)

## Mastery revitalization lane (OpenCode delegated lane) · 2026-12-20

- Completed mastery layers in all 12 modules (36 Study Cases, 36 Expert bullets), added `STUDY-PATH.md`, 17 pseudocode markers linked to `examples/ts/lib/containers-model.ts`, 10 positive + 10 negative TLA-ts specs with faithful mutants, neutralized tier wording and added complete 65-question scoring key. Track gates and scoped root checks passed (60 tests + `test:tla` 0 issues).
- Modeled stateful specs: `02-pid1-signal-reaping`, `03-cgroup-subtree`, `03-memory-cgroup-limit`, `04-overlayfs-whiteout`, `05-oci-referrers`, `06-oci-lifecycle`, `07-distribution-upload`, `08-buildkit-cache`, `09-docker-firewall`, `11-compose-dag`.
- TLA-ts triage: isolation/execution-chain helpers, UID/GID map parsing, cpu.max arithmetic, SHA-256/descriptor constructors, runtime comparisons, network/DNS helpers, API-version validators and planners, Compose deep-merge/profile/interpolation helpers, security/seccomp/Cosign predicates in `containers-model.ts` — tla: not applicable — pure stateless deterministic evaluators/bijections/planning helpers; stateful protocol semantics are modeled in the specs.
- Residual: Module 08 has one intentional non-executable Expert proof (mtime-exclusion cache-key boundary) documented by prose anchor.

## Instagram queue, sources 65 to 115

| Gap                 | Sources  | Resolution                                           |
| :------------------ | :------- | :--------------------------------------------------- |
| G5 full disk triage | 103, 111 | M04 §9.5; test for an unlinked open file; Q-CONT-066 |

# C4 Platform Fan-Out Review — technologies/{kubernetes,terraform,argocd,containers,gitlab-ci}

- Slice: `technologies/kubernetes`, `technologies/terraform`, `technologies/argocd`, `technologies/containers`, `technologies/gitlab-ci`
- Commit: `5d196dd5643b7126b010cb3e983a5b3132383d2a` (`chore(tooling): add mise hk pre-commit and pre-push hooks`), on top of `5d3d6a4` (TypeScript 7.1 / Python 3.15 migration) and `0d7eee3` (cycle-3 fixes and gate hardening) over the cycle-3 base `dbb7613`
- Branch: `track/mastery-revitalization-2026-12`; tree verified clean at review start for the slice (`git status --porcelain` empty, HEAD `5d196dd`)
- Reviewer: independent Ember 1.1 cycle-4 verification reviewer, 2026-12-20
- Contract: root `AGENTS.md` (mastery layers §8, TLA-ts §9, pseudocode, exams, no-leaks, isolation/toolchain pins, TypeScript 7.1.2 target), `.agents/reviews/mastery-fanout-c3-platform.md`

## Verdict

- **Blocker: 0**
- **Major: 0**
- **Minor: 1** (C4-PLAT-01)
- **Total: 1**

Both cycle-3 findings (C3-PLAT-01, C3-PLAT-02) are verified fixed against the raw files at `5d196dd`, the TypeScript 7.1.2 migration is complete and resolved in all five tracks, and the restored TLA harnesses preserve every expected failure code (scoped `tla-check` 31 positive / 32 negative, 0 issues, identical to cycle 3); the slice is ready for the final gate subject to the one new minor, whose seeded-bug headers were left stale by the cycle-3 harness rewrite while the mutants and exit codes remain correct.

## Clean checks (verified, no finding)

- Canonical Study Cases / Expert / Continuity: `mise exec -- node tools/proof-check/check.mjs <5 tracks>` → `58 module(s), 0 issue(s)`.
- Pseudocode structure: `mise exec -- node tools/pseudocode-check/check.mjs <5 tracks>` → `5 track(s), 0 issue(s)`.
- Links, tables, wrap, headings, Mermaid, KaTeX, SVG: `link-check` → `2042 link(s), 0 broken, 0 to pending tracks`; `table-check` → `199 table(s), 0 failing`; `wrap-check` → `0 wrapped line(s) in 0 file(s)`; `heading-check` → `0 duplicate headings across 91 file(s)`; `mermaid-check` → `198 diagram(s), 0 failing`; `katex-check` → `824 math expression(s) across 91 file(s), 0 failing`; `svg-check` → `3 SVG files passed`; all counts identical to cycle 3.
- Questions: `mise exec -- node tools/check-questions.ts` → `Audited 2888 questions across 39 files. Detected 0 schema issues.`
- TLA-ts: `mise exec -- node tools/tla-check/run.mjs <5 tla dirs>` → `31 positive spec(s), 32 negative spec(s), 0 issue(s)`; per-track chained `test:tla` agrees (Kubernetes 7/7, Terraform 7/7, ArgoCD 3/3, Containers 10/10, GitLab-CI 4 positive / 5 negative), so no positive spec lost reachable states, no negative spec changed its expected exit code (12/13/14/11 by suffix), and no skip/narrowing line was reported.
- Tests, typecheck, lint, format per track: Kubernetes 91 pass, Terraform 58 pass, ArgoCD 11 pass, Containers 60 pass, GitLab-CI 62 pass, each chained with `test:tla` at 0 issues; `typecheck`, `lint`, and `fmt:check` clean in all five tracks (fmt file counts 64 / 58 / 42 / 67 / 45).
- Integration through `mise exec -- npm run test:integration`: Terraform 1 pass (live init/validate/test in a temporary workspace), ArgoCD 1 pass (live CLI version probe), GitLab-CI 2 pass (gitlab-ci-local plus cosign/syft inspection through the pinned toolchain), Kubernetes 1 skipped cleanly (no live cluster reachable), Containers 1 skipped cleanly (no Docker or Podman daemon reachable); outcomes identical to cycle 3.
- TypeScript 7.1.2 migration: every track pins exact `"typescript": "7.1.2"` in `package.json` (Kubernetes `:21`, Terraform `:21`, ArgoCD `:22`, Containers `:21`, GitLab-CI `:21`), every `package-lock.json` resolves `node_modules/typescript` to 7.1.2 (scripted lock audit), the four tracks carrying a mise TypeScript entry pin `"npm:typescript" = "7.1.2"` with matching `mise.lock` version/specifier 7.1.2 (Kubernetes `.mise.toml:5`, Terraform `.mise.toml:9`, Containers `.mise.toml:5`, GitLab-CI `.mise.toml:9`), ArgoCD keeps its pre-existing pattern of no mise TypeScript entry (`.mise.toml:1`…`:3` carries only node and argocd, TypeScript pinned in `package.json:22` and its lockfile), every README verified line now claims TypeScript 7.1.2, and the resolved toolchain agrees in all five tracks (`mise exec -- ./node_modules/.bin/tsc --version` → `Version 7.1.2`; `mise exec -- node --version` → `v26.13.0`).
- Tier labels and leaks: no `Beginner`, `Medior`, `Senior`, or `Junior` and no `/Users/` path in tracked slice files (`git grep` over the five tracks, empty result).

## Cycle-3 disposition (verified at `5d196dd`)

- C3-PLAT-01 (minor, false helper parentheticals) — FIXED: `technologies/kubernetes/modules/06-scheduling-and-topology.md:404` now reads "exports `runSchedulingFramework`, which this pseudocode mirrors" with no `filterNodes` parenthetical, and `technologies/kubernetes/modules/10-cluster-lifecycle-and-kubeadm.md:460` now reads "exports `evaluateClusterUpgradeSafety`, which this pseudocode mirrors" with no `validateVersionSkew` parenthetical (both confirmed by direct read and by the `dbb7613..HEAD` diff); a grep over `technologies/kubernetes/modules/` finds no remaining `filterNodes` or `validateVersionSkew` claim, while the accurate module-04 claim at `technologies/kubernetes/modules/04-pods-and-workloads.md:379` ("built on `calculateRolloutBounds`") correctly remains and `calculateRolloutBounds` is still called at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:843`.
- C3-PLAT-02 (minor, GitLab-CI global-install skip messages) — FIXED: `technologies/gitlab-ci/examples/ts/integration/01-live-runner.test.ts:37` now instructs "Run `mise install` then `mise exec -- npm run test:integration` inside technologies/gitlab-ci", and the cosign/syft sibling at `:50` carries the same mise instruction; neither message mentions a global npm or Docker install any more, the probe logic is unchanged, and the suite passes live (2 pass) through the pinned toolchain, so the skip text was verified by direct read of the raw file.

---

## C4-PLAT-01 — minor — harness-rewrite TLA mutants keep stale seeded-bug descriptions that no longer match the seeded mechanism

- **Where:** `technologies/gitlab-ci/examples/ts/tla/negative/mutants/variable-precedence-bug.ts:1`…`:3` and `technologies/gitlab-ci/examples/ts/tla/negative/02-variable-precedence-violates-invariant.tla.ts:1`; `technologies/kubernetes/examples/ts/tla/negative/mutants/hpa-min-clamp-bug.ts:2`…`:3` and `technologies/kubernetes/examples/ts/tla/negative/05-hpa-reconcile-violates-invariant.tla.ts:1`; `technologies/argocd/examples/ts/tla/negative/07-appproject-boundary-violates-invariant.tla.ts:1`
- **Evidence:**
  - GitLab-CI: the mutant header and the negative spec both claim "manual variables outrank policy variables", but the rewritten mutant at `variable-precedence-bug.ts:46`…`:47` places the Policy entry first (level 5) ahead of Manual (level 2), and the resolution loop at `:77`…`:85` returns the first match, so policy still wins on source; the invariant is now violated through the level number alone (`precedenceOrder` compares level at `02-variable-precedence-violates-invariant.tla.ts:148`, expected 1 vs mutant 5), not through an outranking. The real implementation keeps policy first at level 1 (`technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts:475`).
  - Kubernetes HPA: the mutant header and the negative spec claim "the minReplicas lower clamp is dropped", but the rewritten mutant body at `hpa-min-clamp-bug.ts:38`…`:39` correctly self-describes an inverted clamp (`Math.min(min, Math.min(max, rawDesired))` vs the real `Math.max(min, …)` at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:945`); the two headers were not updated with the body comment.
  - ArgoCD: the cycle-3 rewrite deleted the second header line, leaving `07-appproject-boundary-violates-invariant.tla.ts:1` as a dangling fragment ending in a comma ("accepts a forbidden repository when its destination matches,") with the "(exit 12)" conclusion removed.
  - All three mutants remain single-hunk seeded bugs and every expected failure code is preserved (scoped and per-track `tla-check` green, see Re-run evidence), so this is a description defect, not a model defect.
- **Mechanism:** a reader trusting the header looks for a precedence inversion or a dropped clamp that is no longer in the code, and attributes the exit-12 failure to the wrong mechanism — the exact misattribution the restored harness check in `tools/tla-check/run.mjs` (`checkNegativeHarness`, mirroring positive actions so "failure is attributed to the mutant") exists to prevent.
- **Contract:** `AGENTS.md` §9 requires each negative spec to import a faithful copy differing from the real code only by the seeded bug, and the spec header is the record of what that bug is; a header describing a previous version of the mutant misdescribes the linked implementation even though the suffix, mutant, and exit code are correct.
- **Fix:** update the three headers to the current mechanisms (GitLab-CI: policy level mislabelled 1 → 5; Kubernetes: inverted `Math.min(min, …)` clamp; ArgoCD: complete the sentence or restore the exit-12 clause); no mutant, invariant, or harness logic changes are needed.

## Re-run evidence (this reviewer, at `5d196dd`)

- `mise exec -- node tools/proof-check/check.mjs technologies/kubernetes technologies/terraform technologies/argocd technologies/containers technologies/gitlab-ci` → `proof-check: 58 module(s), 0 issue(s)`
- `mise exec -- node tools/pseudocode-check/check.mjs <5 tracks>` → `pseudocode-check: 5 track(s), 0 issue(s)`
- `mise exec -- node tools/link-check/check.mjs <5 tracks>` → `link-check: 2042 link(s), 0 broken, 0 to pending tracks`
- `mise exec -- node tools/check-questions.ts` → `Audited 2888 questions across 39 files. Detected 0 schema issues.`
- `mise exec -- node tools/tla-check/run.mjs technologies/kubernetes/examples/ts/tla technologies/terraform/examples/ts/tla technologies/argocd/examples/ts/tla technologies/containers/examples/ts/tla technologies/gitlab-ci/examples/ts/tla` → `tla-check: 31 positive spec(s), 32 negative spec(s), 0 issue(s)`
- Scoped table/wrap/heading/Mermaid/KaTeX/SVG checks: `table-check` 199 tables 0 failing; `wrap-check` 0 wrapped lines; `heading-check` 0 duplicates across 91 files; `mermaid-check` 198 diagrams 0 failing; `katex-check` 824 expressions 0 failing; `svg-check` 3 files passed
- Per-track `mise exec -- npm test` (each chained with `test:tla`): Kubernetes 91 pass + 7/7 TLA, Terraform 58 pass + 7/7 TLA, ArgoCD 11 pass + 3/3 TLA, Containers 60 pass + 10/10 TLA, GitLab-CI 62 pass + 4 positive/5 negative TLA; `typecheck`, `lint`, and `fmt:check` clean in all five tracks
- Per-track `mise exec -- npm run test:integration`: Terraform 1 pass, ArgoCD 1 pass, GitLab-CI 2 pass, Kubernetes 1 skipped (no live cluster), Containers 1 skipped (no daemon reachable)
- Per-track resolved toolchain: `mise exec -- node --version` → `v26.13.0` and `mise exec -- ./node_modules/.bin/tsc --version` → `Version 7.1.2` in all five tracks; scripted `package.json`/`package-lock.json` audit shows exact 7.1.2 pin and 7.1.2 resolution in all five tracks
- Raw-file checks: Kubernetes modules 06 (`:404`) and 10 (`:460`) read directly with no false parentheticals; GitLab-CI integration skip messages read directly at `:37` and `:50` with the mise instruction and no global-install wording; `git grep` over the five tracks shows no tier labels or `/Users/` paths
- Slice diff audit `dbb7613..HEAD` (37 files): only the two C3-PLAT-01 module lines, the two C3-PLAT-02 skip lines, TypeScript 7.1.2 pin/lock/README bumps, the Containers mock-exam question-range line (`exams/containers-certification-and-interview.md:1259`, verified in context), and the TLA harness rewrites (7 Kubernetes negative `Implementation:` header lines, the HPA and variable-precedence mutant single-hunk rewrites, and the ArgoCD header deletion behind C4-PLAT-01)

## Resolution (integrator, 2026-12-21 · cycle 4)

- C4-PLAT-01 FIXED — the GitLab-CI mutant/spec headers now describe the policy precedence level being mislabeled 1 → 5, the Kubernetes HPA mutant/spec headers describe the inverted `Math.min(min, ...)` clamp, and the ArgoCD negative header is a complete sentence naming `appProjectBoundaryHolds` and exit 12.

# C3 Platform Fan-Out Review — technologies/{kubernetes,terraform,argocd,containers,gitlab-ci}

- Slice: `technologies/kubernetes`, `technologies/terraform`, `technologies/argocd`, `technologies/containers`, `technologies/gitlab-ci`
- Commit: `dbb7613ce0e040fcf0b521a528368f6c58ca52e0` (`fix(curriculum): resolve cycle-2 mastery fan-out findings`)
- Branch: `track/mastery-revitalization-2026-12`; tree verified clean at review start (`git status --porcelain` empty, HEAD `dbb7613`)
- Reviewer: independent Ember 1.1 cycle-3 verification reviewer, 2026-12-20
- Contract: root `AGENTS.md` (mastery layers §8, TLA-ts §9, pseudocode, exams, no-leaks, isolation/toolchain pins), `.agents/reviews/mastery-fanout-c2-platform.md`

## Verdict

- **Blocker: 0**
- **Major: 0**
- **Minor: 2** (C3-PLAT-01, C3-PLAT-02)
- **Total: 2**

All eight cycle-2 platform findings (C2-PLAT-01…08) are verified fixed at `dbb7613` (disposition list below), and the scoped gates are green; the slice is ready for the final gate subject to the two new minors, both introduced by the cycle-2 fix commit.

## Clean checks (verified, no finding)

- Canonical Study Cases / Expert / Continuity: `mise exec -- node tools/proof-check/check.mjs <5 tracks>` → `58 module(s), 0 issue(s)`.
- Links, tables, wrap, headings, Mermaid, KaTeX, SVG: `link-check` → `2042 link(s), 0 broken`; `table-check` → `199 table(s), 0 failing`; `wrap-check` → `0 wrapped line(s)`; `heading-check` → `0 duplicate headings across 91 file(s)`; `mermaid-check` → `198 diagram(s), 0 failing`; `katex-check` → `824 math expression(s), 0 failing`; `svg-check` → `3 SVG files passed`.
- Pseudocode structure: `pseudocode-check` → `5 track(s), 0 issue(s)`; scripted re-audit confirms every marker export in the slice exists in its linked lib and is named in at least one test file (58 markers across the five tracks).
- Questions: `mise exec -- node tools/check-questions.ts` → `Audited 2888 questions across 39 files. Detected 0 schema issues.`; scripted recounts confirm sequential IDs and typed mixes for Terraform 65, ArgoCD 125, Containers 65, GitLab-CI 65, Kubernetes 186 plus the 12-question interview bank, and all 49 exact-title test references in the Kubernetes exam file resolve to real test titles.
- TLA-ts: `mise exec -- node tools/tla-check/run.mjs <5 tla dirs>` → `31 positive spec(s), 32 negative spec(s), 0 issue(s)`.
- Tests, typecheck, lint, format per track: Kubernetes 91 pass, Terraform 58 pass, ArgoCD 11 pass, Containers 60 pass, GitLab-CI 62 pass, each chained with `test:tla` at 0 issues; `typecheck`, `lint`, and `fmt:check` clean in all five tracks.
- Integration through `mise exec -- npm run test:integration`: Terraform 1 pass (live init/validate/test in a temporary workspace), ArgoCD 1 pass (live CLI version probe), GitLab-CI 2 pass (gitlab-ci-local plus cosign/syft inspection), Kubernetes 1 skipped cleanly (no live cluster reachable), Containers 1 skipped cleanly (no Docker or Podman daemon reachable).
- Subject CLI versions resolved through each track's pinned toolchain match the pins and README verified lines: `terraform` v1.17.0, `tofu` v1.13.2, `tflint` 0.65.0, `conftest` 0.71.1, `argocd` v3.5.6, `gitlab-ci-local` 4.77.0, `cosign` v3.1.4, `syft` 1.24.0, `trivy` 0.76.1.
- Node resolution per track via `mise exec -- node --version`: all five tracks return `v26.13.0`; scripted lock-vs-pin comparison confirms every `.mise.toml` tool entry matches its `mise.lock` version and specifier in all five tracks (ArgoCD carries no mise TypeScript entry in either file; TypeScript 7.0.2 there is pinned exactly in `technologies/argocd/package.json:22` and its lockfile).
- Tier labels and leaks: no `Beginner`, `Medior`, `Senior`, or `Junior` in slice Markdown (tracked-file scan); no `/Users/` path, operator username, private key, or token in tracked slice files (`git grep` over the five tracks, empty result).

## Cycle-2 disposition (verified at `dbb7613`)

- C2-PLAT-01 (major, Kubernetes pseudocode partial mirrors) — FIXED: `reconcileDeploymentRollingUpdate` at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:821` finds-or-creates the target ReplicaSet, scales up within surge and returns, then scales down oldest-first within availability, mirroring the pseudocode steps at `technologies/kubernetes/modules/04-pods-and-workloads.md:349`…`:372` and asserted by the test at `technologies/kubernetes/examples/ts/04-pods-and-workloads.test.ts:90`; `runSchedulingFramework` at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:1072` runs PreFilter, Filter, PostFilter preemption, weighted PreScore/Score with argmax selection, Reserve with Unreserve on failure, and the Permit/PreBind/Bind/PostBind cycle, asserted by the test at `technologies/kubernetes/examples/ts/06-scheduling-and-topology.test.ts:94`; `evaluateClusterUpgradeSafety` at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:2358` checks minor-skip, etcd quorum during a single-node drain, and the 3-minor worker skew bound in pseudocode order, asserted by the test at `technologies/kubernetes/examples/ts/10-cluster-lifecycle-and-kubeadm.test.ts:75`; markers and runnable-implementation claims now name these exports at `technologies/kubernetes/modules/04-pods-and-workloads.md:328,379`, `technologies/kubernetes/modules/06-scheduling-and-topology.md:326,404`, and `technologies/kubernetes/modules/10-cluster-lifecycle-and-kubeadm.md:422,460` (two parenthetical helper claims in those lines are C3-PLAT-01).
- C2-PLAT-02 (minor, Terraform precondition ordering) — FIXED: `stateNext[address] = attributes` now precedes the precondition loop at `technologies/terraform/examples/ts/lib/terraform-model.ts:1484`…`:1494`, and the new test at `technologies/terraform/examples/ts/08-testing-and-policy-as-code.test.ts:49` asserts a precondition reading the node's own mock-synthesized `staging` tag through `evaluateTestRunBlock`.
- C2-PLAT-03 (minor, Terraform CIDR octet range) — FIXED: `validateCidrBlock` at `technologies/terraform/examples/ts/lib/terraform-model.ts:1581` now parses the four octets and requires each to be at most 255 (`:1585`…`:1591`) in addition to the prefix bound, and the expect-failures test at `technologies/terraform/examples/ts/08-testing-and-policy-as-code.test.ts:38` asserts `999.10.0.0/16` is rejected with a valid prefix length.
- C2-PLAT-04 (minor, Kubernetes TLA triage attribution and count) — FIXED: `.agents/reviews/kubernetes.md:177` now names both files (stateless predicates and the rollout/scheduling/upgrade/restore planners in `kubernetes-model.ts`, plus `evaluateResourceQuota`, `verifyImageSignature`, and `auditRbacEscalate` in `hands-on-models.ts`), and the stale counts at `:175` and `:178` now read 91 tests, matching the suite.
- C2-PLAT-05 (minor, CKA mock task 9 verification) — FIXED: `planEtcdSnapshotRestore` at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:2413` encodes the quiesce-restore-repoint step order, the test at `technologies/kubernetes/examples/ts/10-cluster-lifecycle-and-kubeadm.test.ts:112` asserts the ordered steps, restore arguments, new data directory, and the unsafe current-data-dir rejection, module 10 cites it at `technologies/kubernetes/modules/10-cluster-lifecycle-and-kubeadm.md:391`, and mock task 9 at `technologies/kubernetes/exams/cka-ckad-cks.md:3893` now points at that exact test title.
- C2-PLAT-06 (minor, Node pin/lock/verified-line alignment) — FIXED: all five tracks pin exact `node = "26.13.0"` (`technologies/kubernetes/.mise.toml:4`, `technologies/terraform/.mise.toml:4`, `technologies/argocd/.mise.toml:2`, `technologies/containers/.mise.toml:4`, `technologies/gitlab-ci/.mise.toml:4`), every lock resolves 26.13.0 with the matching specifier, and every README verified line at line 3 claims Node 26.13.0; `mise exec -- node --version` returns `v26.13.0` in all five tracks.
- C2-PLAT-07 (minor, Terraform and GitLab-CI CLI pinning) — FIXED: Terraform pins `terraform` 1.17.0, `opentofu` 1.13.2, `tflint` 0.65.0, and `conftest` 0.71.1 at `technologies/terraform/.mise.toml:5`…`:8` with matching lock entries, and its integration suite passes live through the pinned binaries; GitLab-CI pins gitlab-ci-local 4.77.0, `cosign` 3.1.4, `syft` 1.24.0, and `trivy` 0.76.1 at `technologies/gitlab-ci/.mise.toml:5`…`:8` with matching lock entries, and both integration tests pass through the pinned binaries (the global-install wording in one skip message is C3-PLAT-02).
- C2-PLAT-08 (minor, ArgoCD integration stub) — FIXED: `technologies/argocd/examples/ts/integration/01-live-argocd.test.ts:5` now probes `argocd version --client --short` for real, skips only on probe failure with mise instructions (`:19`…`:25`), asserts the pinned 3.5.6 version output on success (`:27`), and passes live against the pinned CLI; ArgoCD also pins `argocd = "3.5.6"` at `technologies/argocd/.mise.toml:3` with a matching lock entry.

---

## C3-PLAT-01 — minor — two Kubernetes runnable-implementation claims name helpers the new functions never call

- **Where:** `technologies/kubernetes/modules/06-scheduling-and-topology.md:404`; `technologies/kubernetes/modules/10-cluster-lifecycle-and-kubeadm.md:460`
- **Evidence:**
  - Module 06 claims `runSchedulingFramework` works "(using `filterNodes` for the Filter stage)": `filterNodes` is defined at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:980`, but the body of `runSchedulingFramework` starting at `:1072` performs the Filter stage inline through plugin `filter` callbacks and never calls `filterNodes`.
  - Module 10 claims `evaluateClusterUpgradeSafety` works "(using `validateVersionSkew` for pairwise skew checks)": `validateVersionSkew` is defined at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:1603`, but the body starting at `:2358` performs the skew check inline (`targetMinor - worker.kubeletMinor > 3`) and never calls `validateVersionSkew`.
  - Contrast module 04 at `technologies/kubernetes/modules/04-pods-and-workloads.md:379`, whose "(built on `calculateRolloutBounds`)" claim is accurate: `reconcileDeploymentRollingUpdate` does call `calculateRolloutBounds` at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:843`.
- **Mechanism:** a reader (or a future refactor) trusting the parenthetical will look for the named helper inside the exported function, find the Filter and skew logic duplicated inline instead, and may edit the unused helper expecting the framework or upgrade behavior to change.
- **Contract:** `AGENTS.md` Code Example Languages rule 1 requires the marker-linked export to be the full tested implementation of the announced pseudocode, and the module prose asserts what that export does; a false composition claim misdescribes the linked implementation even though the marker target itself is now correct.
- **Fix:** either drop the two parentheticals (the module 04 pattern needs no change), or wire the helpers in (`runSchedulingFramework` delegating its Filter stage to `filterNodes` semantics, `evaluateClusterUpgradeSafety` calling `validateVersionSkew` per worker) and keep the existing tests green.

## C3-PLAT-02 — minor — GitLab-CI integration skip message still instructs a global install after CLI pinning

- **Where:** `technologies/gitlab-ci/examples/ts/integration/01-live-runner.test.ts:33`…`:38` (host-PATH wording also at `:48`…`:51`)
- **Evidence:**
  - `:37` — the skip message reads "Run `npm install -g gitlab-ci-local` or use Docker to enable local pipeline execution", although the track now pins gitlab-ci-local 4.77.0 via mise at `technologies/gitlab-ci/.mise.toml:5` and the probe passes live under `mise exec` (see Clean checks).
  - The cosign/syft sibling at `:48`…`:51` likewise frames availability as the host PATH rather than the track's pinned toolchain.
- **Mechanism:** when the suite runs without the mise toolchain installed, the only remediation the test itself offers is a global npm install, contradicting the pinned-toolchain workflow the same fix commit introduced; the ArgoCD sibling fixed in the same commit gives the correct `mise exec` instruction at `technologies/argocd/examples/ts/integration/01-live-argocd.test.ts:22`…`:24`.
- **Contract:** `AGENTS.md` Isolation rules 3–4 — pin all tooling locally via mise, run every command through the pinned toolchain, and never rely on globally installed tools.
- **Fix:** replace both skip messages with the track-local mise instruction (run `mise install` then `mise exec -- npm run test:integration` inside `technologies/gitlab-ci`), matching the ArgoCD pattern; no probe logic changes are needed.

## Re-run evidence (this reviewer, at `dbb7613`)

- `mise exec -- node tools/proof-check/check.mjs technologies/kubernetes technologies/terraform technologies/argocd technologies/containers technologies/gitlab-ci` → `proof-check: 58 module(s), 0 issue(s)`
- `mise exec -- node tools/pseudocode-check/check.mjs <5 tracks>` → `pseudocode-check: 5 track(s), 0 issue(s)`
- `mise exec -- node tools/link-check/check.mjs <5 tracks>` → `link-check: 2042 link(s), 0 broken, 0 to pending tracks`
- `mise exec -- node tools/check-questions.ts` → `Audited 2888 questions across 39 files. Detected 0 schema issues.`
- `mise exec -- node tools/tla-check/run.mjs technologies/kubernetes/examples/ts/tla technologies/terraform/examples/ts/tla technologies/argocd/examples/ts/tla technologies/containers/examples/ts/tla technologies/gitlab-ci/examples/ts/tla` → `tla-check: 31 positive spec(s), 32 negative spec(s), 0 issue(s)`
- Scoped table/wrap/heading/Mermaid/KaTeX/SVG checks: `table-check` 199 tables 0 failing; `wrap-check` 0 wrapped lines; `heading-check` 0 duplicates; `mermaid-check` 198 diagrams 0 failing; `katex-check` 824 expressions 0 failing; `svg-check` 3 files passed
- Per-track `mise exec -- npm test` (each chained with `test:tla`): Kubernetes 91 pass + 7/7 TLA, Terraform 58 pass + 7/7 TLA, ArgoCD 11 pass + 3/3 TLA, Containers 60 pass + 10/10 TLA, GitLab-CI 62 pass + 4 positive/5 negative TLA; `typecheck`, `lint`, and `fmt:check` clean in all five tracks
- Per-track `mise exec -- npm run test:integration`: Terraform 1 pass, ArgoCD 1 pass, GitLab-CI 2 pass, Kubernetes 1 skipped (no live cluster), Containers 1 skipped (no daemon reachable)
- Per-track `mise exec -- node --version`: `v26.13.0` in all five tracks; scripted `.mise.toml`-vs-`mise.lock` comparison shows no missing, extra, or mismatched entries in any slice track
- Scripted marker audit: every `<!-- algorithm: … -->` export in the slice exists in its linked lib and appears in a test file; scripted exam audit: sequential question IDs in all slice banks and all 49 Kubernetes exact-title references resolve

## Resolution (author fills)

- [ ] C3-PLAT-01 Kubernetes runnable-implementation parenthetical claims (modules 06 and 10)
- [ ] C3-PLAT-02 GitLab-CI integration skip messages vs pinned toolchain

## Resolution (integrator, 2026-12-20 · cycle 3)

- C3-PLAT-01 FIXED — false `filterNodes` and `validateVersionSkew` parentheticals removed from Kubernetes Modules 06 and 10.
- C3-PLAT-02 FIXED — GitLab-CI integration skip messages now instruct `mise install` + `mise exec -- npm run test:integration` instead of global installs.
- Per-track Kubernetes/Terraform/ArgoCD/Containers/GitLab-CI tests, typecheck, lint, fmt and TLA re-run green; duplicate TLA note: TLA harness rewrites preserve expected failure codes.

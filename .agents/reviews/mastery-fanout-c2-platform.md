# C2 Platform Fan-Out Review — technologies/{kubernetes,terraform,argocd,containers,gitlab-ci}

- Slice: `technologies/kubernetes`, `technologies/terraform`, `technologies/argocd`, `technologies/containers`, `technologies/gitlab-ci`
- Commit: `eec404d9869fefb11a2f9b0a1b9f7a028c297b62` (`fix(curriculum): resolve cycle-1 mastery fan-out findings and harden gates`)
- Branch: `track/mastery-revitalization-2026-12`; tree verified clean at review start (`git status --porcelain` empty, HEAD `eec404d`)
- Reviewer: independent Ember 1.1 cycle-2 verification reviewer, 2026-12-20
- Contract: root `AGENTS.md` (mastery layers §8, TLA-ts §9, pseudocode, exams, no-leaks, isolation/toolchain pins), `.agents/reviews/mastery-fanout-c1-platform.md`, `.agents/reviews/mastery-fanout-c1-crosscut.md`

## Verdict

- **Blocker: 0**
- **Major: 1** (C2-PLAT-01)
- **Minor: 7** (C2-PLAT-02…08)
- **Total: 8**

All 30 cycle-1 platform findings except C1-PLAT-30 are verified fixed at `eec404d` (disposition list below), and the scoped gates are green, but the slice is not ready for the final gate until C2-PLAT-01 is resolved; C1-PLAT-30 also remains open in substance as C2-PLAT-04.

## Clean checks (verified, no finding)

- Canonical Study Cases / Expert / Continuity: `mise exec -- node tools/proof-check/check.mjs <5 tracks>` → `58 module(s), 0 issue(s)`; scripted re-audit found no bare test-file references inside Study Cases sections and no non-canonical Expert Proof forms in any slice module.
- Links, tables, wrap, headings, Mermaid, KaTeX, SVG: `link-check` → `2043 link(s), 0 broken`; `table-check` → `0 failing`; `wrap-check` → `0 wrapped line(s)`; `heading-check` → `0 duplicate headings`; `mermaid-check` → `198 diagram(s), 0 failing`; `katex-check` → `0 failing`; `svg-check` → `3 SVG files passed`.
- Pseudocode structure: `pseudocode-check` → `5 track(s), 0 issue(s)` (structural only; semantic partial mirrors are C2-PLAT-01).
- Questions: `mise exec -- node tools/check-questions.ts` → `Audited 2843 questions across 39 files. Detected 0 schema issues.`; scripted recounts confirm ArgoCD 125 sequential (`Q-ARGO-001`…`125`, CGOA 60 + CAPA 60 + 5 hands-on), Terraform 65, Containers 65, GitLab-CI 65, Kubernetes 186 (CKA 61 + CKAD 61 + CKS 64), every Ref line in all five banks carries a specific official-doc URL with zero bare-root Ref URLs, and every `hands-on`-typed item carries a Verification or Task Script Reference into `examples/`.
- TLA-ts: `mise exec -- node tools/tla-check/run.mjs <5 tla dirs>` → `31 positive spec(s), 32 negative spec(s), 0 issue(s)` under the hardened cycle-2 checker (Bounds/Unmodeled headers, `(): boolean` invariants with module anchors, mutant fidelity budgets, recursive classification).
- Tests, typecheck, lint, format per track: Kubernetes 87 pass, Terraform 57 pass, ArgoCD 11 pass, Containers 60 pass, GitLab-CI 62 pass, each chained with `test:tla` at 0 issues; `typecheck`, `lint`, and `fmt:check` clean in all five tracks.
- Tier labels and leaks: no `Beginner|Medior|Senior|Junior` in slice Markdown; no operator username, `/Users/` path, private key, token, or real e-mail in committed slice files (the C1-PLAT-01 `martinsmid` leak is replaced by `devuser` at `technologies/containers/modules/10-docker-vs-podman-buildah-skopeo.md:199,204,207,211,224`).
- Checked and cleared after suspicion: the Gateway route-match sort at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:1291` does include `queryCount` between header count and creation time, matching the pseudocode tuple at `technologies/kubernetes/modules/08-gateway-api-and-ingress-migration.md:479`; remaining section-1 Ref anchors in the Terraform, Containers, and ArgoCD banks point at named substantive foundation sections, so no anchor-specificity finding is raised for them.

## Cycle-1 disposition (verified at `eec404d`)

- C1-PLAT-01 (blocker, containers username leak) — FIXED: all five sites now read `devuser` (see Clean checks).
- C1-PLAT-02…09 (major, Terraform logic in test files) — FIXED: `applyWithSavedPlan` at `technologies/terraform/examples/ts/lib/terraform-model.ts:1686` and `dangerousApplyWithoutPlan` at `:1698`; `dataReadAtPlanTime` at `:1704` and `canUseForEachOnModule` at `:1714`; `evaluateConditionBlock` at `:1722`; `instantiateVpcModule` at `:1743` and `planWithoutMoved` at `:1757`; `evaluateTestRunBlock` at `:1435`, `runMockPlan` at `:1523`, `runValidationWithExpectFailures` at `:1589`; `planFromConfig` at `:1782` and `reconcileDrift` at `:1801`; `SimulatedProviderCrud` at `:1819`; `evaluatePreventDestroy` at `:1884`, `computeBlastRadius` at `:1869`, and `readStateWithTerraformBinary` at `technologies/terraform/examples/ts/lib/terraform-crypto.ts:65`; the formerly literal blast-radius test now computes shares over segmented partitions in `technologies/terraform/examples/ts/12-production-architecture-and-opentofu.test.ts:7`; no implementation helpers remain defined inside the Terraform test files.
- C1-PLAT-10 (containers vacuous OCI test) — FIXED: `validateOciBundleConfig` at `technologies/containers/examples/ts/lib/containers-model.ts:757` validates root path, args, cwd, and namespace uniqueness, and the test at `technologies/containers/examples/ts/06-oci-runtime-spec-and-runtimes.test.ts:11` asserts both the valid bundle and three negative errors through it.
- C1-PLAT-11 (GitLab trunk fixture test) — FIXED: `validateTrunkBranchLifecycle` at `technologies/gitlab-ci/examples/ts/lib/gitlab-ci-model.ts:180`; the test asserts acceptance plus over-limit and unmerged rejections, and the Proof Map text at `technologies/gitlab-ci/modules/01-cicd-fundamentals-and-dora.md:548` now describes the model function instead of admitting a fixture-only check.
- C1-PLAT-12 (Kubernetes PLEG pseudocode) — FIXED: marker and claim now link `evaluatePlegRelist` at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:599` plus `dispatchPodSyncEvents` at `:643`; the new test at `technologies/kubernetes/examples/ts/03-node-internals.test.ts:109` asserts Started/Died delta emission, the 180000 ms threshold, and deduplicated queue fan-in, and the Expert proof was upgraded from `non-executable` to that exact title.
- C1-PLAT-13 (Kubernetes Gateway pseudocode) — FIXED: `evaluateGatewayRouteMatch` at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:1233` collects hostname/path/header/query candidates and sorts by the full precedence tuple including `queryCount` at `:1291`; the new deterministic precedence test and Expert proof are at `technologies/kubernetes/modules/08-gateway-api-and-ingress-migration.md:649`.
- C1-PLAT-14 (Kubernetes CEL pseudocode) — FIXED: `evaluateAdmissionPolicy` at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:1874` and `evaluateCelExpression` at `:1834` implement match-constraints, context construction, ordered validation, and first-denial short-circuit; the new test at `technologies/kubernetes/examples/ts/11-security-hardening-and-cks.test.ts:113` asserts port and capability CEL denials, admissions, and short-circuit index `0`.
- C1-PLAT-15 (Terraform `EVALUATE_TEST_RUN_BLOCK`) — FIXED as a marker/claim defect: marker at `technologies/terraform/modules/08-testing-and-policy-as-code.md:153` now links `evaluateTestRunBlock`, whose dependency-ordered override/mock/RPC resolution and assertion collection are implemented at `technologies/terraform/examples/ts/lib/terraform-model.ts:1435`; a latent precondition-ordering defect inside that implementation is C2-PLAT-02.
- C1-PLAT-16 and C1-XCUT-15 (ArgoCD bank size and mocks) — FIXED: 125 sequential questions with CGOA domain counts 18/12/12/10/8 and CAPA counts 22/20/11/7; Mock Exam 1 at `technologies/argocd/exams/cgoa-and-capa.md:2529` and Mock Exam 2 at `:2665` each declare 60 questions, 90 minutes, 75% passing (45/60), a domain blueprint matching `technologies/argocd/exams/README.md:9`, and a 60-row scoring key (`:2598` and `:2734`).
- C1-PLAT-17 (ArgoCD stale test filename and TypeScript-as-manifest step) — FIXED: all references use `04-sync-waves-hooks-and-health.test.ts`; no `kubectl apply` of a `.ts` file remains; hands-on tasks at `technologies/argocd/exams/cgoa-and-capa.md:985` give hermetic `node --import tsx --test` verification steps instead.
- C1-PLAT-18 (ArgoCD count tables) — FIXED: the per-domain breakdown at `technologies/argocd/exams/cgoa-and-capa.md:2514` matches header recounts with `ceil(75%)` thresholds and lists the 5 hands-on tasks; `technologies/argocd/exams/README.md:9` Target Questions now equal bank counts per domain.
- C1-PLAT-19 (ArgoCD section-1 anchors and bare-root URLs) — FIXED: 125 Ref lines use 52 distinct module anchors and zero bare-root URLs (specific pages such as `…/user-guide/sync-waves/` and `…/operator-manual/rbac/`).
- C1-PLAT-20 (bare-root Ref URLs in Kubernetes/Containers/GitLab-CI) — FIXED: zero bare-root Ref URLs in all five banks; examples at `technologies/kubernetes/exams/cka-ckad-cks.md:3112` (`https://trivy.dev/latest/docs/scanner/vulnerability/`), `:3292` (`https://ebpf.io/what-is-ebpf/`), and the Podman/Compose/SLSA/CycloneDX/DORA page URLs in the Containers and GitLab-CI banks.
- C1-PLAT-21…24 (ArgoCD Expert proof scope) — FIXED: missing-ref assertion added in `technologies/argocd/examples/ts/03-applications-and-manifest-sources.test.ts:12`; combined replica+image drift assertion added in `technologies/argocd/examples/ts/05-drift-reconciliation-and-app-of-apps.test.ts:17`; promote-at-100 assertion added in `technologies/argocd/examples/ts/09-progressive-delivery-argo-rollouts.test.ts:14`; the shard-count bullet at `technologies/argocd/modules/10-operating-argocd-at-scale.md:142` is now honestly `non-executable` with a section anchor.
- C1-PLAT-25…27 (GitLab-CI Expert scope and Proof format) — FIXED: pending-at-creation and fleet-saturation bullets are now `non-executable` with the hermetic tests retained only as modelling context, and all slice Expert proofs use the canonical backticked `› `"<exact title>"` form (scripted audit clean).
- C1-PLAT-28 (Containers STUDY-PATH checkpoint command) — FIXED: the replacement command at `technologies/containers/STUDY-PATH.md:32` was executed verbatim via mise and passes 8 filtered tests.
- C1-PLAT-29 (ArgoCD hands-on answer overclaims) — FIXED: answers at `technologies/argocd/exams/cgoa-and-capa.md:997,1015,1033,1051,1069` claim only the hermetic sorter, matrix, predicate, and step assertions and explicitly disclaim live cluster sync, tokens/HTTP 403, Application creation, and controller traffic reversion.
- C1-PLAT-30 (Kubernetes TLA triage file attribution) — NOT FIXED: carried forward as C2-PLAT-04.
- C1-XCUT-14 (Containers hands-on retyping) — FIXED: `Q-CONT-005, 021, 030, 048, 054, 056, 061` are now typed `scenario` in both stems and scoring-key rows; the Containers bank contains zero `hands-on`-typed items and `check-questions` passes.
- C1-XCUT-06 (question-gate enforcement) — FIXED for this slice: exact sequential numbering, resolvable Ref anchors, allowlisted specific doc hosts, mock declaration validation, and per-domain/per-certification minimums now run in `tools/check-questions.ts` and pass repo-wide.

---

## C2-PLAT-01 — major — three Kubernetes pseudocode markers link full algorithms to sub-step helpers only

- **Where:** `technologies/kubernetes/modules/04-pods-and-workloads.md:328,379`; `technologies/kubernetes/modules/06-scheduling-and-topology.md:326,404`; `technologies/kubernetes/modules/10-cluster-lifecycle-and-kubeadm.md:420,458`
- **Evidence:**
  - Module 04 marker at `:328` announces `RECONCILE_DEPLOYMENT_ROLLING_UPDATE`; the pseudocode at `:338` finds-or-creates the target ReplicaSet and scales up (`:350`…`:354`) and scales down oldest-first (`:357`…`:372`); the claim at `:379` says `calculateRolloutBounds`, "which this pseudocode mirrors"; the linked export at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:758` computes only surge/unavailable counts and `maxAllowedPods`/`minAvailablePods` (`:768`…`:781`) — no ReplicaSet creation, scale-up, or scale-down step exists in the lib (no other scale function is exported).
  - Module 06 marker at `:326` announces `SCHEDULING_FRAMEWORK_RUN`; the pseudocode runs PreFilter (`:337`), Filter (`:341`), PostFilter preemption (`:354`…`:363`), PreScore/Score with weighted argmax (`:365`…`:378`), Reserve (`:380`…`:381`), and the async Permit/PreBind/Bind/Unreserve cycle (`:383`…`:397`); the claim at `:404` says `filterNodes` "mirrors" it; the linked export at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:873` implements only the Filter predicate checks (CPU, memory, nodeSelector, taints/tolerations, `:884`…`:923`) and returns at `:927` — no scoring, selection, reserve, binding, or preemption code exists in the lib.
  - Module 10 marker at `:420` announces `EVALUATE_CLUSTER_UPGRADE_SAFETY`; the pseudocode checks minor-version skipping against a target version (`:430`…`:433`), etcd quorum tolerance during a single-node drain (`:435`…`:443`), and worker skew against the target (`:445`…`:449`); the claim at `:458` says `validateVersionSkew` "mirrors" it; the linked export at `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:1345` takes only an apiserver version and one component version and checks pairwise lag (`:1357`…`:1401`) — it has no target-version parameter, no minor-skip check, and no quorum arithmetic.
- **Contract:** `AGENTS.md` Code Example Languages rule 1 requires each announced algorithm to pair its pseudocode with "a full, tested TypeScript implementation" linked by the `<!-- algorithm: … lib=… -->` marker; each module additionally asserts in prose that the named export is what "this pseudocode mirrors", which is false for the steps above.
- **Fix:** For each site, either implement the missing pure steps in `kubernetes-model.ts` (rollout scale-up/down decisions over ReplicaSet counts; score/select/reserve phases over the feasible set; target-minor-skip plus quorum checks) with tests naming the pseudocode steps, or retitle the marker/pseudocode and the "Runnable implementation" claim to the sub-step actually exported (rollout bounds, Filter phase, pairwise version skew) and present the remaining loop phases as unlinked prose, following the pattern used for the fixed C1-PLAT-12…14 sites.

## C2-PLAT-02 — minor — Terraform `evaluateTestRunBlock` evaluates preconditions before the current node's attributes are stored

- **Where:** `technologies/terraform/examples/ts/lib/terraform-model.ts:1470,1484,1494`; pseudocode at `technologies/terraform/modules/08-testing-and-policy-as-code.md:161`…`:165`
- **Evidence:**
  - `:1472` merges config, override/mock/RPC values into the local `attributes`; `:1484`…`:1491` then evaluates each precondition function against `stateNext`; `:1494` assigns `stateNext[address] = attributes` only after the precondition loop.
  - The pseudocode merges attributes first (lines 5–7) and then evaluates `evaluateConditions(N.preconditions, N.attributes)` (line 8), i.e. a node's own precondition sees its merged attributes.
  - No test exercises a precondition through `evaluateTestRunBlock`: the only in-lib caller, `runMockPlan` at `technologies/terraform/examples/ts/lib/terraform-model.ts:1523`, builds a node with no `preconditions`, and no test file references the function's precondition path.
- **Contract:** `AGENTS.md` Code Example Languages rule 1 — the linked implementation must be the full tested implementation of the announced pseudocode; here the precondition step diverges from the pseudocode ordering and is untested, so a function-form precondition reading `stateNext[address]` observes stale or absent attributes instead of the merged node attributes.
- **Fix:** Assign `stateNext[address] = attributes` before evaluating preconditions (or pass the merged `attributes` to precondition functions as the pseudocode specifies), and add a test whose node precondition asserts on the node's own merged/mock-synthesized attribute.

## C2-PLAT-03 — minor — Terraform CIDR validator accepts octets above 255

- **Where:** `technologies/terraform/examples/ts/lib/terraform-model.ts:1581` (regex at `:1582`), exercised via `runValidationWithExpectFailures` at `:1589`
- **Evidence:**
  - `:1582` — `const isValidCidr = /^([0-9]{1,3}\.){3}[0-9]{1,3}\/([0-9]|[1-2][0-9]|3[0-2])$/.test(cidr);` bounds only the prefix length (≤32); each octet is `[0-9]{1,3}` with no ≤255 check.
  - Executed against the committed regex: `999.1.1.1/16` → `true`, `256.0.0.0/8` → `true`, while the test fixtures at `technologies/terraform/examples/ts/08-testing-and-policy-as-code.test.ts:26` use `999.999.999.999/99`, which is rejected only because `/99` fails the prefix alternative — the octet defect is invisible to the suite.
- **Contract:** `AGENTS.md` Topic Depth rule 3 — executable proofs must prove the concept; a CIDR validation helper published in `examples/ts/lib/` as the implementation behind the `expect_failures` positive/negative tests must reject non-IPv4 addresses, not merely over-long prefixes.
- **Fix:** Parse the four octets numerically and require each to be ≤255 (keeping the existing prefix check), and extend the expect-failures test cases at `technologies/terraform/examples/ts/08-testing-and-policy-as-code.test.ts:23` with an octet-overflow case such as `999.10.0.0/16` expecting failure.

## C2-PLAT-04 — minor — Kubernetes TLA triage still attributes hands-on-models predicates to `kubernetes-model.ts` (C1-PLAT-30 carryover)

- **Where:** `.agents/reviews/kubernetes.md:177,178`
- **Evidence:**
  - `:177` — "remaining pure helpers … in `kubernetes-model.ts` (`applyClientSide`, admission pipeline, pagination, QoS, eviction/termination/rollout/drain estimators, DNS expansion, NetworkPolicy/RBAC/PSS/quota/scheduling/storage/image/audit predicates)".
  - The quota, image, and audit predicates named there live in `technologies/kubernetes/examples/ts/lib/hands-on-models.ts`: `evaluateResourceQuota` at `:99`, `verifyImageSignature` at `:194`, `auditRbacEscalate` at `:290`; no TLA spec imports that file, and the triage line never names it (the file is mentioned only at `.agents/reviews/kubernetes.md:121` in an earlier section).
  - `:178` still states "84 tests remain green" although the same lane paragraph at `:175` now records 87 tests.
- **Contract:** `AGENTS.md` §9 triage honesty — unmodelled implementations must be triaged by name/file with a reason; a reader hunting the quota/RBAC/image/audit predicates in the named file will not find them.
- **Fix:** Amend `:177` to name both files explicitly (stateless predicates in `kubernetes-model.ts` and the quota/image/audit/RBAC-escalate predicates in `hands-on-models.ts`) and update the stale test count at `:178` to 87.

## C2-PLAT-05 — minor — Kubernetes CKA mock task 9 verification is a prose walkthrough, not a runnable test

- **Where:** `technologies/kubernetes/exams/cka-ckad-cks.md:3893`; intro claim at `:3875`
- **Evidence:**
  - `:3875` — "Every task lists a runnable verification in `examples/ts/`"; `:3893` task 9 (etcd snapshot restore and static-pod repoint) instead lists `Lab walkthrough: modules/10-cluster-lifecycle-and-kubeadm.md › §6.2`.
  - Module 10 §6.2 at `technologies/kubernetes/modules/10-cluster-lifecycle-and-kubeadm.md:342` is a Mermaid sequence plus prose commands; the nearest test, `etcd snapshot backup verification detects corrupt or empty backups` at `technologies/kubernetes/examples/ts/10-cluster-lifecycle-and-kubeadm.test.ts:50`, verifies backup corruption detection, not the restore procedure, and the integration suite's only title is `live Kubernetes cluster reachability and toolchain inspection` at `technologies/kubernetes/examples/ts/integration/01-live-cluster.test.ts:89`.
- **Contract:** `AGENTS.md` Certification rule 4 — "Every hands-on task has a runnable verification script or test in `examples/`"; a module walkthrough link is neither, and contradicts the mock section's own `:3875` claim for this one task.
- **Fix:** Add an integration-runnable restore verification (skipping cleanly without a kind/k3d cluster, per the section's stated pattern) or a hermetic model test for the restore data-dir/manifest sequence with an exact title, and point task 9's Verification cell at `‹file› › "<exact title>"`; alternatively narrow the `:3875` claim and mark task 9 explicitly as walkthrough-verified.

## C2-PLAT-06 — minor — Node pin, `mise.lock`, and README verified line disagree across the slice

- **Where:** `technologies/argocd/.mise.toml:2` vs `technologies/argocd/mise.lock:6`; `technologies/kubernetes/README.md:3`, `technologies/terraform/README.md:3`, `technologies/containers/README.md:3`, `technologies/gitlab-ci/README.md:3` vs their `mise.lock` node entries
- **Evidence:**
  - ArgoCD pins `node = "26.13.0"` at `technologies/argocd/.mise.toml:2` but its committed lock resolves `version = "26.12.1"` at `technologies/argocd/mise.lock:6` (with matching v26.12.1 download URLs at `:12,16`).
  - The other four tracks pin the loose specifier `node = "26"` and their locks resolve 26.12.1 (`technologies/kubernetes/mise.lock:144`, `technologies/terraform/mise.lock:6`, `technologies/containers/mise.lock:6`, `technologies/gitlab-ci/mise.lock:6`); `mise exec -- node --version` in each returns `v26.12.1`, while every track README's verified line claims `Node 26.13.0` (ArgoCD at `technologies/argocd/README.md:3`).
- **Contract:** `AGENTS.md` Topic Module Standard (README carries a `Verified against <tool versions>` line) and Version Currency rule 1 (verify each version at the time of writing), plus Isolation rule 3 (commit `mise.lock` as the pinned resolution); a fresh `mise install` from the committed lock does not reproduce the Node version the README claims was verified, and ArgoCD's lock contradicts its own pin.
- **Fix:** Regenerate all five `mise.lock` files from the committed pins (`mise lock` / `mise install` per track), align the Node pins (exact `26.13.0` as in ArgoCD, or the loose specifier with a refreshed lock), and correct the verified lines to the Node versions the locks actually resolve, then re-run one track suite per pin form as evidence.

## C2-PLAT-07 — minor — Terraform and GitLab-CI subject CLIs are unpinned while their integration suites probe the host PATH

- **Where:** `technologies/terraform/.mise.toml:3`…`:5` and `technologies/terraform/examples/ts/integration/01-live-cli.test.ts:9`; `technologies/gitlab-ci/.mise.toml:3`…`:5` and `technologies/gitlab-ci/examples/ts/integration/01-live-runner.test.ts:1,34,45`
- **Evidence:**
  - Terraform pins only `node` and `typescript` (`technologies/terraform/.mise.toml:4`…`:5`) although its README verified line at `technologies/terraform/README.md:3` names Terraform 1.16.7/1.17.0, OpenTofu 1.13.2, tflint 0.65.0, and Conftest 0.71.1; `mise exec -- terraform version` in the track fails with "couldn't exec process: No such file or directory", and the integration test at `:11,18` probes bare `terraform`/`tofu` on the host PATH, skipping when absent (verified: `test:integration` reports 1 skipped here).
  - GitLab-CI likewise pins only Node/TypeScript (`technologies/gitlab-ci/.mise.toml:4`…`:5`) although its integration suite probes host `gitlab-ci-local`, `cosign`, and `syft` at `technologies/gitlab-ci/examples/ts/integration/01-live-runner.test.ts:34,45,46`, all named in its verified line.
  - Contrast within the slice: Kubernetes pins its subject CLIs (`kubectl`, `kind`, `kubeconform`, `helm`, `kustomize`, Chainsaw, Kyverno, KWOK) at `technologies/kubernetes/.mise.toml:4`…`:14`, and its integration suite's `kubectl`/`kind`/`kubeconform` probes at `technologies/kubernetes/examples/ts/integration/01-live-cluster.test.ts:26,52,65` therefore resolve through mise.
- **Contract:** `AGENTS.md` Isolation rules 3–4 — resolve and pin all project tooling locally via a project-level mise configuration expressly covering CLIs such as `terraform` and `opentofu`, commit `mise.lock`, run every command through the pinned toolchain, and never rely on globally installed tools.
- **Fix:** Pin `terraform`, `opentofu` (and tflint/conftest if the track invokes them) in `technologies/terraform/.mise.toml` and `gitlab-ci-local`, `cosign`, and `syft` in `technologies/gitlab-ci/.mise.toml`, regenerate both locks, and keep the existing clean-skip behaviour only for genuinely external services (clusters/runners), not for the subject CLI binaries themselves.

## C2-PLAT-08 — minor — ArgoCD integration test is an unconditional always-skip stub

- **Where:** `technologies/argocd/examples/ts/integration/01-live-argocd.test.ts:1`…`:9`
- **Evidence:**
  - `:4` — `const isAvailable = false; // Hermetic environment without live cluster`; `:6`…`:8` unconditionally calls `test.skip(...)` and returns; the file contains no CLI probe, cluster check, import of any lib function, or assertion.
  - Consequently `test:integration` for ArgoCD (`technologies/argocd/package.json`, `node --import tsx --test 'examples/ts/integration/*.test.ts'`) can never exercise a live `argocd` CLI or cluster even on a machine where both are available, unlike the probing integration suites in the other four platform tracks.
- **Contract:** `AGENTS.md` Topic Depth rule 3 — tests needing external services belong in `test:integration` and "must skip cleanly … when the service is unavailable", which presupposes a real probe that runs when the service is available; a hard-coded `false` makes the suite vacuous in all environments.
- **Fix:** Replace the stub with a real availability probe (for example `argocd version --client` plus a reachability check, following the Kubernetes integration pattern at `technologies/kubernetes/examples/ts/integration/01-live-cluster.test.ts:26`…`:65`), skipping only on probe failure and asserting version output when the CLI is present.

## Re-run evidence (this reviewer, at `eec404d`)

- `mise exec -- node tools/proof-check/check.mjs technologies/kubernetes technologies/terraform technologies/argocd technologies/containers technologies/gitlab-ci` → `proof-check: 58 module(s), 0 issue(s)`
- `mise exec -- node tools/pseudocode-check/check.mjs <5 tracks>` → `pseudocode-check: 5 track(s), 0 issue(s)`
- `mise exec -- node tools/link-check/check.mjs <5 tracks>` → `link-check: 2043 link(s), 0 broken, 0 to pending tracks`
- `mise exec -- node tools/check-questions.ts` → `Audited 2843 questions across 39 files. Detected 0 schema issues.`
- `mise exec -- node tools/tla-check/run.mjs technologies/kubernetes/examples/ts/tla technologies/terraform/examples/ts/tla technologies/argocd/examples/ts/tla technologies/containers/examples/ts/tla technologies/gitlab-ci/examples/ts/tla` → `tla-check: 31 positive spec(s), 32 negative spec(s), 0 issue(s)`
- Per-track `mise exec -- npm test` (each chained with `test:tla`): Kubernetes 87 pass + 7/7 TLA, Terraform 57 pass + 7/7 TLA, ArgoCD 11 pass + 3/3 TLA, Containers 60 pass + 10/10 TLA, GitLab-CI 62 pass + 4 positive/5 negative TLA; `typecheck`, `lint`, `fmt:check` clean in all five tracks
- Table/wrap/heading/Mermaid/KaTeX/SVG scoped checks: all `0 issues` (counts in Clean checks)
- Containers STUDY-PATH checkpoint command executed verbatim: 8 filtered tests pass
- Terraform `test:integration` executed: 1 test skipped cleanly ("Neither terraform nor tofu CLI is installed on this host"), evidencing C2-PLAT-07
- CIDR regex executed against the committed pattern: `999.1.1.1/16` and `256.0.0.0/8` both match, evidencing C2-PLAT-03
- Node resolution per track via `mise exec -- node --version`: ArgoCD `v26.13.0`, the other four tracks `v26.12.1`, evidencing C2-PLAT-06

## Resolution (author fills)

- [x] C2-PLAT-01 Kubernetes pseudocode partial mirrors (modules 04, 06, 10)
- [x] C2-PLAT-02 Terraform `evaluateTestRunBlock` precondition ordering
- [x] C2-PLAT-03 Terraform CIDR octet range validation
- [x] C2-PLAT-04 Kubernetes TLA triage file attribution and stale count
- [x] C2-PLAT-05 Kubernetes CKA mock task 9 runnable verification
- [x] C2-PLAT-06 Node pin/lock/verified-line alignment
- [x] C2-PLAT-07 Terraform and GitLab-CI CLI pinning via mise
- [x] C2-PLAT-08 ArgoCD integration test real probe

## Resolution (integrator, 2026-12-20)

All eight C2-PLAT findings are resolved at `dbb7613` and re-verified by the cycle-3 platform review (see `.agents/reviews/mastery-fanout-c3-platform.md` cycle-2 disposition); C3-PLAT-01/02 were fixed in the cycle-3 commit.

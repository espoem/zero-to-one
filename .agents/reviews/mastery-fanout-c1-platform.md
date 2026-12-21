# C1 Platform Fan-Out Review — technologies/{kubernetes,terraform,argocd,containers,gitlab-ci}

- Slice: `technologies/kubernetes`, `technologies/terraform`, `technologies/argocd`, `technologies/containers`, `technologies/gitlab-ci`
- Commit: `a7b4f94a2d2812a94b417c5703dba71ab51a886c` (`feat(curriculum): revitalize mastery layers across all 33 tracks`)
- Branch: `track/mastery-revitalization-2026-12`
- Reviewer: independent Ember 1.1 read-only fan-out reviewer, 2026-12-20
- Contract: root `AGENTS.md` (mastery layers §8, TLA-ts §9, pseudocode, exams, no-leaks)

## Counts

- **Blocker: 1** (C1-PLAT-01)
- **Major: 14** (C1-PLAT-02…09, 12…17)
- **Minor: 15** (C1-PLAT-10, 11, 18…30)
- **Total: 30**

## Clean checks (verified, no finding)

- Canonical Study Cases / Expert / Continuity: `node tools/proof-check/check.mjs <5 tracks>` → `58 module(s), 0 issue(s)`. Sequential case numbers, 3 lead-ins, 2–4 Expert bullets, bidirectional Previous/Next, STUDY-PATH anchors all pass.
- Links: `link-check` → `1969 link(s), 0 broken`. Tables, headings, Mermaid (198 diagrams), wrap: 0 issues.
- Questions: `bun tools/check-questions.ts` → `Audited 2781 questions … Detected 0 schema issues` (repo-wide). Per-track scoring keys are complete in row count and answer/module agreement (k8s 186+12, terraform 65, argocd 65, containers 65, gitlab-ci 65; gitlab `In Mock` Yes rows = 50 matching its blueprint). Exceptions are findings 16, 18, 20 below.
- Pseudocode structure: `pseudocode-check` → `5 track(s), 0 issue(s)` (structural only; semantic mismatches are findings 12–15).
- TLA-ts: `node tools/tla-check/run.mjs <5 tla dirs>` → `31 positive spec(s), 32 negative spec(s), 0 issue(s)`. Every positive spec carries `// Bounds:`/`// Unmodeled:`, invariant module anchors resolve, specs call the real lib implementation, and negative specs exit with their expected codes. Mutant audit: terraform mutants are whole-file copies differing by the seeded change in the target function; other mutants are faithful extracts of the named implementation differing only by the seeded guard/removal (headers state the bug). No mutant finding.
- Tests: `npm test` per track passes — kubernetes 84, terraform 57, argocd 11, containers 60, gitlab-ci 62 (each chained with `test:tla`, 0 issues).
- Tier labels: no `Beginner|Medior|Senior|Junior` in slice Markdown (grep + proof-check).
- Proof Map titles: every `› "title"` arrow citation in Proof Map / Study / Expert sections resolves to an active leaf test (scripted audit, 0 stale), except the filename defect in finding 17 and the scope defects in findings 21–26.
- STUDY-PATH stop numbers in Continuity sections match numeric module order in all 5 tracks (scripted audit).
- No other leaks: no `/Users/`, private keys, tokens, or real e-mails in committed slice files (placeholders such as `example.com`, `@my-gcp-project` excepted). Sole leak is finding 01.

---

## C1-PLAT-01 — blocker — containers module leaks operator username

- **Where:** `technologies/containers/modules/10-docker-vs-podman-buildah-skopeo.md:199,204,207,211,224`
- **Evidence:**
  - `:199` — ``(e.g., `martinsmid` = UID `1000`)``
  - `:204` — `martinsmid:100000:65536`
  - `:207` — ``This entry grants user `martinsmid` authority over 65,536 subordinate UIDs``
  - `:211` — ``| `UID 0` (`root`) | `UID 1000` (`martinsmid`) |``
  - `:224` — `H_User["UID 1000 (martinsmid)"]`
- **Contract:** AGENTS.md Multi-Agent Workflow rule 6: “Never commit absolute local paths (`/Users/…`, `/home/…`), usernames, e-mail addresses, hostnames, tokens, or real credentials.”
- **Fix:** Replace `martinsmid` with a placeholder username (e.g. `devuser`) on all five lines, including the `/etc/subuid` example at :204 and the Mermaid node at :224.

## C1-PLAT-02 — major — terraform saved-plan logic lives in test file, cited as Expert proof

- **Where:** `technologies/terraform/examples/ts/03-core-workflow-and-cli.test.ts:131,146`; cited at `technologies/terraform/modules/03-core-workflow-and-cli.md:425` and Proof Map `:508`
- **Evidence:**
  - test `:131` — `const applyWithSavedPlan = (currentSerial: number, plan: PlanSnapshot) => {`
  - test `:146` — `const dangerousApplyWithoutPlan = (driftDetected: boolean) => {`
  - module `:425` — ``Observable signal:** `applyWithSavedPlan` throws `saved plan is stale` ``
- **Contract:** AGENTS.md §9 / Code Example Languages: “Implementation, data structures, and protocol logic never live inside `*.test.ts` files”; keep transition functions in `examples/lib/`. The test asserts only its own local helpers (no lib call in that test body).
- **Fix:** Move `PlanSnapshot`, `applyWithSavedPlan`, and `dangerousApplyWithoutPlan` into `examples/ts/lib/terraform-model.ts` (or `terraform-ci.ts`), export them, import in the test, and keep the test title unchanged so module :425/:508 citations stay valid.

## C1-PLAT-03 — major — terraform multiplicity/deferral logic lives in test file, cited as Expert proof

- **Where:** `technologies/terraform/examples/ts/04-providers-resources-and-lifecycle.test.ts:201,217`; cited at `technologies/terraform/modules/04-providers-resources-and-lifecycle.md:428` and Proof Map `:511-512`
- **Evidence:**
  - test `:201` — `const dataReadAtPlanTime = (hasDependsOn: boolean) => {`
  - test `:217` — `const canUseForEachOnModule = (moduleHasProviderConfig: boolean): boolean => {`
  - module `:428` — ``Observable signal:** `canUseForEachOnModule(true)` returns false``
- **Contract:** Same as C1-PLAT-02. `canUseForEachOnModule` exists nowhere in `examples/ts/lib/`; readers cannot find the implementation the Expert bullet names.
- **Fix:** Move both helpers (and the unknown-value deferral decision) into `terraform-model.ts` as exported functions, import them in the test, keep both test titles unchanged.

## C1-PLAT-04 — major — terraform precondition/postcondition logic lives in test file

- **Where:** `technologies/terraform/examples/ts/05-variables-outputs-validation-and-secrets.test.ts:41`; cited at `technologies/terraform/modules/05-variables-outputs-validation-and-secrets.md:457`
- **Evidence:** `:41` — `const runCondition = (` The helper implements precondition/postcondition throw vs. `check` warning semantics locally; the lib contributes only the `ConditionAssertionError` class.
- **Contract:** Same as C1-PLAT-02.
- **Fix:** Implement condition evaluation in `terraform-model.ts` (export e.g. `evaluateConditionBlock`), import it in the test, keep the test title unchanged.

## C1-PLAT-05 — major — terraform module-scope and rename-planning logic lives in test file

- **Where:** `technologies/terraform/examples/ts/07-module-design-and-composition.test.ts:15,60`; cited at `technologies/terraform/modules/07-module-design-and-composition.md:486` and Proof Map `:592`
- **Evidence:**
  - `:15` — `const instantiateVpcModule = (inputs: {`
  - `:60` — `const planWithoutMoved = (state: StateV4, configuredName: string) => {`
  - module `:486` Proof tail claims the test “asserts the rename without `moved` plans destroy plus create” — that half is the local `planWithoutMoved`, not lib code (the `moved` half does call `StateRefactorEngine`).
- **Contract:** Same as C1-PLAT-02.
- **Fix:** Move `ChildModuleScope`/`instantiateVpcModule` and a rename-without-moved planner into `terraform-model.ts`, export them, and rewrite the test to call the lib versions.

## C1-PLAT-06 — major — terraform test-run/expect_failures logic lives in test file, cited as Expert proof

- **Where:** `technologies/terraform/examples/ts/08-testing-and-policy-as-code.test.ts:20,40`; cited at `technologies/terraform/modules/08-testing-and-policy-as-code.md:544` and Proof Map `:643-644`
- **Evidence:**
  - `:20` — `const runMockPlan = (vars: { env: string; type: string }): MockInstance => {`
  - `:40` — `const runValidationWithExpectFailures = (cidr: string, expectFailure: boolean) => {`
- **Contract:** Same as C1-PLAT-02. Both tests assert only their local simulators; neither calls `PolicyEvaluator` or any lib test-run implementation.
- **Fix:** Add mock-plan and expect-failures evaluation to `terraform-model.ts` (the implementation the module's pseudocode marker should link to — see C1-PLAT-15), import in the test, keep titles unchanged.

## C1-PLAT-07 — major — terraform prevent_destroy/drift logic lives in test file, cited as Expert proof

- **Where:** `technologies/terraform/examples/ts/09-import-refactoring-and-drift.test.ts:57,140`; cited at `technologies/terraform/modules/09-import-refactoring-and-drift.md:402` and Proof Map `:506,508`
- **Evidence:**
  - `:57` — `const planFromConfig = (`
  - `:140` — `const reconcileDrift = (desired: StateInstance, live: StateInstance) => {`
- **Contract:** Same as C1-PLAT-02.
- **Fix:** Move both planners into `terraform-model.ts` (e.g. on `StateRefactorEngine` or as exported functions), import in the test, keep titles unchanged.

## C1-PLAT-08 — major — terraform CRUD provider simulator lives in test file, cited as Expert proof

- **Where:** `technologies/terraform/examples/ts/11-provider-internals-and-plugin-framework.test.ts:97,104,109,116`; cited at `technologies/terraform/modules/11-provider-internals-and-plugin-framework.md:415` and Proof Map `:521`
- **Evidence:**
  - `:97` — `const createResource = (name: string, sizeGb: number): SimulatedCloudResource => {`
  - `:104` — `const readResource = (id: string): SimulatedCloudResource | null => {`
  - `:109` — `const updateResource = (id: string, newSize: number): SimulatedCloudResource => {`
  - `:116` — `const deleteResource = (id: string): void => {`
- **Contract:** Same as C1-PLAT-02. The entire simulated cloud API (Map-backed CRUD) is in the test; no lib call occurs in this test body.
- **Fix:** Move the simulator (e.g. `SimulatedProviderCrud` class) into `terraform-model.ts`, export it, and rewrite the test against it.

## C1-PLAT-09 — major — terraform dynamic prevent_destroy / Terraform-read logic lives in test file; blast-radius test asserts literals

- **Where:** `technologies/terraform/examples/ts/12-production-architecture-and-opentofu.test.ts:7,95,132`; cited at `technologies/terraform/modules/12-production-architecture-and-opentofu.md:384-386` and Proof Map `:485,487`
- **Evidence:**
  - `:95` — `const evaluatePreventDestroy = (`
  - `:132` — `const simulateTerraformRead = (rawContent: string) => {`
  - `:7` test asserts hard-coded literals (`failureBlastRadiusPercent: 100` vs `8`, `6`, `30`) with no lib call and no derivation.
  - module `:384` Expert bullet cites the `:95` helper's test as proof of OpenTofu/Terraform parity; `:386` cites `:132`.
- **Contract:** Same as C1-PLAT-02, plus AGENTS.md §Topic Depth rule 3 (executable proofs must prove the concept, not restate fixture literals).
- **Fix:** Move `evaluatePreventDestroy` and the encrypted-envelope reader into `terraform-model.ts`/`terraform-crypto.ts`; replace the blast-radius literal test with a computation over segmented state resources in lib code, or delete that test and its Proof Map row (:485).

## C1-PLAT-10 — minor — containers vacuous literal-object test

- **Where:** `technologies/containers/examples/ts/06-oci-runtime-spec-and-runtimes.test.ts:11` (body `:11-54`)
- **Evidence:** `test('OCI runtime bundle config.json specifies rootfs, process arguments, and namespaces', …)` builds a literal `ociConfig` object in the test and asserts `ociConfig.root.path === 'rootfs'`, `ociConfig.process.args[0] === 'node'`, etc. No lib function is called.
- **Contract:** AGENTS.md §9: implementation/data structures never live in `*.test.ts`; a test must exercise the implementation it cites. This test is also uncited in module 06's Proof Map.
- **Fix:** Delete the test, or add a bundle-config validator to `containers-model.ts` and assert against it.

## C1-PLAT-11 — minor — gitlab-ci trunk-branch test asserts fixture literals only

- **Where:** `technologies/gitlab-ci/examples/ts/01-cicd-fundamentals-and-dora.test.ts:72`; disclosed at `technologies/gitlab-ci/modules/01-cicd-fundamentals-and-dora.md:548`
- **Evidence:**
  - test `:72` — `test('Trunk-based development branch lifecycle invariant: branches merge into trunk within 24 hours', …)` asserts hard-coded `lifespanHours: 6, 2, 14` are `<= 24` against a local `trunkBranchRule` literal; no lib function is called.
  - module `:548` — “A fixture test checks sample branch lifespans against the 24-hour trunk rule; no model function is exercised.”
- **Contract:** AGENTS.md §Topic Depth rule 3 (deterministic tests proving concepts). Disclosure in the Proof Map does not make the test a proof.
- **Fix:** Add a branch-lifespan validator to `gitlab-ci-model.ts` and assert it (keeping the title), or delete the test and remove the fixture claims at module `:5` and `:548`.

## C1-PLAT-12 — major — kubernetes PLEG pseudocode linked to unrelated probe implementation

- **Where:** `technologies/kubernetes/modules/03-node-internals.md:295,298,358`; lib `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:594`
- **Evidence:**
  - `:295` — `<!-- algorithm: PLEG_AND_POD_SYNC_WORKER_LOOP lib=../examples/ts/lib/kubernetes-model.ts#PodProbeStateMachine -->`
  - `:358` — “exports `PodProbeStateMachine`, which this pseudocode mirrors”
  - Pseudocode (:298+) implements the PLEG relist loop (`CRI.ListContainers`, relist timer, `MarkNodeCondition("PLEGUnhealthy", …)`); `PodProbeStateMachine` (lib :594) implements startup/liveness/readiness probe gating. No PLEG logic exists in the linked export.
- **Contract:** AGENTS.md Code Example Languages: pseudocode must be paired with “a full, tested TypeScript implementation … linked from the module”; the module text asserts the pseudocode “mirrors” the export. `pseudocode-check` verifies only that the export exists.
- **Fix:** Either implement the PLEG/pod-worker loop in `kubernetes-model.ts` and link it, or retitle the pseudocode to the probe state machine `PodProbeStateMachine` actually implements and present the PLEG loop as unlinked prose.

## C1-PLAT-13 — major — kubernetes Gateway route-match pseudocode linked to ReferenceGrant-only implementation

- **Where:** `technologies/kubernetes/modules/08-gateway-api-and-ingress-migration.md:450,490`; lib `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:1061`
- **Evidence:**
  - `:450` — `<!-- algorithm: GATEWAY_API_ROUTE_MATCH lib=../examples/ts/lib/kubernetes-model.ts#evaluateCrossNamespaceRouting -->`
  - `:490` — “exports `evaluateCrossNamespaceRouting`, which this pseudocode mirrors”
  - Pseudocode sorts candidates by hostname/path/header precedence tuple and returns 404/dispatch; `evaluateCrossNamespaceRouting` (lib :1061) only checks whether a `ReferenceGrant` permits a cross-namespace backend. It performs no route matching or precedence sorting.
- **Contract:** Same as C1-PLAT-12.
- **Fix:** Implement route matching/precedence in lib and link it, or rename the marker/pseudocode to the ReferenceGrant check the lib actually implements.

## C1-PLAT-14 — major — kubernetes CEL admission pseudocode linked to Pod Security implementation

- **Where:** `technologies/kubernetes/modules/11-security-hardening-and-cks.md:472,508`; lib `technologies/kubernetes/examples/ts/lib/kubernetes-model.ts:1239`
- **Evidence:**
  - `:472` — `<!-- algorithm: EVALUATE_ADMISSION_POLICY lib=../examples/ts/lib/kubernetes-model.ts#evaluatePodSecurity -->`
  - `:508` — “exports `evaluatePodSecurity`, which this pseudocode mirrors”
  - Pseudocode initializes a CEL context and evaluates `policy.spec.validations` expressions with `failurePolicy` halting; `evaluatePodSecurity` (lib :1239) checks Pod Security Standards fields (`runAsNonRoot`, capabilities, seccomp) and evaluates no CEL.
- **Contract:** Same as C1-PLAT-12.
- **Fix:** Link a ValidatingAdmissionPolicy/CEL evaluator if one is implemented, or rewrite the pseudocode/marker to the PSS evaluation `evaluatePodSecurity` performs.

## C1-PLAT-15 — major — terraform test-run pseudocode linked to policy evaluator

- **Where:** `technologies/terraform/modules/08-testing-and-policy-as-code.md:153,156,177`; lib `technologies/terraform/examples/ts/lib/terraform-model.ts:1289`
- **Evidence:**
  - `:153` — `<!-- algorithm: EVALUATE_TEST_RUN_BLOCK lib=../examples/ts/lib/terraform-model.ts#PolicyEvaluator -->`
  - `:156` — `EVALUATE_TEST_RUN_BLOCK(Run, StateCurrent, MockRegistry, OverrideMap)`
  - `:177` — “Implementation: … (`PolicyEvaluator.evaluateRego`, `PolicyEvaluator.evaluateCel`, `PolicyEvaluator.evaluateKyverno`, `PolicyEvaluator.evaluateTerraform117Policies`)”
  - `PolicyEvaluator` (lib :1289) evaluates Rego/CEL/Kyverno/Terraform-1.17 policies; it has no test-run-block, mock-provider, or override-resolution logic. The only test-run implementation in the track is the in-test simulator in finding 06.
- **Contract:** Same as C1-PLAT-12.
- **Fix:** Implement `EVALUATE_TEST_RUN_BLOCK` in lib (with finding 06) and link it, or delete the marker and present the pseudocode as unlinked prose.

## C1-PLAT-16 — major — argocd bank has <60 questions per certification and no mock exam

- **Where:** `technologies/argocd/exams/cgoa-and-capa.md:1` (entire file); format at `technologies/argocd/README.md:47,61`
- **Evidence:**
  - `:1` — `# CGOA and CAPA Certification Preparation Bank & Mock Exam` — the file contains no Mock Exam section, time limit, or blueprint (only occurrence of “Mock” in the file).
  - Header-domain counts in the bank: CGOA 37 (11+9+7+5+5), CAPA 23 (6+7+6+4), Hands-on Task 5 — total 65 for two certifications.
  - `technologies/argocd/README.md:47` — “Format: 60 multiple-choice questions, 90 minutes, 75% passing score” (CGOA; repeated :61 for CAPA), yet the bank provides no 60-question mock for either exam.
- **Contract:** AGENTS.md Certification rule 4: “at least 60 questions per certification overall” and “at least one full mock exam section that matches the real exam's question count, time limit and domain mix, with a scoring key.”
- **Fix:** Expand the bank to ≥60 CGOA and ≥60 CAPA questions (renumber sequentially file-wide in the same change), and add a Mock Exam section per certification matching the README format (60 questions, 90 minutes, 75% pass) with domain blueprint and scoring key.

## C1-PLAT-17 — major — argocd references a non-existent test filename; hands-on step applies a TypeScript file as a manifest

- **Where:** `technologies/argocd/exams/README.md:11`; `technologies/argocd/exams/cgoa-and-capa.md:989,991,993,1007,1011`; `technologies/argocd/modules/04-sync-mechanics-waves-and-hooks.md:207-209`
- **Evidence:**
  - All cited lines reference `04-sync-mechanics-waves-and-hooks.test.ts`; the committed file is `technologies/argocd/examples/ts/04-sync-waves-hooks-and-health.test.ts` (no file with the cited basename exists).
  - `cgoa-and-capa.md:991` — ``1. Apply the Application manifest: `kubectl apply -f examples/ts/lib/argocd-model.ts` `` — applying a TypeScript source file as a Kubernetes manifest cannot work.
- **Contract:** AGENTS.md §Topic Depth rule 6 (links/references must resolve — code-span paths are not checked by `link-check`) and Certification rule 4 (“Every hands-on task has a runnable verification script or test”). Q-ARGO-054/055 verification commands fail as written.
- **Fix:** Replace every `04-sync-mechanics-waves-and-hooks.test.ts` reference with `04-sync-waves-hooks-and-health.test.ts` (7 occurrences listed above), and replace :991 with a real manifest path or remove the `kubectl apply` step.

## C1-PLAT-18 — minor — argocd per-domain breakdown and coverage-matrix counts contradict the bank

- **Where:** `technologies/argocd/exams/cgoa-and-capa.md:1278-1286`; `technologies/argocd/exams/README.md:9-23`
- **Evidence:**
  - Breakdown claims CGOA D1=12, D2=10, D3=10; CAPA D2=9, D3=5, D4=3 with threshold `3` for CAPA D4 (100%). Actual header/scoring-key counts: CGOA 11/9/7/5/5, CAPA 6/7/6/4, plus 5 Hands-on Task questions omitted from the table entirely.
  - `exams/README.md` “Target Questions” claims CAPA-D1=12 (:19) vs. 6 actual, CAPA-D2=11 vs. 7 actual, CGOA-D1=10 vs. 11 actual.
- **Contract:** AGENTS.md Certification rule 2 (coverage matrix must map domains accurately) and rule 4 (mock/scoring sections must match the bank). `check-questions.ts` validates the scoring-key rows but not these two tables.
- **Fix:** Recompute both tables from the question headers (CGOA 11/9/7/5/5; CAPA 6/7/6/4; Hands-on 5 listed separately or assigned to a certification), set thresholds to ceil(75% × count) (11→9, 9→7, 7→6, 5→4, 6→5, 4→3), and correct or remove the “Target Questions” column.

## C1-PLAT-19 — minor — argocd exam Refs are uniformly §1 anchors with bare home/section-root URLs

- **Where:** `technologies/argocd/exams/cgoa-and-capa.md` (all 65 Ref lines; samples `:25,45,63,999`)
- **Evidence:**
  - All 65 anchored module links point at a `#1-…` introduction anchor (11 distinct §1 anchors, one per module), regardless of the question's topic.
  - 48 Ref URLs are bare roots (`https://argo-cd.readthedocs.io/` ×42, `https://opengitops.dev/` ×6) and the remaining 17 are section roots (`https://argoproj.github.io/argo-rollouts/`, `…/workflows/`, `…/events/`); none is a documentation page for the questioned topic. Sample `:25` — `Ref: [modules/01-….md](…#1-introduction-and-formal-foundations), https://opengitops.dev/`
- **Contract:** AGENTS.md Certification rule 4: the answer block must contain “references to the teaching module and the official documentation page” in the format `Ref: [modules/NN-….md](…#anchor), <official doc URL>`. Anchors resolve (`link-check` passes) and `check-questions.ts` requires only an `https://` URL, so this passes the gates while pointing every reader at module introductions and site homepages.
- **Fix:** Point each Ref at the specific module section teaching the answer and the specific official documentation page for that topic (Argo CD / Rollouts / Workflows / Events / OpenGitOps pages, not host roots).

## C1-PLAT-20 — minor — bare-root Ref URLs in kubernetes/containers/gitlab-ci banks

- **Where:** `technologies/kubernetes/exams/cka-ckad-cks.md:3112,3292`; `technologies/containers/exams/containers-certification-and-interview.md:742,761,835,1041,1149`; `technologies/gitlab-ci/exams/gitlab-ci-and-supply-chain.md:45,104,924,943,1066`
- **Evidence:** Root-only URLs such as `https://trivy.dev/`, `https://ebpf.io/`, `https://podman.io/`, `https://docs.podman.io/`, `https://compose-spec.io/`, `https://slsa.dev/`, `https://dora.dev/`, `https://trunkbaseddevelopment.com/`, `https://cyclonedx.org/`.
- **Contract:** Same as C1-PLAT-19.
- **Fix:** Replace each bare root with the specific official documentation page covering the question (install/verification, eBPF, Podman/Compose specs, SLSA/CycloneDX/DORA pages).

## C1-PLAT-21 — minor — argocd Expert proof cites test that does not assert the claimed branch (admitted in tail)

- **Where:** `technologies/argocd/modules/03-applications-and-manifest-sources.md:153`
- **Evidence:** Bullet claims the resolver “emits the literal `missing-ref`” for a missing `ref`; the Proof tail states: “the missing-ref branch is not asserted.” The cited test (`03-applications-and-manifest-sources.test.ts`) asserts only the declared-ref resolution.
- **Contract:** AGENTS.md §8 Expert rule: Proof must be an exact test “and the assertion it proves” — “Never cite a whole test file as proof unless its named test actually exercises the claimed boundary.”
- **Fix:** Extend `resolveMultiSourceValues` test with a missing-ref assertion (lib already returns `missing-ref` at `argocd-model.ts:106-109`), keeping the test title unchanged.

## C1-PLAT-22 — minor — argocd Expert proof omits the second drift clause it claims

- **Where:** `technologies/argocd/modules/05-drift-reconciliation-and-app-of-apps.md:146`
- **Evidence:** Bullet claims ignoring `/spec/replicas` “alone leaves `OutOfSync: true` because the image still differs.” The cited test (`05-drift-reconciliation-and-app-of-apps.test.ts`, 2 assertions) covers replica-only drift with/without the ignore path; no image-diff case is asserted. The Proof tail accurately scopes itself to the replica-only case, leaving the bullet's first clause unproven.
- **Contract:** Same as C1-PLAT-21.
- **Fix:** Add the combined replica+image fixture to the cited test (lib `calculateDrift` already handles it generically), or narrow the bullet's Observable signal to the replica-only case.

## C1-PLAT-23 — minor — argocd Expert proof omits the promote-at-100 clause it claims

- **Where:** `technologies/argocd/modules/09-progressive-delivery-argo-rollouts.md:212`
- **Evidence:** Bullet title/claim includes “a Successful step only promotes at 100.” The cited test asserts `evaluateRolloutStep(10, 20, 'Successful')` → Progressing and a Failed step → Aborted at 0; no step with `stepWeight = 100` is asserted.
- **Contract:** Same as C1-PLAT-21.
- **Fix:** Add a `stepWeight: 100` assertion to `09-progressive-delivery-argo-rollouts.test.ts` (lib `evaluateRolloutStep` already promotes at 100), keeping the title unchanged.

## C1-PLAT-24 — minor — argocd Expert proof admits zero/negative shard case is not asserted

- **Where:** `technologies/argocd/modules/10-operating-argocd-at-scale.md:142`
- **Evidence:** Bullet trigger is `ARGOCD_CONTROLLER_SHARDS` set to zero/negative; Proof tail: “zero or negative shard counts are not asserted.” The cited test asserts only indices in `[0,3)` for a positive count. (Lib `calculateControllerShard` returns `NaN` for 0 rather than failing, so the deployment-validation claim cannot be proven by extending this helper test.)
- **Contract:** Same as C1-PLAT-21.
- **Fix:** Change the Proof to `non-executable — shard-count validation is deployment-chart behaviour outside the pure hash helper; see [§1](#1-controller-sharding-and-load-distribution)`, retaining the in-range assertion only as modelling context.

## C1-PLAT-25 — minor — gitlab-ci Expert proof admits pending-at-creation timing is not asserted (also non-canonical format)

- **Where:** `technologies/gitlab-ci/modules/02-gitlab-ci-execution-model-and-dag.md:565`
- **Evidence:** Bullet claims the job “enters `pending` at pipeline creation”; Proof tail: “executable scope is zero downloaded artifacts and skipped earlier-stage jobs only; pending-at-creation scheduling timing is server-side and not asserted.” Title is also cited as `› "…"` without the canonical backticks.
- **Contract:** AGENTS.md §8 Expert rule (proof must exercise the claimed boundary, in canonical ``› `"<title>"` `` form).
- **Fix:** Change Proof to `non-executable — pending-at-creation scheduling timing is server-side …; see [§1.2](#12-the-asynchronous-directed-acyclic-graph-dag-model)`, retaining the zero-artifact test citation as modelling context, in canonical backtick form.

## C1-PLAT-26 — minor — gitlab-ci Expert proof admits fleet saturation is not asserted (also non-canonical format)

- **Where:** `technologies/gitlab-ci/modules/05-testing-quality-gates-and-merge-trains.md:447`
- **Evidence:** Bullet claims “hundreds of matrix jobs sit `pending`”; Proof tail: “executable scope is Cartesian expansion only ($3 \times 2 = 6$ configurations in the fixture); fleet saturation and pending-queue depth are beyond this test and remain non-executable.”
- **Contract:** Same as C1-PLAT-25.
- **Fix:** Change Proof to `non-executable — fleet saturation/pending-queue depth are runner-fleet behaviour …`, retaining the Cartesian-expansion test citation as modelling context, in canonical backtick form.

## C1-PLAT-27 — minor — gitlab-ci Expert proofs use non-canonical › "title" format

- **Where:** `technologies/gitlab-ci/modules/01-cicd-fundamentals-and-dora.md:483`; `technologies/gitlab-ci/modules/02-gitlab-ci-execution-model-and-dag.md:564` (also :565 and `05-…:447`, covered by findings 25–26)
- **Evidence:** `› "DORA lead time segmentation: pooled median hides a slow human-feature cohort"` and `› "Manual-run variable override diverges from automated run on the same SHA"` — quoted titles without surrounding backticks. Titles exist and resolve (`proof-check` accepts the variant), but the canonical form requires ``› `"<exact test title>"` ``.
- **Contract:** AGENTS.md §8 Expert rule canonical Proof form.
- **Fix:** Wrap both titles in backticks: ``› `"DORA lead time segmentation: …"` `` and ``› `"Manual-run variable override …"` ``.

## C1-PLAT-28 — minor — containers STUDY-PATH checkpoint command fails as written

- **Where:** `technologies/containers/STUDY-PATH.md:32`
- **Evidence:** ``Run `cd technologies/containers && mise exec -- npm test -- --test-name-pattern "isolation|namespace|cgroup|overlayfs"` `` — verified live: `npm test` appends the pattern to the chained `test:tla` script, so all 60 tests run unfiltered and `tla-check` fails with `spec directory does not exist … isolation|namespace|cgroup|overlayfs` (1 issue, non-zero exit).
- **Contract:** AGENTS.md §8 STUDY-PATH accuracy (checkpoint commands must verify the stage they claim).
- **Fix:** Replace with a direct filtered invocation, e.g. from `technologies/containers/`: `mise exec -- node --test --test-name-pattern "isolation|namespace|cgroup|overlayfs" examples/ts/01-what-a-container-is.test.ts examples/ts/02-linux-namespaces.test.ts examples/ts/03-cgroups-v2.test.ts examples/ts/04-filesystems-and-storage.test.ts`.

## C1-PLAT-29 — minor — argocd hands-on answers claim cluster behaviour the cited tests never assert

- **Where:** `technologies/argocd/exams/cgoa-and-capa.md:997,1015,1033,1050,1068` (Q-ARGO-054…058)
- **Evidence:**
  - `:1033` — “The test asserts that discovered directory paths map 1:1 to generated Argo CD Application custom resources.” Cited test asserts only a 2×2 matrix length/first entry.
  - `:1050` — “developer tokens successfully execute `app sync` but receive HTTP 403 Forbidden” — cited test asserts only the pure `validateAppProjectAccess` predicate.
  - `:1068` — “the Rollout controller transitions to `Degraded`/`Aborted` status and reverts traffic” — cited test asserts only `evaluateRolloutStep` weights.
  - `:997,1015` make equivalent live-cluster claims for the wave-sorting helper (in addition to finding 17).
- **Contract:** AGENTS.md Certification rule 4: hands-on tasks need runnable verification in `examples/`; answer blocks must explain the verified behaviour, not controller behaviour no test exercises.
- **Fix:** Rewrite each Answer to claim only what the cited hermetic test asserts (sort order, matrix product, AppProject predicate, step weights), or extend the lib/tests to model the claimed controller behaviour before claiming it.

## C1-PLAT-30 — minor — kubernetes TLA triage misattributes hands-on model functions to kubernetes-model.ts

- **Where:** `.agents/reviews/kubernetes.md:177`
- **Evidence:** “remaining pure helpers … in `kubernetes-model.ts` (`applyClientSide`, admission pipeline, pagination, QoS, eviction/termination/rollout/drain estimators, DNS expansion, NetworkPolicy/RBAC/PSS/quota/scheduling/storage/image/audit predicates)” — the RBAC/quota/image/audit predicates named (e.g. `evaluateResourceQuota` at `hands-on-models.ts:99`, `auditRbacEscalate` at `:290`) live in `examples/ts/lib/hands-on-models.ts`, which the triage line never names; no TLA spec imports that file.
- **Contract:** AGENTS.md §9 triage honesty: unmodelled implementations must be triaged by name/file with reason. The conclusion (pure/stateless) is correct for these functions; the file attribution is wrong.
- **Fix:** Amend the triage line to name `hands-on-models.ts` as the file holding the quota/RBAC/image/audit predicates, or list both files explicitly.

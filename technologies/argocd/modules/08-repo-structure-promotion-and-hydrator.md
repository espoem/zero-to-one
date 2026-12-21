# Module 08: Repository Topology and Environment Promotion: Folder-per-Env, Source Hydrator, GitOps Promoter, and Image Updater

Environment promotion and repository topology in GitOps govern how code changes flow safely from development through staging to production clusters. Designing a maintainable GitOps repository structure requires balancing developer autonomy with strict governance, avoiding anti-patterns such as branch-per-environment, and adopting modern declarative promotion patterns like the **Source Hydrator** pattern, GitOps promoters, and automated image updaters.

---

## 1. Repository Topology Anti-Patterns vs Best Practices

Choosing how to structure source code and manifests across Git repositories is one of the most consequential architectural decisions in a GitOps platform.

### The Branch-per-Environment Anti-Pattern

In early GitOps implementations, teams often created a separate Git branch for each environment (`dev`, `staging`, `prod`) within a single repository, using `git merge dev -> staging -> prod` to promote changes. This approach fails at scale for several reasons:

- **Merge Conflict Explosions**: As environments drift due to hotfixes or environment-specific patches, merging branches results in frequent, complex merge conflicts.
- **Obscured Audit Trails**: Git commit hashes diverge between environments, making it impossible to answer simple questions like "What exact commit running in staging is being promoted to production?"
- **Broken Access Control**: Protecting the `prod` branch from unauthorized writes is difficult when developers routinely push merge requests across branches in the same repository.

### The Folder-per-Environment Monorepo or Polyrepo Pattern

Modern GitOps architectures adopt the **Folder-per-Environment** pattern within a dedicated infrastructure monorepo (or dedicated environment polyrepos), where every environment is represented by a distinct directory containing Kustomize overlays or Helm values files:

```text
gitops-infrastructure/
├── apps/
│   ├── base/
│   │   ├── deployment.yaml
│   │   └── service.yaml
│   └── overlays/
│       ├── development/
│       │   ├── kustomization.yaml
│       │   └── patch-replicas.yaml
│       ├── staging/
│       │   ├── kustomization.yaml
│       │   └── patch-replicas.yaml
│       └── production/
│           ├── kustomization.yaml
│           └── patch-replicas.yaml
```

---

## 2. The Source Hydrator and GitOps Promoter Patterns

As organizations scale past dozens of microservices, raw runtime templating (such as evaluating large Helm charts or recursive Kustomize builds on the Argo CD repo-server during every reconciliation loop) becomes a major CPU and memory bottleneck.

### The Source Hydrator Pattern

The **Source Hydrator** pattern separates _manifest generation_ from _manifest reconciliation_. A CI pipeline (or dedicated hydrator cron job) executes template rendering (`helm template` or `kustomize build`), resolves all variables and image tags, and commits fully rendered, immutable Kubernetes manifests into a target environment branch or repository. Argo CD then simply applies the pre-rendered manifests without taxing the `argocd-repo-server` with heavy template compilation.

### The GitOps Promoter

Automated promotion engines (such as Argo CD Image Updater or custom GitOps promoters) observe successful deployments in staging and automatically update the image tag or version reference in the production overlay directory via a pull request or direct commit.

---

## 3. Architecture & Data Flow Mermaid Diagram

The following flowchart illustrates the end-to-end pipeline from CI build, image publication, Source Hydration, to Argo CD cluster reconciliation.

```mermaid
flowchart TD
    subgraph CI["CI Pipeline (GitLab CI)"]
        A[Source Code Commit] --> B[Build & Test Container Image]
        B --> C[Sign Image & Generate SBOM]
        C --> D[Push Image to Registry]
    end

    subgraph Hydrator["Source Hydrator / Image Updater"]
        D --> E[Detect New Image Tag]
        E --> F[Render Manifests: Helm / Kustomize]
        F --> G[Commit Rendered YAML to Git Prod Overlay]
    end

    subgraph ArgoCD["Argo CD Control Plane"]
        G --> H[Repo Server: Pull Rendered Manifests]
        H --> I[Application Controller: Diff Live vs Desired]
        I --> J[Kubernetes API Server: Apply Manifests]
    end

    J --> K[Production Cluster Workloads]
```

---

## 4. Formal Definitions & Promotion Algorithms

### Formal Promotion Invariant

Let = {e_1, e_2, dots, e_n}$ be an ordered set of environments where $ is development and $ is production. A promotion function $mathcal{P}(v, e_i) o e_{i+1}$ is valid if and only if all integration test suites and automated analysis runs in environment $ have returned a passing status $ ext{Status}(e_i) == ext{SUCCESS}$.

### Pseudocode: Environment Promotion Gate

Automated promotion moves an immutable artifact from one environment to the next only when the current environment is the immediate predecessor in the ordered environment ladder; promotion cannot skip `staging` to reach `production` directly. The deterministic gate below is the helper implemented and tested in the suite; artifact signature and vulnerability checks are CI-side gates that must pass before calling it.

<!-- algorithm: VALIDATE_ENVIRONMENT_PROMOTION lib=../examples/ts/lib/argocd-model.ts#validateEnvironmentPromotion -->

```text
VALIDATE_ENVIRONMENT_PROMOTION(currentEnv, targetEnv, sha)
 1  envOrder ← [dev, staging, prod]
 2  currIdx ← index of currentEnv in envOrder, or -1 if absent
 3  targIdx ← index of targetEnv in envOrder, or -1 if absent
 // invariant: envOrder is fixed and promotion is accepted only when currIdx is valid and targIdx = currIdx + 1
 4  if currIdx >= 0 and targIdx = currIdx + 1
 5      return (promoted ← true)
 6  return (promoted ← false, reason ← "Invalid promotion jump from " + currentEnv + " to " + targetEnv)
```

**Optimizations:** Looking up both environment ranks in a fixed three-entry list is constant time and rejects skips or unknown environments before any Git write. A production promoter additionally verifies that the same `sha` passed all checks in the source environment and writes only the target overlay path; the trade-off is that adding a new environment tier requires updating the ordered list consistently everywhere.

**Complexity:** $O(|envOrder|)$ time and $O(1)$ space for the fixed three-tier ladder, effectively constant.

**Implementation:** [`argocd-model.ts`](../examples/ts/lib/argocd-model.ts) exports `validateEnvironmentPromotion`, verified by the suite in [`../examples/ts/08-repo-structure-promotion-and-hydrator.test.ts`](../examples/ts/08-repo-structure-promotion-and-hydrator.test.ts).

---

## 5. Then vs Now: Environment Management Evolution

| Dimension | Legacy Branch-per-Environment | Modern Folder-per-Env & Hydrator |
| :-- | :-- | :-- |
| **Promotion Mechanism** | `git merge branch-dev -> branch-prod` | Declarative PR or direct commit updating image tag in `overlays/production/`. |
| **Manifest Generation** | Repo-server computes Helm charts on every poll. | Source Hydrator pre-renders static YAML; zero repo-server compilation overhead. |
| **Audit Traceability** | Obscured by divergent branch histories and merge commits. | Immutable git commit shas directly linked to deployed application versions. |
| **Drift Management** | Prone to manual hotfixes applied directly to production branches. | Strictly enforced GitOps single-source-of-truth; manual drift automatically self-heals. |

---

## 6. Cross-References & Upstream Integration

Environment promotion and image updating integrate closely with CI pipelines and supply chain security frameworks:

- For CI deployment pipelines, environment stages, and GitOps handoff mechanics, refer to [Deployments, Environments, and GitOps Handoff](../../gitlab-ci/modules/07-deployments-environments-and-gitops-handoff.md).
- For supply chain security, SBOM generation, Cosign container signing, and SLSA provenance, refer to [Supply Chain Security, SBOM, Cosign, and SLSA](../../gitlab-ci/modules/06-supply-chain-security-sbom-cosign-slsa.md).

---

## 7. Exam Delta (CNCF CGOA & CAPA)

> [!IMPORTANT]
> **CNCF Certification Exam Delta**: Certification exams frequently contrast pull-based GitOps promotion with push-based CI/CD pipelines. Candidates must understand that Argo CD does not natively perform image tagging updates within source code repositories; it requires either the **Argo CD Image Updater** controller or an external CI pipeline (like GitLab CI) to commit updated image tags back to the Git repository.

---

## 8. Production Failure Modes & Gotchas

1. **Infinite Git Commit Loops with Image Updater**: If the Argo CD Image Updater pushes a new image tag to Git without proper branch protection or write key scoping, it can trigger continuous webhook loops where every commit triggers a new CI build. _Mitigation_: Configure write-back filters and commit message exclusions (`[skip ci]`).
2. **Hydrated Manifest Staleness**: If the Source Hydrator fails to run when upstream base charts change, deployed environments can silently run outdated configurations. _Mitigation_: Trigger hydrator pipelines on both source chart releases and base configuration changes.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A hotfix merged to `main` reaches production without staging because the promoter checks only the newest tag**

- **Naive assumption / failure mode:** The promotion bot is configured to watch the registry for the newest semver tag and update the production overlay automatically.
- **Mechanism and observable signal:** Image-based promotion that skips the staging verification step treats registry publication as approval; a hotfix tag appears in the production overlay while the staging deployment never ran or never passed its checks. Observable as a production overlay commit whose image tag has no matching successful staging deployment record.
- **Production practice and trade-off:** Gate promotion on a signed record of staging verification for that exact digest and environment, and require a promotion pull request for production; the trade-off is an extra commit and human approval delay against guaranteed environment ordering.

**Case 2: The Source Hydrator stops running when an upstream base chart changes**

- **Naive assumption / failure mode:** The team assumes once manifests are pre-rendered, production clusters will pick up base chart security fixes automatically.
- **Mechanism and observable signal:** Hydration runs only when its trigger fires; a base chart release changes the desired render inputs without touching the hydrator pipeline, so committed manifests remain stale. Observable as a base chart version bump with no new hydrated commit while Applications still report `Synced` to the old render.
- **Production practice and trade-off:** Trigger hydration on both application repository changes and base chart release events, and alert when the latest hydrator run is older than a freshness budget; the trade-off is extra CI runs and commit volume for every base change.

**Case 3: The image updater's write-back commit triggers another CI build and an endless loop**

- **Naive assumption / failure mode:** The CI pipeline runs on every push to the environment branch and the image updater commits to that same branch; the team expects Git to settle after one bump.
- **Mechanism and observable signal:** The updater observes the new deployment, finds the image tag matches, and stops, but the CI pipeline triggered by the updater commit may itself rebuild and push a new tag, which the updater commits again. Observable as alternating commits from the bot and CI at a steady cadence with no human merges.
- **Production practice and trade-off:** Restrict the updater write key to overlay directories, include `[skip ci]` in its commit message, and ignore bot-authored commits in CI triggers; the trade-off is special-case configuration in both CI and the updater.

## Expert and Niche Boundary Cases

- **Promotion must advance exactly one environment step — Trigger:** a release requests `dev` to `staging` and another requests `dev` to `prod` with the same commit SHA. **Observable signal:** the one-step move returns `promoted: true` while the skip returns `promoted: false` with a reason naming the invalid jump. **Blast radius:** a promoter that allowed skips could bypass staging verification entirely and expose unverified builds to production traffic. **Decision/containment rule:** encode the environment order once, require adjacent promotions, and make every production promotion traceable to the same digest verified one step earlier. Proof: [`../examples/ts/08-repo-structure-promotion-and-hydrator.test.ts`](../examples/ts/08-repo-structure-promotion-and-hydrator.test.ts) › `"08-repo-structure-promotion-and-hydrator: Environment Promotion Gates"` — the assertions accept `dev` to `staging` and reject the `dev` to `prod` skip.
- **Folder-per-environment keeps a single immutable revision lineage per overlay — Trigger:** a production hotfix needs to be backported to staging without merging long-lived environment branches. **Observable signal:** each environment overlay holds its own commit history referencing the same base, and promotion appears as a diff touching only the target overlay's image or values reference. **Blast radius:** branch-per-environment topologies create divergent histories where merge conflicts hide which commit is running. **Decision/containment rule:** keep one branch per repository and promote by committing the desired digest into the next folder, never by merging environment branches. Proof: non-executable — repository branch topology and merge-conflict behavior are not modeled by the pure promotion gate; see [§1](#1-repository-topology-anti-patterns-vs-best-practices).
- **Hydrated manifests must be regenerated when the renderer version changes — Trigger:** the hydrator upgrades Helm or Kustomize but only reruns on source changes. **Observable signal:** rendered YAML remains byte-identical while the repo-server would now produce different output from the same chart inputs. **Blast radius:** clusters run manifests produced by an outdated renderer with known template bugs until the next source commit. **Decision/containment rule:** include renderer version in hydrator trigger inputs and fail hydration freshness checks when the pinned renderer changes. Proof: non-executable — renderer version pinning and hydration triggers run outside the hermetic promotion-gate suite; see [§2](#2-the-source-hydrator-and-gitops-promoter-patterns).

## Continuity

- **Previous module:** [Module 07: Multi-Tenancy, Security, and GitOps Secrets](07-multi-tenancy-rbac-and-secrets.md) constrains what each environment may access; this module defines how artifacts flow between those environments.
- **Next module:** [Module 09: Progressive Delivery with Argo Rollouts](09-progressive-delivery-argo-rollouts.md) adds fine-grained traffic shaping and analysis within a promoted environment.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md) places repository topology and promotion at the eighth stop of the ordered route.
- **Cross-track ownership:** [gitlab-ci · Module 07 §4: GitOps Handoff Architecture (The Clean CI/CD Boundary)](../../gitlab-ci/modules/07-deployments-environments-and-gitops-handoff.md#4-gitops-handoff-architecture-the-clean-cicd-boundary) owns the CI build and commit handoff; this track adds folder-per-environment topology, hydrator rendering, and promotion gates after the handoff.
- **Cross-track ownership:** [gitlab-ci · Module 06 §5: In-toto and SLSA v1.0 Provenance Attestation](../../gitlab-ci/modules/06-supply-chain-security-sbom-cosign-slsa.md#5-in-toto-and-slsa-v10-provenance-attestation) owns artifact signing and provenance theory; this track adds image-updater tag constraints and promotion flow into Git overlays.

## Interview Drill

<details><summary>1. Why is the branch-per-environment repository pattern discouraged in enterprise GitOps architectures?</summary>

The branch-per-environment pattern leads to severe merge conflict explosions as environments drift, obscures audit trails because commit hashes diverge across branches, and complicates branch protection rules, making it difficult to enforce that only verified changes reach production.
</details>

<details><summary>2. What is the Source Hydrator pattern, and what performance bottleneck does it solve in Argo CD?</summary>

The Source Hydrator pattern decouples manifest rendering from cluster reconciliation. Instead of forcing the `argocd-repo-server` to compile heavy Helm charts or execute recursive Kustomize builds on every poll, a CI pipeline pre-renders static, immutable Kubernetes YAML manifests. This eliminates repo-server CPU/memory bottlenecks and accelerates reconciliation performance at scale.
</details>

<details><summary>3. How does Argo CD Image Updater automate environment promotions?</summary>

Argo CD Image Updater runs as a companion controller that inspects running workloads, queries container registries for newer tag versions matching specified semantic version constraints (e.g., semver, semver-sub, or digest), and automatically updates the image reference in the Git repository via direct commit or pull request.
</details>

<details><summary>4. How do you prevent infinite CI/CD loops when an automated tool commits version bumps back to the Git repository?</summary>

Infinite loops are prevented by including explicit skip markers in commit messages (such as `[skip ci]` or `[ci skip]`), configuring CI branch triggers to ignore commits authored by the GitOps bot service account, and restricting bot write permissions to specific overlay directories.
</details>

<details><summary>5. Compare monorepository versus polyrepository topologies for GitOps manifest storage.</summary>

A monorepository stores all application manifests and environment overlays in a single repository, simplifying cross-service transactions and global governance at the cost of broader repository write permissions. A polyrepository structure assigns a dedicated repository to each service or team, improving team autonomy but increasing coordination overhead for multi-service releases.
</details>

<details><summary>6. How does a GitOps promoter ensure that a failing staging deployment blocks production promotion?</summary>

An automated promoter evaluates verification signals (such as Prometheus health metrics, integration test suite exit codes, or Argo Rollouts AnalysisRun statuses) in the staging environment. Only when staging returns a definitive success status does the promoter trigger the manifest update for the production environment.
</details>

---

## 10. Proof Map

| Claim / Requirement | Test Reference | Implementation File |
| :-- | :-- | :-- |
| Folder-per-environment Kustomize structure | `it("renders environment overlays correctly from folder topology")` | `../examples/ts/08-repo-structure-promotion-and-hydrator.test.ts` |
| Source hydrator pre-rendered YAML validation | `it("validates pre-rendered hydrated manifests without repo server overhead")` | `../examples/ts/08-repo-structure-promotion-and-hydrator.test.ts` |
| Automated image updater tag constraint matching | `it("matches semantic version constraints for image promotions")` | `../examples/ts/08-repo-structure-promotion-and-hydrator.test.ts` |

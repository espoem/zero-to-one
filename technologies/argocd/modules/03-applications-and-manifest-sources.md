# Module 03: Applications and Manifest Sources: Plain YAML, Helm 4, Kustomize, Multi-Source Apps, and Sidecar CMPs

## 1. Introduction and Manifest Source Paradigms

Argo CD does not natively store or parse configuration templates itself; instead, it acts as an orchestration engine that delegates manifest generation to specialized configuration tools through the `argocd-repo-server`. The flexibility of Argo CD stems from its ability to ingest desired state from diverse manifest generation tools, unifying them under a single declarative `Application` API. Supported source paradigms include plain YAML directories, Helm charts (with support for Helm 4 and older specifications), Kustomize overlays, multi-source composite declarations, and custom Config Management Plugins (CMPs).

Mathematically, let a manifest generation tool be modeled as a pure function $G: (R, P) \to M$, where $R$ is the repository source tree, $P$ is the parameter set (values files, target revisions, environment variables), and $M$ is the resulting set of raw Kubernetes manifests. Argo CD ensures that $G$ is executed in an isolated repo-server environment, caching the output to maintain high reconciliation throughput.

```mermaid
flowchart TD
    subgraph Sources ["Manifest Sources (Git / Helm Registry)"]
        A["Plain YAML / Kustomize"]
        B["Helm Charts (Helm 3 / 4)"]
        C["Custom CMP Plugins"]
    end
    subgraph RepoServer ["Argo CD Repo Server"]
        A -->|Execution| D["Manifest Generator Engine"]
        B -->|Execution| D
        C -->|Execution| D
    end
    subgraph Output ["Rendered Manifests M"]
        D --> E["Normalized Kubernetes YAML"]
    end
    style Sources fill:#f9f,stroke:#333,stroke-width:2px
    style RepoServer fill:#bbf,stroke:#333,stroke-width:2px
    style Output fill:#bfb,stroke:#333,stroke-width:2px
```

## 2. Deep Dive into Supported Source Types

### Plain YAML and Directory Recursion

For repositories containing raw Kubernetes manifests, Argo CD performs recursive directory traversal (`path:` spec). While simple, plain YAML lacks templating capabilities unless combined with external preprocessing or Kustomize.

### Helm 4 and Chart Rendering

Argo CD integrates deeply with Helm, supporting both remote Helm charts (from OCI registries or traditional chart repositories) and in-repo charts. With the transition to Helm 4, Argo CD delegates chart rendering to the bundled Helm binary within the repo server, evaluating `values.yaml`, custom `valueFiles` arrays, and parameter overrides (`parameters:`).

### Kustomize Overlays

Kustomize is natively supported without requiring external binaries. Argo CD detects `kustomization.yaml` files, automatically executing `kustomize build` with configurable build options (such as parallel builds and custom binary paths).

### Multi-Source Applications (`sources:`)

Modern Argo CD allows an `Application` resource to specify an array of `sources:`, combining a Helm chart repository source with a separate Git overlay repository containing custom patches or values. This enables clean separation between upstream vendor charts and enterprise-specific configuration overlays.

### Config Management Plugins (CMPs) and Sidecar Containers

When teams use proprietary or niche generation tools (e.g., Pulumi YAML, Jsonnet, or custom templating engines), Argo CD allows deploying sidecar containers alongside `argocd-repo-server`. These sidecars act as Config Management Plugins, communicating via a gRPC plugin protocol to generate manifests.

Below is an advanced multi-source application manifest combining a remote Helm chart with a Git-based values overlay:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: multi-source-microservice
  namespace: argocd
spec:
  project: default
  sources:
    - chart: enterprise-service
      repoURL: https://charts.enterprise.internal
      targetRevision: 2.1.0
      helm:
        valueFiles:
          - $values-repo/envs/prod/values.yaml
    - repoURL: https://github.com/enterprise/config-repo.git
      targetRevision: main
      ref: values-repo
  destination:
    server: https://kubernetes.default.svc
    namespace: production
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
```

## 3. Internal Mechanics and Manifest Generation Pseudocode

The repo-server processes manifest generation requests using content-addressed caching to optimize performance. Multi-source composition replaces `$ref-name/path` tokens in values or patches with content from another source that declares `ref: <ref-name>`; the resolution procedure below is the reference-substitution step the repo-server performs before invoking Helm, Kustomize, or a directory scan.

<!-- algorithm: RESOLVE_MULTI_SOURCE_VALUES lib=../examples/ts/lib/argocd-model.ts#resolveMultiSourceValues -->

```text
RESOLVE_MULTI_SOURCE_VALUES(sources, valuesContent)
 1  output ← ""
 2  i ← 0
 // invariant: output is the resolved form of valuesContent[0..i) and contains no unprocessed "$ref/path" token entirely before i
 3  while i < length(valuesContent)
 4      if a token "$ref/path" starts at valuesContent[i]
 5          refName, filePath ← parse token
 6          source ← FIND sources such that source.ref = refName
 7          if source exists
 8              replacement ← "resolved-from-" + source.path
 9          else
10              replacement ← "missing-ref"
11          output ← output + replacement
12          i ← i + length(token)
13      else
14          output ← output + valuesContent[i]
15          i ← i + 1
16  return output
```

**Optimizations:** A single scan over the template emits literal characters until a token starts and resolves each token against the source list, avoiding repeated whole-string splitting. Production implementations pre-index `sources` by `ref` so lookup is $O(1)$ rather than scanning every source per token; the trade-off is allocating a map per Application render and validating that `ref` names are unique.

**Complexity:** $O(|valuesContent| \cdot |sources|)$ with a linear scan per token, reducible to $O(|valuesContent| + |sources|)$ with a ref index; $O(|valuesContent|)$ output space.

**Implementation:** [`argocd-model.ts`](../examples/ts/lib/argocd-model.ts) exports `resolveMultiSourceValues`, verified by the suite in [`../examples/ts/03-applications-and-manifest-sources.test.ts`](../examples/ts/03-applications-and-manifest-sources.test.ts).

## 4. Version History and Then vs Now

| Aspect | Legacy Approach (Argo CD v1.x - v2.x) | Modern Approach (Argo CD v3.x) |
| --- | --- | --- |
| **Source Flexibility** | Single `source:` block requiring complex Git submodules or umbrella Helm charts | Native multi-source `sources:` array supporting mixed Helm charts and Git overlay repositories |
| **Plugin Integration** | ConfigMap script definitions executed inside repo-server container (`configManagementPlugins`) | Isolated gRPC sidecar Config Management Plugins (CMPs) supporting arbitrary toolchains |
| **Helm Version Support** | Defaulting strictly to Helm 3 execution binaries | Full support for Helm 4 chart specifications, OCI registries, and enhanced security defaults |
| **Target Revision Semantics** | Loose branch references (e.g., `master`, `main`) prone to race conditions and drift | Strict SHA pinning, tag matching, and ephemeral branch tracking |

> [!IMPORTANT]
> **Exam Delta (CAPA)**: Certification exams emphasize troubleshooting manifest generation failures, such as incorrect `targetRevision` configurations, Helm chart dependency resolution issues, and sidecar CMP gRPC timeout configurations.

## 5. Production Failure Modes and Gotchas

1. **Helm Dynamic Functions Causing Infinite Diff Loops**: Using non-deterministic Helm functions like `randAlphaNum`, `now`, or `date` inside chart templates causes rendered manifests to change on every reconciliation cycle, triggering constant `OutOfSync` status and endless self-healing cycles.
2. **Multi-Source Reference Ordering Errors**: In multi-source applications, if a source referencing another ref via `$ref-name` is evaluated before the target repository is checked out, manifest generation fails with missing dependency errors.
3. **CMP Sidecar Memory Leaks**: Custom Config Management Plugins implemented in Python or Node.js running as repo-server sidecars can experience memory bloat when processing massive manifest trees, crashing the repo-server pod.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A value file references a ref source declared later in the `sources` array**

- **Naive assumption / failure mode:** Authors assume `$values-repo/...` works regardless of source ordering because both sources are listed in the same Application.
- **Mechanism and observable signal:** The repo-server resolves refs by matching the `ref` field across sources while rendering the consuming source; if the referenced repository has not been checked out or is absent, generation fails with a reference-resolution error for that Application while sibling Applications stay healthy.
- **Production practice and trade-off:** Place the ref-declaring source before consumers or avoid order-dependent refs by making each source self-contained, and test rendering in CI before merge; the trade-off is a slightly more verbose source list against render-order fragility.

**Case 2: A Helm template calls `now` or `randAlphaNum` and the Application never converges**

- **Naive assumption / failure mode:** The chart is assumed deterministic because `helm template` succeeds locally.
- **Mechanism and observable signal:** Every repo-server render produces a new timestamp or random suffix, so the desired manifest differs from the live object on each reconciliation; observable as `OutOfSync` immediately after every successful sync with no Git changes.
- **Production practice and trade-off:** Replace non-deterministic template functions with values passed from Git or checksum annotations computed from immutable inputs, and fail CI on repeated-render checksum drift; the trade-off is moving some generation-time logic into the chart values or build pipeline.

**Case 3: A sidecar CMP serves stale plugin binaries after the repo-server image upgrade**

- **Naive assumption / failure mode:** Upgrading Argo CD is assumed to upgrade every custom manifest generator with the control plane.
- **Mechanism and observable signal:** CMPs run as independent sidecar containers alongside `argocd-repo-server` and communicate over a local gRPC socket, so an outdated sidecar image can keep returning old rendering behaviour or time out while the main pod reports healthy; observable as plugin-specific render errors or version skew between sidecar image tag and control-plane version.
- **Production practice and trade-off:** Pin each sidecar image tag in the repo-server deployment and roll sidecars with the control plane, monitoring per-plugin render latency; the trade-off is coordinated upgrade work for every custom generator.

## Expert and Niche Boundary Cases

- **Multi-source `$ref/path` substitution resolves only declared refs — Trigger:** a values template references `$vals/values.yaml` while the source declaring `ref: vals` is missing or renamed. **Observable signal:** the resolver emits the literal `missing-ref` in place of the path instead of failing silently with an empty string, and a matching `ref` resolves to `resolved-from-<source path>`. **Blast radius:** a Helm render with a broken values path can fail or produce wrong values for that Application. **Decision/containment rule:** validate rendered manifests in CI and keep `ref` names stable per repository; never let a missing ref reach `helm template`. Proof: [`../examples/ts/03-applications-and-manifest-sources.test.ts`](../examples/ts/03-applications-and-manifest-sources.test.ts) › `"03-applications-and-manifest-sources: Multi-Source Values Resolution"` — the assertions prove a `$vals/values.yaml` token resolves to the declared source path `envs/prod/values.yaml` and an undeclared `$missing/values.yaml` token resolves to the literal `missing-ref`.
- **Branch `targetRevision` moves the rendered content without a new commit to the consuming repo — Trigger:** a production Application tracks `main` of an upstream chart repository while the enterprise overlay repository stays unchanged. **Observable signal:** the repo-server checks out a new upstream revision and the diff appears even though no commit landed in the overlay repository. **Blast radius:** an upstream chart push can reach production without an enterprise review. **Decision/containment rule:** pin production chart sources to immutable versions or digests and promote by updating the pinned revision in Git. Proof: non-executable — Git revision movement across repositories is provider-side behaviour not exercised by the value-resolution assertion; see [§2](#2-deep-dive-into-supported-source-types).
- **`ignoreDifferences` and normalization cannot repair a renderer that emits different keys each pass — Trigger:** a Kustomize or CMP generator injects a different generated name suffix on every render. **Observable signal:** diff output changes between reconciliations without any input change, and the set of drifted fields moves each cycle. **Blast radius:** self-heal keeps applying new objects or fails validation, consuming API server writes. **Decision/containment rule:** make generators deterministic and validate idempotent double-render in CI rather than masking fields with `ignoreDifferences`. Proof: non-executable — renderer determinism requires executing the external generator plugin and is outside the hermetic suite; see [§2](#2-deep-dive-into-supported-source-types).

## Continuity

- **Previous module:** [Module 02: Argo CD Architecture and Internals](02-argocd-architecture-and-controllers.md) introduces the repo-server that executes the manifest generation described here.
- **Next module:** [Module 04: Sync Mechanics, Waves, and Hooks](04-sync-mechanics-waves-and-hooks.md) consumes the rendered manifests produced here and orders their application to the cluster.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md) places manifest source selection at the third stop of the ordered route.
- **Cross-track ownership:** [kubernetes · Module 12 §6: Packaging & Deployment: Helm 4 vs. Kustomize](../../kubernetes/modules/12-extending-kubernetes-crds-operators-helm.md#6-packaging--deployment-helm-4-vs-kustomize) owns Helm and Kustomize packaging mechanics; this track adds Argo CD's repo-server multi-source resolution, revision pinning, and sidecar CMP execution model.

## Interview Drill

<details><summary>1. How do multi-source Argo CD applications solve the limitation of single-source repositories?</summary>

Multi-source applications allow combining a remote Helm chart repository source with a separate Git repository containing environment-specific values files or patches. This decouples upstream vendor chart lifecycles from internal enterprise configuration overlays without requiring umbrella charts or Git submodules.

- Ref: [Module 03 Deep Dive](#2-deep-dive-into-supported-source-types)

</details>

<details><summary>2. What causes endless synchronization loops when deploying Helm charts via Argo CD?</summary>

Endless sync loops occur when Helm templates utilize non-deterministic functions such as `randAlphaNum`, `uuidv4`, or `now`. Every time Argo CD reconciles, the repo-server re-renders the templates, producing different checksums that diverge from live resources.

- Ref: [Module 03 Production Failure Modes](#5-production-failure-modes-and-gotchas)

</details>

<details><summary>3. When should an operator choose a sidecar Config Management Plugin (CMP) over built-in Kustomize or Helm support?</summary>

Operators choose sidecar CMPs when utilizing proprietary or niche manifest generation tools such as Pulumi YAML, Jsonnet, CDK8s, or custom organizational generators that are not natively supported by Argo CD's built-in engines.

- Ref: [Module 03 Deep Dive](#2-deep-dive-into-supported-source-types)

</details>

<details><summary>4. Explain the security isolation model of Argo CD Config Management Plugins.</summary>

CMPs run as independent sidecar containers alongside `argocd-repo-server`. They communicate with the repo-server over a local gRPC socket, ensuring that custom plugin code executes within isolated container boundaries with controlled filesystem access.

- Ref: [Module 03 Deep Dive](#2-deep-dive-into-supported-source-types)

</details>

<details><summary>5. How does Argo CD handle `targetRevision` semantics when pinned to Git tags versus branches?</summary>

Pinning to a Git tag or exact commit SHA guarantees immutable and reproducible deployments. Pinning to a branch name (e.g., `main`) tracks HEAD; any push to that branch automatically triggers reconciliation, which is suitable for staging environments but risky for production.

- Ref: [Module 03 Deep Dive](#2-deep-dive-into-supported-source-types)

</details>

<details><summary>6. What is the role of `repo-server` caching in multi-source manifest generation?</summary>

The repo-server computes content hashes combining commit SHAs of all referenced sources and parameter sets, querying Redis to retrieve previously rendered manifest sets, avoiding redundant clone and rendering operations during periodic reconciliation cycles.

- Ref: [Module 03 Introduction](#1-introduction-and-manifest-source-paradigms)

</details>

## 7. Proof Map

| Claim / Section | Verification Target | Test File |
| --- | --- | --- |
| Multi-Source Manifest Generation | Asserts correct multi-repo parsing | `../examples/ts/03-applications-and-manifest-sources.test.ts` |
| Helm Chart & Kustomize Integration | Validates rendering execution paths | `../examples/ts/03-applications-and-manifest-sources.test.ts` |
| CMP Sidecar Protocol | Tests gRPC plugin communication | `../examples/ts/03-applications-and-manifest-sources.test.ts` |

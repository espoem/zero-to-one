# Module 04: Sync Mechanics, Waves, and Hooks: Live vs Desired Normalization, Server-Side Apply, Phases, and Lua Health

## 1. Introduction and Synchronization Fundamentals

The core responsibility of the Argo CD application controller is bridging the gap between desired configuration states (`D(t)`) and live cluster states (`L(t)`). When a divergence is detected, Argo CD initiates a synchronization workflow governed by sync options, sync policies, sync waves, and lifecycle hooks. To prevent false-positive diffs caused by fields injected or defaulted by Kubernetes mutating webhooks (such as service account tokens, admission controller annotations, or status subresources), Argo CD applies normalization algorithms before computing diffs.

Mathematically, let normalization function $N: S \to S$ strip volatile metadata, managed fields, and ignored paths (configured via `ignoreDifferences`). A diff is computed as $\Delta = D_{norm} - L_{norm}$. If $\Delta \neq \emptyset$, the application is marked `OutOfSync`. Synchronization executes ordered application of $\Delta$ utilizing Server-Side Apply (SSA) or legacy client-side apply mechanisms.

```mermaid
flowchart TD
    subgraph Comparison ["State Comparison & Normalization"]
        A["Desired Manifests D(t)"] --> B["Normalization N(D)"]
        C["Live Cluster State L(t)"] --> D["Normalization N(L) / ignoreDifferences"]
        B --> E["Diff Engine \u0394 = D_{norm} - L_{norm}"]
        D --> E
    end
    subgraph Execution ["Sync Execution Pipeline"]
        E -->|"OutOfSync"| F["Sync Waves (Waves < 0 to > 0)"]
        F --> G["Lifecycle Hooks (PreSync, Sync, PostSync)"]
        G --> H["Server-Side Apply (SSA) / Pruning"]
    end
    style Comparison fill:#f9f,stroke:#333,stroke-width:2px
    style Execution fill:#bbf,stroke:#333,stroke-width:2px
```

## 2. Deep Dive into Sync Mechanics and Features

### Normalization and `ignoreDifferences`

Kubernetes controllers frequently inject fields into running resources (e.g., HPA modifying deployment replica counts, or Mutating Webhooks injecting sidecars). Operators define `ignoreDifferences` in the `Application` spec to instruct the diff engine to exclude specific JSON paths from comparison, eliminating perpetual `OutOfSync` states.

### Server-Side Apply (SSA)

Legacy Argo CD relied on `kubectl apply`, which stored full configurations in the `kubectl.kubernetes.io/last-applied-configuration` annotation, frequently hitting annotation size limits (262KB) for large Custom Resources. Modern Argo CD leverages Kubernetes Server-Side Apply (`ServerSideApply=true`), which shifts conflict management and field ownership tracking directly to the Kubernetes API server via managed fields.

### Sync Waves and Phases

When deploying complex applications, resource creation order matters (e.g., CustomResourceDefinitions must exist before Custom Resources, and Database migrations must complete before application pods start). Argo CD supports **Sync Waves** (via the `argocd.argoproj.io/sync-wave` annotation, accepting integer values from negative to positive) and **Sync Phases** (PreSync, Sync, PostSync, SyncFail, PostDelete).

### Custom Health Assessment via Lua

Argo CD uses built-in health checks for standard workloads (Deployments, StatefulSets), but custom resources require explicit health evaluation. Operators define custom health checks in `argocd-cm` using Lua scripts that inspect live resource status objects and return health states (`Healthy`, `Progressing`, `Degraded`, `Suspended`).

Below is an example of an application configuring sync waves, SSA, and custom ignore differences:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: advanced-sync-app
  namespace: argocd
spec:
  project: default
  source:
    repoURL: https://github.com/enterprise/app-manifests.git
    targetRevision: HEAD
    path: manifests
  destination:
    server: https://kubernetes.default.svc
    namespace: workloads
  syncPolicy:
    syncOptions:
      - ServerSideApply=true
      - PruneLast=true
      - CreateNamespace=true
  ignoreDifferences:
    - group: apps
      kind: Deployment
      jsonPointers:
        - /spec/replicas
```

## 3. Control Loop Internals and Pseudocode

The application controller orders the resources of a sync by `(phase order, wave number, kind, name)`, where phase order is `PreSync < Sync < PostSync < SyncFail` and wave numbers increase from negative to positive. Resources in one wave are applied only after earlier waves become healthy, and PreSync hooks run before the wave's resources. The deterministic sort below is the ordering primitive behind that pipeline; the stateful execution of waves and hooks is modeled in the bounded sync specification.

<!-- algorithm: SORT_SYNC_WAVE_ITEMS lib=../examples/ts/lib/argocd-model.ts#sortSyncWaveItems -->

```text
SORT_SYNC_WAVE_ITEMS(items)
 1  copy ← shallow copy of items
 // invariant: copy has the same multiset of items as the input and is sorted for positions before j during insertion
 2  for i ← 1 to length(copy) - 1
 3      key ← copy[i]
 4      j ← i - 1
 5      while j >= 0 and KEY(copy[j]) > KEY(key)
 6          copy[j + 1] ← copy[j]
 7          j ← j - 1
 8      copy[j + 1] ← key
 9  return copy
```

where `KEY(x) = (phaseOrder(x.phase), x.wave, x.kind, x.name)` compares tuples lexicographically with locale string comparison for `kind` and `name`.

**Optimizations:** The tuple comparator is computed on demand for each comparison, keeping the input immutable by sorting a copy; production uses the host language's $O(n \log n)$ comparison sort instead of the insertion sort shown for the ordering proof. A further optimization caches the phase integer per item; the trade-off is extra per-item memory against repeated map lookups on large sync sets.

**Complexity:** $O(n \log n)$ time with the host comparison sort ($O(n^2)$ for the insertion-sort proof) and $O(n)$ space for the copy.

**Implementation:** [`argocd-model.ts`](../examples/ts/lib/argocd-model.ts) exports `sortSyncWaveItems`, verified by the suite in [`../examples/ts/04-sync-waves-hooks-and-health.test.ts`](../examples/ts/04-sync-waves-hooks-and-health.test.ts).

## 4. Version History and Then vs Now

| Aspect | Legacy Approach (Argo CD v1.x - v2.x) | Modern Approach (Argo CD v3.x) |
| --- | --- | --- |
| **Apply Mechanism** | Client-side apply (`kubectl apply`) with annotation size bottlenecks | Server-Side Apply (`ServerSideApply=true`) with API server-managed field ownership |
| **Health Assessments** | Hardcoded Go functions compiled into the application controller binary | Extensible Lua scripting supporting custom resource health checks defined in ConfigMaps |
| **Pruning Behavior** | Immediate pruning during sync, risking accidental deletion of dependencies | Controlled pruning via `PruneLast=true` and sync-wave ordering ensuring safe tear-down |
| **Hook Management** | Basic hook execution without automated cleanup policies | Robust hook deletion policies (`HookSucceeded`, `HookFailed`) preventing stale job accumulation |

> [!IMPORTANT]
> **Exam Delta (CAPA & CGOA)**: Certification exams thoroughly test sync wave execution order (negative waves execute first, zero is default, positive waves execute last) and hook lifecycle phases. Candidates must understand that PreSync hooks block subsequent waves until healthy.

## 5. Production Failure Modes and Gotchas

1. **Sync Wave Deadlocks with CRDs and CRs**: Placing a CustomResourceDefinition (CRD) and a Custom Resource (CR) in the exact same sync wave often fails because the Kubernetes API server has not yet registered the CRD endpoint when the CR is submitted. CRDs must always reside in an earlier sync wave (e.g., wave `-1`).
2. **Hook Job Name Immutability**: Kubernetes Jobs are immutable in their `spec.template`. If a PreSync hook Job fails and Argo CD attempts to re-apply the exact same Job manifest without cleanup policies (`hook-delete-policy: HookSucceeded`), the apply fails due to immutable field modifications.
3. **Lua Health Script Syntax Errors**: Malformed Lua health scripts injected into `argocd-cm` crash the controller's health evaluation routines, leaving all applications stuck in `Unknown` health states.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A CRD and its Custom Resource share wave `0` and the CR is rejected**

- **Naive assumption / failure mode:** The manifest directory lists the CRD before the CR, so the team expects the API server to accept both in the default sync wave.
- **Mechanism and observable signal:** Wave grouping applies resources concurrently within a wave; before the CRD's REST endpoint is registered, the CR apply fails with a `no matches for kind` error, leaving the wave partially applied and the Application `Degraded`/`OutOfSync`.
- **Production practice and trade-off:** Put CRDs in an earlier wave such as `-1` and wait for health before applying CRs in wave `0`, or install CRDs as a separate platform Application; the trade-off is an explicit ordering annotation on every CRD-owning workload.

**Case 2: A failed PreSync hook Job is re-applied without a hook deletion policy**

- **Naive assumption / failure mode:** The team treats the hook Job as an ordinary manifest and expects each sync to create a fresh attempt.
- **Mechanism and observable signal:** Kubernetes Job specs are immutable in `spec.template`; the previous failed Job still exists because no `hook-delete-policy` removed it, so the next sync fails at apply time with an immutable-field validation error.
- **Production practice and trade-off:** Set `hook-delete-policy: HookFailed` (and `HookSucceeded` when reruns should start clean) on migration Jobs, and make hooks idempotent; the trade-off is losing failed Job artifacts unless logs are exported before deletion.

**Case 3: Health assessment stays `Progressing` because a custom resource has no health Lua**

- **Naive assumption / failure mode:** The operator assumes any applied resource becomes `Healthy` once the API server accepts it.
- **Mechanism and observable signal:** Argo CD has built-in health checks for standard workloads and evaluates custom resources only with a `resource.customizations.health` Lua script; an unscripted CR stays in an unknown or `Progressing` health state, so later waves never start.
- **Production practice and trade-off:** Add a Lua health check that inspects the custom resource's status fields for every CR kind used in multi-wave syncs, or separate CRs into a wave that does not gate the rest; the trade-off is maintaining scripted health logic against custom resource schema changes.

## Expert and Niche Boundary Cases

- **Negative waves always sort before the default wave and tie-break by kind and name — Trigger:** a migration Job, a CRD, and an application Deployment all participate in the first sync pass. **Observable signal:** the sorted order places PreSync wave -1 items before the Sync wave 0 Deployment, and within equal phase and wave sorts by kind then name (CRD before Job). **Blast radius:** wrong ordering can submit a CR before its CRD or a migration after the workload that needs the schema. **Decision/containment rule:** encode dependencies that matter as distinct wave numbers and reserve same-wave ordering for deterministic bookkeeping, not correctness. Proof: [`../examples/ts/04-sync-waves-hooks-and-health.test.ts`](../examples/ts/04-sync-waves-hooks-and-health.test.ts) › `"04-sync-waves-hooks-and-health: Sync Waves & Phase Sorting"` — the assertion places the wave -1 CustomResourceDefinition before the wave -1 Job and both before the wave 0 Deployment.
- **PreSync hook failure blocks the wave it precedes — Trigger:** a database migration PreSync Job exits non-zero while application manifests are already rendered. **Observable signal:** the sync operation reports a failed phase and subsequent Sync-wave resources are never submitted to the API server. **Blast radius:** all resources in the same sync wait, which is intended containment but leaves the Application `OutOfSync` until fixed. **Decision/containment rule:** keep PreSync hooks idempotent and fast with explicit timeouts so a failed migration halts rollout instead of partially applying new code. Proof: non-executable — sync operation phase transitions execute inside the application controller and are not asserted by the sort helper; see [§2](#2-deep-dive-into-sync-mechanics-and-features).
- **Server-side apply avoids the client-side annotation ceiling only when the flag reaches the apply path — Trigger:** a large Custom Resource is applied while `ServerSideApply=true` is omitted from `syncOptions`. **Observable signal:** apply fails with metadata annotation size exceeded, or the last-applied annotation grows past the API server limit. **Blast radius:** every large resource in that Application fails to sync while small resources succeed. **Decision/containment rule:** set `ServerSideApply=true` explicitly on Applications with large CRs and verify field-manager ownership after migration. Proof: non-executable — API server annotation limits and field-manager conflict handling are cluster-side behaviour, not asserted by the hermetic suite; see [§2](#2-deep-dive-into-sync-mechanics-and-features).

## Continuity

- **Previous module:** [Module 03: Applications and Manifest Sources](03-applications-and-manifest-sources.md) produces the rendered manifests whose sync order and hooks this module governs.
- **Next module:** [Module 05: Drift Detection and Reconciliation Patterns](05-drift-reconciliation-and-app-of-apps.md) explains how the controller detects divergence after sync and reconciles it continuously.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md) places sync mechanics at the fourth stop of the ordered route.
- **Cross-track ownership:** [kubernetes · Module 01 §6: Mutation Mechanics: Client-Side Apply (CSA) vs. Server-Side Apply (SSA)](../../kubernetes/modules/01-declarative-api-and-reconciliation.md#6-mutation-mechanics-client-side-apply-csa-vs-server-side-apply-ssa) owns SSA field ownership and API server conflict semantics; this track adds Argo CD's `ServerSideApply=true` sync option, wave ordering, and hook execution boundary.
- **Cross-track ownership:** [kubernetes · Module 12 §5: OwnerReferences and Finalizers](../../kubernetes/modules/12-extending-kubernetes-crds-operators-helm.md#5-ownerreferences-and-finalizers) owns Kubernetes object garbage collection and finalizer lifecycle; this track adds hook Jobs, deletion policies, and sync health gating.

## Interview Drill

<details><summary>1. How does Argo CD normalize live cluster state before computing synchronization diffs?</summary>

Argo CD applies normalization functions that strip volatile metadata, status subresources, managed fields, and paths explicitly listed in the application's `ignoreDifferences` specification. This prevents false-positive diffs caused by controllers mutating resources after deployment.

- Ref: [Module 04 Introduction](#1-introduction-and-synchronization-fundamentals)

</details>

<details><summary>2. What are the advantages of Server-Side Apply (SSA) over client-side apply in Argo CD v3?</summary>

SSA shifts field ownership and conflict resolution to the Kubernetes API server, eliminating the 262KB annotation size limit imposed by `kubectl.kubernetes.io/last-applied-configuration` on large Custom Resources and providing robust multi-controller field merging.

- Ref: [Module 04 Deep Dive](#2-deep-dive-into-sync-mechanics-and-features)

</details>

<details><summary>3. Explain the execution order of sync waves and lifecycle hooks during synchronization.</summary>

Argo CD processes resources grouped by sync wave integers, starting from lowest (negative) to highest. Within each wave, PreSync hooks execute first, followed by standard resources, and PostSync hooks execute upon wave health confirmation.

- Ref: [Module 04 Deep Dive](#2-deep-dive-into-sync-mechanics-and-features)

</details>

<details><summary>4. Why do CRDs and Custom Resources require separation into different sync waves?</summary>

The Kubernetes API server requires time to register the dynamic REST endpoint for a newly applied CRD. If a Custom Resource is submitted in the same wave before the API endpoint is registered, the API server rejects the CR creation with a "no matches for kind" error.

- Ref: [Module 04 Production Failure Modes](#5-production-failure-modes-and-gotchas)

</details>

<details><summary>5. How are custom resource health checks implemented in Argo CD?</summary>

Custom resource health checks are implemented via Lua scripts configured within the `resource.custom.health` section of the `argocd-cm` ConfigMap. The script inspects live JSON resource structures and returns health status enums (`Healthy`, `Progressing`, `Degraded`).

- Ref: [Module 04 Deep Dive](#2-deep-dive-into-sync-mechanics-and-features)

</details>

<details><summary>6. What happens if a Hook Job lacks a proper `hook-delete-policy` annotation?</summary>

Without a deletion policy (`HookSucceeded`, `HookFailed`), hook resources persist indefinitely in the cluster. On subsequent syncs, Argo CD attempts to recreate or re-apply the Job, resulting in immutable field errors because Kubernetes Job specs cannot be modified.

- Ref: [Module 04 Production Failure Modes](#5-production-failure-modes-and-gotchas)

</details>

## 7. Proof Map

| Claim / Section | Verification Target | Test File |
| --- | --- | --- |
| Normalization & `ignoreDifferences` | Validates diff filtering tests | `../examples/ts/04-sync-waves-hooks-and-health.test.ts` |
| Sync Wave Ordering & Execution | Asserts wave sequencing logic | `../examples/ts/04-sync-waves-hooks-and-health.test.ts` |
| Lua Health Assessment Logic | Tests health script parsing | `../examples/ts/04-sync-waves-hooks-and-health.test.ts` |

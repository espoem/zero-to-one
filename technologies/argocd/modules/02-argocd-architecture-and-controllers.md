# Module 02: Argo CD Architecture and Internals: API Server, Repo Server Cache, Application Controller, and CRDs

## 1. Introduction and Core Architectural Components

Argo CD is implemented as a set of Kubernetes controllers and microservices that run within a dedicated namespace (typically `argocd`). Unlike traditional controllers that monitor a single resource type, Argo CD coordinates multiple decoupled components communicating via gRPC over Unix domain sockets or network streams, alongside a centralized Redis cache. The core architecture consists of four primary subsystems:

1. **API Server (`argocd-server`)**: A gRPC/REST server that exposes the Web UI, CLI (`argocd`), and CI/CD integrations. It handles authentication (Dex / OIDC), authorization (Casbin RBAC), and proxies user requests to backend controllers or repo-servers.
2. **Repo Server (`argocd-repo-server`)**: A microservice that maintains local clones or checkouts of Git repositories and executes manifest generation tools (Helm, Kustomize, Kpt, and Config Management Plugins). It caches rendered manifests in Redis to prevent redundant git clones and template evaluations.
3. **Application Controller (`argocd-application-controller`)**: The primary reconciliation engine that watches `Application`, `AppProject`, and `ApplicationSet` custom resources, compares desired state against live cluster state, and triggers synchronization actions.
4. **ApplicationSet Controller (`argocd-applicationset-controller`)**: A higher-level controller that evaluates generators (List, Git, Cluster, Matrix, Merge) to automatically generate and reconcile multiple Argo CD `Application` resources across clusters and tenants.

```mermaid
flowchart TD
    subgraph ClientLayer ["Client Layer"]
        A["Argo CD CLI / Web UI"]
    end
    subgraph ControlPlane ["Argo CD Control Plane (Namespace argocd)"]
        B["API Server (argocd-server)"] -->|"gRPC"| C["Application Controller"]
        B -->|"gRPC"| D["Repo Server (argocd-repo-server)"]
        C -->|"Reads / Writes State"| E["Redis Cache"]
        D -->|"Reads / Writes Rendered Manifests"| E
        F["ApplicationSet Controller"] -->|"Creates / Updates"| C
    end
    subgraph KubernetesCluster ["Target Cluster / API Server"]
        C -->|"Watches / Applies"| G["Kubernetes API Server"]
    end
    style ClientLayer fill:#f9f,stroke:#333,stroke-width:2px
    style ControlPlane fill:#bbf,stroke:#333,stroke-width:2px
    style KubernetesCluster fill:#bfb,stroke:#333,stroke-width:2px
```

## 2. Deep Dive into Subsystems and Data Flow

Understanding the precise flow of data through Argo CD is essential for debugging performance bottlenecks and authorization failures. When an operator triggers a sync or views an application in the UI, the request flows through the API server to the repo-server and application controller.

- **API Server Authentication & Authorization**: The API server authenticates incoming JWT tokens issued via Dex (integrated OIDC) or local accounts. Authorization is evaluated against Casbin model rules defined in the `argocd-rbac-cm` ConfigMap and enforced per `AppProject`.
- **Repo Server Caching & Manifest Generation**: The repo server manages repository checkouts in ephemeral storage. To avoid running CPU-intensive Helm rendering or Kustomize builds on every 3-minute reconciliation cycle, the repo server computes a content hash of the repository commit SHA and manifest parameters, querying Redis for cached YAML manifests. If a cache hit occurs, generation is bypassed entirely.
- **Application Controller Worker Pool**: The application controller utilizes a work queue backed by work queues and worker goroutines. In large deployments with thousands of applications, single-controller instances experience CPU and memory starvation. Argo CD supports sharding the application controller across multiple replicas using consistent hashing algorithms over application names.

## 3. Custom Resource Definitions (CRDs)

Argo CD defines three foundational Custom Resource Definitions (CRDs) that represent its core domain model:

1. **`Application`**: Represents a deployed instance of a declarative application pointing to a source repository and a destination cluster/namespace.
2. **`AppProject`**: Provides logical grouping, multi-tenancy boundaries, source/destination restrictions, and RBAC scoping for sets of Applications.
3. **`ApplicationSet`**: Automates the generation and deployment of multiple `Application` resources based on dynamic generators.

Below is a production-grade example of an `Application` resource utilizing modern v3 tracking and multi-source configuration:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Application
metadata:
  name: production-payment-service
  namespace: argocd
  finalizers:
    - resources-finalizer.argocd.argoproj.io
spec:
  project: default
  sources:
    - repoURL: https://github.com/enterprise/payment-charts.git
      targetRevision: v3.4.1
      helm:
        valueFiles:
          - values.yaml
          - values-prod.yaml
    - repoURL: https://github.com/enterprise/payment-overlays.git
      targetRevision: main
      path: overlays/production
  destination:
    server: https://kubernetes.default.svc
    namespace: payments
  syncPolicy:
    automated:
      prune: true
      selfHeal: true
    syncOptions:
      - ServerSideApply=true
      - CreateNamespace=true
```

## 4. Control Loop Internals and Pseudocode

The application controller maintains in-memory watch caches of live cluster resources for all registered destination clusters. The cache key computed by the repo server and consulted by the application controller determines whether a rendered manifest set can be reused across reconciliation passes, so the canonical form below is the address used for each cached render; worker-queue sharding and reconciliation dispatch are described in prose around it.

<!-- algorithm: GENERATE_REPO_SERVER_CACHE_KEY lib=../examples/ts/lib/argocd-model.ts#generateRepoServerCacheKey -->

```text
GENERATE_REPO_SERVER_CACHE_KEY(repoURL, revision, path)
 1  parts ← (repoURL, revision, path)
 2  key ← "repo"
 // invariant: key contains the literal prefix "repo" plus each segment in parts processed so far, joined by ":" in input order
 3  for each segment s in parts
 4      key ← key + ":" + s
 5  return key
```

**Optimizations:** Building one flat colon-delimited key from the repository URL, resolved revision, and path avoids carrying structured request objects into the Redis key space and makes identical renders share a cache entry. The trade-off is delimiter ambiguity if any input contains `:`, so production deployments either restrict repository metadata characters or hash the tuple.

**Complexity:** $O(|repoURL| + |revision| + |path|)$ time and space for the returned key string.

**Implementation:** [`argocd-model.ts`](../examples/ts/lib/argocd-model.ts) exports `generateRepoServerCacheKey`, verified by the suite in [`../examples/ts/02-argocd-architecture-and-controllers.test.ts`](../examples/ts/02-argocd-architecture-and-controllers.test.ts).

### 4.1 Sharded Worker Dispatch

Each application controller replica runs a work queue over Applications. A worker pops an item, checks whether the application name hashes to its shard, and requeues items owned by another shard; only the owning shard fetches live state from its watch cache, obtains rendered manifests from the repo server, computes the diff, and executes an automated sync or updates status.

## 5. Version History and Then vs Now

| Aspect | Legacy Approach (Argo CD v1.x - v2.x) | Modern Approach (Argo CD v3.x) |
| --- | --- | --- |
| **Controller Architecture** | Single monolithic controller handling all applications without native sharding | Native sharding support via environment variables (`ARGOCD_CONTROLLER_SHARD`) and consistent hashing |
| **Repo Server Communication** | Direct gRPC calls with limited request deduplication and basic caching | Advanced Redis-backed request coalescing, sha-based content caching, and mTLS encryption |
| **CRD Management** | Manual `kubectl apply` of CRD YAMLs during upgrades, often causing schema race conditions | Server-Side Apply integration with automated CRD schema validation and migration hooks |
| **Multi-Namespace Support** | Applications restricted strictly to the Argo CD control plane namespace | Native apps-in-any-namespace support allowing tenant teams to manage their own Application CRs |

> [!IMPORTANT]
> **Exam Delta (CAPA)**: Certified Argo Project Associate examinations test detailed understanding of Argo CD component separation, particularly the division of labor between `argocd-repo-server` and `argocd-application-controller`. Candidates must recognize that the repo-server never communicates directly with the Kubernetes API server; its sole interaction is with Git repositories and Redis.

## 6. Production Failure Modes and Gotchas

1. **Repo Server OOM Under Heavy Helm Rendering**: Complex Helm charts with extensive template loops or large values files can exhaust the memory allocation of `argocd-repo-server` pods, causing container restarts and sync timeouts. Operators must set appropriate resource limits and scale repo-server replicas horizontally.
2. **Redis Cache Invalidation Desync**: When Redis experiences memory pressure or eviction policy misconfigurations (e.g., `volatile-lru` without proper TTLs), stale manifest caches can cause the controller to compare outdated desired states against live clusters.
3. **Cluster Watch Cache Exhaustion**: Monitoring excessive namespaces or unnecessary CRD kinds across managed clusters bloats the controller's informer cache, leading to high memory consumption and slow reconciliation loops. Use `resource.exclusions` to ignore high-churn resource types like event logs.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Repo-server revision is a moving branch, so the cache key changes on every push**

- **Naive assumption / failure mode:** A team pins `targetRevision: main` and expects repo-server caching to reuse rendered manifests between reconciliations.
- **Mechanism and observable signal:** The cache key includes the resolved revision string, and every new commit on `main` changes that revision, so the key misses each time while Helm rendering repeats; observable as climbing repo-server CPU and cache misses after frequent merges.
- **Production practice and trade-off:** Pin production Applications to immutable tags or commit SHAs and reserve branch tracking for lower environments, or accept that each new commit legitimately requires a fresh render; the trade-off is an explicit promotion commit per release against cache warmth.

**Case 2: Redis eviction turns a repo-server cache hit into repeated Helm rendering**

- **Naive assumption / failure mode:** Operators assume the repo-server cache is durable storage and only size the repo-server CPU for first-time renders.
- **Mechanism and observable signal:** Rendered manifests live in Redis; when memory pressure evicts entries, every controller pass misses and re-renders charts, showing up as synchronized spikes in repo-server CPU and Redis evictions without any Git commits.
- **Production practice and trade-off:** Size Redis with eviction policy suited to a cache and alert on evictions and render latency, while keeping repo-server horizontal replicas ready for cold cache; the trade-off is paying for Redis memory against repeat compute during failures.

**Case 3: A shard-count change during a rollout creates a temporary ownership gap**

- **Naive assumption / failure mode:** Changing controller replicas is assumed to hand each Application between shards instantaneously with no pause in reconciliation.
- **Mechanism and observable signal:** Ownership is recomputed from a hash of the application name modulo shard count, so changing the count remaps many Applications at once while old and new pods restart; observable as a burst of requeued items and a temporary gap in status updates for remapped Applications.
- **Production practice and trade-off:** Roll controller sharding during low-change windows, monitor work-queue depth and reconciliation age per shard, and avoid frequent shard-count thrash; the trade-off is slower capacity changes against fewer ownership churns.

## Expert and Niche Boundary Cases

- **Cache-key reuse is determined by URL, revision, and path only — Trigger:** two requests differ in Helm values or kustomize options but share the same repository URL, revision, and path string. **Observable signal:** the flat key returned for both requests is byte-identical, so a cache keyed only on this helper would collide. **Blast radius:** rendered manifests from one parameter set served to another Application. **Decision/containment rule:** include a hash of all rendering parameters in the real Redis key and treat this helper as a structural example only. Proof: [`../examples/ts/02-argocd-architecture-and-controllers.test.ts`](../examples/ts/02-argocd-architecture-and-controllers.test.ts) › `"02-argocd-architecture-and-controllers: Repo-Server Cache Key & Sharding"` — the assertion fixes the exact `repo:{repoURL}:{revision}:{path}` key format and checks repeatable shard assignment in range.
- **The repo server never talks to the target cluster API server — Trigger:** a firewall review asks why the repo-server has no kubeconfig while the application controller holds one per destination. **Observable signal:** repo-server network flows terminate only at Git/OCI endpoints and Redis, while Kubernetes API traffic originates from application-controller pods. **Blast radius:** granting the repo-server cluster credentials would expand a manifest-rendering compromise into cluster write access. **Decision/containment rule:** keep repo-server credentials limited to repository reads and Redis, and route all sync writes through the application controller. Proof: non-executable — process network boundary and credential placement are deployment configuration, not exercised by the hermetic suite; see [§2](#2-deep-dive-into-subsystems-and-data-flow).
- **A single application name maps to one shard only if shard count and hash agree — Trigger:** two controller replicas run with mismatched `ARGOCD_CONTROLLER_SHARDS` values after a partial rollout. **Observable signal:** the same Application is accepted as owned by two shards (or by none) during the rollout, producing duplicate or stalled sync passes. **Blast radius:** concurrent status writes or missed reconciliations across every Application during the mismatch window. **Decision/containment rule:** treat shard count as one atomic configuration value deployed to all replicas and alert on shard ownership disagreement. Proof: non-executable — multi-replica disagreement and rollout timing are outside the single-process shard range assertion; see [§4.1](#41-sharded-worker-dispatch).

## Continuity

- **Previous module:** [Module 01: GitOps Principles and Architecture Comparison](01-gitops-principles-and-architecture-comparison.md) defines the pull model that this module decomposes into concrete control-plane services.
- **Next module:** [Module 03: Applications and Manifest Sources](03-applications-and-manifest-sources.md) details how the repo-server renders the manifests whose cache keys this module introduces.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md) places architecture fluency at the second stop of the ordered route.
- **Cross-track ownership:** [kubernetes · Module 12 §4: The Operator Pattern: Controller Anatomy & Reconciliation](../../kubernetes/modules/12-extending-kubernetes-crds-operators-helm.md#4-the-operator-pattern-controller-anatomy--reconciliation) owns generic controller and informer theory; this track adds Argo CD's API server, repo-server, application controller, and Redis division of labor.

## Interview Drill

<details><summary>1. What is the precise division of labor between the Argo CD Repo Server and the Application Controller?</summary>

The Repo Server is responsible exclusively for cloning Git repositories, fetching Helm charts, and executing manifest generation (Helm, Kustomize, CMPs) to produce raw Kubernetes YAML manifests, caching the results in Redis. The Application Controller watches live cluster state, retrieves rendered manifests from the repo-server (or cache), calculates diffs, and applies sync operations against target Kubernetes API servers.

- Ref: [Module 02 Introduction](#1-introduction-and-core-architectural-components)

</details>

<details><summary>2. How does Argo CD handle scaling when managing thousands of applications across multiple clusters?</summary>

Argo CD scales through application controller sharding (`ARGOCD_CONTROLLER_SHARD` and replica counts) combined with consistent hashing of application names, horizontal autoscaling of `argocd-repo-server` instances, and external Redis clustering to share manifest generation caches.

- Ref: [Module 02 Deep Dive](#2-deep-dive-into-subsystems-and-data-flow)

</details>

<details><summary>3. What purpose does the `AppProject` CRD serve in multi-tenant Argo CD architectures?</summary>

`AppProject` provides logical isolation, restricting which Git repositories can be used as sources, which clusters and namespaces can be targeted as destinations, which resource kinds are permitted or forbidden, and scoping Casbin RBAC policies for tenant teams.

- Ref: [Module 02 Custom Resource Definitions](#3-custom-resource-definitions-crds)

</details>

<details><summary>4. Why does the repo-server utilize Redis instead of generating manifests during every reconciliation loop?</summary>

Manifest generation (especially executing Helm template rendering and Kustomize builds) is CPU-intensive. Caching rendered output in Redis keyed by Git commit SHA and parameter hashes prevents redundant work during the 3-minute periodic reconciliation cycle.

- Ref: [Module 02 Deep Dive](#2-deep-dive-into-subsystems-and-data-flow)

</details>

<details><summary>5. What is the risk of not configuring `resource.exclusions` in large Kubernetes clusters?</summary>

Without resource exclusions, Argo CD informers watch high-churn resource types such as `Endpoints`, `Events`, and Lease objects across all managed clusters, exhausting controller memory and saturating CPU with unnecessary reconciliation events.

- Ref: [Module 02 Production Failure Modes](#6-production-failure-modes-and-gotchas)

</details>

<details><summary>6. How do modern v3 multi-source applications differ from legacy single-source applications?</summary>

Legacy applications supported a single Git repository source per Application, forcing users to create wrapper charts or complex Kustomize repos to combine Helm charts with custom overlays. Modern v3 applications support a `sources:` array, enabling direct combination of Helm charts with external value files or overlay repositories.

- Ref: [Module 02 Version History](#5-version-history-and-then-vs-now)

</details>

## 8. Proof Map

| Claim / Section | Verification Target | Test File |
| --- | --- | --- |
| Component Subsystem Architecture | Validates gRPC communication models | `../examples/ts/02-argocd-architecture-and-controllers.test.ts` |
| Application CRD Structure & SSA | Asserts valid schema parsing | `../examples/ts/02-argocd-architecture-and-controllers.test.ts` |
| Controller Sharding & Worker Queue | Deterministic shard assignment tests | `../examples/ts/02-argocd-architecture-and-controllers.test.ts` |

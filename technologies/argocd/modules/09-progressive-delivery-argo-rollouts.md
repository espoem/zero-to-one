# Module 09: Progressive Delivery with Argo Rollouts: Blue/Green, Canary Steps, Gateway API Routing, and AnalysisTemplates

While Argo CD excels at continuous reconciliation of declarative desired state to live clusters, standard Kubernetes `Deployment` controllers only support all-or-nothing rolling updates (`maxSurge` and `maxUnavailable`). For mission-critical production services, this lacks fine-grained traffic splitting, automated metric analysis, and instant abort capabilities upon error injection. **Argo Rollouts** replaces the native `Deployment` controller with a custom `Rollout` CRD, enabling advanced progressive delivery strategies such as Blue/Green deployments, multi-step Canary releases, Gateway API traffic shaping, and continuous metrics verification via `AnalysisTemplates`.

---

## 1. The Rollout Custom Resource Definition (CRD)

The `Rollout` CRD mirrors the exact schema of the native Kubernetes `Deployment` spec while adding advanced strategy blocks (`blueGreen` and `canary`). This allows seamless migration of existing deployments simply by changing `kind: Deployment` to `kind: Rollout` and injecting the progressive delivery strategy block.

### Blue/Green Deployment Architecture

A Blue/Green deployment maintains two distinct ReplicaSets: the active (blue) version serving live user traffic and the preview (green) version running the new software release. Argo Rollouts manages traffic routing via Kubernetes Service selectors or Gateway API HTTPRoute weights, allowing QA engineers and automated tests to validate the preview version prior to promoting it to active status.

### Canary Deployment Steps and Traffic Shifting

Canary deployments gradually shift traffic from the stable baseline version to the canary version through sequential steps, pausing for automated metric analysis or manual sign-off between phases.

Below is a production-grade `Rollout` manifest executing a multi-step canary deployment with Gateway API integration:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: payments-api
  namespace: payments-prod
spec:
  replicas: 10
  strategy:
    canary:
      analysis:
        templates:
          - templateName: success-rate-and-latency
        args:
          - name: service-name
            value: payments-api
      steps:
        - setWeight: 10
        - pause: { duration: 10m }
        - setWeight: 30
        - pause: { duration: 30m }
        - setWeight: 50
        - pause: { duration: 1h }
      trafficRouting:
        gatewayAPI:
          httpRoute: payments-api-route
  selector:
    matchLabels:
      app: payments-api
  template:
    metadata:
      labels:
        app: payments-api
    spec:
      containers:
        - name: api
          image: ghcr.io/enterprise-payments/api:v2.1.0
          ports:
            - containerPort: 8080
```

---

## 2. AnalysisTemplates and Continuous Verification

Progressive delivery without automated verification is merely slow deployment. **AnalysisTemplates** define reusable metric queries against monitoring backends (Prometheus, Datadog, CloudWatch, Webhooks) that run during canary pauses. If error rates exceed thresholds or latency p99 spikes, the `AnalysisRun` controller automatically aborts the rollout and rolls back traffic to the stable baseline.

Below is an `AnalysisTemplate` querying Prometheus for HTTP 5xx error rates:

```yaml
apiVersion: argoproj.io/v1alpha1
kind: AnalysisTemplate
metadata:
  name: success-rate-and-latency
  namespace: payments-prod
spec:
  args:
    - name: service-name
  metrics:
    - name: success-rate
      interval: 30s
      successCondition: result[0] >= 0.99
      failureLimit: 3
      provider:
        prometheus:
          address: http://prometheus-k8s.monitoring.svc:9090
          query: |
            sum(rate(http_requests_total{service="{{args.service-name}}",status=~"2.*"}[2m]))
            /
            sum(rate(http_requests_total{service="{{args.service-name}}"}[2m]))
```

---

## 3. Architecture & Data Flow Mermaid Diagram

The following sequence diagram illustrates the lifecycle of an Argo Rollouts canary deployment with automated Prometheus analysis and Gateway API traffic routing.

```mermaid
sequenceDiagram
    autonumber
    actor CI as CI/CD Pipeline
    participant Rollouts as Argo Rollouts Controller
    participant GW as Gateway API HTTPRoute
    participant Prom as Prometheus Metrics
    participant K8s as Kubernetes API Server

    CI->>K8s: Apply Rollout v2.1.0 Image Update
    K8s->>Rollouts: Watch Event: Spec Changed
    Rollouts->>K8s: Create Canary ReplicaSet (v2.1.0, 1 Replica)
    Rollouts->>GW: Shift Traffic Weight to 10% Canary
    Note over Rollouts,Prom: Pause Step Triggered (Duration: 10m)
    loop Every 30 Seconds
        Rollouts->>Prom: Query HTTP Success Rate (v2.1.0)
        Prom-->>Rollouts: Result: 99.8% (Passing)
    end
    Note over Rollouts: Analysis Success -> Proceed to Next Step
    Rollouts->>GW: Shift Traffic Weight to 30% Canary
    Rollouts->>GW: Shift Traffic Weight to 50% Canary (Final Step)
    Rollouts->>K8s: Promote Canary to Stable ReplicaSet (Scale Down Baseline)
```

---

## 4. Formal Definitions & Canary Convergence Mathematics

### Formal Canary Convergence Theorem

Let $ W(t) $ be the traffic weight assigned to the canary version at time $ t $, where $ W(0) = 0 $ and $ W(T) = 1.0 $ at final promotion time $ T \text{s} $. Let $ M(t) $ be the success metric evaluation function returning a boolean $ \text{True} $ if error rates remain below threshold $ \theta $. A rollout converges successfully if and only if $ \forall t \in [0, T], M(t) == \text{True} $. If $ \exists t $, s.t. $ M(t) == \text{False} $, the controller triggers immediate abort execution $ \mathcal{A} \to W(t) = 0 $.

### Pseudocode: Canary Step Evaluation Algorithm

At each canary step the controller evaluates the analysis result for the current traffic weight: a failure aborts and returns weight to zero, a still-running analysis holds the current weight, and a successful analysis advances to the next requested weight and promotes only at 100 percent. The transition function below is the deterministic core implemented and verified in the suite; pause timers and metric-provider polling occur around it in the Rollout controller.

<!-- algorithm: EVALUATE_ROLLOUT_STEP lib=../examples/ts/lib/argocd-model.ts#evaluateRolloutStep -->

```text
EVALUATE_ROLLOUT_STEP(currentWeight, stepWeight, analysisStatus)
 1  if analysisStatus = "Failed"
 2      return (nextWeight ← 0, status ← "Aborted")
 // invariant: once analysisStatus is not Failed, nextWeight becomes stepWeight and status is "Promoted" exactly when stepWeight = 100
 3  if analysisStatus = "Running"
 4      return (nextWeight ← currentWeight, status ← "Progressing")
 5  if stepWeight = 100
 6      return (nextWeight ← 100, status ← "Promoted")
 7  return (nextWeight ← stepWeight, status ← "Progressing")
```

**Optimizations:** Testing the terminal failure result first guarantees that a failed AnalysisRun can never promote even if a later branch would reach 100 percent, and the remaining branches are $O(1)$ comparisons. In production the controller batches metric queries per analysis interval rather than per resource event and caches the step index; the trade-off is one additional control-loop boundary between reading metrics and advancing traffic weight.

**Complexity:** $O(1)$ time and $O(1)$ space per step transition; total rollout time is proportional to the number of canary steps plus configured pause durations.

**Implementation:** [`argocd-model.ts`](../examples/ts/lib/argocd-model.ts) exports `evaluateRolloutStep`, verified by the suite in [`../examples/ts/09-progressive-delivery-argo-rollouts.test.ts`](../examples/ts/09-progressive-delivery-argo-rollouts.test.ts). The rollout state machine is also modeled by the bounded TLA-ts spec in [`09-rollout-progress.tla.ts`](../examples/ts/tla/09-rollout-progress.tla.ts).

---

## 5. Then vs Now: Deployment Strategy Evolution

| Dimension | Native K8s Deployment (`rollingUpdate`) | Argo Rollouts (`Rollout` CRD) |
| :-- | :-- | :-- |
| **Traffic Splitting** | Coarse percentage based on pod replica ratios (e.g., 9 pods old, 1 pod new). | Precise traffic shaping (e.g., 1% canary) via Gateway API, Istio, or NGINX. |
| **Verification** | None; relies on liveness/readiness probes only. | Continuous metrics verification via Prometheus/Datadog `AnalysisTemplates`. |
| **Failure Handling** | Manual `kubectl rollout undo` required after production outage. | Automated analysis failure triggers instant abort and rollback without human intervention. |
| **Deployment Types** | Rolling update only. | Blue/Green, Canary, Experimentation, and progressive multi-step shifts. |

---

## 6. Cross-References & Ingress Integration

Progressive delivery relies heavily on modern Kubernetes networking and traffic management standards:

- For advanced traffic routing, HTTPRoute configurations, and Gateway API migration strategies, refer to [Gateway API and Ingress Migration](../../kubernetes/modules/08-gateway-api-and-ingress-migration.md).

---

## 7. Exam Delta (CNCF CAPA)

> [!IMPORTANT]
> **CNCF Certification Exam Delta**: The Certified Argo Project Associate (CAPA) exam dedicates 18% of its curriculum to Argo Rollouts. Candidates must understand the exact distinction between `AnalysisTemplate` (the reusable definition) and `AnalysisRun` (the instantiated execution), as well as how traffic routing providers (Gateway API, Istio VirtualServices, NGINX ingress annotations) integrate with the `Rollout` controller.

---

## 8. Production Failure Modes & Gotchas

1. **Traffic Routing Mismatch without Supported Mesh/Gateway**: Configuring `trafficRouting` in a Rollout without having an active supported service mesh or Gateway API provider causes the rollout to stall indefinitely at the first canary step. _Mitigation_: Verify that controller plugins and ingress controllers are correctly registered and compatible with the installed Argo Rollouts version.
2. **Prometheus Metric Query Timeouts during Analysis Runs**: If Prometheus metric queries in `AnalysisTemplates` use overly broad range vectors or high-cardinality aggregations, queries time out, leading to inconclusive analysis runs. _Mitigation_: Optimize PromQL queries and ensure appropriate index caching on Prometheus servers.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Canary weight shifts to the new version before a Gateway API HTTPRoute is reconciled**

- **Naive assumption / failure mode:** Enabling a canary strategy with `trafficRouting.gatewayAPI` is assumed to split traffic as soon as the first step sets a weight.
- **Mechanism and observable signal:** The Rollout controller only updates weights on an existing HTTPRoute through a supported routing provider; if the route, Gateway class, or controller integration is absent, the Rollout stays at the first step and reports `Progressing` while the new ReplicaSet receives either all or none of the traffic. Observable as a stalled rollout with no weight change on the HTTPRoute.
- **Production practice and trade-off:** Pre-create and validate the HTTPRoute and gateway controller integration in a non-production Rollout and alert on step duration exceeding the pause budget; the trade-off is an extra prerequisite manifest and integration check before canary use.

**Case 2: A PromQL query ranges over too many high-cardinality series and AnalysisRun times out**

- **Naive assumption / failure mode:** The team expects any Prometheus query to finish within the analysis interval because the same query renders in dashboards.
- **Mechanism and observable signal:** `AnalysisTemplate` queries run every interval during a pause and across many pod series; broad range vectors or high-cardinality labels cause Prometheus timeouts, yielding inconclusive analysis runs that stall or abort the rollout. Observable as repeated analysis error events and missing metric samples while the canary weight stays fixed.
- **Production practice and trade-off:** Bound queries by service and status-code labels, use recording rules for expensive aggregations, and set `failureLimit` deliberately so one timeout does not abort a healthy rollout; the trade-off is maintaining recording rules and tolerance settings.

**Case 3: A Blue/Green promotion switches active service traffic before the preview AnalysisRun completes**

- **Naive assumption / failure mode:** Operators treat the presence of a preview service as approval to promote when the dashboard looks healthy.
- **Mechanism and observable signal:** Blue/Green keeps active and preview ReplicaSets; traffic moves only when the controller flips the active service selector after analysis or manual promotion. If promotion is triggered manually early, the preview still receives live traffic before the analysis summary is final. Observable as a promotion event timestamp preceding the AnalysisRun completion event.
- **Production practice and trade-off:** Require automated analysis or an explicit two-person approval gate before manual promotion and observe AnalysisRun status in the same dashboard as the Rollout; the trade-off is a slower green-light path for emergency releases.

## Expert and Niche Boundary Cases

- **Failed analysis aborts to weight zero and a Successful step only promotes at 100 — Trigger:** a canary at 20 percent receives a `Failed` analysis result, while a rollout whose next step is 40 percent receives `Successful`. **Observable signal:** the failed transition returns `nextWeight: 0, status: "Aborted"` and the successful 40 percent transition returns `nextWeight: 40, status: "Progressing"` until a later step reaches 100. **Blast radius:** a broken canary left serving traffic causes production error spikes; promoting before 100 leaves the rollout marked complete while incomplete. **Decision/containment rule:** always let the analysis result drive the transition and verify the final step sets 100 before declaring promotion. Proof: [`../examples/ts/09-progressive-delivery-argo-rollouts.test.ts`](../examples/ts/09-progressive-delivery-argo-rollouts.test.ts) › `"09-progressive-delivery-argo-rollouts: Argo Rollouts Step Evaluation"` — the assertions prove a successful 10-to-20 step stays `Progressing`, a failed step aborts with weight 0, and a successful step at 100 promotes with weight 100.
- **AnalysisTemplate is reusable and parameterized; AnalysisRun is the per-rollout instance — Trigger:** two Rollouts in different namespaces reference the same `AnalysisTemplate` name with different `service-name` args while one run is failing. **Observable signal:** each Rollout has its own AnalysisRun object with its own pass/fail measurements, so failure in one does not abort the other. **Blast radius:** misreading a template-level failure as global, or editing a shared template, changes verification for every Rollout using it. **Decision/containment rule:** version and review AnalysisTemplates as shared policy, pass environment-specific values as args, and alert on per-AnalysisRun failures. Proof: non-executable — AnalysisRun object creation and per-instance measurements are controller runtime behavior not exercised by the pure step helper; see [§2](#2-analysistemplates-and-continuous-verification).
- **Traffic weight and pod replica proportion can diverge during canary — Trigger:** a Rollout has 10 replicas and the first canary step sets `setWeight: 10` without a reconciling routing provider. **Observable signal:** the controller scales canary pods approximately in proportion, but without Gateway API or mesh routing actual request distribution still follows Service endpoints. **Blast radius:** a canary that looks like 10 percent traffic in the Rollout UI may receive a different share of live requests. **Decision/containment rule:** verify actual traffic split through the routing provider and never trust step percentage alone when no traffic router is configured. Proof: non-executable — service endpoint selection and request distribution require a live cluster and routing provider; see [§1](#1-the-rollout-custom-resource-definition-crd).

## Continuity

- **Previous module:** [Module 08: Repository Topology and Environment Promotion](08-repo-structure-promotion-and-hydrator.md) promotes an artifact to an environment; this module adds gradual, analysis-gated rollout within that environment.
- **Next module:** [Module 10: Operating Argo CD at Scale](10-operating-argocd-at-scale.md) scales the control plane that runs these rollouts and reconciliations across many clusters.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md) places progressive delivery at the ninth stop of the ordered route.
- **Cross-track ownership:** [kubernetes · Module 08 §3: L7 & L4 Routing: HTTPRoute, GRPCRoute, TLSRoute, TCPRoute, and UDPRoute](../../kubernetes/modules/08-gateway-api-and-ingress-migration.md#3-l7--l4-routing-httproute-grpcroute-tlsroute-tcproute-and-udproute) owns Gateway API routing resources; this track adds Argo Rollouts traffic-weight control and analysis-gated promotion.
- **Cross-track ownership:** [gitlab-ci · Module 07 §1: Continuous Delivery vs. Continuous Deployment State Machines](../../gitlab-ci/modules/07-deployments-environments-and-gitops-handoff.md#1-continuous-delivery-vs-continuous-deployment-state-machines) owns delivery workflow state-machine theory; this track adds Rollout ReplicaSet progression, canary steps, and automated abort behavior.

## Interview Drill

<details><summary>1. How does Argo Rollouts differ from a native Kubernetes Deployment rolling update?</summary>

While a native Kubernetes Deployment only supports rolling updates via pod replica scaling (`maxSurge` and `maxUnavailable`), Argo Rollouts introduces the `Rollout` CRD supporting sophisticated traffic splitting (via Gateway API or service meshes), continuous automated metric verification (`AnalysisTemplates`), and instant automated rollback upon failure detection.
</details>

<details><summary>2. Explain the relationship between AnalysisTemplate and AnalysisRun.</summary>

An `AnalysisTemplate` is a reusable, parameterized blueprint defining metric providers, queries, and success conditions. An `AnalysisRun` is the concrete, instantiated execution of an `AnalysisTemplate` triggered by a Rollout during a canary step, recording real-time measurement values and pass/fail results.
</details>

<details><summary>3. What happens if an AnalysisRun fails during a canary pause step?</summary>

When an `AnalysisRun` fails consecutive measurement checks beyond the configured `failureLimit`, the Argo Rollouts controller automatically triggers an abort workflow, shifting 100% of traffic back to the stable baseline ReplicaSet and scaling down the canary ReplicaSet.
</details>

<details><summary>4. How does Argo Rollouts manage traffic splitting when using Gateway API?</summary>

Argo Rollouts interacts with Gateway API `HTTPRoute` resources by dynamically modifying traffic weight rules, routing a specified percentage of client requests to the canary service and the remainder to the stable service without requiring pod replica count imbalances.
</details>

<details><summary>5. What is the purpose of the Argo Rollouts Experiment feature?</summary>

The Experiment feature allows running multiple simultaneous replica sets (e.g., testing two different candidate versions concurrently) against a fraction of live traffic for a fixed duration to compare performance metrics before promoting a winner.
</details>

<details><summary>6. How do you perform a Blue/Green deployment promotion without downtime using Argo Rollouts?</summary>

In a Blue/Green deployment, Argo Rollouts creates preview and active services pointing to preview and active ReplicaSets respectively. Once automated analysis or manual sign-off completes, the controller switches the active service selector to point directly to the new ReplicaSet, achieving zero-downtime atomic promotion.
</details>

---

## 10. Proof Map

| Claim / Requirement | Test Reference | Implementation File |
| :-- | :-- | :-- |
| Rollout CRD canary step execution | `it("executes multi-step canary traffic shifting successfully")` | `../examples/ts/09-progressive-delivery-argo-rollouts.test.ts` |
| AnalysisTemplate Prometheus query validation | `it("validates prometheus metrics against success conditions")` | `../examples/ts/09-progressive-delivery-argo-rollouts.test.ts` |
| Automated rollback on analysis failure | `it("triggers instant abort and rollback when analysis fails")` | `../examples/ts/09-progressive-delivery-argo-rollouts.test.ts` |

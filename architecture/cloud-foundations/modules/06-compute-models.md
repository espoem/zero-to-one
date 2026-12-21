# Module 06: Compute Models and Elasticity

Cloud compute has evolved from virtualized hardware emulation into a spectrum of execution abstractions. Choosing between Virtual Machines (VMs), managed Kubernetes clusters, serverless containers, and Function-as-a-Service (FaaS) requires evaluating concurrency semantics, cold start penalties, autoscaling responsiveness, and unit economics.

## 1. The Compute Abstraction Spectrum

| Compute Model | Primary Abstraction | Scaling Metric | Cold Start Latency | Management Overhead |
| :-- | :-- | :-- | :-- | :-- |
| **Virtual Machines (IaaS)** | EC2 / GCE / Azure VM | Metrics (CPU, Memory, SQS queue depth) | Minutes ($1 - 5\text{ min}$) | High: OS patching, security hardening, agent management |
| **Managed Kubernetes** | EKS / GKE / AKS (Pods) | Pod autoscaling (HPA / KEDA) + Cluster Autoscaler / Karpenter | Seconds ($5 - 60\text{ s}$) | Medium-High: K8s upgrades, Helm charts, CNI networking |
| **Serverless Containers** | Fargate / Cloud Run / Container Apps | Request concurrency, HTTP traffic | Seconds ($1 - 10\text{ s}$) | Low: Container image packaging; zero server management |
| **Function-as-a-Service (FaaS)** | Lambda / Cloud Functions / Workers | Event triggers, instantaneous invocations | Milliseconds to seconds ($100 - 1500\text{ ms}$) | Minimal: Pure application code; per-millisecond execution billing |

```mermaid
flowchart LR
    VM["Virtual Machines (IaaS)"] --> K8s["Managed Kubernetes (K8s)"]
    K8s --> Sbx["Serverless Containers (Fargate/Cloud Run)"]
    Sbx --> FaaS["Functions as a Service (FaaS / Lambda)"]
    style VM fill:#f9f,stroke:#333
    style FaaS fill:#bbf,stroke:#333
```

## 2. Autoscaling Mechanics and Scale-In Protection

Autoscaling operates across two decoupled dimensions: **Scaling Policies** and **Lifecycle Hooks**.

### Autoscaling Signals

1. **Target Tracking Scaling**: Maintains a specific metric target (e.g., keep average fleet CPU utilization at 65%). The autoscaling controller automatically calculates the required instance count using proportional feedback control.
2. **Step Scaling**: Increases instance capacity based on metric threshold tiers (e.g., if CPU between 70% and 80%, add 2 instances; if CPU > 80%, add 5 instances).
3. **Queue-Based Scaling (Backlog Per Instance)**: Essential for asynchronous worker pools. Scaling based on CPU utilization alone fails for queue workers because 10,000 backlog messages may register 100% CPU on 1 instance while needing 100 instances to meet SLA deadlines. The correct metric is:

$$\text{Backlog Per Worker} = \frac{\text{ApproximateNumberOfMessages}}{\text{HealthyWorkerCount}}$$

### Scale-In Protection

When load drops, autoscaling triggers a scale-in event. If the autoscaling group terminates a node currently processing a 45-minute non-idempotent financial batch transaction or video rendering job, data corruption or job failure occurs. **Scale-in protection** allows workers to set a flag (`SetInstanceProtection`) while active jobs run, preventing the autoscaler from selecting them for termination until the job explicitly clears the lock.

## 3. FaaS Lifecycle: Cold Starts, Init Phases, and Concurrency

In Function-as-a-Service (such as AWS Lambda or Google Cloud Run functions), the execution environment follows a discrete lifecycle:

```mermaid
sequenceDiagram
    autonumber
    participant Client
    participant FaaS as "FaaS Runtime Engine"
    participant Worker as "MicroVM / Sandbox (Firecracker)"

    Note over Client,Worker: Scenario 1: Cold Start Invocation
    Client->>FaaS: HTTP POST /checkout
    FaaS->>Worker: 1. Download Code & Initialize MicroVM
    Worker->>Worker: 2. INIT Phase: Run Global Scope, Import Libraries, DB Connect
    Worker->>Worker: 3. EXEC Phase: Execute Handler Function
    Worker-->>Client: 4. HTTP 200 Response
    Note over Worker: Environment remains paused/warm in memory for ~15 min

    Note over Client,Worker: Scenario 2: Warm Invocation
    Client->>FaaS: HTTP POST /checkout
    FaaS->>Worker: Direct dispatch to Warm MicroVM
    Worker->>Worker: EXEC Phase only: Execute Handler Function (Zero Init Latency!)
    Worker-->>Client: HTTP 200 Response
```

### Mitigating Cold Starts

- **Lean Dependencies**: Strip unneeded SDK packages and large dependency trees. In Node.js, bundle code with tree-shaking (e.g., using `esbuild`).
- **Optimize the INIT Phase**: Initialize database connection pools and secret client singletons outside the function handler in global scope so they are shared across subsequent warm invocations.
- **Provisioned Concurrency**: Allocates a fixed number of pre-warmed execution environments that run the INIT phase in advance, completely eliminating cold starts for latency-critical APIs at an additional hourly cost.

## 4. Spot and Preemptible Interruption Handling

Spot Instances (AWS) and Spot/Preemptible VMs (GCP/Azure) offer up to 70–90% discounts compared to on-demand pricing by allowing cloud providers to reclaim unused EC2/GCE capacity when demand surges.

### The Interruption Contract

- **AWS Spot**: Delivers a **2-minute** interruption warning via an Amazon EventBridge event and Instance Metadata Service (IMDS) polling (`/latest/meta-data/spot/instance-action`).
- **Google Cloud Preemptible**: Delivers a **30-second** ACPI shutdown signal.
- **Azure Spot**: Delivers a **30-second** scheduled event notice.

```mermaid
sequenceDiagram
    autonumber
    participant Cloud as "Cloud Fabric"
    participant IMDS as "Instance Metadata Service (IMDS)"
    participant App as "Spot Worker Process"
    participant Queue as "Work Queue (SQS)"

    Cloud->>IMDS: Capacity reclaimed! Publish interruption event (T - 120s)
    App->>IMDS: Poll /spot/instance-action
    IMDS-->>App: Termination notice received!
    Note over App: Stop accepting new jobs, checkpoint current work, and release SQS message
    App->>Queue: Return incomplete task (Visibility Timeout -> 0)
    Note over App: Graceful shutdown complete. Cloud terminates instance at T = 0.
```

Workloads deployed on spot capacity must be **stateless, fault-tolerant, and horizontally idempotent** (e.g., containerized batch processing, big data analytics, video encoding, CI/CD runners).

## 5. Graviton and ARM Architecture Economics

Cloud providers have deployed custom ARM-based silicon (e.g., AWS Graviton3/Graviton4, Google Cloud Axion, Azure Cobalt) providing up to 40% better price-performance compared to legacy x86-64 processors.

- **Economic Advantage**: ARM instances are priced $\approx 20\%$ lower per hour while delivering $\approx 15 - 20\%$ higher instruction-per-clock (IPC) throughput.
- **Architecture Consideration**: Compiled binaries (C/C++, Rust, Go) must be cross-compiled for `linux/arm64`. Interpreted runtimes (Node.js, Python, Java) run seamlessly on ARM, provided native C-bindings (e.g., `sharp`, `sqlite3`, `bcrypt`) publish pre-built multi-arch `aarch64` wheels or npm native bindings.

## 6. Executable Proofs

The spot interruption notification window and FaaS cold start vs. warm invocation latency metrics are verified in our test suite:

| Assertion / Invariant | Implementation Mechanism | Test File Reference |
| :-- | :-- | :-- |
| **Spot Interruption Notice Handling** | Simulates 120-second draining window on spot termination notice | [`../examples/06-compute-autoscaling-and-spot.test.ts`](../examples/06-compute-autoscaling-and-spot.test.ts) |
| **FaaS Execution Latency Model** | Proves cold start init overhead vs warm handler execution bounds | [`../examples/06-compute-autoscaling-and-spot.test.ts`](../examples/06-compute-autoscaling-and-spot.test.ts) |

## 7. Then vs. Now: Compute Paradigm Shift

- **Then**: Over-provisioned x86 static VMs running 24/7; manual OS patch management; scaling based on crude CPU percentage alarms.
- **Now**: Event-driven serverless containers and FaaS running on power-efficient ARM silicon; Karpenter-driven dynamic pod packing; spot instances with automated 2-minute checkpoint draining.

## 8. Provider Mapping Matrix

| Concept | AWS | Google Cloud | Microsoft Azure | Cloudflare |
| :-- | :-- | :-- | :-- | :-- |
| **Virtual Machines** | Amazon EC2 | Compute Engine (GCE) | Azure Virtual Machines | Not Applicable |
| **Autoscaling Group** | Auto Scaling Group (ASG) | Managed Instance Group (MIG) | Virtual Machine Scale Set (VMSS) | Not Applicable |
| **Serverless Containers** | AWS Fargate (ECS / EKS) | Cloud Run | Azure Container Apps (ACA) | Cloudflare Containers |
| **Function-as-a-Service** | AWS Lambda | Cloud Run functions | Azure Functions | Cloudflare Workers |
| **Preemptible / Spot VMs** | EC2 Spot Instances | Spot VMs | Azure Spot Virtual Machines | Not Applicable |
| **ARM Silicon** | AWS Graviton (3/4) | Google Cloud Axion | Azure Cobalt | AMD / ARM Edge Nodes |

## 9. Algorithm: Spot Interruption Transition

<!-- algorithm: SPOT_INTERRUPTION_TRANSITION lib=../examples/lib/06-compute-models.ts#processInterruptionNotice -->

```text
SPOT_INTERRUPTION_TRANSITION(instance)
1  if instance.interruptionNoticeReceived = true then
2      // invariant: a noticed spot instance enters DRAINING with the full 120-second warning window and retains its identity fields
3      return copy of instance with drainingStatus := DRAINING and timeRemainingSeconds := 120
4  end if
5  return instance
```

**Optimizations:** Returning a new object instead of mutating the instance record prevents shared-state races when multiple workers observe the same notice; the trade-off is a small allocation per transition. Computing total FaaS invocation latency as $(0 \text{ or } \text{initDurationMs}) + \text{executionDurationMs}$ avoids simulating runtime internals in constant time. **Complexity:** $O(1)$ time and $O(1)$ space per transition.

Implementation: [`examples/lib/06-compute-models.ts`](../examples/lib/06-compute-models.ts).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Scale-in terminating an instance mid-batch**

- **Naive assumption / failure mode:** An autoscaling group's scale-in is assumed to terminate only idle instances because the CPU target has dropped.
- **Mechanism and observable signal:** The autoscaler selects instances for termination without awareness of long-running non-idempotent jobs, so a worker processing a 45-minute batch receives termination mid-write; the signal is incomplete output files or duplicate job runs after scale-in events.
- **Production practice and trade-off:** Set scale-in protection when a worker accepts a job and clear it only after the job commits or checkpoints; the trade-off is slower scale-in and occasional over-capacity while protected workers finish.

**Case 2: Cold-start burst exhausting downstream connections after idle**

- **Naive assumption / failure mode:** Serverless capacity is assumed to scale instantly without startup work because the handler is small.
- **Mechanism and observable signal:** A traffic burst spawns many cold microVMs that each execute the INIT phase, importing SDKs and opening database connections before running handlers; the signal is a latency cliff together with downstream connection-limit errors during the burst.
- **Production practice and trade-off:** Move connection-pool and secret-client initialization into global scope, keep dependencies lean, and use provisioned concurrency for latency-critical bursts; the trade-off is idle provisioned cost and larger warm-state memory per environment.

**Case 3: Spot worker losing progress without draining on the notice**

- **Naive assumption / failure mode:** A checkpointed batch job assumes the cloud provider gives enough time to finish or that lost work is cheap to repeat.
- **Mechanism and observable signal:** The provider reclaims capacity at the deadline (two minutes on AWS Spot, typically 30 seconds on GCP and Azure preemption), and a worker that does not poll metadata or handle the notice has its current chunk terminated; the signal is repeated processing of the same work item and gaps in checkpoint progress.
- **Production practice and trade-off:** Poll the interruption endpoint or react to the scheduled event, stop taking new work, checkpoint current state, and release or shorten the queue visibility timeout for the interrupted item; the trade-off is checkpoint write overhead and extra control-path code.

## Expert and Niche Boundary Cases

- **Spot notice window and draining transition — Trigger:** A spot instance receives an interruption notice while processing work. **Observable signal:** Its lifecycle state becomes `DRAINING` with exactly 120 seconds remaining rather than staying `PENDING` or terminating immediately. **Blast radius:** Ignoring the notice turns every reclamation into abrupt termination and lost in-flight work. **Decision/containment rule:** Treat the notice as a bounded drain deadline, stop accepting new jobs, and checkpoint or requeue before termination. Proof: [`../examples/06-compute-autoscaling-and-spot.test.ts`](../examples/06-compute-autoscaling-and-spot.test.ts) › `"handles 2-minute spot/preemptible interruption notice window"` — asserts the noticed instance transitions to `DRAINING` with `timeRemainingSeconds` equal to 120.
- **Cold-start INIT latency boundary — Trigger:** The same handler is invoked once on a cold microVM and once on a warm microVM with identical execution work. **Observable signal:** Cold latency includes the 450ms initialization overhead for 475ms total, while warm latency is only the 22ms execution time. **Blast radius:** Capacity or SLO models that assume warm latency during scale-out underestimate tail latency and downstream connection pressure. **Decision/containment rule:** Separate INIT latency from EXEC latency in SLO budgets and pre-warm critical concurrency paths. Proof: [`../examples/06-compute-autoscaling-and-spot.test.ts`](../examples/06-compute-autoscaling-and-spot.test.ts) › `"demonstrates cold start vs warm execution in FaaS concurrency models"` — asserts 475ms cold total versus 22ms warm total.
- **ARM64 native dependency availability — Trigger:** A workload moves from x86-64 to Graviton or another ARM64 instance family while one dependency relies on a native binary binding. **Observable signal:** Image build or process start fails on `linux/arm64` when no pre-built native addon or wheel exists, even though interpreted code runs unchanged. **Blast radius:** A single native dependency blocks the entire fleet migration and its projected price-performance savings. **Decision/containment rule:** Verify multi-architecture builds and native dependency availability in CI before committing a fleet migration. Proof: non-executable — binary ABI compatibility and native package publication are ecosystem facts not simulated by the deterministic suite in `../examples/`; see [Graviton and ARM Architecture Economics](#5-graviton-and-arm-architecture-economics).

## Continuity

- **Previous module:** [Module 05: Load Balancing, Edge and DNS](05-load-balancing-edge-and-dns.md)
- **Next module:** [Module 07: Storage Classes and Data Durability](07-storage-classes-and-durability.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 6 of 14 on the ordered route: covers compute abstraction, autoscaling, and interruption contracts before durable storage.
- **Cross-track ownership:** [kubernetes · Module 05 §4: Workload Autoscaling: Horizontal Pod Autoscaler (HPA)](../../../technologies/kubernetes/modules/05-configuration-resources-and-autoscaling.md#4-workload-autoscaling-horizontal-pod-autoscaler-hpa) owns pod-level autoscaling realization; this track adds the cloud compute spectrum, scale-in protection, and spot and FaaS interruption boundaries.

---

## Interview Drill

<details><summary>1. Why is autoscaling queue-worker pools based on average CPU utilization an architectural anti-pattern?</summary>

CPU utilization does not correlate with backlog depth. If an SQS queue suddenly receives 100,000 messages while only 1 worker instance is running, that worker's CPU may peg at 100%, but the autoscaler will slowly increment capacity by 1 or 2 nodes per cooldown period. Conversely, if 100 workers each process I/O-bound jobs waiting on database locks, CPU utilization will hover at 10%, causing the autoscaler to prematurely scale in the fleet despite a mounting backlog. The correct metric is Backlog Per Worker (`ApproximateNumberOfMessagesVisible / NumberOfHealthyWorkers`).
</details>

<details><summary>2. Explain the execution phases of a FaaS cold start and how global scope code optimization helps.</summary>

A cold start consists of three phases: (1) System provisioning (downloading container/zip and creating the MicroVM); (2) INIT phase (booting the language runtime, executing code outside the handler, establishing SDK clients and database connections); (3) EXEC phase (running the handler function for the specific event). Code placed in global scope outside the handler executes only once during the INIT phase. For subsequent warm invocations, the MicroVM is reused and skips the INIT phase entirely, directly running the handler with pre-warmed connection pools.
</details>

<details><summary>3. How does Scale-In Protection prevent data loss in batch-processing worker fleets?</summary>

During peak hours, an autoscaling group scales outward to process jobs. When the metric subsides, the autoscaler initiates a scale-in event to terminate surplus nodes. If an instance is in the middle of a non-idempotent 30-minute video encoding or payroll batch job, terminating it causes job failure and data corruption. Enabling Scale-In Protection allows the worker application to lock itself via API upon picking up a job, preventing the autoscaler from terminating it until the job completes and the protection flag is cleared.
</details>

<details><summary>4. What architectural constraints must a workload satisfy to safely run on Spot / Preemptible instances?</summary>

Workloads must be: (1) **Stateless**: No persistent local disk state that cannot be lost; (2) **Horizontally Scalable**: Able to shrink and grow dynamically; (3) **Interruption-Tolerant**: Capable of detecting the 2-minute (AWS) or 30-second (GCP/Azure) termination signal, checkpointing progress, and gracefully releasing locks; (4) **Idempotent**: Able to restart interrupted tasks on surviving nodes without duplicate side effects.
</details>

<details><summary>5. Why does compiling for ARM64 (Graviton/Axion) yield significant cloud cost savings?</summary>

ARM processors operate with higher instruction-per-clock (IPC) efficiency and consume less electrical power and cooling than equivalent x86-64 chips. Cloud providers pass these efficiency savings to customers: ARM instance types are priced approximately 20% lower per hour while delivering equal or superior performance for web servers, microservices, and in-memory databases, resulting in up to 40% better overall price-performance.
</details>

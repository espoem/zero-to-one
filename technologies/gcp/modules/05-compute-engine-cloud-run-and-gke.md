# Module 05: Compute Engine, Cloud Run, and GKE

Google Cloud's compute portfolio spans infrastructure-as-a-service (Compute Engine virtual machines and Managed Instance Groups), container-native serverless microservices (Cloud Run services and jobs), and enterprise orchestration (Google Kubernetes Engine). Understanding the underlying CPU scheduling mechanics, autohealing vs load balancing health check boundaries, Spot VM preemption dynamics, and Cloud Run request-based vs instance-based concurrency models is required to build cost-efficient, resilient compute architectures.

---

## 1. Compute Engine Architecture & Machine Families

Compute Engine delivers virtual machines running on Google's globally distributed physical infrastructure, virtualized through the KVM-based hypervisor and accelerated by Titanium system-on-chip (SoC) offload engines.

```mermaid
flowchart TD
    Workload["Workload Architecture Requirements"] --> WorkloadType{"Primary Computational Bottleneck?"}

    WorkloadType -- "General Web / Balanced Services" --> GenFam["General-Purpose Family<br>(E2, N2, N2D, N4, C3, C3D)"]
    WorkloadType -- "Compute-Intensive / HPC / Batch" --> CompFam["Compute-Optimized Family<br>(C2, C2D)"]
    WorkloadType -- "Large In-Memory DBs / SAP HANA" --> MemFam["Memory-Optimized Family<br>(M1, M2, M3)"]
    WorkloadType -- "AI / LLM Training & Inference" --> AccFam["Accelerator-Optimized Family<br>(A2, A3, G2 with NVIDIA H100/L4 GPUs)"]

    GenFam --> E2Cost["E2: Cost-optimized dynamic vCPU resource sharing"]
    GenFam --> N2Perf["N2/N4: Enterprise general workloads (Intel Xeon / Emerald Rapids)"]
    GenFam --> C3Titanium["C3: Titanium offload engine + DDR5 + Hyperdisk"]
```

### Machine Family Taxonomy

Google Cloud categorizes Compute Engine instance types into distinct engineering tiers:

| Machine Family | Target Workloads | Underlying Hardware | Memory-to-vCPU Ratio | Key Architectural Features |
| --- | --- | --- | --- | --- |
| **E2 (Cost-Optimized)** | Development environments, lightweight web servers, internal tools. | Dynamic resource scheduling across Intel and AMD chips. | 1:1, 1:2, 1:4, 1:8, or custom. | Zero sustained use discounts (SUDs); low-cost burstable vCPUs; no local SSDs or GPUs. |
| **N2 / N2D (General-Purpose)** | Enterprise web backends, databases, microservices. | Intel Xeon Ice Lake (N2) / AMD EPYC Milan (N2D). | Typically 4 GB to 8 GB per vCPU; custom shapes supported. | Predictable performance; supports Local SSDs and confidential compute encryption. |
| **C3 / C3D (High-Performance)** | High-throughput web applications, container hosts. | Intel 4th Gen Xeon Scalable + Google Titanium SoC. | 2 GB, 4 GB, or 8 GB per vCPU. | Offloads virtualization and networking to Titanium ASICs; native Google Hyperdisk support (up to 500k IOPS). |
| **C2 / C2D (Compute-Optimized)** | High-Performance Computing (HPC), gaming, video encoding. | Intel Cascade Lake (up to 3.8 GHz all-core turbo). | 4 GB per vCPU. | Optimized for single-threaded throughput; non-uniform memory access (NUMA) architecture. |
| **M2 / M3 (Memory-Optimized)** | SAP HANA, large in-memory caching engines, heavy OLAP. | Intel Xeon Platinum (up to 416 vCPUs). | Up to 28 GB per vCPU (up to 12 TB RAM per VM). | Highest memory density in Google Cloud; certified for enterprise mission-critical databases. |
| **A3 / G2 (Accelerator)** | Generative AI, transformer LLMs, real-time graphics. | NVIDIA H100 (A3) or NVIDIA L4 (G2). | Scaled memory matching GPU tensor requirements. | GPUDirect RDMA with 3.2 Tbps inter-node networking for massive distributed training. |

---

## 2. Managed Instance Groups (MIGs): Autoscaling and Autohealing

A Managed Instance Group (MIG) provisions and maintains a pool of identical Compute Engine virtual machines created from a common **Instance Template**. MIGs operate in either a single zone (**Zonal MIG**) or distributed evenly across multiple zones within a region (**Regional MIG**).

```mermaid
flowchart TD
    subgraph RegionalMIG["Regional Managed Instance Group (Region: us-central1)"]
        direction TB

        subgraph ZoneA["Zone: us-central1-a"]
            VmA1["VM: worker-a1"]
            VmA2["VM: worker-a2"]
        end

        subgraph ZoneB["Zone: us-central1-b"]
            VmB1["VM: worker-b1"]
            VmB2["VM: worker-b2"]
        end

        subgraph ZoneC["Zone: us-central1-c"]
            VmC1["VM: worker-c1"]
            VmC2["VM: worker-c2"]
        end
    end

    Autoscaler["MIG Autoscaler<br>(CPU Target: 70%, Cloud Monitoring Signal)"] --> RegionalMIG
    Autohealer["Autohealing Health Check<br>(Path: /healthz on port 8080)"] --> RegionalMIG

    Autohealer -- "3 Consecutive Health Check Failures" --> RecreateAction["Recreate Instance in Same Zone with Fresh Disk"]
    Autoscaler -- "Average CPU > 70%" --> ScaleOut["Scale Out (+2 VMs Distributed across Zones)"]
    Autoscaler -- "Average CPU < 30%" --> ScaleIn["Scale In (-1 VM Gracefully Drained)"]
```

### Autohealing vs Load Balancing Health Checks

A critical architectural distinction exists between health checks configured for **Load Balancing** versus health checks configured for **MIG Autohealing**:

```mermaid
flowchart LR
    subgraph LBCheck["Load Balancing Health Check"]
        LBAction["Action upon failure:<br>TEMPORARILY REMOVE VM from backend pool.<br>Existing connections drain; ZERO mutations to VM state."]
    end

    subgraph AutohealCheck["MIG Autohealing Health Check"]
        AHAction["Action upon failure:<br>TERMINATE and RECREATE the VM instance.<br>Root disk is wiped; fresh instance template applied."]
    end
```

> [!CAUTION]
> **The Common Autohealing Death Spiral**: If an application service takes 90 seconds to initialize its database connection pool upon VM boot, and the MIG Autohealing health check is configured with `initialDelaySec = 30`, the autohealer will declare the VM unhealthy before it finishes booting. The autohealer will terminate the VM and spawn a replacement, which also fails at second 30. This creates an infinite crash loop ("death spiral") that destroys the entire compute fleet. Always set `initialDelaySec` comfortably higher than the maximum worst-case application initialization time.

### Rolling Update Strategies: Proactive vs Opportunistic

When an engineering team updates an Instance Template to deploy new software versions, the MIG manages replacement according to its update policy:

1. **Proactive Update**: The MIG immediately begins replacing instances automatically to achieve the target version.
   - `maxSurge`: The maximum number of extra instances the group can provision above the target size during the rollout (e.g., `maxSurge = 3` on a 10-node group allows up to 13 active VMs).
   - `maxUnavailable`: The maximum number of instances that can be offline simultaneously during the update (e.g., `maxUnavailable = 0` guarantees zero capacity degradation during deployments).
2. **Opportunistic Update**: The MIG **never proactively replaces running VMs**. The new instance template is applied only when instances are recreated due to autohealing or when the autoscaler expands the group.

---

## 3. Spot VMs and Preemption Mechanics

**Spot VMs** are Compute Engine instances provisioned from surplus Google Cloud physical capacity at discounts of 60% to 91% compared to standard on-demand pricing.

```mermaid
sequenceDiagram
    autonumber
    participant GoogleCloud as Google Cloud Infrastructure Scheduler
    participant SpotVM as Spot VM (Batch Transcoding Worker)
    participant CloudStorage as Cloud Storage / Pub/Sub State Store

    GoogleCloud->>GoogleCloud: Surge in on-demand customer demand detected
    GoogleCloud->>SpotVM: Emit ACPI G2 Soft-Off signal + Preemption Notice (30s Countdown)
    SpotVM->>SpotVM: Signal catch script intercepts SIGTERM / ACPI event
    SpotVM->>CloudStorage: Flush in-memory checkpoint and intermediate state
    SpotVM->>SpotVM: Acknowledge shutdown or let 30s timeout expire
    GoogleCloud->>SpotVM: Hard ACPI Power Off (VM stopped or terminated)
```

### Architectural Constraints of Spot VMs

1. **Preemption Notice**: Google provides exactly **30 seconds** of advance notice via an ACPI G2 soft-off signal and metadata server query before reclaiming the instance. Workloads must catch this signal and flush state to Cloud Storage or a distributed database within 30 seconds.
2. **Zero SLA**: Spot VMs have **no availability SLA**. Google Cloud provides zero guarantee regarding when or for how long surplus capacity will be available in any given zone.
3. **Graceful Handling in MIGs**: Regional MIGs can be configured with Spot VMs. When Google preempts an instance, the regional MIG automatically attempts to provision a replacement instance in another zone where surplus capacity still exists.
4. **Ideal Workloads**: Stateless web tiers behind load balancers, batch video transcoding, genomic sequencing, CI/CD test runners, and fault-tolerant distributed compute frameworks (Apache Spark, Ray).

---

## 4. Cloud Run: Serverless Container Architecture

Google Cloud Run is a fully managed serverless execution environment that runs arbitrary container images (built on any language or runtime) that listen for HTTP requests or CloudEvent messages.

```mermaid
flowchart TD
    ClientReq["Incoming HTTP / Eventarc Requests"] --> GfeEdge["Google Front End (GFE) / Serverless Load Balancer"]
    GfeEdge --> CloudRunProxy["Cloud Run Autoscaling Controller"]

    CloudRunProxy --> ContainerInstance1["Container Instance 1<br>(Active: 42 concurrent streams)"]
    CloudRunProxy --> ContainerInstance2["Container Instance 2<br>(Active: 80 concurrent streams - FULL)"]
    CloudRunProxy --> NewContainer["Container Instance 3 (Spun up dynamically in < 500ms)"]

    subgraph ContainerInternals["Container Instance Execution Environment"]
        Vcpu["vCPU Allocation: 1 to 8 vCPUs"]
        Ram["Memory Allocation: 512 MiB to 32 GiB"]
        Mode["Billing Mode:<br>Request-Based (Throttled between requests)<br>OR Instance-Based (Always allocated)"]
    end
```

### Request-Based vs Instance-Based Billing ("CPU Always Allocated")

A fundamental architectural choice in Cloud Run configuration governs how CPU cycles are provisioned and charged:

```mermaid
flowchart LR
    subgraph RequestBased["Request-Based Billing (Default)"]
        direction TB
        RB1["CPU allocated ONLY while an HTTP request is in-flight."]
        RB2["Zero cost when idle (scales to 0)."]
        RB3["Background threads are THROTTLED to near zero when idle."]
    end

    subgraph InstanceBased["Instance-Based Billing (CPU Always Allocated)"]
        direction TB
        IB1["CPU allocated for the ENTIRE container lifecycle."]
        IB2["Billed continuously while container instance is alive."]
        IB3["Background threads, cron jobs, and goroutines run freely."]
    end
```

### The Background Work Throttling Trap

In standard request-based billing, as soon as your web server finishes sending the HTTP response headers and body, **Cloud Run throttles the container's CPU allocation to near-zero**.

```typescript
// ANTI-PATTERN in Cloud Run (Request-Based Billing):
app.post('/api/orders', async (req, res) => {
  const order = await saveOrderToDatabase(req.body);

  // Send immediate HTTP response to client
  res.status(201).json({ status: 'success', orderId: order.id });

  // DANGER: Background work executed after response is sent!
  // In request-based billing, CPU is throttled immediately upon sending response.
  // This background analytics call will FREEZE and may never complete!
  sendAsyncAnalytics(order);
  generatePdfInvoice(order);
});
```

To resolve this issue:

- Wait for all asynchronous promises to settle before sending the HTTP response.
- Delegate background processing to Cloud Tasks, Pub/Sub, or Cloud Run Jobs.
- Or deploy the service with **`--no-cpu-throttling`** (Instance-based billing).

### Concurrency Tuning and Scale-to-Zero

Unlike AWS Lambda (where each microVM processes strictly **one request at a time**, requiring 100 concurrent Lambda instances for 100 concurrent requests), Cloud Run features **configurable concurrency**:

$$\text{Instances Required} = \left\lceil \frac{\text{Total Active Concurrent Requests}}{\text{Concurrency Target}} \right\rceil$$

1. **Default Concurrency**: **80 concurrent requests** per container instance (configurable from 1 to 1,000).
2. **Cold Starts & Min Instances**: When traffic drops to zero, Cloud Run scales active container instances to 0, eliminating idle costs. Setting `--min-instances=2` keeps two container instances permanently warm and ready, eliminating cold starts for latency-sensitive applications.
3. **Cloud Run Jobs**: Designed for run-to-completion batch workloads (data migration, report generation) that execute tasks in parallel until completion, supporting runtimes of up to 24 hours.

### Cloud Run Instance Scaling Procedure

The autoscaling clamp is implemented as `CloudRunExecutionSimulator.calculateRequiredInstances` in [`../examples/lib/gcp-models.ts`](../examples/lib/gcp-models.ts) and verified by the suite in `../examples/05-bigquery-and-cloudrun.test.ts`.

<!-- algorithm: CLOUD_RUN_SCALE_INSTANCES lib=../examples/lib/gcp-models.ts#CloudRunExecutionSimulator -->

```text
CLOUD_RUN_SCALE_INSTANCES(activeRequests, config)
 1  if activeRequests = 0
 2      return config.minInstances                  // invariant: idle traffic never scales below minInstances
 3  needed <- CEIL(activeRequests / config.concurrency)   // invariant: needed containers each accept at most concurrency requests
 4  if needed < config.minInstances
 5      return config.minInstances                  // warm floor absorbs cold starts
 6  if needed > config.maxInstances
 7      return config.maxInstances                  // hard ceiling protects downstream quotas and cost
 8  return needed                                   // invariant: minInstances <= result <= maxInstances
```

**Complexity:** $O(1)$ time and $O(1)$ space per scaling decision.

**Optimizations:** Combining the floor and ceiling clamps into one expression avoids branching and makes the `minInstances <= result <= maxInstances` invariant explicit; the trade-off is that when active requests exceed `maxInstances * concurrency`, excess requests wait or fail rather than triggering more containers, so max-instances and concurrency must be tuned together.

### Build and Deploy with Cloud Build

Cloud Build runs a list of steps. Each step is a container, and all steps share the directory `/workspace`. A step without `waitFor` waits for **all earlier steps**. A step with `waitFor: ['-']` starts at once, and a list of ids waits only for those steps.

```yaml
# cloudbuild.yaml: build, test and store the image with provenance
steps:
  - id: test
    name: node:26-slim
    entrypoint: npm
    args: [run, verify] # installs the packages and runs the tests
  - id: build
    name: gcr.io/cloud-builders/docker
    args: [build, -t, 'europe-west1-docker.pkg.dev/$PROJECT_ID/apps/orders:$COMMIT_SHA', .]
    # No waitFor: the build waits for the test, because both use the files in /workspace.
images:
  - europe-west1-docker.pkg.dev/$PROJECT_ID/apps/orders:$COMMIT_SHA
serviceAccount: projects/$PROJECT_ID/serviceAccounts/build-orders@$PROJECT_ID.iam.gserviceaccount.com
options:
  logging: CLOUD_LOGGING_ONLY
  requestedVerifyOption: VERIFIED
timeout: 900s
```

```bash
# A separate step of the release, with another identity. The digest names exactly the image that this build produced.
gcloud run deploy orders --region europe-west1 \
  --image "europe-west1-docker.pkg.dev/$PROJECT_ID/apps/orders@$DIGEST"
```

The configuration was checked against the documentation on 2026-12-26 but was not run, because a run needs a Google Cloud project.

- **`images` pushes only after all steps succeeded.** A `gcloud run deploy` step in the same build does not find the new image. A `docker push` step makes the image available earlier. If it replaces the `images` field, Cloud Build generates no provenance. The documentation allows both together, but the image from `images` is still stored only at the end, so a deploy step inside the build cannot wait for the verified result. For this reason the example deploys separately. Binary Authorization can then require the attestation ([Module 08](08-observability-sre-and-vpc-service-controls.md)).
- **Name the service account.** New projects use the Compute Engine default service account for builds by default. Older projects can still use the legacy Cloud Build account. A build with its own service account must also say where the logs go, here `CLOUD_LOGGING_ONLY`.
- **Separate the right to build from the right to deploy.** A new revision needs `roles/run.developer` and the right to act as the runtime service account. `roles/run.admin` is necessary only when the deployment also changes who may call the service, for example with `--allow-unauthenticated`. Grant `roles/iam.serviceAccountUser` on that one service account and not on the project.
- **Pull requests from outside need a comment.** With the comment control `COMMENTS_ENABLED_FOR_EXTERNAL_CONTRIBUTORS_ONLY`, a build of a foreign pull request starts only after a person with write access writes `/gcbrun`. Without this control, unknown code runs with the service account of the build.
- **The default timeout is 60 minutes** for the whole build, and the maximum is 24 hours.

Sources: [build step order](https://docs.cloud.google.com/build/docs/configuring-builds/configure-build-step-order), [build provenance](https://docs.cloud.google.com/build/docs/securing-builds/generate-validate-build-provenance), [change of the default service account](https://docs.cloud.google.com/build/docs/cloud-build-service-account-updates), [deployment to Cloud Run](https://docs.cloud.google.com/build/docs/deploy-containerized-application-cloud-run). _Optional reading:_ the general theory of pipelines and provenance is in [gitlab-ci](../../gitlab-ci/README.md).

---

## 5. Google Kubernetes Engine (GKE): Autopilot vs Standard

Google Kubernetes Engine (GKE) is the premier enterprise managed container platform, built by the original creators of Kubernetes. GKE offers two operational modes:

```mermaid
flowchart TD
    GkeChoice["Workload Orchestration Strategy"] --> ModeChoice{"Operational Responsibility Preference?"}

    ModeChoice -- "Full Automation / Pay per Pod / No Node Management" --> GkeAutopilot["GKE Autopilot<br>(Google manages nodes, OS, security, scaling, SLA)"]
    ModeChoice -- "Full Control / Custom OS / Hardware Customization" --> GkeStandard["GKE Standard<br>(Customer manages node pools, instance types, upgrades)"]

    GkeAutopilot --> AutoPricing["Billing: Pay strictly for Pod vCPU/Memory requested"]
    GkeStandard --> StdPricing["Billing: Pay for underlying Compute Engine VM nodes"]
```

### Comparative Analysis: Autopilot vs Standard

| Architectural Dimension | GKE Autopilot (Recommended) | GKE Standard |
| --- | --- | --- |
| **Node Management** | Fully managed by Google; nodes are invisible in Compute Engine console. | Customer configures, manages, scales, and repairs node pools. |
| **Billing Model** | Billed strictly for the CPU, memory, and ephemeral storage **requested by running Pods**. | Billed for the **underlying Compute Engine VM instances**, whether idle or fully utilized. |
| **Security Hardening** | Enforces industry-standard security baselines by default (Shielded GKE nodes, restricted Linux capabilities, no privileged pods). | Customer configures Pod Security Standards, node OS images, and kernel parameters. |
| **SLA Guarantee** | **99.95% SLA** for multi-zonal/regional control plane and **99.9% SLA** on Pod availability. | 99.95% SLA for regional control plane; customer responsible for node availability. |
| **DaemonSets & Kernels** | Restricted; custom kernel modules and host root access disallowed. | Full control; custom daemonsets, kernel drivers, and host path mounts permitted. |

---

## 6. Stateful Managed Instance Groups (Stateful MIGs)

While standard Managed Instance Groups are designed for stateless horizontal autoscaling where any instance can be terminated and replaced interchangeably, certain legacy databases, stateful microservices, and Kafka/ZooKeeper clusters require stable identities.

**Stateful MIGs** allow architecture teams to maintain persistent state (persistent disks, static internal/external IP addresses, and custom metadata) across automated instance restarts, autohealing events, and rolling updates.

```mermaid
flowchart TD
    subgraph StatefulConfig["Stateful Policy & Per-Instance Configurations"]
        PolicyDisk["Stateful Disks: data-disk-1<br>(Auto-delete: NEVER)"]
        PolicyIp["Stateful IP: static-internal-ip<br>(Preserved across recreations)"]
    end

    subgraph InstanceLifecycle["Stateful VM Instance: cluster-node-1"]
        BootDisk["Ephemeral Boot Disk (Wiped on recreation)"]
        DataDisk["Stateful Persistent Disk (/dev/sdb - Preserved)"]
        IpAddr["Static IP: 10.0.1.15 (Preserved)"]
    end

    StatefulConfig --> InstanceLifecycle
    AutohealEvent["Autohealing Triggered (VM Health Check Fails)"] --> InstanceLifecycle

    InstanceLifecycle --> RecreateStep["Instance Recreated:<br>1. Fresh OS boot disk provisioned<br>2. Existing data disk REATTACHED<br>3. Existing static IP REASSIGNED"]
```

### Stateful Policy vs Per-Instance Configs

1. **Stateful Policy**: Defines rules that apply uniformly to all instances in the MIG (e.g., designating that any disk named `data-disk` must be preserved and reattached whenever an instance is recreated).
2. **Per-Instance Configurations (PICs)**: Defines stateful overrides for individual designated instances in the group (e.g., assigning a specific static IP address or specific snapshot disk to `node-3`).
3. **Automated Rollouts on Stateful MIGs**: When executing a rolling update on a Stateful MIG, the MIG stops the instance, swaps the boot disk to the new template image, reattaches the existing stateful data disk without formatting it, and restarts the workload, preserving data continuity.

---

## 7. Sole-Tenant Nodes and Compliance Isolation

Certain enterprise workloads subject to strict regulatory regimes (such as HIPAA, PCI-DSS, or financial banking standards) forbid running virtual machines on physical hosts shared with other public cloud tenants. Additionally, existing enterprise software licenses (such as Microsoft Windows Server or Oracle) require licensing physical CPU cores.

**Sole-Tenant Nodes** provide dedicated physical Compute Engine server hardware reserved exclusively for a single customer's virtual machines.

```mermaid
flowchart LR
    subgraph PhysicalServer["Dedicated Physical Host (Sole-Tenant Node)"]
        direction TB
        HostCores["Physical CPU Sockets: 2<br>Physical Cores: 64<br>RAM: 512 GB"]

        subgraph CustomerVMs["Single-Tenant Customer Virtual Machines"]
            VmA["Prod DB VM (32 vCPUs)"]
            VmB["Payment Gateway VM (16 vCPUs)"]
            VmC["Audited Batch Worker (16 vCPUs)"]
        end

        HostCores --> CustomerVMs
    end

    ExtAttacker["External Public Cloud Tenants"] -.->|"STRICTLY ISOLATED<br>Zero Co-location"| PhysicalServer
```

### Architectural Capabilities of Sole-Tenant Nodes

1. **Host Maintenance Policies**: Control how Google Cloud handles physical host maintenance (e.g., live-migrating VMs to another dedicated sole-tenant host, or scheduling maintenance windows).
2. **Node Affinity Labels**: Compute Engine instance templates declare node affinity labels (e.g. `workload == pci-compliant`) so the scheduler places designated VMs strictly on matching sole-tenant node groups.
3. **Bring Your Own License (BYOL)**: Allows enterprises to apply existing per-core software licenses, reducing operating expenses by avoiding bundled cloud OS license premiums.

---

## 8. Hands-On Verification Lab

To verify that the compute models, Cloud Run concurrency algorithms, and MIG configurations are functionally validated, execute the test runner:

```bash
cd technologies/gcp
mise exec -- npm test
```

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: MIG rolling update with `maxUnavailable = 0` stalls on missing surge quota**

- **Naive assumption / failure mode:** setting `maxUnavailable = 0` guarantees zero-downtime rollout on every project because the MIG will always create replacement capacity first.
- **Mechanism and observable signal:** proactive replacement needs surge instances up to `maxSurge` above target size, so a project quota or regional capacity ceiling that forbids extra VMs leaves the rollout stuck with old instances running and update status reporting stalled or quota-exceeded rather than progressing.
- **Production practice and trade-off:** verify quota headroom and allow either surge capacity or a controlled `maxUnavailable = 1` window; zero-downtime updates cost extra temporary capacity, while permitting one unavailable instance trades a small capacity dip for rollouts under tight quota.

**Case 2: Cloud Run concurrency set to 1 multiplies instance count and cold starts**

- **Naive assumption / failure mode:** concurrency should be 1 to give every request its own container and mimic per-request serverless isolation.
- **Mechanism and observable signal:** required instances equal `ceil(activeRequests / concurrency)`, so concurrency 1 turns a 1,000-request burst into 1,000 containers, hitting max-instances or quota and triggering waves of cold starts; the signal is rising request latency and container instance metrics multiplying linearly with traffic.
- **Production practice and trade-off:** tune concurrency near the application's measured per-instance capacity and make handlers concurrency-safe; higher concurrency lowers cost and cold starts but shares CPU/memory across in-flight requests, so blocking or CPU-bound handlers need smaller values.

**Case 3: Stateful MIG autohealing preserves the data disk but wipes the boot disk**

- **Naive assumption / failure mode:** because a Stateful MIG preserves stateful disks and static IPs across autohealing, an instance recreated after a health-check failure comes back with its full previous filesystem.
- **Mechanism and observable signal:** only disks named in the stateful policy are reattached, while the boot disk is freshly provisioned from the instance template and the per-instance static IP is reassigned; the signal is a healthy recreated VM missing locally installed packages, caches, or configuration written under `/var` or `/etc` outside the stateful mount.
- **Production practice and trade-off:** bake software into the image or startup script and put durable data on the stateful disk; this makes replacement deterministic at the cost of longer boot and image-build pipelines versus relying on mutable boot state that vanishes on the next heal.

## Expert and Niche Boundary Cases

- **Instance count is clamped to the `[minInstances, maxInstances]` interval — Trigger:** active requests are 0, below one container's concurrency, or far above `maxInstances * concurrency`; **Observable signal:** the simulator returns `minInstances` for zero or low demand and caps at `maxInstances` for 8,000 requests with concurrency 80 and max 50 (100 computed becomes 50); **Blast radius:** queueing or failed requests beyond the cap, plus idle cost when `minInstances` is set high; **Decision/containment rule:** size `maxInstances` against downstream quotas and alert before sustained concurrency saturation; Proof: [`../examples/05-bigquery-and-cloudrun.test.ts`](../examples/05-bigquery-and-cloudrun.test.ts) › `"Calculates required instance scaling based on active requests and concurrency limit"` — asserts 0 maps to 2 (min), 80 maps to 2, 320 maps to 4, and 8,000 maps to 50 (max).
- **E2 cost-optimized instances exclude local SSDs, GPUs, and Sustained Use Discounts — Trigger:** a workload needs local NVMe scratch, GPU acceleration, or an automatic sustained-use discount on a long-running VM; **Observable signal:** E2 shapes do not offer local SSD or GPU attachments and receive zero sustained use discount, so the projected unit cost advantage disappears when compared against a discounted N1/N2 or committed C3; **Blast radius:** capacity planning and cost models that assume E2 for sustained or accelerator workloads; **Decision/containment rule:** use E2 for spiky or lightweight dev/internal services and move sustained or accelerator workloads to N2/N4/C3 or A3/G2 with CUDs; Proof: non-executable — the suite models Cloud Run scaling, not Compute Engine machine family capabilities or discount eligibility; see [§1 Compute Engine Architecture & Machine Families](#1-compute-engine-architecture--machine-families).
- **GKE Autopilot rejects privileged DaemonSets and custom kernel modules — Trigger:** a workload requires host-path mounts, privileged containers, custom kernel drivers, or a node-level DaemonSet for an agent; **Observable signal:** Autopilot admission rejects the pod spec or restricts the DaemonSet under its hardened baseline while Standard node pools accept it after customer-managed configuration; **Blast radius:** any cluster-wide telemetry, storage, or security agent that assumed host-level access across every node; **Decision/containment rule:** choose GKE Standard for host-level kernel or DaemonSet requirements and keep Autopilot for application pods that fit the restricted baseline; Proof: non-executable — the suite does not model GKE admission or node pools; see [§5 Google Kubernetes Engine (GKE): Autopilot vs Standard](#5-google-kubernetes-engine-gke-autopilot-vs-standard).

## Continuity

- **Previous module:** [Module 04: Load Balancing, Cloud Armor, and Edge](04-load-balancing-cloud-armor-and-edge.md) defines Application Load Balancers and Serverless NEGs that route traffic to the compute and Cloud Run backends scaled here.
- **Next module:** [Module 06: Storage, Cloud SQL, AlloyDB, Spanner, and Firestore](06-storage-cloud-sql-alloydb-spanner-and-firestore.md) adds durable persistence tiers behind Compute Engine, Cloud Run, and GKE workloads.
- **Study path:** [STUDY-PATH.md § Ordered Route](../STUDY-PATH.md#ordered-route) — stop 5 of 10; follows edge ingress and precedes storage, data processing, and SRE cost tuning.
- **Cross-track ownership:** [cloud-foundations · Module 06 §2: Autoscaling Mechanics and Scale-In Protection](../../../architecture/cloud-foundations/modules/06-compute-models.md#2-autoscaling-mechanics-and-scale-in-protection) owns autoscaling signal theory and scale-in protection; this track adds MIG autohealing health-check boundaries, rolling-update surge/unavailable knobs, Stateful MIGs, and Cloud Run concurrency clamping.
- **Cross-track ownership:** [cloud-foundations · Module 06 §4: Spot and Preemptible Interruption Handling](../../../architecture/cloud-foundations/modules/06-compute-models.md#4-spot-and-preemptible-interruption-handling) owns interruption contracts; this track adds GCP Spot VMs with the 30-second ACPI soft-off notice, regional MIG replacement, and zero SLA semantics.

## 9. Interview Drill: Architectural Questions & Scenarios

<details>
<summary><b>Q1: A Node.js API deployed on Cloud Run with default settings accepts user orders, saves them to a database, returns an HTTP 201 response, and then triggers an asynchronous function to generate an invoice and send an email. Users complain that invoices are delayed by hours or never sent. What is the root cause and how do you remediate it?</b></summary>

**Answer**: **Root Cause**: Cloud Run defaults to **Request-Based Billing** (`--cpu-throttling`). Under this model, CPU is allocated strictly while an incoming HTTP request is actively in-flight. The moment the server sends the HTTP 201 response, Cloud Run throttles CPU allocation to near zero. Any background event loop tasks, promises, or threads scheduled after the response are paused mid-execution. They will only execute if a subsequent request happens to arrive on that same container instance before it scales to zero.

**Remediation Architecture**:

1. **Option A (Architectural Best Practice)**: Decouple background work using **Google Cloud Tasks**. The HTTP handler saves the order, enqueues an invoice generation task to a Cloud Tasks queue, and returns HTTP 201. Cloud Tasks invokes a dedicated worker endpoint with reliable retries and rate limiting.
2. **Option B (Instance-Based Billing)**: Reconfigure Cloud Run with `--no-cpu-throttling` (Instance-based billing). This allocates continuous CPU cycles for the entire container lifecycle, allowing background threads to execute even when no requests are active.
3. **Option C (Synchronous Await)**: `await` the invoice generation before returning the HTTP response, although this increases user-facing latency.

- Ref: [Section 4: Cloud Run: Serverless Container Architecture](#4-cloud-run-serverless-container-architecture), [Cloud Run Container Runtime Contract](https://cloud.google.com/run/docs/about-instance-lifecycle#cpu-allocation)

</details>

<details>
<summary><b>Q2: A high-throughput financial batch calculation job requires 2,000 vCPUs to run for 4 hours every night. The job is fault-tolerant and saves progress every 5 minutes to Cloud Storage. Cost optimization is the highest priority. How should this compute infrastructure be architected?</b></summary>

**Answer**: Deploy the workload using **Spot VMs inside a Regional Managed Instance Group (MIG)** or as a **Cloud Run Job**.

**Architectural Plan (Regional MIG with Spot VMs)**:

1. Create an Instance Template using cost-effective compute-optimized instances (e.g. `c2-standard-16`) configured as **Spot VMs** (`--provisioning-model=SPOT`). Spot VMs deliver up to a 91% discount over on-demand instances.
2. Deploy the instances inside a **Regional MIG** spanning all zones in the region. Distributing across zones maximizes the probability of securing surplus capacity if a single zone experiences preemption.
3. In the VM bootstrap script, attach a signal handler for the **30-second ACPI preemption notice**. When a preemption signal is intercepted, flush the current 5-minute batch progress to Cloud Storage and exit gracefully.
4. The Regional MIG automatically detects preempted instances and provisions replacement Spot VMs in alternative zones where surplus capacity remains available.

- Ref: [Section 3: Spot VMs and Preemption Mechanics](#3-spot-vms-and-preemption-mechanics), [Google Cloud Spot VMs Overview](https://cloud.google.com/compute/docs/instances/spot)

</details>

<details>
<summary><b>Q3: An operations team configures autohealing on a Regional MIG hosting a legacy Java enterprise application that takes 90 seconds to bootstrap and warm up its internal cache. Shortly after deployment, the entire MIG enters a continuous crash loop where instances are repeatedly deleted and recreated. Why is this occurring and how is it resolved?</b></summary>

**Answer**: **Root Cause**: The MIG **Autohealing Health Check** was configured with an **`initialDelaySec` that is shorter than the application bootstrap duration** (e.g., the default 60 seconds vs the required 90 seconds). Before the Java application can open its HTTP port and return HTTP 200 on `/healthz`, the autohealer marks the instance as unhealthy, terminates it, and provisions a replacement. The replacement also fails before second 90, creating an infinite autohealing death spiral.

**Resolution**:

1. Update the MIG autohealing policy using `gcloud compute instance-groups managed set-autohealing`.
2. Set `initialDelaySec` to a value comfortably exceeding worst-case boot time (e.g., `initialDelaySec = 180` to provide a 3-minute grace period).
3. Ensure the health check port and path (`/healthz`) specifically test basic application responsiveness, while separating it from load balancing health checks.

- Ref: [Section 2: Managed Instance Groups (MIGs): Autoscaling and Autohealing](#2-managed-instance-groups-migs-autoscaling-and-autohealing), [Google Cloud Autohealing Health Checks](https://cloud.google.com/compute/docs/instance-groups/autohealing-instances-in-migs)

</details>

<details>
<summary><b>Q4: An enterprise needs to run containerized microservices in Google Cloud. The development team has zero Kubernetes administration experience and wants to eliminate node provisioning, kernel patching, and cluster capacity planning, while paying strictly for the CPU and memory requested by running pods. Which platform should they choose?</b></summary>

**Answer**: Choose **GKE Autopilot** (or **Cloud Run** if workloads are purely HTTP/event-driven).

**Why GKE Autopilot**:

1. **Fully Managed Nodes**: Google manages all underlying Compute Engine nodes, OS patching, node upgrades, and node auto-repair; nodes are completely abstracted from the customer.
2. **Pod-Level Billing**: In GKE Autopilot, customers are billed strictly for the CPU, memory, and ephemeral storage resources requested by active Pods, rather than paying for unutilized node VM capacity.
3. **Hardened Security Baseline**: Autopilot automatically applies security best practices out of the box (Shielded GKE nodes, restricted Linux capabilities, automatic workload identity).
4. **99.95% SLA**: Provides a guaranteed SLA on both the control plane and individual pod availability.

- Ref: [Section 5: Google Kubernetes Engine (GKE): Autopilot vs Standard](#5-google-kubernetes-engine-gke-autopilot-vs-standard), [GKE Autopilot Mode Overview](https://cloud.google.com/kubernetes-engine/docs/concepts/autopilot-overview)

</details>

<details>
<summary><b>Q5: A startup expects a massive product launch that will generate 10,000 requests per second to their Cloud Run API. How does Cloud Run scale to handle this traffic, and how do you calculate the minimum number of container instances required if concurrency is configured to 50?</b></summary>

**Answer**: **Autoscaling Mechanics**: Cloud Run continuously monitors incoming request concurrency across all active container instances. If the number of concurrent requests per instance approaches the configured concurrency limit, Cloud Run's autoscaling controller immediately provisions additional container instances (scaling up in milliseconds).

**Calculation**: Given:

- Peak load: 10,000 active concurrent requests
- Concurrency limit per instance: 50 requests

$$\text{Instances Required} = \frac{10{,}000 \text{ concurrent requests}}{50 \text{ concurrent requests/instance}} = 200 \text{ container instances}$$

To ensure the launch succeeds without throttling:

1. Verify the project's Cloud Run container instance quota supports at least 200 instances (default regional quota is typically 1,000).
2. Set `--max-instances=500` to prevent unintended capping.
3. Set `--min-instances=50` before the launch to have warm capacity pre-allocated, minimizing cold starts.

- Ref: [Section 4: Cloud Run: Serverless Container Architecture](#4-cloud-run-serverless-container-architecture), [Google Cloud Run Concurrency Guide](https://cloud.google.com/run/docs/about-instance-autoscaling#concurrency)

</details>

<details>
<summary><b>Q6: A stateful legacy database runs on a Compute Engine instance in a MIG. The application requires that its IP address and attached persistent data disk remain strictly unchanged across instance updates and unexpected node crashes. How can this be accomplished without migrating to a single unmanaged VM?</b></summary>

**Answer**: Configure a **Stateful Managed Instance Group (Stateful MIG)**.

**Implementation**:

1. In the MIG configuration, define a **Stateful Policy** designating the non-boot data disk as stateful (`auto-delete: never`).
2. Configure **Per-Instance Configurations (PICs)** to bind a specific static internal IP address and persistent disk to the named instance (e.g. `db-instance-0`).
3. When the instance crashes or an autohealing event occurs, Compute Engine recreates the virtual machine, provisions a fresh boot disk from the instance template, but automatically **reattaches the identical persistent data disk** and **reassigns the identical static internal IP address**.
4. This preserves state continuity while benefiting from the MIG's automated health monitoring, autohealing, and multi-zone orchestration.

- Ref: [Section 6: Stateful Managed Instance Groups (Stateful MIGs)](#6-stateful-managed-instance-groups-stateful-migs), [Google Cloud Stateful MIGs Documentation](https://cloud.google.com/compute/docs/instance-groups/stateful-migs)

</details>

<details>
<summary><b>Q7: An enterprise with strict compliance requirements must run workloads on physical servers dedicated exclusively to their organization, ensuring that no virtual machine from any other Google Cloud customer can ever be scheduled on the same physical CPU sockets or memory buses. What Compute Engine feature satisfies this requirement?</b></summary>

**Answer**: Provision **Sole-Tenant Nodes**.

**Mechanics**:

1. Create a Sole-Tenant Node Group targeting a specific server type (e.g., `c2-node-60-240`).
2. Google allocates dedicated physical host hardware in the selected zone reserved exclusively for the customer's organization.
3. In the VM instance template, specify **Node Affinity Labels** to ensure workloads are scheduled exclusively onto the sole-tenant node group.
4. Physical CPU cores and memory are isolated from other cloud tenants, satisfying HIPAA, PCI-DSS, and regulatory hardware separation mandates while enabling Bring Your Own License (BYOL) compliance for core-licensed software.

- Ref: [Section 7: Sole-Tenant Nodes and Compliance Isolation](#7-sole-tenant-nodes-and-compliance-isolation), [Google Cloud Sole-Tenant Nodes Guide](https://cloud.google.com/compute/docs/nodes/sole-tenant-nodes)

</details>

<details>
<summary><b>Q8: A Cloud Build configuration builds an image, lists it in <code>images</code>, and deploys it to Cloud Run in the last step. The deployment fails because the image does not exist. A colleague replaces <code>images</code> with a <code>docker push</code> step, and the deployment works. What did the team lose, and what is the better design?</b></summary>

**Answer**: Images in the `images` field are pushed only after all steps succeeded, so the last step ran before the push. The `docker push` step fixes the order, but without the `images` field Cloud Build does not generate provenance. A policy that requires provenance would then reject the image.

**Better design**: Let the build end with the `images` field and `requestedVerifyOption: VERIFIED`. Deploy the resulting digest in a second build or release tool with another service account. The build identity then cannot change production, and the deployed digest is the one that the build recorded.

- Ref: [Build and Deploy with Cloud Build](#build-and-deploy-with-cloud-build), [Generate and validate build provenance](https://docs.cloud.google.com/build/docs/securing-builds/generate-validate-build-provenance)

</details>

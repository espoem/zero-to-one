# Module 11: Cluster and Runtime Security (CKS): RBAC, Pod Security Standards, User Namespaces, CEL Admission, Audit Logs, and Falco

> **Primary sources:** CNCF Certified Kubernetes Security Specialist (CKS) Curriculum ([v1.37](https://github.com/cncf/curriculum)); Kubernetes Documentation ([RBAC Authorization](https://kubernetes.io/docs/reference/access-authn-authz/rbac/), [Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/), [User Namespaces GA in v1.36](https://kubernetes.io/docs/concepts/workloads/pods/user-namespaces/), [ValidatingAdmissionPolicy](https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/), [Audit Logging](https://kubernetes.io/docs/tasks/debug/debug-cluster/audit/)); Falco Documentation ([Rules & Architecture](https://falco.org/docs/)); CIS Kubernetes Benchmark ([v1.8.0](https://www.cisecurity.org/benchmark/kubernetes)).
>
> **Executable proof:** [`examples/ts/11-security-hardening-and-cks.test.ts`](../examples/ts/11-security-hardening-and-cks.test.ts) asserts RBAC graph reachability, Pod Security Standard admission rejections, CEL policy evaluation, and Falco rule AST matching.
>
> **Cross-track foundations:** See [`../../../architecture/security-identity/modules/10-authorization-models.md`](../../../architecture/security-identity/modules/10-authorization-models.md) for RBAC/ABAC formal theory, [`../../containers/modules/12-security-and-supply-chain.md`](../../containers/modules/12-security-and-supply-chain.md) for container runtime hardening and provenance, [`../../containers/modules/02-linux-namespaces.md`](../../containers/modules/02-linux-namespaces.md) for Linux user namespace kernel primitives, and [`../../terraform/modules/08-testing-and-policy-as-code.md`](../../terraform/modules/08-testing-and-policy-as-code.md) for shared policy-as-code theory across OPA, CEL, and Kyverno.

---

## 1. Formal Foundations: The 4C Security Model and Request Pipeline

Securing containerized workloads requires applying layered defense across the **4Cs of Cloud Native Security**: Cloud, Cluster, Container, and Code. A compromise at any outer layer invalidates the defensive guarantees of the inner layers.

Within the Kubernetes cluster boundary, every state mutation or query must traverse the **`kube-apiserver` Request Pipeline** before persisting to `etcd`:

```mermaid
flowchart TD
    Req["Incoming API Request (HTTPS :6443)"] --> Authn["1. Authentication (x509, OIDC, Bound Tokens)"]
    Authn -->|"Authenticated Subject (User / Group / SA)"| Authz["2. Authorization (Node, RBAC, Webhook)"]
    Authz -->|"Authorized"| MutAdm["3. Mutating Admission (Webhooks & Defaulters)"]
    MutAdm --> SchemaVal["4. Object Schema Validation (OpenAPI v3)"]
    SchemaVal --> VAP["5. ValidatingAdmissionPolicy (In-Tree CEL Rules)"]
    VAP --> ValAdm["6. Validating Admission (External Webhooks)"]
    ValAdm --> Audit["7. Audit Logging (Policy Evaluation)"]
    Audit --> KMS["8. Encryption at Rest (KMS v2 Envelope)"]
    KMS --> ETCD["9. etcd Storage Engine"]
```

---

## 2. Authentication and Bound ServiceAccount Tokens

Kubernetes authenticates two classes of identities: Human Users (managed externally via X.509 client certificates, OIDC identity providers, or cloud IAM) and ServiceAccounts (managed natively inside the cluster for automated processes).

### 2.1 The Insecurity of Legacy ServiceAccount Tokens

Prior to Kubernetes v1.21, creating a `ServiceAccount` automatically generated a permanent, non-expiring Secret containing a static JWT token signed by `sa.key`. These legacy tokens suffered from four catastrophic security vulnerabilities:

1. **Infinite Lifetime**: The token remained valid indefinitely until manually deleted. A leaked token in Git or CI/CD logs compromised the cluster indefinitely.
2. **Unbounded Audience**: The token could be used against any service or API server that trusted the signing key, enabling token relay attacks.
3. **No Object Binding**: Tokens were not bound to the Pod instance; if a Pod was destroyed, the stolen token retained its permissions.
4. **Secret Proliferation**: Every namespace accumulated dozens of static Secret objects, increasing etcd storage footprint and RBAC exposure.

### 2.2 Modern Architecture: Bound ServiceAccount Tokens

Modern Kubernetes uses **Bound ServiceAccount Tokens** generated via the `TokenRequest` API:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: hardened-app
  namespace: prod
spec:
  serviceAccountName: backend-worker
  containers:
    - name: worker
      image: alpine:3.20
      volumeMounts:
        - name: bound-sa-token
          mountPath: /var/run/secrets/tokens
  volumes:
    - name: bound-sa-token
      projected:
        sources:
          - serviceAccountToken:
              path: token
              expirationSeconds: 3600
              audience: 'https://vault.internal.net'
```

Bound tokens provide three cryptographically enforced security invariants:

- **Time-Bound**: Mandatory expiration (default 1 hour, maximum 24 hours). The `kubelet` automatically rotates the projected token on disk at 80% of its lifetime without restarting the container.
- **Audience-Bound (`aud`)**: The JWT `aud` claim restricts token usability to specific downstream target services (e.g., Vault or AWS STS), rejecting relay attempts to the Kubernetes API server.
- **Object-Bound**: The token is cryptographically bound to the specific Pod UID. If the Pod is terminated, the `kube-apiserver` immediately rejects the token, even if its timestamp has not expired.

---

## 3. Least-Privilege Authorization (RBAC) Hardening

Role-Based Access Control (RBAC) grants permissions based on subjects, roles, and bindings.

### 3.1 Privileged and Dangerous RBAC Verbs

Certain permissions in Kubernetes provide immediate paths to full cluster takeover (`privilege escalation`):

| Resource & Verb | Security Vulnerability | Exploit Mechanism |
| :-- | :-- | :-- |
| `pods/exec` (`create`) | **Direct Host / Container Takeover** | Attacker executes arbitrary shell commands inside any target container (e.g. stealing DB credentials or accessing cloud metadata). |
| `secrets` (`get`, `list`) | **Credential Exfiltration** | Attacker reads plaintext tokens, database passwords, or TLS private keys across the namespace. |
| `nodes/proxy` (`create`) | **Kubelet API Takeover** | Bypasses API server authorization to execute commands directly against kubelet endpoints on port 10250. |
| `serviceaccounts/token` (`create`) | **Impersonation Token Generation** | Attacker issues themselves an arbitrary long-lived token for any high-privileged ServiceAccount in the namespace. |
| `roles` / `clusterroles` (`bind`, `escalate`) | **Privilege Escalation** | Bypasses the RBAC escalation prevention check, allowing an attacker to grant themselves `cluster-admin` privileges. |
| `users` / `groups` (`impersonate`) | **Identity Spoofing** | Attacker instructs the API server to execute requests under the identity of `system:masters`. |

### 3.2 Least-Privilege Role Example

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: deployment-operator
  namespace: payment
rules:
  - apiGroups: ['apps']
    resources: ['deployments']
    verbs: ['get', 'list', 'watch', 'update', 'patch']
  - apiGroups: ['']
    resources: ['pods']
    verbs: ['get', 'list', 'watch']
```

---

## 4. Pod Security Standards (PSS) and Admission (PSA)

Following the removal of `PodSecurityPolicy` (PSP) in Kubernetes v1.25, **Pod Security Admission (PSA)** provides built-in, out-of-the-box admission control enforcing the **Pod Security Standards (PSS)**.

```mermaid
flowchart TD
    subgraph PSSProfiles["Pod Security Standards (PSS) Profiles"]
        Priv["1. Privileged Profile (Unrestricted: CNI, CSI, Node Monitoring)"]
        Base["2. Baseline Profile (Prevents Known Privilege Escalations)"]
        Rest["3. Restricted Profile (Hardened Zero-Trust Best Practice)"]
    end

    Priv -->|"Enforces No Host Isolation"| P1["Allows hostPID, hostNetwork, privileged: true, any caps"]
    Base -->|"Blocks Severe Vectors"| P2["Blocks hostPID, hostIPC, hostNetwork, hostPath, privileged: true"]
    Rest -->|"Enforces Least Privilege"| P3["Requires runAsNonRoot: true, drops ALL caps, read-only rootfs, seccomp RuntimeDefault"]
```

### 4.1 Namespace Configuration Modes

Pod Security Admission is applied declaratively via namespace labels across three execution modes:

- **`enforce`**: Pods violating the standard are immediately rejected at admission.
- **`audit`**: Violations are allowed, but an audit event is logged in the apiserver audit trail.
- **`warn`**: Violations are allowed, but a warning message is returned to the user running `kubectl`.

```yaml
apiVersion: v1
kind: Namespace
metadata:
  name: production-secure
  labels:
    pod-security.kubernetes.io/enforce: restricted
    pod-security.kubernetes.io/enforce-version: v1.37
    pod-security.kubernetes.io/audit: restricted
    pod-security.kubernetes.io/warn: restricted
```

### 4.2 Compliant Restricted Pod Specification

To pass admission under the `Restricted` profile, every container in the Pod must satisfy strict `securityContext` constraints:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: zero-trust-microservice
  namespace: production-secure
spec:
  securityContext:
    runAsNonRoot: true
    seccompProfile:
      type: RuntimeDefault
    appArmorProfile:
      type: RuntimeDefault
  containers:
    - name: api
      image: cgr.dev/chainguard/static:latest@sha256:4549f4b3614068305f884611598f86f36307fa91cdb154a4eb18f9df0d8a9df9
      securityContext:
        allowPrivilegeEscalation: false
        readOnlyRootFilesystem: true
        capabilities:
          drop:
            - ALL
      volumeMounts:
        - name: tmp-scratch
          mountPath: /tmp
  volumes:
    - name: tmp-scratch
      emptyDir: {}
```

---

## 5. User Namespaces: Kernel-Level Privilege Decoupling (GA in v1.36)

Even with non-root containers, container isolation relies on the host Linux kernel. If an attacker exploits a local privilege escalation bug in the kernel (e.g., Dirty Pipe, io_uring vulnerabilities) or escapes via an insecure volume mount, the container's UID 0 maps directly to UID 0 (root) on the physical host.

Promoted to **General Availability (GA) in Kubernetes v1.36**, **User Namespaces** decouple container UIDs/GIDs from the host operating system.

```mermaid
flowchart LR
    subgraph ContainerSpace["Container Execution Context (User Namespace)"]
        RootProc["Process: NGINX Worker (UID 0 - root inside container)"]
        UserProc["Process: Worker Thread (UID 1000 inside container)"]
    end

    subgraph KernelUIDMap["Linux Kernel UID Mapping (/proc/PID/uid_map)"]
        Map1["Container UID 0 <====> Host UID 100000"]
        Map2["Container UID 1000 <====> Host UID 101000"]
    end

    subgraph HostSpace["Physical Host OS Context"]
        HostProc1["Host Kernel Views Process as Unprivileged UID 100000"]
        HostProc2["Host Kernel Views Process as Unprivileged UID 101000"]
    end

    RootProc --> Map1 --> HostProc1
    UserProc --> Map2 --> HostProc2
```

### 5.1 Declarative Pod Configuration

To isolate a Pod within its own dedicated user namespace:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: userns-isolated-pod
  namespace: production-secure
spec:
  hostUsers: false
  containers:
    - name: legacy-workload
      image: ubuntu:24.04
      command: ['sleep', 'infinity']
```

Setting `hostUsers: false` instructs the container runtime (containerd 2.0+ / CRI-O) to allocate an unmapped host UID/GID range (e.g., 100000–165535). Inside the container, the application believes it is running as root (UID 0) and can execute operations such as binding privileged ports or configuring package managers. However, if the process breaks out of the container boundary, the host kernel treats it as an unprivileged, unmapped UID with zero host permissions.

---

## 6. Declarative Admission: ValidatingAdmissionPolicy (In-Tree CEL)

Prior to Kubernetes v1.26, custom policy enforcement required deploying external validating admission webhooks (e.g., OPA Gatekeeper, Kyverno). External webhooks introduce severe availability risks: if the webhook Pod crashes, network timeouts occur, or the webhook's certificate expires, the entire cluster becomes unable to create or update Pods.

**`ValidatingAdmissionPolicy`** evaluates policies directly inside `kube-apiserver` using the **Common Expression Language (CEL)** without network round-trips.

```mermaid
flowchart TD
    VAP["ValidatingAdmissionPolicy: disallow-privileged-ports (Declares CEL logic)"]
    VAPB["ValidatingAdmissionPolicyBinding (Binds policy to namespaces)"]
    APIReq["Incoming Pod Submission"] --> Match{"Matches Binding Selector?"}
    Match -->|"No"| Accept["Admit Pod"]
    Match -->|"Yes"| CELEval["Evaluate CEL: object.spec.containers.all(...)"]
    CELEval -->|"True"| Admit["Admit Pod"]
    CELEval -->|"False"| Reject["Reject with HTTP 403: Privileged ports (<1024) prohibited!"]
```

### 6.1 Concrete Policy Definition

```yaml
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicy
metadata:
  name: disallow-privileged-ports
spec:
  failurePolicy: Fail
  matchConstraints:
    resourceRules:
      - apiGroups: ['']
        apiVersions: ['v1']
        operations: ['CREATE', 'UPDATE']
        resources: ['pods']
  validations:
    - expression: >
        object.spec.containers.all(c,
          !has(c.ports) || c.ports.all(p, p.containerPort >= 1024)
        )
      message: 'Security Violation: Binding container ports below 1024 is prohibited.'
---
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicyBinding
metadata:
  name: enforce-disallow-privileged-ports
spec:
  policyName: disallow-privileged-ports
  validationActions: [Deny]
  matchResources:
    namespaceSelector:
      matchExpressions:
        - key: environment
          operator: In
          values: ['staging', 'production']
```

---

## 7. Audit Logging Architecture

Kubernetes audit logging records every chronological sequence of activities affecting cluster state.

### 7.1 Audit Levels and Stages

Audit logging operates across four progressive **Levels**:

- **`None`**: Do not log events matching this rule.
- **`Metadata`**: Log request metadata (requesting user, timestamp, resource, verb, namespace), but omit request/response bodies.
- **`Request`**: Log metadata and the submitted request body, but omit the response body.
- **`RequestResponse`**: Log metadata, request body, and response body (highest fidelity; high disk I/O).

Events are captured across four **Stages**: `RequestReceived`, `ResponseStarted`, `ResponseComplete`, `Panic`.

### 7.2 Hardened Production Audit Policy

```yaml
apiVersion: audit.k8s.io/v1
kind: Policy
rules:
  # 1. Drop noisy read/watch requests from system daemons
  - level: None
    users: ['system:kube-proxy', 'system:nodes']
    verbs: ['watch', 'get', 'list']

  # 2. Drop high-frequency endpoint and lease heartbeats
  - level: None
    resources:
      - group: ''
        resources: ['endpoints']
      - group: 'coordination.k8s.io'
        resources: ['leases']

  # 3. Log Secret and ConfigMap modifications at Metadata level (never log secret bodies!)
  - level: Metadata
    resources:
      - group: ''
        resources: ['secrets', 'configmaps']

  # 4. Log all mutating RBAC changes at RequestResponse level
  - level: RequestResponse
    resources:
      - group: 'rbac.authorization.k8s.io'
        resources: ['roles', 'rolebindings', 'clusterroles', 'clusterrolebindings']

  # 5. Default catch-all for remaining workloads
  - level: Metadata
    omitStages:
      - 'RequestReceived'
```

Configure `kube-apiserver` flags:

```text
--audit-policy-file=/etc/kubernetes/audit-policy.yaml
--audit-log-path=/var/log/kubernetes/audit.log
--audit-log-maxage=30
--audit-log-maxbackup=10
--audit-log-maxsize=100
```

---

## 8. Runtime Threat Detection: Falco and CIS Benchmarks

Static admission checks cannot detect runtime compromises occurring after container startup (e.g., zero-day exploitation, reverse shells, fileless in-memory attacks).

### 8.1 Falco Runtime Monitoring Architecture

**Falco** is the CNCF standard runtime security engine. It intercepts Linux kernel system calls using an **eBPF probe** or a kernel module (`falco.ko`), evaluating every syscall against a behavioral rules engine in user space.

```mermaid
flowchart TD
    subgraph LinuxKernel["Linux Kernel (Ring 0)"]
        Syscall["Syscall Interrupt: execve, openat, connect, socket"]
        Probe["Falco eBPF Probe / Kernel Module"]
    end

    subgraph UserSpace["Falco DaemonSet (User Space)"]
        RingBuf["Kernel-to-User Ring Buffer (Zero-Copy)"]
        RulesEngine["Rules Evaluation Engine"]
        RuleDefs["Falco Rules: falco_rules.yaml"]
        AlertSink["Alert Sink: stdout, Syslog, Webhook, SIEM"]
    end

    Syscall --> Probe
    Probe --> RingBuf
    RingBuf --> RulesEngine
    RuleDefs --> RulesEngine
    RulesEngine -->|"Rule Match Triggered"| AlertSink
```

### 8.2 Custom Falco Rule: Detecting Shell Execution Inside Production Pods

```yaml
- rule: Terminal Shell in Production Container
  desc: Detects interactive bash/sh execution inside containers running in production namespaces
  condition: >
    spawned_process and container and k8s.ns.name in (production, prod-payment) and proc.name in (bash, sh, zsh, ash, csh)
  output: >
    CRITICAL: Interactive shell spawned in production container (user=%user.name pod=%k8s.pod.name ns=%k8s.ns.name cmd=%proc.cmdline image=%container.image.repository)
  priority: CRITICAL
  tags: [container, shell, mitre_execution]
```

### 8.3 Automated CIS Hardening: `kube-bench`

`kube-bench` is an automated scanner that audits running nodes against the official **CIS Kubernetes Benchmark**. It inspects file ownership, file permissions, and executable flags across all Kubernetes control plane and worker components:

```bash
# Run CIS audit against control plane node
kube-bench run --targets master

# Key automated checks executed:
# [PASS] 1.1.1 Ensure that the API server pod specification file permissions are set to 600 or more restrictive
# [PASS] 1.1.2 Ensure that the API server pod specification file ownership is set to root:root
# [PASS] 1.2.6 Ensure that the --authorization-mode argument includes Node,RBAC
# [PASS] 1.2.18 Ensure that the --insecure-port argument is not set
```

---

## 9. Secrets Encryption at Rest: KMS v2 Envelope Encryption

By default, Kubernetes stores Secret objects as base64-encoded strings directly inside `etcd` in **plaintext**. Anyone gaining physical access to etcd backups, disk snapshots, or the etcd network port can read all cluster secrets.

### 9.1 Envelope Encryption Architecture

Kubernetes supports encryption at rest via an `EncryptionConfiguration` using the **KMS v2 provider**:

```mermaid
sequenceDiagram
    autonumber
    participant API as kube-apiserver
    participant Plugin as KMS v2 Plugin Daemon
    participant KMS as Cloud KMS (AWS / GCP / Vault)
    participant ETCD as etcd Storage Engine

    API->>Plugin: Generate Data Encryption Key (DEK)
    Plugin->>KMS: Request Encrypt DEK with Key Encryption Key (KEK)
    KMS-->>Plugin: Return Encrypted DEK
    Plugin-->>API: Return (Plaintext DEK, Encrypted DEK)
    API->>API: Encrypt Secret payload with Plaintext DEK (AES-GCM-256)
    API->>API: Discard Plaintext DEK from memory
    API->>ETCD: Store: (Encrypted DEK + Encrypted Secret Payload)
```

1. **Envelope Encryption Pattern**: The API server generates an ephemeral local **Data Encryption Key (DEK)** to encrypt the Secret payload using AES-GCM-256.
2. The DEK is encrypted using a **Key Encryption Key (KEK)** residing securely inside a hardware security module (HSM) or cloud KMS (AWS KMS, Google Cloud KMS, HashiCorp Vault).
3. The encrypted DEK and encrypted payload are stored together in `etcd`. Compromising the etcd database yields zero usable plaintext.

### 9.2 EncryptionConfiguration Manifest

```yaml
apiVersion: apiserver.config.k8s.io/v1
kind: EncryptionConfiguration
resources:
  - resources:
      - secrets
    providers:
      - kms:
          apiVersion: v2
          name: aws-kms-provider
          endpoint: unix:///var/run/kmsplugin/socket.sock
          timeout: 3s
      - aescbc:
          keys:
            - name: fallback-key
              secret: c2VjcmV0IGlzIGhpZ2hseSBzZWN1cmUgMTIzNDU2Nzg=
      - identity: {}
```

---

## 10. Mathematical Model: CEL Admission Policy Evaluation Engine

<!-- algorithm: EVALUATE_ADMISSION_POLICY lib=../examples/ts/lib/kubernetes-model.ts#evaluateAdmissionPolicy -->

```text
EVALUATE_ADMISSION_POLICY(AdmissionRequest req, Policy policy)
Input: AdmissionRequest req (resource, operation, object, userInfo), ValidatingAdmissionPolicy policy
Output: AdmissionDecision (Admit or Deny with message)

// invariant: All expressions in policy.validations must evaluate to boolean true for admission.
// invariant: Evaluation halts immediately on the first validation whose result is not boolean true.

 1  if not MatchesConstraints(req, policy.spec.matchConstraints) then
 2  return Decision(Admit)
 3  end if
 4
 5  evalContext ← InitializeCELContext(
 6  "object": req.object,
 7  "oldObject": req.oldObject,
 8  "request": req,
 9  "params": req.params
10  )
11
12  for each validation in policy.spec.validations do
13  result ← EvaluateCEL(validation.expression, evalContext)
14  if result ≠ true then
15  message ← FormatMessage(validation.message, evalContext)
16  return Decision(Deny, message)
17  end if
18  end for
19
20  return Decision(Admit)
```

**Optimizations:** Matching constraints first avoids building the CEL evaluation context for requests that the policy does not govern. Evaluating validations in order and stopping at the first false result minimizes work on rejected requests. The trade-off is that only the first failing validation message is returned, so policy authors should order checks by diagnostic value when they want several failures explained.

**Complexity:** $O(V)$ validation expressions per matching request for $V$ rules, with constraint matching performed once before evaluation.

**Runnable implementation:** [`examples/ts/lib/kubernetes-model.ts`](../examples/ts/lib/kubernetes-model.ts) exports `evaluateAdmissionPolicy` and its `evaluateCelExpression` parser, which this pseudocode mirrors and which are exercised by the track test suite. `evaluatePodSecurity` separately models Pod Security Standards field checks.

---

## 11. Then vs. Now: Kubernetes Security Evolution

| Security Dimension | Legacy Kubernetes (v1.18–v1.24) | Modern Hardened Kubernetes (v1.34–v1.37) |
| :-- | :-- | :-- |
| **Pod Policy Engine** | `PodSecurityPolicy` (PSP) with silent mutation hazards | `PodSecurityAdmission` (PSA) + `ValidatingAdmissionPolicy` (CEL) |
| **Admission Webhooks** | Out-of-tree webhooks causing cluster-wide boot lockouts | In-tree CEL evaluation directly in `kube-apiserver` |
| **ServiceAccount Tokens** | Indefinite lifetime, unbounded audience, non-rotated | Time-bound, audience-restricted, pod-bound projected tokens |
| **Container Root Defense** | Root in container was root on host; seccomp Unconfined | User Namespaces (`hostUsers: false`) + `seccomp: RuntimeDefault` |
| **AppArmor Management** | Insecure string annotations (`apparmor.kubernetes.io/*`) | Native `securityContext.appArmorProfile` field (GA in v1.30) |
| **etcd Encryption** | KMS v1 with single-key bottlenecks | KMS v2 with envelope encryption and automated key rotation |

---

## 12. Exam Delta: CKS v1.37 Curriculum Alignment

Candidates preparing for the **Certified Kubernetes Security Specialist (CKS)** must recognize the curriculum version:

> [!NOTE]
> **CKS Curriculum Aligned at Kubernetes v1.37**: The CNCF CKS curriculum has been updated to Kubernetes v1.37, matching CKA and CKAD.
>
> **Core Tested Domains in CKS v1.37**:
>
> 1. **Cluster Hardening (15%)**: RBAC least-privilege, securing the apiserver, configuring CIS benchmark fixes (`kube-bench`), rotating certificates.
> 2. **Cluster Setup (15%)**: Restricting network access via NetworkPolicy, auditing apiserver configuration, configuring Encryption at Rest with `EncryptionConfiguration`.
> 3. **Minimize Microservice Vulnerabilities (20%)**: Pod Security Standards (`Baseline` and `Restricted` labels), AppArmor profiles, seccomp profiles, and `securityContext` hardening.
> 4. **Supply Chain Security (20%)**: Static analysis of Dockerfiles, scanning container images for vulnerabilities using **Trivy**, verifying image signatures.
> 5. **Monitoring, Logging & Runtime Security (20%)**: Configuring and parsing `kube-apiserver` audit logs, writing custom **Falco** rules to detect suspicious syscall activity.
>
> _Exam Note_: User Namespaces (`hostUsers: false`) reached GA in v1.36 and are part of the CKS v1.37 curriculum.

---

## 13. Production Failure Modes & Operational Gotchas

### 13.1 Audit Log Disk Saturation Crashing the Control Plane

**Mechanism**: An operator configures `level: RequestResponse` globally across all resources without exclusions. High-frequency controller watch calls and container status updates generate gigabytes of log lines per minute. **Symptom**: The root partition `/var/log` runs out of inodes or free disk space. The local Linux host freezes, killing `kube-apiserver` and `etcd`. **Remediation**: Always place high-throughput daemons (`kube-proxy`, `kubelet`, `endpoints`, `leases`) into `level: None` at the top of the audit policy file, and enforce `--audit-log-maxsize` and `--audit-log-maxbackup`.

### 13.2 Validating Webhook Mutating Lockout Loop

**Mechanism**: An external admission webhook is deployed with `failurePolicy: Fail` to enforce organizational policies. During a cluster restart, the webhook's own Pod must be created. **Symptom**: The API server attempts to contact the webhook to validate the webhook's own Pod. Because the webhook is not running yet, the request times out and fails. The webhook Pod is rejected by its own admission rule, deadlocking all pod creation across the cluster. **Remediation**: Always exempt system namespaces (`kube-system`) and the webhook's own namespace from admission webhooks using `namespaceSelector` match expressions.

### 13.3 Read-Only Root Filesystem Application Crashes

**Mechanism**: An engineer applies `readOnlyRootFilesystem: true` to satisfy PSS Restricted. The application container boots, attempts to write an ephemeral PID file or cache to `/var/run` or `/tmp`, and immediately crashes with `EROFS: Read-only file system`. **Remediation**: Mount an ephemeral, in-memory `emptyDir` volume specifically at the application's required write locations:

```yaml
volumeMounts:
  - name: app-cache
    mountPath: /tmp
volumes:
  - name: app-cache
    emptyDir: {}
```

---

## 14. Concrete Configuration Reference: Hardened Production Namespace & Workload

The following unified manifest establishes a fully hardened multi-tenant boundary, combining Pod Security Admission, RBAC, and container runtime restrictions:

```yaml
# 1. Hardened Production Namespace
apiVersion: v1
kind: Namespace
metadata:
  name: payment-secure-tier
  labels:
    pod-security.kubernetes.io/enforce: restricted
    pod-security.kubernetes.io/enforce-version: v1.37
    pod-security.kubernetes.io/warn: restricted
---
# 2. Least-Privilege ServiceAccount
apiVersion: v1
kind: ServiceAccount
metadata:
  name: payment-service-sa
  namespace: payment-secure-tier
automountServiceAccountToken: false
---
# 3. Hardened Workload with Projected Token & User Namespaces
apiVersion: apps/v1
kind: Deployment
metadata:
  name: payment-api
  namespace: payment-secure-tier
spec:
  replicas: 2
  selector:
    matchLabels:
      app: payment-api
  template:
    metadata:
      labels:
        app: payment-api
    spec:
      serviceAccountName: payment-service-sa
      hostUsers: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        runAsGroup: 10001
        fsGroup: 10001
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: server
          image: cgr.dev/chainguard/static:latest@sha256:4549f4b3614068305f884611598f86f36307fa91cdb154a4eb18f9df0d8a9df9
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop:
                - ALL
          volumeMounts:
            - name: vault-token
              mountPath: /var/run/secrets/tokens
            - name: tmp-dir
              mountPath: /tmp
      volumes:
        - name: tmp-dir
          emptyDir: {}
        - name: vault-token
          projected:
            sources:
              - serviceAccountToken:
                  path: token
                  expirationSeconds: 3600
                  audience: 'https://vault.company.internal'
```

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Bound ServiceAccount token rotation and audience binding**

- **Naive assumption / failure mode:** An application caches a projected ServiceAccount token indefinitely, assuming a workload token stays valid as long as the Pod exists and is valid against the API server regardless of audience.
- **Mechanism and observable signal:** Bound tokens carry an expiration, target audience, and Pod UID binding; the kubelet rotates the file before expiry, and a token minted for Vault is rejected by the API server while a token for a deleted pod fails even before its expiry timestamp.
- **Production practice and trade-off:** Re-read the projected token file per request, set the narrowest audience per consumer, and keep `automountServiceAccountToken: false` where no API call is needed; short-lived audience-bound tokens reduce blast radius but require clients to handle refresh and clock skew.

**Case 2: CEL validations stop on the first denial**

- **Naive assumption / failure mode:** A policy author assumes all `spec.validations` expressions are evaluated and every failure message is returned in one admission response.
- **Mechanism and observable signal:** Policy evaluation iterates validations and returns Deny on the first expression whose result is not true, so a request violating two rules reports only the first failing message.
- **Production practice and trade-off:** Order validation expressions so the most actionable failure appears first, and prefer independent tests in CI over relying on one admission error to explain multiple violations; fail-fast lowers admission cost but reduces multi-error diagnostics.

**Case 3: User namespaces downgrade container root on the host**

- **Naive assumption / failure mode:** A team sees UID 0 inside a container and assumes it maps to host root, either rejecting user namespaces as unsafe or skipping them because root looks privileged.
- **Mechanism and observable signal:** With `hostUsers: false`, container UID 0 maps through a user namespace to an unprivileged host UID; inspecting `/proc/<pid>/uid_map` on the node shows the shifted mapping, while host kernel permission checks see only the unprivileged ID.
- **Production practice and trade-off:** Enable user namespaces for workloads that need root inside the container while constraining host impact, but verify runtime and volume ownership compatibility first; the extra namespace layer improves kernel-escape containment at the cost of possible hostPath and UID mapping conflicts.

## Expert and Niche Boundary Cases

- **RBAC wildcard rules collapse least privilege — Trigger:** A rule grants `apiGroups: ["*"]`, `resources: ["*"]`, or `verbs: ["*"]` versus a narrow rule listing pods, services, and read verbs. **Observable signal:** The evaluator allows explicitly listed read operations and rejects unlisted delete/secret access, while a wildcard rule allows every request including cluster-admin-like actions. **Blast radius:** One wildcard binding can let a developer read Secrets or delete arbitrary resources cluster-wide. **Decision/containment rule:** Audit role rules for wildcard verbs and resources, replace them with explicit API-group/resource/verb grants, and remove `escalate`/`bind` from non-admin roles. Proof: [`../examples/ts/11-security-hardening-and-cks.test.ts`](../examples/ts/11-security-hardening-and-cks.test.ts) › `"RBAC evaluator enforces least privilege and handles wildcards"` — asserts narrow reads succeed while delete and secret reads fail, and wildcard rules allow all requests.
- **Restricted Pod Security requires the full securityContext set — Trigger:** A pod in a restricted namespace omits `runAsNonRoot`, sets `allowPrivilegeEscalation: true`, lacks `capabilities.drop: [ALL]`, or omits an approved seccomp profile. **Observable signal:** Admission returns allowed=false with explicit violations for each missing field; a fully hardened pod with all fields passes with zero violations. **Blast radius:** A single missing restricted control such as dropped capabilities or seccomp leaves a container able to escalate or invoke broad syscalls on every node it schedules to. **Decision/containment rule:** Template restricted securityContext at the pod and container levels, test manifests against the restricted evaluator in CI, and provision writable emptyDir mounts where the app needs temporary files. Proof: [`../examples/ts/11-security-hardening-and-cks.test.ts`](../examples/ts/11-security-hardening-and-cks.test.ts) › `"negative test: Pod Security Admission restricted level requires runAsNonRoot, dropped capabilities, and seccomp"` — asserts all four violation categories for the non-compliant pod and zero violations for the hardened one.
- **In-tree CEL admission avoids webhook availability coupling — Trigger:** A cluster enforces a policy through external validating webhooks with `failurePolicy: Fail` versus an in-tree `ValidatingAdmissionPolicy`. **Observable signal:** An unavailable webhook blocks API writes or requires fail-open exemptions, whereas CEL policy evaluation happens inside kube-apiserver without network round-trips. **Blast radius:** A self-hosted webhook failure can lock out pod creation across the cluster, including the webhook's own recovery. **Decision/containment rule:** Prefer in-tree CEL for stateless object validation, reserve webhooks for checks requiring external state, and exempt system namespaces when webhooks remain. Proof: non-executable — the track model executes CEL validation expressions and first-denial short-circuiting hermetically, but external webhook availability and the apiserver fail-open/fail-closed coupling require live admission webhook configuration; see [§6](#6-declarative-admission-validatingadmissionpolicy-in-tree-cel).

## Continuity

- **Previous module:** [Module 10: Cluster Lifecycle with kubeadm](10-cluster-lifecycle-and-kubeadm.md) establishes the PKI, control plane, and kubeconfig that this module hardens.
- **Next module:** [Module 12: Extending Kubernetes](12-extending-kubernetes-crds-operators-helm.md) adds CRDs, admission policies, and operator controllers under these security constraints.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places this module at route stop 11 of 14 in the core route and the CKS security-hardening route.
- **Cross-track ownership:** [security-identity · Module 10 §1: Evolution of Access Control Models](../../../architecture/security-identity/modules/10-authorization-models.md#1-evolution-of-access-control-models) owns general authorization models and policy evaluation; this track adds Kubernetes RBAC verbs, bindings, aggregation, and privilege-escalation prevention.
- **Cross-track ownership:** [containers · Module 12 §2: Linux Capabilities (capabilities(7))](../../containers/modules/12-security-and-supply-chain.md#2-linux-capabilities-capabilities7) owns Linux capabilities and privilege boundary mechanics; this track adds Pod Security Standards restricted profiles, seccomp, and container securityContext fields.
- **Cross-track ownership:** [terraform · Module 08 §5: Kubernetes-Native Policy Engines: Kyverno vs Gatekeeper vs ValidatingAdmissionPolicy](../../terraform/modules/08-testing-and-policy-as-code.md#5-kubernetes-native-policy-engines-kyverno-vs-gatekeeper-vs-validatingadmissionpolicy) owns shared policy-as-code theory across OPA, CEL, and Kyverno; this track adds in-tree ValidatingAdmissionPolicy, webhook admission, and CKS enforcement patterns.

## Interview Drill

<details><summary>1. What is the fundamental difference between legacy ServiceAccount tokens and modern Bound ServiceAccount Tokens, and why are legacy tokens a severe security liability?</summary>

Legacy tokens were static, non-expiring JWTs stored as standard `Secret` objects in `etcd`. They possessed infinite validity, had no audience restrictions (`aud`), and were not cryptographically bound to the lifecycle of the Pod consuming them. If an attacker exfiltrated a legacy token, they retained unauthorized API access indefinitely until an administrator manually discovered and deleted the Secret.

Modern Bound ServiceAccount Tokens (generated via the `TokenRequest` API) are short-lived (default 1 hour), projected directly into container memory without creating static Secrets, restricted to specific target audiences (preventing token relay attacks), and cryptographically bound to the Pod's UID. When the Pod terminates, the API server immediately rejects the token even if its expiration timestamp has not elapsed.
</details>

<details><summary>2. How do User Namespaces (promoted to GA in Kubernetes v1.36) protect the host node from container breakout vulnerabilities?</summary>

In traditional Linux containers without user namespaces, UID 0 (root) inside the container is identical to UID 0 (root) on the host kernel. If an attacker escapes the container filesystem (via a kernel exploit or dangerous host mount), they arrive on the host with full root privileges.

User Namespaces (`hostUsers: false`) map the container's UID/GID space to an unprivileged range on the host (e.g., container UID 0 maps to host UID 100000). While the process operates as root inside the container boundary, the host kernel views and constrains every syscall under the unprivileged host UID. If the process breaks out, it possesses zero administrative privileges on the host system.
</details>

<details><summary>3. Why is `ValidatingAdmissionPolicy` (CEL) architecturally superior to deploying external admission webhooks like OPA Gatekeeper?</summary>

External admission webhooks execute as HTTP servers inside or outside the cluster. When evaluating high-throughput object mutations, external webhooks introduce network latency, TLS certificate expiration hazards, and catastrophic single-point-of-failure risks: if the webhook Pod is down and `failurePolicy: Fail` is configured, the cluster cannot create or update any resources.

`ValidatingAdmissionPolicy` evaluates rules in-tree directly within the `kube-apiserver` process using the Common Expression Language (CEL). It executes in microseconds with zero network overhead, has no external dependencies, eliminates webhook deadlock loops during cluster bootstrap, and requires no auxiliary controllers.
</details>

<details><summary>4. In RBAC, what is the danger of granting a user the `escalate` verb on `roles` or `clusterroles`?</summary>

By design, Kubernetes RBAC prevents privilege escalation: an API user cannot create or update a Role containing permissions that the user does not personally already possess.

Granting the `escalate` verb explicitly bypasses this security check. A user with `escalate` permissions on `clusterroles` can create a new ClusterRole granting `*` on `*` (cluster-admin) or add dangerous permissions to their own role, escalating their privileges to full cluster compromise.
</details>

<details><summary>5. What are the three profiles defined in the Pod Security Standards (PSS), and what is the key difference between Baseline and Restricted?</summary>

The three PSS profiles are:

1. **`Privileged`**: Completely unrestricted; permits host namespaces, privileged containers, and raw device access (intended for system CNI/CSI daemons).
2. **`Baseline`**: Prevents known privilege escalations with minimal application friction. Disallows privileged mode, `hostPID`, `hostIPC`, `hostNetwork`, and `hostPath` mounts, but allows containers to run as root by default.
3. **`Restricted`**: Hardened Zero-Trust profile. In addition to Baseline rules, it strictly requires `runAsNonRoot: true`, drops all Linux capabilities except `NET_BIND_SERVICE`, enforces `readOnlyRootFilesystem: true`, restricts volume types to safe primitives, and requires `seccompProfile: RuntimeDefault`.

</details>

<details><summary>6. How does Falco detect runtime container compromises, and what is the difference between its eBPF probe and kernel module?</summary>

Falco intercepts low-level Linux kernel system calls (such as `execve`, `openat`, `socket`, `ptrace`) at the operating system boundary and evaluates them against declarative rules to detect abnormal behavior (e.g., spawning a shell inside a container, modifying `/etc/shadow`, opening outbound connections to cloud metadata endpoints).

- **Kernel Module (`falco.ko`)**: A traditional dynamically loadable kernel module inserted into the host kernel. Offers high performance but requires kernel headers matching the exact host OS and carries stability risks if a panic occurs.
- **eBPF Probe**: Modern, safe architecture. Runs sandboxed eBPF bytecode verified by the kernel's in-tree eBPF verifier before execution. It cannot crash the host kernel, supports modern immutable distributions, and functions in environments where custom kernel module loading is prohibited.

</details>

<details><summary>7. What is envelope encryption in the context of Kubernetes Secrets encryption at rest with KMS v2?</summary>

Envelope encryption is a two-tier cryptographic architecture that avoids sending sensitive data payloads over the network to external key management services:

1. The `kube-apiserver` generates a local, random symmetric **Data Encryption Key (DEK)** to encrypt the Secret payload locally using AES-GCM.
2. The apiserver sends only the small DEK to an external Key Management Service (KMS, such as AWS KMS or HashiCorp Vault), which encrypts the DEK using a master **Key Encryption Key (KEK)** residing securely inside an HSM.
3. The encrypted DEK and the encrypted payload are stored together in `etcd`. To decrypt, the apiserver requests the KMS to decrypt the DEK, and then uses the decrypted DEK in memory to read the Secret.

</details>

---

## 16. Proof Map and Verification

The formal security models, RBAC graph traversals, and CEL policy expressions detailed in this module are verified by test suites in [`examples/ts/11-security-hardening-and-cks.test.ts`](../examples/ts/11-security-hardening-and-cks.test.ts):

- **RBAC Reachability & Escalation Verification**: Models the Kubernetes RBAC graph to assert that subjects without `escalate` or `bind` cannot elevate their effective permissions.
- **Pod Security Admission State Transitions**: Evaluates candidate Pod manifests against `Privileged`, `Baseline`, and `Restricted` profile schemas, validating automated rejection logic.
- **CEL Expression Engine**: Implements the Common Expression Language AST evaluator to assert that non-compliant container ports and missing drop capabilities trigger expected admission denials.
- **Falco Syscall Rule AST Matching**: Tests rule condition evaluation across simulated Linux system call event streams, asserting alert generation upon unauthorized process execution.

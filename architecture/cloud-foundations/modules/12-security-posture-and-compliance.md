# Module 12: Security Posture and Compliance

Securing cloud environments requires a defense-in-depth model that integrates cryptographic key management, immutable audit logging, continuous posture scanning, policy-as-code guardrails, and cryptographic software supply-chain integrity.

## 1. KMS Key Hierarchies and Secrets Management

Modern cloud cryptography enforces a strict separation between Key Management Services (KMS) and Secrets Managers:

| Component | Primary Purpose | Cryptographic Mechanism | Data Stored |
| :-- | :-- | :-- | :-- |
| **Key Management Service (KMS)** | Generating, rotating, and managing cryptographic root keys | Hardware Security Modules (FIPS 140-2/3 Level 3 validated HSMs) | Cryptographic keys only; never stores arbitrary passwords or strings |
| **Secrets Manager** | Storing, retrieving, and automatically rotating arbitrary secrets | Encrypted with KMS at rest; integrated with RDS/databases for password rotation | Database passwords, third-party API tokens, OAuth client secrets, TLS certificates |

```mermaid
flowchart TD
    HSM["Hardware Security Module (FIPS 140-3 L3)"] --> CMK["Customer Managed Key (CMK)"]
    CMK -->|"Envelope Encryption"| DataKey["256-bit AES Data Key"]
    DataKey --> EncData["Customer Data / S3 / EBS"]
    CMK -->|"Encrypts at Rest"| SecMgr["Secrets Manager"]
    SecMgr --> App["Application Runtimes (Database Passwords)"]
```

### Key Types and Rotation

- **AWS / Provider Managed Keys**: Default keys managed by the provider (e.g., `aws/s3`). Free of charge, but permissions cannot be customized, and they cannot be shared across cloud accounts.
- **Customer Managed Keys (CMKs)**: Created and controlled by the organization. Allows granular key policies, cross-account sharing, and automated annual rotation. When a CMK is rotated, KMS preserves the prior key material to decrypt historical ciphertext while using the new key version for all subsequent encrypt operations.

## 2. Audit Trails: Management Events vs. Data Events

Audit trails provide forensic proof of who executed what action, against which resource, from what IP address, and at what timestamp.

```mermaid
flowchart LR
    subgraph Mgmt["Management Events (Control Plane)"]
        M1["ec2:RunInstances"]
        M2["iam:CreateRole"]
        M3["s3:CreateBucket"]
        M_Cost["Included free of charge in basic audit trail"]
    end
    subgraph Data["Data Events (Data Plane)"]
        D1["s3:GetObject"]
        D2["s3:PutObject"]
        D3["lambda:Invoke"]
        D_Cost["High volume; billed per 100k events"]
    end
```

- **Management Events (Control Plane)**: Record administrative mutations (e.g., creating a VPC, attaching an IAM policy, launching an EC2 instance). These are captured by default across the entire account.
- **Data Events (Data Plane)**: Record high-frequency payload operations on resources (e.g., reading an individual object via `s3:GetObject` or invoking a Lambda function). Because data plane traffic can generate billions of operations per day, logging data events incurs significant ingestion and storage costs. Data events should be enabled selectively on compliance-sensitive buckets rather than globally.

## 3. Cloud Security Posture Management (CSPM) and Data Perimeters

A **Cloud Security Posture Management (CSPM)** engine (such as AWS Security Hub, Google Cloud Security Command Center, or Microsoft Defender for Cloud) continuously scans all provisioned infrastructure against established benchmarks (CIS Benchmarks, NIST 800-53, PCI-DSS).

### Data Perimeter Architecture

A **Data Perimeter** is an architectural boundary that guarantees:

1. **Trusted Identities**: Only identities belonging to the organization can access data.
2. **Trusted Resources**: Company identities can access only resources owned by the company (preventing data exfiltration to external personal accounts).
3. **Trusted Networks**: Resources can be accessed only from trusted corporate VPCs or corporate IP ranges.

```mermaid
flowchart TD
    Req["Incoming API Request"] --> Check1{"Is Principal from Trusted Organization?"}
    Check1 -->|"No"| Block["DENIED (Untrusted Identity)"]
    Check1 -->|"Yes"| Check2{"Is Target Resource Owned by Organization?"}
    Check2 -->|"No"| BlockExfil["DENIED (Exfiltration Attempt to Outside Account)"]
    Check2 -->|"Yes"| Check3{"Is Request Originating from VPC Endpoint?"}
    Check3 -->|"No"| BlockNet["DENIED (Untrusted Public Network)"]
    Check3 -->|"Yes"| Allow["ALLOWED"]
```

## 4. Policy-as-Code: OPA/Rego and Terraform Policy

Relying on human code reviews to catch security mistakes in Terraform or Kubernetes manifests is prone to errors. **Policy-as-Code** evaluates Infrastructure-as-Code (IaC) plans deterministically inside CI/CD pipelines before resources are provisioned.

### Open Policy Agent (OPA) / Rego Example

The following declarative Rego rule blocks any S3 bucket configured with public read access:

```rego
package cloud.security

default allow = true

deny[msg] {
    resource := input.resource_changes[_]
    resource.type == "aws_s3_bucket"
    resource.change.after.acl == "public-read"
    msg := sprintf("Security Violation: Bucket '%v' must not have public-read ACL!", [resource.name])
}

allow = false {
    count(deny) > 0
}
```

If an engineer opens a pull request containing `acl = "public-read"`, `opa test` fails with a non-zero exit code, blocking the merge gate automatically.

## 5. Software Supply Chain Security: Image Signing and SLSA

Deploying untrusted third-party container images directly into production Kubernetes or ECS clusters exposes workloads to malware injection and supply-chain compromises.

```mermaid
sequenceDiagram
    autonumber
    participant CI as "GitLab CI / GitHub Actions"
    participant Sig as "Cosign / Sigstore (OIDC)"
    participant Reg as "Container Registry (ECR / Artifact Registry)"
    participant K8s as "Kubernetes / Admission Controller (Kyverno)"

    CI->>CI: 1. Build container image & generate SBOM
    CI->>Sig: 2. Sign image using ephemeral OIDC key (Keyless)
    Sig-->>Reg: 3. Push cryptographic signature & attestation alongside image
    K8s->>Reg: 4. Intercept deployment request: Pull image & signature
    K8s->>K8s: 5. Verify cryptographic signature against trusted corporate IdP
    alt Valid Signature
        K8s->>K8s: 6a. Permit Pod scheduling
    else Invalid / Unsigned Image
        K8s->>K8s: 6b. REJECT! Pod execution blocked by admission policy
    end
```

- **Container Image Signing (Cosign / Sigstore)**: Cryptographically binds container digest hashes to corporate CI/CD identities using keyless OIDC signing.
- **Admission Controllers (Kyverno / OPA Gatekeeper)**: Enforces that cluster nodes reject any container image lacking a valid cryptographic signature from the trusted CI pipeline.

## 6. Executable Proofs

The policy-as-code guardrails blocking public S3 buckets and open SSH ingress on port 22 are verified in our test suite:

| Assertion / Invariant | Implementation Mechanism | Test File Reference |
| :-- | :-- | :-- |
| **Public Object Storage Prevention** | Policy rule engine rejects `public-read` bucket definitions | [`../examples/12-policy-as-code-and-guardrails.test.ts`](../examples/12-policy-as-code-and-guardrails.test.ts) |
| **Open Port 22 Ingress Denial** | Policy rule engine rejects security group rules allowing `0.0.0.0/0:22` | [`../examples/12-policy-as-code-and-guardrails.test.ts`](../examples/12-policy-as-code-and-guardrails.test.ts) |

## 7. Then vs. Now: Security Paradigm Shift

- **Then**: Manual perimeter firewalls; static credentials stored in text files; manual security audits once a year; deploying untrusted container images without provenance.
- **Now**: Data perimeter architecture; hardware-backed KMS envelope encryption; policy-as-code evaluation on every pull request; cryptographically signed container supply chains (Sigstore/SLSA).

## 8. Provider Mapping Matrix

| Concept | AWS | Google Cloud | Microsoft Azure | Cloudflare |
| :-- | :-- | :-- | :-- | :-- |
| **Audit Trails** | AWS CloudTrail | Google Cloud Audit Logs | Azure Activity Log / Monitor | Workers Logs / Audit Logs |
| **KMS Service** | AWS KMS | Cloud KMS | Azure Key Vault | Secrets Store |
| **CSPM Scanner** | AWS Security Hub | Security Command Center (SCC) | Microsoft Defender for Cloud | Cloudflare Security Center |
| **Data Perimeter** | Resource Control Policies (RCP) | VPC Service Controls | Service Endpoints / Private Link | Zero Trust Network Access |
| **Policy-as-Code** | Terraform Policy / OPA | Google Cloud Policy Controller | Azure Policy (Bicep/ARM) | Wrangler Config Validation |

## 9. Algorithm: Policy-as-Code Guardrail Scan

<!-- algorithm: POLICY_GUARDRAIL_SCAN lib=../examples/lib/cloud-models.ts#PolicyGuardrailEngine -->

```text
POLICY_GUARDRAIL_SCAN(resource)
1  violations := empty list
2  if resource.type is an object-storage bucket type then
3      if resource.acl = 'public-read' OR allow_public_access = true OR public_network_access_enabled = true then
4          append SEC-01-NO-PUBLIC-OBJECT-STORAGE violation
5      end if
6  end if
7  if resource.type is a network rule type then
8      cidr := resource.cidr_blocks
9      port := resource.from_port OR resource.ports OR resource.destination_port_range
10     // invariant: NET-02 fires only when 0.0.0.0/0 is present together with port 22; a rule missing either conjunct emits no violation
11     if 0.0.0.0/0 in cidr AND port = 22 then
12         append NET-02-NO-OPEN-INGRESS-PORT-22 violation
13     end if
14 end if
15 return violations
```

**Optimizations:** Evaluating each rule as $O(1)$ predicate checks over a resource avoids parsing a full plan graph at runtime, while compiling the same predicates into OPA/Rego or Terraform Policy allows vectorized evaluation against an entire plan; the trade-off is maintaining provider type and property aliases as new resource schemas appear. **Complexity:** $O(1)$ time per resource rule evaluation, $O(R)$ for a plan of $R$ resources, and $O(1)$ space per violation record.

Implementation: [`examples/lib/cloud-models.ts`](../examples/lib/cloud-models.ts).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Enabling data events for every object store in the account**

- **Naive assumption / failure mode:** Turning on all CloudTrail data events is assumed to be a safe compliance default because audit logs are valuable.
- **Mechanism and observable signal:** High-volume object reads and writes generate enormous event streams billed per event and stored indefinitely, so audit ingestion and storage charges can grow faster than workload cost; the signal is a data-event delivery and storage spike correlated with normal application traffic.
- **Production practice and trade-off:** Enable data events selectively for compliance-critical buckets and route them through lifecycle retention or archive storage, keeping management events on by default; the trade-off is deliberate forensic coverage boundaries documented per bucket.

**Case 2: Keyless image admission accepting any trusted CA identity**

- **Naive assumption / failure mode:** An admission policy verifies that a container image has a valid signature from the public keyless signing infrastructure and assumes any valid signature proves it came from the company's pipeline.
- **Mechanism and observable signal:** Without constraining issuer and subject claims to the corporate repository identity, an attacker can sign a malicious image with their own identity and pass verification; the signal is an admitted image whose signature identity does not match the expected CI subject.
- **Production practice and trade-off:** Pin the admission policy to the expected issuer and subject or workflow identity, and verify signatures before scheduling; the trade-off is updating policy whenever repository or pipeline identity conventions change.

**Case 3: Data perimeter enforced only by trusted-identity checks**

- **Naive assumption / failure mode:** A data perimeter that blocks untrusted principals is assumed to prevent exfiltration by a compromised trusted role.
- **Mechanism and observable signal:** A trusted identity can still copy data to an external resource or personal account if the trusted-resource and trusted-network conditions are missing; the signal is a successful write from a corporate role to a resource outside organization ownership.
- **Production practice and trade-off:** Enforce trusted identity, trusted resource, and trusted network conditions together through organization policies, resource control policies, and endpoint policies; the trade-off is legitimate external sharing requires explicit, auditable exceptions.

## Expert and Niche Boundary Cases

- **Public object-storage guardrail — Trigger:** An infrastructure-as-code resource defines an object-storage bucket with a public ACL or public network flag. **Observable signal:** The guardrail returns rule `SEC-01-NO-PUBLIC-OBJECT-STORAGE` for the public bucket and null for the private bucket. **Blast radius:** A public-read bucket exposes stored data to internet discovery before any detective scan can remediate it. **Decision/containment rule:** Block public bucket properties in the pre-merge policy gate and keep detective scanning for drift and out-of-band changes. Proof: [`../examples/12-policy-as-code-and-guardrails.test.ts`](../examples/12-policy-as-code-and-guardrails.test.ts) › `"detects public object storage bucket in IaC resource definition"` — asserts the public-read bucket yields the SEC-01 violation and the private bucket yields null.
- **Open SSH ingress guardrail — Trigger:** A security-group rule allows `0.0.0.0/0` ingress on TCP port 22 while another allows port 443 from the same range. **Observable signal:** The SSH rule returns `NET-02-NO-OPEN-INGRESS-PORT-22` and the HTTPS rule returns null. **Blast radius:** An internet-open SSH rule invites credential stuffing and exploitation across the entire attached network segment. **Decision/containment rule:** Reject `0.0.0.0/0` or `::/0` ingress on administrative ports at plan time and require a bastion or session-manager path. Proof: [`../examples/12-policy-as-code-and-guardrails.test.ts`](../examples/12-policy-as-code-and-guardrails.test.ts) › `"rejects open ingress port 22 on security group rules"` — asserts the `0.0.0.0/0:22` rule yields NET-02 and the `0.0.0.0/0:443` rule yields null.
- **KMS key material never stored as arbitrary secret — Trigger:** An application attempts to store a database password or API token as key material inside a KMS key or expects KMS to return the stored password. **Observable signal:** The operation is invalid because KMS manages cryptographic keys and executes encrypt/decrypt, while secrets managers store and rotate arbitrary secret strings encrypted by KMS. **Blast radius:** Misusing key services as secret stores weakens rotation, audit, and key-policy boundaries for all encrypted data. **Decision/containment rule:** Keep keys in KMS and rotate secrets in a secrets manager integrated with KMS encryption. Proof: non-executable — HSM-backed key custody and secrets-manager rotation are provider-managed behaviors not simulated by the deterministic suite in `../examples/`; see [KMS Key Hierarchies and Secrets Management](#1-kms-key-hierarchies-and-secrets-management).

## Continuity

- **Previous module:** [Module 11: Resilience, Disaster Recovery and Multi-Region](11-resilience-dr-and-multi-region.md)
- **Next module:** [Module 13: Observability and Operations](13-observability-and-operations.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 12 of 14 on the ordered route: covers KMS, audit trails, data perimeters, and policy-as-code before observability.
- **Cross-track ownership:** [terraform · Module 08 §3: Open Policy Agent (OPA), Rego Semantics, and Conftest Plan Evaluation](../../../technologies/terraform/modules/08-testing-and-policy-as-code.md#3-open-policy-agent-opa-rego-semantics-and-conftest-plan-evaluation) owns policy-as-code engine semantics and plan evaluation; this track adds cloud guardrail rules and CI gate framing.
- **Cross-track ownership:** [security-identity · Module 12 §4: Package Provenance, Sigstore & SLSA Framework](../../../architecture/security-identity/modules/12-supply-chain-and-dependency-security.md#4-package-provenance-sigstore--slsa-framework) owns supply-chain provenance and signing; this track adds cloud container admission verification and keyless signing context.

---

## Interview Drill

<details><summary>1. What is the difference between a Key Management Service (KMS) and a Secrets Manager?</summary>

A Key Management Service (KMS) manages the lifecycle of cryptographic root keys (generation, rotation, and authorization) backed by FIPS-validated Hardware Security Modules (HSMs). KMS never stores arbitrary plaintext secrets; it executes cryptographic operations (encrypt, decrypt, sign, verify). A Secrets Manager stores and retrieves arbitrary sensitive strings (such as database passwords, API tokens, and TLS private keys), encrypting them at rest with a KMS key and providing automated rotation scripts.
</details>

<details><summary>2. Why are CloudTrail Data Events not enabled by default across all S3 buckets in an AWS account?</summary>

Management events record control plane actions (e.g., creating a bucket, updating IAM policies) and are included by default. Data events record data plane operations (e.g., `s3:GetObject`, `s3:PutObject`, `lambda:Invoke`). In high-throughput architectures, data plane operations can reach billions of requests per day. Logging every single object read and write generates massive ingestion and storage bills ($0.10 per 100,000 events in CloudTrail). Therefore, data events must be enabled selectively on compliance-critical buckets.
</details>

<details><summary>3. What is a "Data Perimeter" in cloud security architecture?</summary>

A Data Perimeter is a set of overarching guardrails (implemented via SCPs, Resource Control Policies, VPC endpoint policies, and network firewalls) that enforces three rules: (1) Only trusted identities (company employees and IAM roles) can access data; (2) Trusted identities can access only trusted resources (preventing employees from copying data to external personal AWS accounts); (3) Data can be accessed only from trusted network locations (corporate VPCs or VPNs).
</details>

<details><summary>4. How does Policy-as-Code (such as OPA/Rego) improve security compared to detective cloud scanners?</summary>

Detective cloud scanners (like AWS Config or Azure Policy Audit) evaluate resources _after_ deployment. If an engineer applies an insecure configuration (e.g., opening port 22 to `0.0.0.0/0`), the resource is live on the public internet for several minutes before the scanner detects it and alerts security. Policy-as-Code evaluates the declarative IaC plan (e.g., `terraform plan -out=plan.json`) inside the CI/CD pipeline _before_ deployment, rejecting non-compliant configurations with a failed build so the vulnerable resource is never provisioned.
</details>

<details><summary>5. Explain how keyless container image signing (Cosign / Sigstore) protects Kubernetes production clusters.</summary>

Keyless signing uses OpenID Connect (OIDC) to authenticate the CI/CD runner. When the pipeline builds an image, it requests an ephemeral cryptographic certificate tied to the repository and branch name from a public/private Sigstore CA (Fulcio), signs the image digest, and publishes the signature to an immutable transparency log (Rekor). When Kubernetes schedules the pod, an admission controller (e.g., Kyverno) intercepts the request and verifies that the image carries a cryptographic signature from the verified CI/CD identity. Unsigned or modified images are immediately rejected.
</details>

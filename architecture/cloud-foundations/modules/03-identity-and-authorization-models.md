# Module 03: Identity and Authorization Models

Identity and access management (IAM) represents the fundamental control boundary in cloud computing. In traditional on-premises networks, security perimeters were governed primarily by physical firewalls and network segmentation. In the cloud, the identity plane _is_ the network perimeter.

## 1. Core Authorization Models: RBAC vs. ABAC vs. ReBAC

Cloud authorization architectures rely on three primary access control formalisms:

| Model | Formal Mechanism | Strengths | Operational Failure Modes |
| :-- | :-- | :-- | :-- |
| **Role-Based Access Control (RBAC)** | Principals are assigned to static Roles; Roles are granted explicit action sets on resources | Predictable, straightforward auditability, simple directory integration | Role explosion: as teams scale, organizations accumulate thousands of redundant, overlapping roles |
| **Attribute-Based Access Control (ABAC)** | Permissions are evaluated dynamically using policies that compare attributes of the Principal, Resource, Action, and Environment | Scales seamlessly with organizational growth; single policy governs thousands of resources via tags | Governance opacity: difficult to audit who has access to what without evaluating the entire dynamic policy engine |
| **Relationship-Based Access Control (ReBAC)** | Access is derived from graph relations between subjects and objects (e.g., Zanzibar, Cedar, OpenFGA) | Expresses complex nested hierarchies and multi-tenant sharing models | High graph query evaluation overhead; not supported natively as a primary cloud control plane protocol |

## 2. Formal IAM Evaluation Algorithm

Cloud authorization evaluation engines (such as AWS IAM, Google Cloud IAM Conditions, and Azure Role Assignments) process authorization requests using a deterministic evaluation algebra:

```mermaid
flowchart TD
    Req["Incoming API Request: (Principal, Action, Resource, Context)"] --> P1{"Is there an EXPLICIT DENY in any applicable policy?"}
    P1 -->|"YES"| Deny["DENIED_EXPLICIT (Request Terminated)"]
    P1 -->|"NO"| P2{"Is there an EXPLICIT ALLOW in an applicable policy?"}
    P2 -->|"YES"| Allow["ALLOWED (Request Authorized)"]
    P2 -->|"NO"| DefaultDeny["DENIED_DEFAULT (Implicit Deny)"]
```

### The Three Inviolable Laws of IAM Evaluation

1. **Default Deny by Default**: Every request begins in an implicit deny state. Unless an affirmative `Allow` statement is evaluated, access is refused.
2. **Explicit Deny is an Absorbing Element**: If any policy statement matching the request contains `Effect: Deny` and satisfying all conditions, the evaluation immediately halts and returns an absolute Deny, regardless of how many `Allow` statements exist elsewhere.
3. **Identity vs. Resource Policy Union**: When a principal in Account A accesses a resource in Account A, either an identity-based policy or a resource-based policy can grant access. When accessing a resource across accounts (Account A principal accessing Account B resource), **both** Account A (identity policy) and Account B (resource policy or assumed role) must explicitly grant permission.

![Cloud IAM Deterministic Policy Evaluation Pipeline Animation: Explicit Deny Short-Circuit, Explicit Allow, and Implicit Deny](../assets/03-iam-policy-evaluation-animated.svg)

_Step-by-step mechanics:_ (1) Every request tuple enters in a fail-closed default-deny state and evaluates all applicable policies (SCPs, permission boundaries, identity, and resource policies). (2) Any matching `Effect: Deny` acts as an absorbing short-circuit (`DENIED_EXPLICIT`), whereas `ALLOWED` requires an explicit `Allow` (both accounts for cross-account calls) and omission falls through to `DENIED_DEFAULT`.

## 3. Workload Identity Federation: Eliminating Static Keys

Historically, software running outside a cloud provider (such as GitLab CI/CD runners or Kubernetes pods) authenticated to cloud APIs by embedding long-lived, static access keys (`AKIA...` and secret keys). Static credentials represent the leading vector for cloud security breaches: they are routinely leaked in Git commits, copied across test environments, and rarely rotated.

Modern cloud engineering mandates **Workload Identity Federation** based on the OAuth 2.0 Token Exchange specification (RFC 8693) and OpenID Connect (OIDC).

```mermaid
sequenceDiagram
    autonumber
    participant CI as "CI/CD Runner (e.g. GitLab / GitHub)"
    participant OIDC as "Identity Provider (OIDC IdP)"
    participant STS as "Cloud Security Token Service (STS)"
    participant CloudAPI as "Cloud Resources (S3 / KMS / DB)"

    CI->>OIDC: 1. Request signed JSON Web Token (JWT) with repository claims
    OIDC-->>CI: 2. Return cryptographically signed JWT
    CI->>STS: 3. Call AssumeRoleWithWebIdentity (passes JWT & Role ARN)
    STS->>OIDC: 4. Verify signature via OIDC JWKS public keys
    STS-->>CI: 5. Return short-lived temporary STS credentials (15-60 min)
    CI->>CloudAPI: 6. Execute terraform apply with ephemeral credentials
```

### OIDC Trust Policy Configuration

An IAM role trust policy verifies claims within the incoming JWT to ensure only authorized repositories and branches can assume the role:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::111122223333:oidc-provider/gitlab.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "gitlab.com:sub": "project_path:my-org/my-infra:ref_type:branch:ref:main",
          "gitlab.com:aud": "https://aws.amazon.com"
        }
      }
    }
  ]
}
```

## 4. The Confused Deputy Problem and External IDs

The **Confused Deputy Problem** is a privilege escalation vulnerability that arises when a client convinces a trusted service (the "deputy") to act on its behalf to access resources the client has no authority to touch.

### Scenario Breakdown

Imagine a third-party SaaS monitoring platform (`Account 1111`) that reads S3 metrics from customer accounts. Customer Alice (`Account 2222`) grants Account 1111 permission to assume an IAM role in her account. Malicious Customer Bob (`Account 3333`) also subscribes to the SaaS platform. Bob configures his SaaS dashboard to target Alice's role ARN. If the SaaS platform simply calls `sts:AssumeRole` targeting Alice's role ARN without additional verification, Bob has successfully leveraged the SaaS platform as a confused deputy to steal Alice's data.

```mermaid
flowchart TD
    Attacker["Malicious Customer Bob"] -->|"Configure Target: Alice Role ARN"| SaaS["Third-Party SaaS Service (Deputy)"]
    SaaS -->|"AssumeRole without ExternalId"| AliceRole["Alice IAM Role in Account 2222"]
    AliceRole -->|"Unauthorized Exfiltration"| S3["Alice S3 Bucket Data"]
```

### The Remedy: Cryptographic External IDs

To prevent this exploit, Alice's role trust policy mandates an `sts:ExternalId` condition:

```json
{
  "Effect": "Allow",
  "Principal": { "AWS": "arn:aws:iam::111111111111:root" },
  "Action": "sts:AssumeRole",
  "Condition": {
    "StringEquals": {
      "sts:ExternalId": "alice-unique-secret-identifier-987123"
    }
  }
}
```

The SaaS provider passes Alice's unique external ID when assuming the role. Because Bob does not know Alice's external ID, the SaaS cannot be tricked into accessing Alice's account on Bob's behalf.

## 5. Executable Proofs

The deterministic IAM policy evaluation engine, ABAC condition matching, and OIDC workload federation logic are verified in our test suite:

| Assertion / Invariant | Implementation Mechanism | Test File Reference |
| :-- | :-- | :-- |
| **Explicit Deny Absorption** | Proves explicit deny overrides all broad allow permissions | [`../examples/03-iam-evaluation-and-workload-identity.test.ts`](../examples/03-iam-evaluation-and-workload-identity.test.ts) |
| **ABAC Tag Matching** | Evaluates dynamic `aws:PrincipalTag` condition keys | [`../examples/03-iam-evaluation-and-workload-identity.test.ts`](../examples/03-iam-evaluation-and-workload-identity.test.ts) |
| **OIDC Token Verification** | Simulates cryptographic claim matching for keyless CI/CD federation | [`../examples/03-iam-evaluation-and-workload-identity.test.ts`](../examples/03-iam-evaluation-and-workload-identity.test.ts) |

## 6. Then vs. Now: Cloud Identity Paradigm Shift

- **Then**: Long-lived IAM user access keys (`AKIA...`) stored in CI/CD variables and developer desktop files; static RBAC policies; shared admin credentials.
- **Now**: 100% keyless architecture using OIDC Workload Identity Federation for machines; central SSO with short-lived STS credentials for humans; ABAC tag-based governance.

## 7. Provider Mapping Matrix

| Concept | AWS | Google Cloud | Microsoft Azure | Cloudflare |
| :-- | :-- | :-- | :-- | :-- |
| **Human Identity** | IAM Identity Center | Cloud Identity / Workspace | Entra ID | Cloudflare Access |
| **Workload Identity** | IAM Roles + Instance Profiles | Service Accounts | Managed Identities | Service Tokens |
| **Federation Engine** | AWS STS (AssumeRoleWithWebIdentity) | Workload Identity Federation | Entra Workload ID | Cloudflare mTLS |
| **Policy Language** | JSON Access Policies | IAM Policy Bindings + CEL | Azure RBAC JSON / Bicep | Cloudflare Access Rules |
| **External ID Token** | `sts:ExternalId` | OIDC Audience / Subject | Tenant & Client ID | Service Token Header |

## 8. Algorithm: Deterministic IAM Policy Evaluation

<!-- algorithm: EVALUATE_IAM_POLICY lib=../examples/lib/cloud-models.ts#IamEvaluator -->

```text
EVALUATE_IAM_POLICY(policies, request)
1  explicitAllow := false
2  for each policy in policies do
3      for each statement in policy.statements do
4          if not wildcardMatch(statement.actions, request.action) then continue
5          if not wildcardMatch(statement.resources, request.resource) then continue
6          if statement.principals exists and not wildcardMatch(statement.principals, request.principal) then continue
7          if not conditionsSatisfied(statement.conditions, request) then continue
8          // invariant: no matching Deny has been observed before this point without returning; every observed match is Deny or sets explicitAllow
9          if statement.effect = Deny then
10             return DENIED_EXPLICIT
11         end if
12         if statement.effect = Allow then
13             explicitAllow := true
14         end if
15     end for
16 end for
17 return explicitAllow ? ALLOWED : DENIED_DEFAULT
```

**Optimizations:** Returning on the first matching Deny makes the Deny absorbing element and short-circuits remaining statements regardless of policy order; caching compiled wildcard patterns amortizes regular-expression construction across repeated requests at the cost of a bounded pattern cache. **Complexity:** $O(P \cdot S \cdot C)$ time for $P$ policies, $S$ statements per policy, and $C$ action/resource/principal/condition checks per statement, with $O(1)$ decision space.

Implementation: [`examples/lib/cloud-models.ts`](../examples/lib/cloud-models.ts).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: ABAC condition key missing on a newly onboarded principal**

- **Naive assumption / failure mode:** A single tag-based policy is assumed to allow every employee because the tag exists in the HR system.
- **Mechanism and observable signal:** Evaluation reads principal tags from the request context; a new hire whose session lacks the `Department` tag evaluates the condition against `undefined`, producing `DENIED_DEFAULT` without any explicit policy error. The signal is a cluster of default-denies for one login population while matching peers succeed.
- **Production practice and trade-off:** Govern tag assignment as part of joiner and mover workflows and alarm on unusual default-deny rates per role; the trade-off is identity-lifecycle automation and tag-drift monitoring in exchange for fewer access-lockout incidents.

**Case 2: Cross-account access granted by only one side of the trust boundary**

- **Naive assumption / failure mode:** Adding a resource-based bucket policy for another account's role is assumed sufficient for cross-account access.
- **Mechanism and observable signal:** Cross-account requests require an explicit grant from both the caller's identity side and the resource side, so a bucket policy alone still yields `AccessDenied` when the caller's identity policy omits the action; the signal is successful policy simulation on the resource side paired with denied calls from the role session.
- **Production practice and trade-off:** Treat cross-account grants as a two-sided contract and test both directions in CI before deployment; the trade-off is duplicated policy statements and more review surface for every external integration.

**Case 3: OIDC trust policy pinned only by issuer**

- **Naive assumption / failure mode:** A trust policy that accepts any token from `https://gitlab.com` is assumed to admit only the company's pipeline.
- **Mechanism and observable signal:** Any project on the same issuer can request a valid JWT, and without a subject or audience constraint it can assume the cloud role; the signal is an unexpected role session name or a foreign repository claim in the audit trail.
- **Production practice and trade-off:** Pin the trust policy on immutable repository, branch, and audience claims, and keep session lifetimes short; the trade-off is tighter maintenance whenever branch or pipeline identity conventions change.

## Expert and Niche Boundary Cases

- **Explicit Deny absorption over broad Allow — Trigger:** A single broad Allow covers a prefix while a narrower Deny statement covers a confidential child prefix under the same action. **Observable signal:** The public object evaluates to `ALLOWED` while the confidential object under the deny prefix returns `DENIED_EXPLICIT`. **Blast radius:** Any evaluator that treats statement order as precedence or allows an Allow to outvote a Deny leaks protected data. **Decision/containment rule:** Treat explicit Deny as an absorbing return in the evaluator and keep deny statements narrow and independently tested. Proof: [`../examples/03-iam-evaluation-and-workload-identity.test.ts`](../examples/03-iam-evaluation-and-workload-identity.test.ts) › `"demonstrates explicit deny overrides broad allow permissions"` — asserts `ALLOWED` for the public report path and `DENIED_EXPLICIT` for the confidential folder.
- **ABAC principal tag boundary — Trigger:** Two principals invoke the same action under a tag-conditioned policy with different `aws:PrincipalTag/Department` values. **Observable signal:** The matching tag returns `ALLOWED` and the non-matching tag returns `DENIED_DEFAULT`. **Blast radius:** A missing tag must fail closed, while a mis-evaluated condition key could grant permissions across departments. **Decision/containment rule:** Normalize condition key values and require explicit tag coverage before granting access; test one matching and one non-matching principal per ABAC policy. Proof: [`../examples/03-iam-evaluation-and-workload-identity.test.ts`](../examples/03-iam-evaluation-and-workload-identity.test.ts) › `"evaluates ABAC principal tag condition keys"` — asserts `ALLOWED` for `PlatformEngineering` and `DENIED_DEFAULT` for `Sales`.
- **OIDC federation claim validation boundary — Trigger:** A workload presents a JWT whose issuer, subject, audience, and expiry must match the configured trust policy. **Observable signal:** A token with matching issuer, subject, and audience before expiry passes, while tokens from a wrong issuer or with a wrong audience are rejected. **Blast radius:** Accepting a wrong issuer lets any tenant of that identity provider assume the role, accepting a wrong audience lets a token minted for another relying party be replayed, and accepting expired tokens violates short-lived credential guarantees. **Decision/containment rule:** Validate issuer, subject/repository, audience, and expiry before exchanging the JWT for short-lived STS credentials. Proof: [`../examples/03-iam-evaluation-and-workload-identity.test.ts`](../examples/03-iam-evaluation-and-workload-identity.test.ts) › `"proves OIDC workload identity eliminates static long-lived credentials"` — asserts the matching issuer, subject, and audience request is accepted, while mismatched-issuer and wrong-audience tokens are rejected.

## Continuity

- **Previous module:** [Module 02: Resource Hierarchy and Governance](02-resource-hierarchy-and-governance.md)
- **Next module:** [Module 04: Virtual Networking and CIDR Planning](04-virtual-networking.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 3 of 14 on the ordered route: defines IAM evaluation and keyless workload identity before networking isolation.
- **Cross-track ownership:** [security-identity · Module 07 §7: OAuth Token Exchange (RFC 8693) for Delegation](../../../architecture/security-identity/modules/07-oidc-and-federation.md#7-oauth-token-exchange-rfc-8693-for-delegation) owns token exchange and federation protocol mechanics; this track adds cloud STS trust-policy composition and workload identity federation.
- **Cross-track ownership:** [security-identity · Module 10 §1: Evolution of Access Control Models](../../../architecture/security-identity/modules/10-authorization-models.md#1-evolution-of-access-control-models) owns formal authorization model theory; this track adds the cloud IAM evaluation algebra, explicit-deny precedence, and ABAC condition keys.

---

## Interview Drill

<details><summary>1. In what scenario can an action be allowed even if an IAM user's attached policy does not contain an Allow statement for that action?</summary>

In a same-account scenario, an action can be authorized if a **Resource-Based Policy** (such as an S3 Bucket Policy, KMS Key Policy, or SQS Queue Policy) explicitly grants the principal permission to perform that action. For intra-account access, the authorization engine evaluates the union of identity-based policies and resource-based policies; an affirmative Allow in either policy authorizes the request (provided no explicit Deny exists).
</details>

<details><summary>2. How does Attribute-Based Access Control (ABAC) prevent "role explosion" in large engineering organizations?</summary>

In traditional RBAC, creating a new development team or project requires authoring distinct roles and policies for each team. In ABAC, a single generic policy is written using condition keys (e.g., allow `s3:GetObject` if `aws:PrincipalTag/Department == aws:ResourceTag/Department`). When a new team or resource is added, administrators simply apply the appropriate tags to the principal and resource. The policy dynamically authorizes matching tags without requiring any modification to the IAM policy definitions.
</details>

<details><summary>3. Why is OIDC workload identity federation more secure than rotating static access keys every 90 days?</summary>

Rotating static keys leaves a continuous 90-day window of vulnerability if a key is intercepted, leaked, or cached in log files. OIDC Workload Identity Federation completely eliminates static secrets: the CI/CD runner presents an ephemeral JWT that is validated cryptographically by the cloud STS service, which issues temporary credentials valid for only 15–60 minutes. There are no secrets stored on disk or in environment variables that can be leaked.
</details>

<details><summary>4. Explain the mechanics of the Confused Deputy problem and how `sts:ExternalId` mitigates it.</summary>

The confused deputy problem occurs when a trusted third-party service with elevated privileges is tricked by a malicious customer into executing actions on another customer's resources. An `sts:ExternalId` is a shared secret agreed upon between the customer and the third-party SaaS vendor. When the SaaS assumes the customer's role, it must supply that unique external ID in the STS request. Because other tenants cannot guess or provide another customer's unique external ID, the SaaS cannot be coerced into unauthorized cross-tenant role assumption.
</details>

<details><summary>5. What is the authorization outcome if a request matches an Allow in an IAM policy, an Allow in a Resource policy, and an explicit Deny in an SCP?</summary>

The request is unconditionally Denied (`DENIED_EXPLICIT`). In cloud authorization algebra, an explicit Deny in any applicable policy (including SCPs, permission boundaries, identity policies, or resource policies) immediately acts as an absorbing element that overrides all concurrent or downstream Allow statements.
</details>

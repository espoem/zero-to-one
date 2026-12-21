# Module 04 — Public Key Infrastructure, X.509 & Mutual TLS (mTLS)

Trust on the internet is anchored in Public Key Infrastructure (PKI). Without a verifiable cryptographic mechanism to bind a public encryption key to an asserted real-world identity (such as a domain name or a microservice identifier), secure key exchange algorithms like Diffie-Hellman are completely vulnerable to on-path Man-in-the-Middle (MITM) impersonation. This module analyzes the X.509 certificate standard, RFC 5280 certification path validation, revocation systems (CRL, OCSP, CRLite), the ACME protocol, CA/Browser Forum SC-081 certificate lifespan reductions, and Mutual TLS (mTLS) workload identity architectures using SPIFFE/SPIRE.

---

## 1. X.509 Certificate Architecture (RFC 5280)

An **X.509 v3 Certificate** is an ASN.1 structured, DER/PEM encoded digital credential signed by a trusted Certification Authority (CA) that cryptographically binds a Subject's identity to their public key.

```mermaid
graph TD
    subgraph Certificate["X.509 v3 Certificate Structure"]
        TBS["TBSCertificate (To-Be-Signed)"]
        SigAlg["SignatureAlgorithm (e.g. ecdsa-with-SHA256)"]
        SigValue["SignatureValue (Digital Signature from Issuer)"]

        subgraph TBSFields["TBS Fields"]
            Serial["SerialNumber (Unique Int)"]
            Issuer["Issuer (CA Distinguished Name)"]
            Validity["Validity (notBefore &amp; notAfter)"]
            Subject["Subject (Entity Distinguished Name)"]
            SPKI["SubjectPublicKeyInfo (Algorithm &amp; Public Key)"]
            Exts["Standard Extensions"]
        end
    end
    TBS --- TBSFields
    TBS --> SigAlg
    SigAlg --> SigValue
```

### Critical X.509 Extensions (RFC 5280)

1. **Subject Alternative Name (SAN)**:
   - **Crucial Rule**: Modern TLS clients (browsers, cURL, Go, Node.js) completely ignore the legacy `Common Name` (CN) attribute in the Subject field. Hostname validation is performed **exclusively** against the SAN extension (`dNSName: api.example.com`, `iPAddress: 192.0.2.1`, or `uniformResourceIdentifier: spiffe://...`).
2. **Basic Constraints (`2.5.29.19`)**:
   - `cA: BOOLEAN`: Indicates whether the certified public key belongs to a Certification Authority authorized to issue child certificates. Leaf certificates must strictly set `cA: FALSE`.
   - `pathLenConstraint: INTEGER`: Limits the maximum number of intermediate CAs that may follow this certificate in a valid certificate path.
3. **Key Usage (`2.5.29.15`) & Extended Key Usage (EKU, `2.5.29.37`)**:
   - Restricts the cryptographic purposes for which the public key may be utilized:
     - `digitalSignature`: Required for TLS handshake signature verification.
     - `keyEncipherment`: Used in legacy RSA key transport.
     - `serverAuth` (`1.3.6.1.5.5.7.3.1`): Permits the certificate to authenticate a TLS server.
     - `clientAuth` (`1.3.6.1.5.5.7.3.2`): Permits the certificate to authenticate a client in Mutual TLS (mTLS).
4. **Name Constraints (`2.5.29.30`)**:
   - Enables root or intermediate CAs to restrict child certificate issuance to specific domain subtrees (e.g. permitted subtree `.corp.example.com`).

---

## 2. Certification Path Building & Validation (RFC 5280)

When a client establishes a TLS connection, the server presents a certificate chain: $$\text{Leaf Certificate} \to \text{Intermediate CA } 1 \to \dots \to \text{Intermediate CA } N$$

The client validates the chain against its local **Trust Store** (a pre-installed collection of trusted Root CA public keys maintained by the operating system or browser).

```mermaid
flowchart TD
    Root["Trusted Root CA<br/>(In Local OS Trust Store)<br/>Self-Signed: Issuer = Subject"]
    Intermediate["Intermediate CA Certificate<br/>Signed by: Root CA Private Key<br/>BasicConstraints: cA:TRUE, pathLen:0"]
    Leaf["Leaf / Server Certificate<br/>Signed by: Intermediate CA Private Key<br/>BasicConstraints: cA:FALSE, EKU: serverAuth<br/>SAN: dNSName: api.example.com"]

    Root -->|"Signs with Root Private Key"| Intermediate
    Intermediate -->|"Signs with Intermediate Key"| Leaf
```

### Path Validation Invariants (RFC 5280 §6.1)

To accept a certificate as valid, the verifying client enforces these non-negotiable checks:

1. **Signature Verification**: For each certificate $C_i$, the signature must be valid when verified against the public key of the preceding issuer certificate $C_{i-1}$ in the chain.
2. **Temporal Validity**: Current time $t$ must strictly satisfy: $$C_i.\text{notBefore} \le t \le C_i.\text{notAfter}$$
3. **Revocation Status**: The certificate must not appear in any active revocation list.
4. **CA Hierarchy Constraints**: Every intermediate certificate in the path must assert `cA: TRUE`. If `pathLenConstraint = 0`, the intermediate may issue leaf certificates only, not further sub-CAs.
5. **Name Matching**: The target hostname requested by the client (SNI) must match at least one entry in the leaf certificate's SAN list. Wildcards (`*.example.com`) match only a single DNS label (they match `foo.example.com` but not `bar.foo.example.com`).

---

## 3. Revocation Mechanics: CRL, OCSP & CRLite

If a private key is compromised or a certificate is mis-issued, the CA must revoke it before its scheduled expiration date.

### The Evolution of Revocation Systems

1. **Certificate Revocation Lists (CRL, RFC 5280)**:
   - The CA periodically signs and publishes a large list of all revoked serial numbers.
   - _Failure Mode_: Bandwidth explosion. As CRLs grow to tens of megabytes, client lookups induce severe latency or fail open on mobile connections.
2. **Online Certificate Status Protocol (OCSP, RFC 6960)**:
   - A real-time client-to-CA protocol: the browser queries the CA's OCSP responder directly asking "Is certificate serial number $S$ revoked?".
   - _Failure Mode_: Privacy leak (the CA learns every website the user visits) and latency tax. If the OCSP responder is slow or blocked, browsers fall back to "soft-fail" (ignoring the check), allowing attackers to bypass revocation simply by blocking OCSP packets!
3. **OCSP Stapling (RFC 6066) & Must-Staple**:
   - The server periodically fetches a signed, time-stamped OCSP assertion directly from the CA and "staples" it into the TLS handshake. The client verifies the staple without contacting the CA.
4. **CRLite & Centralized Revocation Sets**:
   - Modern browsers (Firefox, Chrome) push compressed, probabilistic data structures (cascading Bloom filters) of all known revoked certificates directly to the browser client during daily updates, enabling instantaneous, privacy-preserving, $O(1)$ offline revocation checks.

![X.509 Certification Path Validation and CRLite Cascading Bloom Filter Lookup Animation](../assets/04-x509-path-validation-and-crlite-animated.svg)

_Step-by-step mechanics:_ (1) The client verifies signatures, temporal bounds (`notBefore` to `notAfter`), `BasicConstraints` (`cA` and `pathLenConstraint`), and `SAN`/`EKU` claims up the chain from Leaf to Intermediate CA to the local OS Trust Anchor. (2) CRLite checks `(IssuerSPKIHash, SerialNumber)` locally against a compact cascading Bloom filter ($B_0 \to B_1 \to \dots \to B_k$) in $O(1)$ time with zero CA privacy leaks or OCSP soft-fail bypasses.

### Certificate Transparency (CT, RFC 6962 / RFC 9162)

To prevent rogue or coerced CAs from issuing fraudulent certificates secretly, all public CAs must submit newly issued certificates to public, append-only, cryptographically auditable **Certificate Transparency (CT) Logs** backed by Merkle trees. CAs return a **Signed Certificate Timestamp (SCT)** embedded into the certificate. Modern browsers immediately reject public HTTPS certificates that lack valid SCTs.

---

## 4. ACME Protocol & Lifespan Shortening (SC-081)

Historically, certificates were ordered manually and issued for 3 to 5 years. This led to massive operational outages when certificates silently expired, and meant compromised keys remained valid for half a decade.

### The ACME Protocol (RFC 8555)

The **Automated Certificate Management Environment (ACME)** protocol, pioneered by Let's Encrypt, automates certificate issuance and renewal via machine-to-machine interactions over HTTPS.

- **HTTP-01 Challenge**: The ACME server instructs the client to provision a cryptographically random token at `http://<domain>/.well-known/acme-challenge/<token>`. The ACME server fetches the URL over the public internet to prove domain ownership.
- **DNS-01 Challenge**: The client provisions a `_acme-challenge.<domain>` TXT record in authoritative DNS containing a SHA-256 digest of the key authorization. Required for wildcard certificates (`*.example.com`).

### CA/Browser Forum Ballot SC-081

The CA/Browser Forum has aggressively shortened public certificate maximum lifespans:

- **Historical (Pre-2015)**: 5 years (1,825 days).
- **2020**: Capped at 398 days (~13 months).
- **Ballot SC-081 (Mandated 2026–2028 Transition)**: Shortens public certificate lifespans to **47 days by March 2027**, and **10 days by 2028**. Let's Encrypt now issues **6-day certificates** for high-automation environments. This policy forces engineering organizations to automate 100% of their PKI renewal workflows: manual certificate renewal is no longer operationally viable.

---

## 5. Mutual TLS (mTLS) & Workload Identity (SPIFFE/SPIRE)

Standard TLS provides one-way authentication: the client verifies the server's identity, but the server does not authenticate the client at Layer 4.

In **Mutual TLS (mTLS)**, both parties exchange and validate X.509 certificates during the TLS handshake:

1. The server transmits `CertificateRequest` specifying acceptable CA root distinguished names.
2. The client transmits its own `Certificate` followed by `CertificateVerify` (signing the handshake transcript with its private key to prove key possession).
3. The server validates the client's certificate chain against an internal private CA trust store.

```mermaid
sequenceDiagram
    autonumber
    participant Client as Client Microservice
    participant Server as Server Microservice

    Note over Client,Server: TLS 1.3 Handshake with Mutual Authentication
    Client->>Server: ClientHello (Supported Ciphers, KeyShare)
    Server-->>Client: ServerHello, EncryptedExtensions, Certificate (Server), CertificateRequest, Finished
    Client->>Client: Validate Server Cert against Internal Trust Store
    Client->>Server: Certificate (Client), CertificateVerify (Signed Transcript), Finished
    Server->>Server: Validate Client Cert & Extract Workload Identity (SAN)
    Note over Client,Server: Established Cryptographically Authenticated mTLS Channel
```

### SPIFFE/SPIRE Workload Identity

In microservice architectures, relying on IP addresses for authorization is insecure due to dynamic IP churn in Kubernetes. The **SPIFFE (Secure Production Identity Framework for Everyone)** standard defines a uniform identity format encoded directly into the SAN extension of mTLS X.509 certificates (SVIDs):

$$\text{spiffe://domain.internal/ns/production/sa/order-service}$$

- **Trust Domain**: `domain.internal`
- **Workload Path**: `/ns/production/sa/order-service`

When Service A calls Service B over mTLS:

1. Service B terminates mTLS and validates Service A's X.509 certificate against the private SPIFFE CA.
2. Service B extracts the SPIFFE ID from `cert.subjectAltName`.
3. Service B's authorization engine (e.g. OpenFGA or Cedar) enforces policy based on the authenticated SPIFFE identity: `permit(principal == "spiffe://.../order-service", action == "charge", resource == "billing-queue");`

---

## 6. Then vs Now: Evolution of PKI & Workload Identity

| PKI Dimension | Historical Paradigm (Then) | Modern Production Architecture (Now) |
| :-- | :-- | :-- |
| **Validation Target** | Common Name (CN) string in Subject field. | **Subject Alternative Name (SAN)** exclusively; CN ignored. |
| **Certificate Lifespan** | 1 to 3 years; manual renewal spreadsheets. | **6 to 47 days (SC-081)**; automated via ACME (RFC 8555). |
| **Revocation** | Slow, monolithic CRL downloads or soft-failing OCSP. | **CRLite offline sets** & **OCSP Stapling with Must-Staple**. |
| **Issuance Audit** | Private, opaque CA issuance with no public records. | **Mandatory Certificate Transparency (CT)** with embedded SCTs. |
| **Service Identity** | IP whitelisting and cleartext bearer API tokens. | **mTLS with SPIFFE/SPIRE X.509 SVIDs** issued ephemerally. |

---

<!-- algorithm: VALIDATE_CERTIFICATE_PATH lib=../examples/lib/04-pki.ts#verifyCert -->

## Algorithm: X.509 Path Validation and SAN Matching

Implementation: [`examples/lib/04-pki.ts`](../examples/lib/04-pki.ts).

```text
VALIDATE_CERTIFICATE_PATH(child, issuer, currentTime)
1  if child.issuer ≠ issuer.subject then return INVALID("issuer mismatch")
2  if not issuer.isCA then return INVALID("BasicConstraints cA is FALSE")
3  if currentTime < child.notBefore or currentTime > child.notAfter then
4      return INVALID("certificate expired or not yet valid")
5  if not Verify(issuer.publicKey, child.tbsBytes, child.signature) then
6      return INVALID("signature verification failed")
7  return VALID
// invariant: every accepted child is signed by a CA and valid at currentTime
```

Each check is conjunctive and fail-closed: the first false predicate returns `INVALID`, so a path is accepted only when issuer naming, CA basic constraints, temporal validity, and the cryptographic signature all hold.

<!-- algorithm: MATCH_SAN_HOSTNAME lib=../examples/lib/04-pki.ts#matchSAN -->

```text
MATCH_SAN_HOSTNAME(hostname, sanList)
1  h ← lowercase(hostname)
2  for san in sanList do
3      s ← lowercase(san)
4      if s = h then return TRUE
5      // invariant: wildcard matches exactly one DNS label
6      if s starts with "*." then
7          base ← s after "*."
8          if h ends with "." ‖ base and prefix(h) contains no "." then
9              return TRUE
10 return FALSE
```

The single-label rule at line 8 prevents `*.example.com` from matching `a.b.example.com`, while exact equality handles names that contain dots in the registered label.

**Complexity:** Path validation performs $O(1)$ certificate checks plus one asymmetric signature verification per certificate, dominated by the signature cost; SAN matching is $O(|S| \cdot L)$ for $|S|$ SAN entries of length $L$.

**Optimizations:** Short-circuiting on issuer/CA/time failures before signature verification avoids expensive public-key operations on obviously invalid certificates; precomputing a normalized lowercase SAN set turns repeated matches for a hostname into an $O(|S|)$ scan at the cost of one-time normalization and memory.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Revocation check soft-fails when the OCSP responder is blocked**

- **Naive assumption / failure mode:** Treating an unreachable OCSP endpoint as "not revoked" because the handshake previously succeeded whenever the responder was healthy.
- **Mechanism and observable signal:** A network attacker drops OCSP traffic for a revoked certificate; the client falls back to soft-fail and completes the handshake, while revocation-check logs show timeout outcomes accompanied by successful sessions.
- **Production practice and trade-off:** Require OCSP stapling with Must-Staple or ship a compressed CRLite set so revocation is evaluated locally; the trade-off is certificate configuration and update bandwidth versus availability when revocation infrastructure is unreachable.

**Case 2: Wildcard SAN scope mistaken for an unlimited suffix match**

- **Naive assumption / failure mode:** Implementing hostname checks with a permissive suffix comparison so `*.internal.example.com` silently matches any depth of subdomain.
- **Mechanism and observable signal:** The hostname `deep.nested.internal.example.com` is accepted even though RFC 5280 wildcards match a single leftmost label; certificate-matching logs show unexpected wildcard hits for multi-label hosts.
- **Production practice and trade-off:** Enforce strict single-label wildcard matching and inventory exact SANs for multi-level services; the trade-off is more certificate entries and renewal automation versus a wider blast radius from a single exposed wildcard key.

## Expert and Niche Boundary Cases

- **Non-CA issuer presenting a leaf certificate — Trigger:** A leaf certificate whose issuer field is a valid server certificate with `BasicConstraints cA: FALSE` attempts to sign another certificate. **Observable signal:** Path validation returns invalid with the `cA: FALSE` reason before trusting the child. **Blast radius:** Without the check, any leaf private key could mint universally trusted certificates. **Decision/containment rule:** Check `BasicConstraints` on every issuer before signature verification and never accept a leaf as a CA. Proof: [`../examples/04-pki-cert-validation.test.ts`](../examples/04-pki-cert-validation.test.ts) › `"rejects certificates issued by a non-CA (BasicConstraints cA: FALSE violation)"` — asserts invalid validation and the `cA: FALSE` reason.
- **Expired leaf at validation time — Trigger:** A certificate is verified after its `notAfter` instant (for example 60 days after issuance on a 45-day SC-081 certificate). **Observable signal:** Validation returns invalid with the expired reason. **Blast radius:** An expired or stolen certificate could remain accepted beyond its validity window if temporal checks were skipped. **Decision/containment rule:** Compare against a trusted clock and fail closed on `currentTime > notAfter` or `< notBefore`. Proof: [`../examples/04-pki-cert-validation.test.ts`](../examples/04-pki-cert-validation.test.ts) › `"rejects expired certificates (Temporal validity check)"` — asserts invalid validation with the expired reason at a post-expiry timestamp.
- **Deep subdomain under a single-label wildcard — Trigger:** A client requests `deep.nested.internal.example.com` against a certificate containing `*.internal.example.com`. **Observable signal:** `matchSAN` returns false while `db.internal.example.com` returns true. **Blast radius:** A lax suffix matcher would let a wildcard for one label authenticate arbitrary nested hosts. **Decision/containment rule:** Match wildcards only when the remaining prefix has no dot and reject non-matching hosts before any HTTP exchange. Proof: [`../examples/04-pki-cert-validation.test.ts`](../examples/04-pki-cert-validation.test.ts) › `"correctly validates SAN hostnames and enforces single-label wildcard rules"` — asserts valid single-label matches and false for the deep nested hostname and `evil.com`.

## Continuity

- **Previous module:** [Module 03: Passwords, Credential Defense & Secrets at Rest](03-passwords-and-secrets-at-rest.md) — credential material now extends from human passwords to machine certificates.
- **Next module:** [Module 05: Web Sessions, Cookie Security & Browser Defense Architecture](05-sessions-cookies-and-browser-security.md) — from transport identity to browser session state and request integrity.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#2-mastery-ladder) — Stop 2 (Identity, Tokens & PKI); pairs with mTLS workload identity and OIDC federation.
- **Cross-track ownership:** [networking · Module 09 §2: Handshake Wire Dissection: The 1-RTT State Machine](../../networking/modules/09-tls-1-3-and-pki-on-the-wire.md#2-handshake-wire-dissection-the-1-rtt-state-machine) owns TLS handshake wire mechanics and CertificateRequest/CertificateVerify messages; this track owns X.509 path-validation invariants, revocation trade-offs, ACME lifecycle policy, and SPIFFE workload identity.

## Interview Drill

<details><summary>1. A microservice team configures a certificate with `Common Name: api.corp.internal` but omits the Subject Alternative Name (SAN) extension. Modern clients reject the connection with an invalid certificate error. Why?</summary>

Under RFC 6125 and RFC 5280, modern TLS implementations (including Chrome, Firefox, Go `crypto/tls`, and Node.js) have completely deprecated the use of the `Common Name` (CN) field for subject identity validation. Validating against CN was ambiguous because the field was historically a human-readable display string without strict syntax rules or multi-domain support. Modern clients require that all domain names, IP addresses, and URI identities be explicitly enumerated within the **Subject Alternative Name (SAN)** extension (`dNSName` or `iPAddress`). If the SAN extension is absent, the client treats the certificate as having no valid identities and aborts the connection.
</details>

<details><summary>2. Why does "soft-fail" OCSP revocation checking fail to protect users against an active Man-in-the-Middle attacker?</summary>

In soft-fail OCSP checking, if the client cannot reach the CA's OCSP responder (due to network timeout, DNS resolution failure, or server error), the client assumes the certificate is valid and proceeds with the connection. An active Man-in-the-Middle attacker who has compromised a revoked certificate and key simply drops or intercepts all outgoing client traffic to the CA's OCSP responder IP address or port 80. The client experiences an OCSP timeout, "soft-fails", and accepts the attacker's compromised, revoked certificate without warning. Only hard-fail with OCSP Must-Staple or centralized CRLite sets defeats this attack.
</details>

<details><summary>3. What is the role of the `BasicConstraints` extension, and what catastrophic security vulnerability occurs if an intermediate CA issues a certificate with `cA: TRUE` to a public web server?</summary>

The `BasicConstraints` extension dictates whether a certificate belongs to a Certification Authority (`cA: TRUE`) or an end-entity leaf node (`cA: FALSE`). If a CA accidentally issues a certificate with `cA: TRUE` to a customer's web server, that customer now possesses a valid intermediate Certification Authority key recognized by all browsers that trust the root. The customer can use their private key to sign fraudulent, validly-chained certificates for _any domain in the world_ (e.g. `google.com`, `bankofamerica.com`), completely breaking the global PKI trust model.
</details>

<details><summary>4. Explain how SPIFFE IDs solve the ephemeral IP problem in Kubernetes microservice security.</summary>

In dynamic container orchestrators like Kubernetes, pods are created and destroyed continuously, recycling ephemeral IP addresses every few minutes. Relying on IP-based firewall rules (Layer 3/4) to authenticate microservices is fragile, slow to propagate, and susceptible to IP spoofing. SPIFFE assigns each logical workload an immutable URI identity string (`spiffe://cluster.local/ns/prod/sa/payment-service`) encoded directly into an ephemeral X.509 certificate issued via mTLS. When pods communicate, identity is verified cryptographically via the mTLS handshake regardless of which physical node or IP address the pod occupies.
</details>

<details><summary>5. How will CA/Browser Forum Ballot SC-081 impact enterprise PKI operations over the next three years?</summary>

Ballot SC-081 systematically reduces the maximum validity period of public TLS certificates:

- By March 2027, certificates will be capped at 47 days.
- By 2028, lifespans drop to approximately 10 days. This change renders manual certificate procurement and ticket-based deployment completely obsolete. Any enterprise that does not fully automate its certificate issuance and renewal pipelines using ACME (RFC 8555) or automated Kubernetes controllers (e.g. `cert-manager`) will face continuous production outages as certificates expire every few weeks.

</details>

# Module 15: Security Vocabulary Primitives — Identity, Cryptography, Web, Infrastructure, Supply Chain and Detection

Security vocabulary is where imprecision becomes exploitable. "We use MFA" means nothing until you say whether it is phishing-resistant; "encrypted" means nothing until you say whether it is AEAD with a unique nonce. This module is the reference lexicon for the controls that recur across the track: each entry fixes the term, states the failure it prevents, and gives the concrete mechanism, while the earlier modules teach the full internals. It completes the vocabulary introduced in [Module 01](01-threat-modeling-and-security-principles.md) through [Module 14](14-expert-topics.md) and cross-links to the owner tracks.

> [!NOTE]
> **Cross-Track Knowledge Ownership.** TLS handshake and DNS mechanics belong to [`architecture/networking`](../../networking/README.md); container isolation primitives to [`technologies/containers`](../../../technologies/containers/README.md); CI/CD supply-chain mechanics to [`technologies/gitlab-ci`](../../../technologies/gitlab-ci/README.md); Kubernetes admission and RBAC to [`technologies/kubernetes`](../../../technologies/kubernetes/README.md). This module owns the **security vocabulary itself** and the control-level reasoning behind each term.

---

## 1. Identity and Access

| Term | Treatment |
| :-- | :-- |
| **Least Privilege (PoLP)** | Every principal gets the minimum permissions needed for its task and duration; violations are measured by standing vs. just-in-time access, not by policy text. |
| **Phishing-Resistant MFA (WebAuthn / Passkeys)** | Authentication bound to the origin by public-key cryptography, so a relayed credential cannot be replayed to another site; OTP and push approve are not phishing-resistant. |
| **Policy-as-Code (OPA / Cedar)** | Authorization and admission rules expressed as versioned, testable code evaluated by a policy engine; the failure is policy drift hidden in dashboards and human approvals. |
| **Session Fixation Prevention** | Issuing a fresh session ID (and invalidating the old one) at authentication and privilege changes, so an attacker who planted an ID before login does not inherit the session. |
| **Sender-Constrained Tokens (DPoP / mTLS)** | Binding a bearer token to a key the client proves possession of, so a stolen token cannot be replayed from another machine. |
| **Step-Up Authentication** | Re-authenticating with a stronger factor (or fresh factor) before sensitive actions, rather than granting everything for the lifetime of a session. |
| **Just-in-Time (JIT) Privilege Elevation** | Granting elevated access for a bounded window with approval and audit, replacing standing admin rights that attackers can harvest. |
| **Separation of Duties (SoD)** | Requiring different principals for conflicting steps (initiator vs. approver), enforced by policy rather than convention; the failure is one compromised account completing a whole transfer. |
| **Confused Deputy Prevention** | A privileged service must not perform an action on behalf of a caller without checking the caller's own authority; the classic bug is a proxy using its permissions for anyone who asks. |
| **Workload Identity Federation (SPIFFE)** | Workloads receive short-lived identities from their platform attestation (Kubernetes service account, cloud metadata, CI OIDC) instead of long-lived static secrets. |
| **Credential Stuffing & Brute-Force Mitigation** | Rate limiting, breached-password checks, device signals and lockouts that make bulk guessing uneconomical without locking out real users. |
| **Password Spraying** | One common password tried against many accounts, so that no account reaches its failure limit; a counter per account misses it, a count of accounts with failures per time window shows it ([Module 03 §4](03-passwords-and-secrets-at-rest.md#online-guessing-throttling-lockout-and-challenges)). |
| **Pretexting** | An invented role or story, such as a new employee who calls the help desk for an MFA reset, used to get data or an action; the control is a fixed identity check with a call back to a number on file, and no exception for urgency. |
| **Baiting** | Social engineering that promises something valuable, such as a free game, music or film download, so that the victim gives away sensitive data; the control is awareness training and an easy way to report. A found USB drive is a different vector, an attack through removable media: block such media, disable automatic execution and give staff a place to hand in found devices. |
| **Account Enumeration Resistance** | Uniform responses and timing for existing and non-existing accounts on signup, login and reset flows, so attackers cannot build a user list. |
| **Break-Glass Emergency Access** | A sealed, monitored, loudly-audited path for emergencies, with rotation and post-incident review; without it, teams create permanent back doors. |
| **Token Revocation & Short TTL Windows** | Making tokens short-lived and revocable (refresh rotation, denylist, introspection) so theft has a bounded window; long-lived bearer tokens are unbounded loss. |
| **Refresh Token Rotation & Reuse Detection** | Issuing a new refresh token per use and invalidating the family if an old one is reused, detecting theft of a refresh token. |

| **Ephemeral Credentials** | Short-lived keys and tokens minted for one use, limiting exposure from logs, crashes and theft. |
---

## 2. Cryptographic Controls

| Term | Treatment |
| :-- | :-- |
| **Cryptographic Agility** | Designing so algorithms and keys can be replaced without rewriting protocols or data formats; the failure is a hard-coded cipher blocking post-quantum or vulnerability migration. |
| **Authenticated Encryption (AEAD)** | Encryption that also authenticates ciphertext and associated data (AES-GCM, ChaCha20-Poly1305), so tampering is detected; unauthenticated modes enable padding or bit-flipping attacks. |
| **Memory-Hard Password Hashing (Argon2id)** | Deliberately expensive key stretching with a memory cost that defeats GPU/ASIC parallel cracking; fast hashes (SHA-256) are unsuitable for passwords. |
| **Key Derivation Functions (HKDF)** | Extracting and expanding shared secrets into purpose-bound keys (extract-then-expand), so one input secret yields many independent keys. |
| **Nonce & IV Uniqueness Discipline** | Guaranteeing each (key, nonce) pair is used at most once for the lifetime of a key; reuse in GCM leaks authentication keys and XORs plaintexts. |
| **Cryptographic Domain Separation** | Tagging inputs with a context label so one primitive used for two purposes cannot have its outputs confused or combined across domains. |
| **Hardware Security Module (HSM)** | Tamper-resistant certified hardware that generates, stores and uses keys without ever exporting them, moving the trust boundary from process memory to a certified device. |
| **Key Management Service (KMS)** | A managed key-lifecycle and policy API (create, rotate, disable, audit, envelope encrypt/decrypt), typically HSM-backed but not necessarily hardware-bound. |
| **Key Rotation & Dual-Key Grace Windows** | Periodically replacing keys while accepting the previous key for a bounded overlap, so decryption/verification does not break during rollout. |
| **CSPRNG (Cryptographically Secure Randomness)** | Randomness from a cryptographically secure generator for keys, nonces, tokens and IDs; `Math.random` and timestamps are predictable and have caused real key and session guessing bugs. |
| **Digital Signatures & Asymmetric Verification (Ed25519)** | Proving authenticity and integrity with a private signing key and public verification, enabling third parties to verify without holding the secret. |
| **Certificate Pinning & Certificate Transparency** | Restricting acceptable certificates to known keys/pins and ensuring issued certificates are publicly logged and auditable, raising the cost of CA compromise or misissuance. |
| **Zero-Knowledge Proofs (ZKP)** | Proving a statement true without revealing the witness, used for privacy-preserving attestations; the practical cost is proof generation and circuit correctness. |
| **Blind Indexing for Encrypted Search** | Storing keyed hashes (with per-index pepper) beside encrypted values so equality search works without decrypting; it leaks equality patterns and must be scoped. |
| **Shamir's Secret Sharing (Threshold Crypto)** | Splitting a secret into $k$ of $n$ shares where fewer than $k$ reveal nothing, for key custody without a single point of compromise. |
| **Post-Quantum Hybrid Cryptography (ML-KEM)** | Combining a classical and a post-quantum KEM so the exchange is secure if either is; pure PQ is not trusted yet, pure classical is harvest-now-decrypt-later vulnerable. |
| **Padding Oracle Prevention** | Returning uniform errors and constant-time behaviour for decrypt-and-check operations, so an attacker cannot learn plaintext byte by byte from validity signals. |
| **Hash Length-Extension Resistance** | Using HMAC rather than naive `H(secret concatenated with message)` authentication, since Merkle-Damgård hashes allow appending without the secret. |
| **Cryptographic Erasure (Crypto-Shredding)** | Deleting the key so ciphertext becomes unrecoverable, achieving effective destruction in backups and replicas that cannot be individually scrubbed. |

---

## 3. Web, Browser and API Controls

| Term | Treatment |
| :-- | :-- |
| **Content Security Policy (Strict CSP)** | A browser-enforced allowlist of script sources (with nonces or hashes) that blocks injected script execution; `unsafe-inline` defeats most of its value. |
| **Context-Aware Output Encoding** | Encoding data for the exact output context (HTML text, attribute, URL, JS, CSS) instead of a generic escape; wrong-context escaping is the root of XSS even with "sanitization". See [Module 11 §3](11-web-and-api-vulnerability-classes.md#4-cross-site-scripting-xss). |
| **Trusted Types (DOM XSS Mitigation)** | A browser mechanism that only permits DOM sinks to receive values from vetted sanitization policies (`innerHTML`, `script.src`), turning XSS into a checked type error. |
| **Cross-Site Request Forgery (CSRF) Defense** | Preventing ambient-credential abuse with `SameSite` cookies, CSRF tokens or Fetch Metadata checks; POST-only checks are insufficient. |
| **Cookie Hardening (\_\_Host- Prefix)** | Using the `__Host-` cookie prefix (Secure, Path=/, no Domain) so subdomains cannot shadow the session cookie, plus `HttpOnly` and `SameSite`. |
| **Strict CORS Allowlisting** | Returning only an exact allowlisted `Origin` (never `*` with credentials, never reflecting arbitrary origins), because CORS is a relaxation of the same-origin policy and a reflected origin is a full bypass. |
| **Clickjacking Protection (frame-ancestors)** | Restricting who may frame the page via CSP `frame-ancestors` or `X-Frame-Options`, preventing UI redress attacks. |
| **HSTS Preload (Strict-Transport-Security)** | Forcing HTTPS for a max-age, including subdomains, with preload removing the first-request downgrade window. |
| **Subresource Integrity (SRI)** | Pinning hashes of external scripts/styles so a compromised CDN cannot inject modified content. |
| **BOLA / IDOR Prevention** | Checking authorization per object on every access, because broken object-level authorization is the top API risk; sequential IDs make it trivial to discover. |
| **Mass Assignment Prevention (Allowlist Binding)** | Binding only explicitly allowed fields from request payloads to domain objects, so clients cannot set `role` or `balance`. See [Module 11 §4](11-web-and-api-vulnerability-classes.md#mass-assignment-and-excessive-data-exposure). |
| **Server-Side Request Forgery (SSRF) Defense** | Restricting outbound requests from the server by allowlist, egress proxy, and blocking link-local/metadata ranges; user-controlled URLs are the attack vector. |
| **DNS Rebinding Protection** | Validating the resolved IP (not just the hostname) and pinning it for the request, since DNS can answer differently on second lookup to reach internal hosts. |
| **Open Redirect Prevention** | Never redirecting to arbitrary user-supplied URLs; allowlist relative paths or known hosts. Reject protocol-relative and backslash forms (`//evil.com`, `/\\evil.com`) that browsers may resolve to another origin, and check the final resolved host, not the raw string. |
| **HTTP Request Smuggling Defense** | Consistent framing between front-end and back-end (reject ambiguous `Content-Length`/`Transfer-Encoding`), because disagreement lets one request smuggle the next. |
| **Path Traversal Containment** | Canonicalizing paths and enforcing a root containment check after resolution, not string stripping of `..`. |
| **ReDoS (Regex DoS) Elimination** | Avoiding catastrophic backtracking with linear-time engines (RE2), input length caps and reviewed patterns, since one crafted string can pin a core. |
| **Safe File Upload Quarantine & Sniffing Defense** | Validating by content not extension, storing outside the web root, randomizing names, serving with safe content types and scanning in quarantine. See [Module 11 §8](11-web-and-api-vulnerability-classes.md#8-a062025--file-uploads). |

| **Parameterized Execution** | Passing data as bound parameters to interpreters (SQL, shell, templates), never concatenating it into code; structurally eliminates injection rather than filtering it. |
---

## 4. Infrastructure and Runtime Isolation

| Term | Treatment |
| :-- | :-- |
| **Microsegmentation & Default-Deny** | Network policy allowing only required flows between workloads, so lateral movement is blocked rather than merely discouraged by a perimeter. |
| **Mutual TLS (mTLS) East-West** | Both sides present certificates for workload identity and encryption inside the cluster, removing plaintext internal traffic assumptions. |
| **Linux Namespaces & Cgroups Isolation** | Kernel isolation of PIDs, mounts, network and users plus resource limits; they are the substrate of containers, not a security boundary by themselves. |
| **Seccomp-BPF Syscall Filtering** | Restricting the syscall surface a process may invoke, shrinking exploit primitives after compromise. |
| **Linux Capabilities Dropping (CAP_DROP=ALL)** | Removing root privileges into granular capabilities and granting back only needed ones; `CAP_SYS_ADMIN` is close to root. |
| **Rootless Containers & User Namespace Remapping** | Running the container runtime and workload without host root, mapping container root to an unprivileged host UID. |
| **Read-Only Root Filesystem** | Mounting the image filesystem read-only so runtime compromises cannot persist binaries, with explicit writable mounts for state. |
| **Mandatory Access Control (SELinux / AppArmor / Seatbelt)** | Kernel-enforced per-process policy limiting file/network/syscall access even for root; discretionary permissions alone are bypassable by compromised processes. |
| **MicroVM Hardware Isolation (Firecracker / Kata)** | Per-workload virtual machines with minimal device models, giving a hardware boundary where shared-kernel containers are not. |
| **Distroless & Scratch Minimal Images** | Shipping only the runtime and app, no shell or package manager, shrinking the attack surface and CVE inventory. |
| **Cloud Access Security Broker (CASB)** | Inline or API-based control point between cloud users and SaaS/IaaS that enforces authentication, DLP, shadow-IT discovery and activity logging; complements, rather than replaces, endpoint and network controls. |
| **Evil Twin (Rogue Access Point)** | A Wi-Fi access point that copies the name (SSID) of a real network, so that devices connect to the attacker, who can read or change unprotected traffic; controls are 802.1X with verified server certificates, TLS on every connection, and a wireless intrusion prevention system that reports access points the company does not own. |
| **Bastion-Free Zero-Trust Access** | Identity-aware proxies replacing jump hosts, so access is per-user/device/workload with audit, not network position. |
| **Instance Metadata Service Hardening (IMDSv2)** | Requiring session-token (and hop-limit) requests to metadata, mitigating SSRF theft of instance credentials. |
| **DNSSEC & Encrypted DNS (DoH / DoT)** | Authenticating DNS answers and encrypting queries, closing spoofing and on-path observation gaps. |
| **Web Application Firewall (WAF) Defense-in-Depth** | A rule/signature layer rejecting known attack patterns; it is complementary, never a substitute for correct code, and evasion is expected. See [Module 11 §9](11-web-and-api-vulnerability-classes.md#9-web-application-firewall-what-it-sees-and-what-it-misses). |
| **Volumetric & Application-Layer DDoS Mitigation** | Upstream capacity plus L7 rate/shape analysis to absorb floods; the application must also shed load gracefully. |
| **Kernel Hardening & Memory Safety** | Reducing kernel attack surface (ASLR, KASLR, lockdown, minimal modules) and preferring memory-safe implementations; most exploits chain a memory-safety bug. |
| **Row-Level Security (RLS) in Databases** | Enforcing tenant/object authorization in the database engine itself, so an application bug cannot bypass isolation; policy must be tested per role. |
| **Encrypted Storage & Memory Zeroization** | Encryption at rest plus explicit wiping of secrets from memory (with care for compiler optimization), limiting exfiltration from disk images and core dumps. |
| **OverlayFS Ephemeral Workspaces** | Providing copy-on-write scratch space for builds and sandboxes with a clean, discardable base filesystem. |
| **Attack Surface Minimization** | Reducing exposed entry points (services, ports, dependencies, privileges) so fewer things can be attacked; measured by what is actually reachable, not by what is documented. |
| **Sandboxing / Process Isolation** | Constraining a process with kernel and hardware boundaries so compromise cannot escape its intended scope; containers are not a sandbox against a kernel exploit, microVMs are. |

---

## 5. Supply Chain and Secure SDLC

| Term | Treatment |
| :-- | :-- |
| **Machine-readable Software Bill of Materials (SBOM)** | A structured inventory (SPDX, CycloneDX) of components and versions enabling vulnerability impact queries; a PDF list is not an SBOM. |
| **Incremental SLSA (Supply-Chain Levels)** | A maturity ladder for build provenance: SLSA v1.x Build levels L1–L3 (L4 was removed in v1.0), where L1 has provenance, L2 signs it on a hosted platform and L3 makes it non-falsifiable; the Source track is separate. A build's origin can then be verified rather than asserted. |
| **Hermetic & Reproducible Builds** | Builds isolated from network, clock and environment where the same source yields bit-identical outputs, making tampering detectable. |
| **Lockfile & Integrity Hash Pinning** | Pinning exact dependency versions and content hashes so installs are deterministic and cannot silently pull a compromised version. |
| **Typosquatting & Dependency Confusion Defense** | Reserving internal package names, scoping private registries, and verifying sources, since an internal dependency name can be resolved from a public registry. |
| **Secrets Scanning & Push Protection** | Blocking credentials before they land in history, plus history scanning, because removal after the fact still requires rotation. |
| **Secretless CI/CD via OIDC Federation** | CI jobs exchange short-lived platform identity for cloud credentials instead of storing static secrets in CI variables. |
| **Dynamic Secrets Management** | Brokers minting per-request short-lived database/cloud credentials, eliminating shared long-lived passwords. |
| **Dynamic Application Security Testing (DAST)** | Exercising the running application like an attacker to find runtime issues SAST cannot see; noisy but catches configuration flaws. |
| **Software Composition Analysis (SCA) & VEX** | Inventorying third-party components against vulnerabilities, with VEX statements clarifying which findings are actually exploitable. |
| **Signed Commits & Protected Branch Governance** | Cryptographically binding commits to authors and enforcing review/checks on branches, defending against history tampering and unreviewed merges. |
| **Artifact Signing & Admission Verification** | Signing images (cosign) and verifying signatures/provenance at deploy admission, so only trusted artifacts run. |
| **Security Champions & Threat-Model Gates** | Embedding security expertise in product teams and requiring threat models at design gates, scaling review beyond a central team. |
| **Vulnerability Disclosure Policy (security.txt)** | A published, tested channel (RFC 9116) for researchers to report issues, with defined response expectations. |
| **Minimal-Privilege CI Runner Isolation** | Ephemeral runners with least privilege and no cross-job credential sharing, because CI holds production credentials and executes untrusted PR code. |
| **Safe-by-Construction Frameworks** | APIs and templates where the secure usage is the default (auto-escaping, parameterized queries, typed CSRF tokens), so security does not depend on remembering rules. |

| **Supply Chain Provenance** | Verifiable evidence of where an artifact came from (source commit, builder, inputs), expressed in attestations rather than promises. |
---

## 6. Privacy, Detection and Response

| Term | Treatment |
| :-- | :-- |
| **Data Minimization & Purpose Limitation** | Collecting only what a stated purpose needs and using it only for that purpose, reducing breach impact and legal exposure by construction. |
| **Pseudonymization vs. True Anonymization** | Pseudonymized data remains personal data (reversible with keys), while anonymization must be irreversible under re-identification attacks; GDPR treats them differently. |
| **PII Redaction & Tokenization Vaults** | Replacing sensitive fields with tokens so analytics and logs never touch raw PII, with controlled re-identification. |
| **Security Telemetry & SIEM Correlation** | Centralizing and correlating logs across identity, network and application to detect multi-step attacks that single sources miss. |
| **Runtime Intrusion Detection (eBPF / Falco)** | Observing kernel-level process, network and file events at runtime to detect post-compromise behaviour that static controls miss. |
| **Honeytokens & Canary Credentials** | Decoy credentials or data that trigger high-confidence alerts when used, catching lateral movement with near-zero false positives. |
| **Anomaly-Based Behavioral Detection** | Flagging deviations from learned baselines (impossible travel, unusual volume); high recall but needs triage because false positives dominate. |
| **Automated Containment & SOAR Playbooks** | Scripted response (isolate host, revoke token, block IP) with human approval gates, compressing the window between detection and containment. |
| **Forensic Readiness & Chain of Custody** | Pre-positioned logging and evidence handling that survives legal scrutiny; without it, incident findings cannot be used or trusted. |
| **Purple Teaming & Adversary Emulation** | Attack simulations mapped to real techniques (MITRE ATT&CK) with defenders in the loop; **red teaming** runs no-notice adversary emulation against operational defenders to test response, while purple teaming validates detection rather than only offence. |
| **Assumption of Breach Mindset** | Designing as if compromise has occurred (segmentation, least privilege, monitoring) instead of betting everything on prevention. |
| **Service-Level Agreement (SLA)** | A contract specifying measurable service-availability, latency and support commitments plus remedies or financial penalties for breaches; operational SLOs and SLIs are the internal engineering counterparts. |
| **NIST Cybersecurity Framework (CSF) 2.0** | A voluntary risk-management framework organized around Govern, Identify, Protect, Detect, Respond and Recover functions, used to prioritize security program outcomes rather than prescriptive controls. |
| **SOC 2 (System and Organization Controls 2)** | An AICPA attestation report over a service organization's controls against the Trust Services Criteria (security, availability, processing integrity, confidentiality, privacy), issued by an independent auditor. |
| **Plan of Action and Milestones (POA&M)** | A governance register documenting known control weaknesses, planned remediation actions, owners and due dates, used to track risk acceptance and closure under frameworks such as FedRAMP and FISMA. |
| **Ransomware Immutable Backups (3-2-1-1-0)** | 3 copies, 2 media, 1 offsite, 1 immutable/offline, 0 verified errors, so restoration does not depend on the encrypted production system. |
| **Timing & Cache Side-Channel Hardening** | Constant-time comparisons and avoiding secret-dependent branches or memory access, because timing leaks defeat mathematically sound crypto. |
| **Abuse & Anti-Fraud Risk Scoring** | Detecting misuse (account takeover, scraping, fraud) with behavioural and reputation signals, trading friction against loss. |
| **Security Regression Testing** | Encoding past vulnerabilities as automated tests (authz matrices, injection payloads, header assertions) so they cannot silently return. |

| **Tamper-Evident Audit Logging** | Append-only, hash-chained or externally anchored logs where modification is detectable; plain logs are not evidence. |
---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: MFA claimed without the phishing-resistance qualifier**

- **Naive assumption / failure mode:** Describing SMS or TOTP code login as "MFA" and treating the presence of a second factor as sufficient against credential phishing.
- **Mechanism and observable signal:** A reverse-proxy phishing site relays the password and one-time code in real time and captures the session cookie; login logs show a successful MFA event from the proxy's network range while the victim's own browser never completes.
- **Production practice and trade-off:** Qualify the factor and require origin-bound WebAuthn/passkeys for high-risk actions, reserving TOTP/SMS as interim fallbacks; the trade-off is device enrollment and recovery support versus resistance to real-time proxy phishing.

**Case 2: Pseudonymized identifiers treated as anonymous data**

- **Naive assumption / failure mode:** Replacing direct identifiers with keyed pseudonyms and declaring the dataset anonymous, while keeping the re-identification key in the same store or under weak custody.
- **Mechanism and observable signal:** A breach exposes both pseudonyms and the mapping key, or auxiliary data links the token back to an individual; a privacy review finds that the key remains recoverable while the data is labeled non-personal.
- **Production practice and trade-off:** Separate key custody from the analytics store, document re-identification risk, and reserve "anonymous" for data that resists re-identification under plausible auxiliary information; the trade-off is restricted analytics utility against compliance and breach exposure.

## Expert and Niche Boundary Cases

- **Glossary row well-formedness — Trigger:** A new term is added to the track glossary with a missing Czech equivalent, empty definition, or missing source. **Observable signal:** The schema invariant reports the malformed row with its line number instead of accepting it. **Blast radius:** Malformed lexicon rows break bilingual lookup and leave some terms without a primary source. **Decision/containment rule:** Require all four columns (term, Czech equivalent, definition, source) for every glossary row. Proof: [`../examples/15-security-vocabulary-invariants.test.ts`](../examples/15-security-vocabulary-invariants.test.ts) › `"keeps every glossary row a well-formed 4-column table row"` — asserts every glossary row has a non-empty term, Czech equivalent, definition, and source.
- **Duplicate glossary term — Trigger:** The same control name is added twice under slightly different formatting. **Observable signal:** The uniqueness invariant reports both line numbers. **Blast radius:** Duplicate terms can diverge in definition and create ambiguous cross-references. **Decision/containment rule:** Normalize term keys and reject any duplicate before merging lexicon additions. Proof: [`../examples/15-security-vocabulary-invariants.test.ts`](../examples/15-security-vocabulary-invariants.test.ts) › `"keeps glossary terms unique"` — asserts the duplicate list is empty across the normalized term set.
- **Glossary term not taught in the module — Trigger:** A glossary row is introduced without a corresponding treatment in the lexicon module. **Observable signal:** The coverage invariant reports the missing glossary rows by line and term. **Blast radius:** A definition exists without the failure it prevents or the mechanism that implements it, making the term easy to misuse. **Decision/containment rule:** Add the term treatment to the module in the same change as the glossary row and verify both directions of the index. Proof: [`../examples/15-security-vocabulary-invariants.test.ts`](../examples/15-security-vocabulary-invariants.test.ts) › `"teaches every glossary term somewhere in the module"` — asserts every glossary term appears in the module text or its parenthetical-stripped name.

## Continuity

- **Previous module:** [Module 14: Expert Security Architecture & Capstone System Design](14-expert-topics.md) — the capstone composition whose controls this module names and bounds.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#2-mastery-ladder) — Stop 5 (Expert Systems & Lexicon); the closing shelf and reference lexicon after the capstone, with no next module in numeric order.
- **Cross-track ownership:** [nodejs · Module 13 §10: A hardening checklist](../../../technologies/nodejs/modules/13-security.md#10-a-hardening-checklist) owns Node-runtime-specific hardening and permission-model mechanics; this track owns the control-level security vocabulary and shared definitions across tracks.
- **Cross-track ownership:** [python · Module 13 §5: Security Vulnerability Classes & Hardened Defenses](../../../languages/python/modules/13-production-python-and-security.md#5-security-vulnerability-classes--hardened-defenses) owns Python-specific exploit mechanics such as `pickle` and command injection; this track owns the language-neutral vulnerability class and vocabulary definitions.

## 7. Interview Drill

**Q1. Why is a TOTP code MFA not phishing-resistant, while a passkey is?**
<details><summary>Model Answer</summary>

A TOTP code is a bearer secret: an attacker who relays the login page can forward the code within its window from anywhere. A passkey (WebAuthn) signs a challenge that includes the **origin**, so the browser will only produce a signature for the legitimate origin; a phishing site's challenge cannot be satisfied, and the private key never leaves the authenticator.
</details>

**Q2. A service encrypts with AES-GCM but never rotates nonces across restarts. What breaks?**
<details><summary>Model Answer</summary>

Nonce reuse under the same key is catastrophic for GCM: it leaks the XOR of plaintexts and allows recovery of the authentication key, enabling forgery. Counters must persist across restarts, or keys must be rotated per process/boot, or use a random 96-bit nonce with a birthday-safe volume (or XChaCha20-Poly1305 with 192-bit random nonces) to bound reuse.
</details>

**Q3. What is the confused deputy, in one concrete example?**
<details><summary>Model Answer</summary>

A privileged component acts on a caller's request using its own authority without checking the caller's authorization. Example: an image-resizing service with S3 read access accepts an arbitrary bucket/key from any user, so a user without S3 access can read any object through the service. Fix: pass the caller's identity and evaluate its permissions, or restrict to per-tenant scoped credentials.
</details>

**Q4. Why do we still need parameterized queries if we "escape all quotes"?**
<details><summary>Model Answer</summary>

Escaping is context-dependent and fragile: numeric contexts need no quotes, identifiers and `LIKE` need different escaping, charset and stacked-query edge cases defeat naive filters, and one missed path reopens injection. Parameterization separates code from data in the protocol itself, so the input is never parsed as SQL regardless of content. Escaping is a fallback, not a boundary.
</details>

**Q5. Explain why `__Host-` cookie prefixing improves session security.**
<details><summary>Model Answer</summary>

`__Host-` requires Secure, Path=/, and no Domain attribute, and the browser rejects cookies that violate it. This means a subdomain (or a compromised subdomain) cannot set or overwrite the session cookie with a Domain-wide cookie, preventing session fixation/overwriting attacks from sibling subdomains. It complements HttpOnly (no JS read) and SameSite (CSRF).
</details>

**Q6. What does SLSA actually guarantee, and what does it not?**
<details><summary>Model Answer</summary>

SLSA guarantees (at higher levels) that provenance is **non-falsifiable**: the artifact's attestation was produced by a trusted build platform and links the artifact to a specific source and builder, so consumers can verify what was built from where. It does **not** guarantee the source is vulnerability-free, the code is correct, or the developer's intent was benign - a malicious commit built honestly still has valid provenance. It shifts trust from "the artifact appeared" to "this platform built this source".
</details>

**Q7. Why is a WAF insufficient for preventing XSS?**
<details><summary>Model Answer</summary>

A WAF matches patterns on one representation of the input, while XSS depends on how the value is later used in a specific output context (HTML, attribute, JS, URL). Encoding and parsing mismatches, mutation of stored payloads, encoding tricks, and legitimate-looking input can bypass signatures. The structural fix is context-aware output encoding plus Trusted Types/CSP; the WAF adds defense-in-depth against known noise, not correctness.
</details>

**Q8. Distinguish pseudonymization, anonymization and tokenization, and why the distinction matters legally.**
<details><summary>Model Answer</summary>

**Tokenization** replaces a value with a token referencing a vault - reversible by design. **Pseudonymization** replaces direct identifiers with keyed pseudonyms - still reversible with the key, so it remains personal data under GDPR Recital 26 and only reduces risk. **Anonymization** must make re-identification reasonably impossible (considering auxiliary data and singling-out attacks); only truly anonymous data leaves GDPR scope. Confusing the three leads to treating a reversible mapping as "not personal data" - a compliance error and often a breach amplifier.
</details>

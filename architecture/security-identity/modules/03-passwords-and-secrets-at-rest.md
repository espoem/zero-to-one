# Module 03 — Passwords, Credential Defense & Secrets at Rest

Storing credentials and infrastructure secrets is one of the highest-risk operational responsibilities in software engineering. Passwords cannot be encrypted reversibly; they must be transformed using slow, memory-hard cryptographic hash functions that render offline brute-force and specialized ASIC attacks economically impossible. Simultaneously, infrastructure API keys, database connection strings, and certificates must be decoupled from application source code using dynamic secrets managers and envelope encryption. This module analyzes password hashing architectures, Argon2id mechanics, bcrypt's silent 72-byte truncation flaw, salts vs peppers, $k$-anonymity breach checking, and enterprise secrets management with Vault and SOPS.

---

## 1. Password Hashing: Why Standard Hashes Fail

A catastrophic architectural mistake is hashing user passwords with standard cryptographic algorithms like SHA-256 or BLAKE3: $$\text{Hash} = \text{SHA-256}(\text{password})$$

Standard hash functions are designed for high throughput: a modern consumer GPU (e.g. NVIDIA RTX 4090) can compute over **25 billion SHA-256 hashes per second**. A customized ASIC cluster can evaluate trillions per second. If an attacker dumps an application database containing SHA-256 hashes, they can brute-force 8-character alphanumeric passwords within minutes.

### The Requirements for Password Hashing

Password hashing functions must be intentionally **slow**, **parameterizable**, and **memory-hard**:

1. **CPU/Time Cost ($t$)**: Dictates the number of iterative rounds of computation to slow down evaluation.
2. **Memory Cost ($m$)**: Dictates the physical RAM footprint required to compute a single hash. This is the ultimate defense against GPUs and ASICs: while a GPU possesses thousands of parallel arithmetic cores, its high-speed on-chip cache per thread is minuscule (~several kilobytes). Forcing each hash calculation to allocate 19 MiB of memory saturates memory bus bandwidth, reducing GPU cracking velocity from billions to a few dozen hashes per second.
3. **Parallelism Cost ($p$)**: Dictates the number of independent execution threads or lanes utilized during calculation.

```mermaid
flowchart TD
    subgraph AttackerAttack["Offline Brute-Force Attack Capabilities"]
        GPU["Massive Parallel GPU Cluster<br/>(Thousands of Compute Cores)"]
    end

    subgraph Defenses["Memory-Hard Password Hashing"]
        Argon["Argon2id (RFC 9106)<br/>Memory Cost: 19 MiB<br/>Time Cost: 2 Iterations"]
    end

    GPU -->|"Attempts 10,000 parallel workers"| Argon
    Argon -->|"Demands 190 GB of High-Speed VRAM!"| VRAMStarvation["GPU VRAM Saturation<br/>Cracking Velocity Drops by 99.999%"]
```

---

## 2. Algorithm Comparison: Argon2id, bcrypt & scrypt

| Algorithm | Standardization | Primary Strength | Known Vulnerability or Constraint | Recommended Status |
| :-- | :-- | :-- | :-- | :-- |
| **Argon2id** | **RFC 9106** (Winner of Password Hashing Competition) | Hybrid memory-hard design: makes GPU and ASIC attacks expensive and reduces cache-timing leaks. | Requires modern runtime support (Node 26 native `crypto.argon2Sync`). | **Gold Standard (Mandatory for new systems)** |
| **scrypt** | **RFC 7914** | First standardized memory-hard function; highly resistant to hardware ASICs. | Vulnerable to side-channel cache-timing attacks if memory access patterns are snooped. | **Strong Alternative** |
| **bcrypt** | OpenBSD (Blowfish-based) | Proven 25-year production track record; resistant to raw CPU acceleration. | **Silent 72-Byte Truncation Flaw**: Ignores all characters after byte 72. Negligible memory footprint (~4 KB), allowing GPU clustering. | **Legacy / Maintenance Only** |
| **PBKDF2** | RFC 8018 / NIST SP 800-132 | Broad FIPS compliance and ubiquitous platform support. | **Zero Memory Hardness**: Pure CPU loop; trivially cracked on modern GPUs. | **Deprecated for new designs** |

### The Silent 72-Byte Truncation Flaw in bcrypt

The bcrypt algorithm initializes a Blowfish state array with an expanded password. Due to Blowfish's original key schedule, bcrypt silently truncates input passwords at **exactly 72 bytes**. If a user submits a 100-character passphrase, bcrypt hashes only the first 72 bytes and discards the remaining 28 bytes without throwing an error:

```typescript
// INSECURE BEHAVIOR: Both passwords produce identical bcrypt hashes!
const pass1 = 'A'.repeat(72) + 'SECRET_KEY_ONE';
const pass2 = 'A'.repeat(72) + 'DIFFERENT_KEY_TWO';
// bcrypt.compareSync(pass2, hash1) === true!
```

Developers attempting to mitigate this by pre-hashing the password with `sha256(password)` frequently introduce formatting bugs (hex strings vs raw binary buffers) or destroy password entropy if not executed uniformly. **Argon2id has no 72-byte ceiling and natively supports arbitrary password lengths up to $2^{32}-1$ bytes.**

### Recommended OWASP Argon2id Parameters (RFC 9106)

- **Algorithm**: `argon2id` (combines Argon2d data-dependent memory access for GPU resistance with Argon2i data-independent memory access for side-channel resistance).
- **Memory ($m$)**: $19\text{ MiB}$ ($19456\text{ KiB}$).
- **Iterations ($t$)**: $2$ passes.
- **Parallelism ($p$)**: $1$ thread (or match host CPU core count).
- **Hash Length**: $32$ bytes.
- **Salt Length**: $16$ bytes generated via CSPRNG.

---

## 3. Salting vs Peppering Architecture

### The Role of the Cryptographic Salt

A **Salt** is a unique, cryptographically random bitstring (minimum 16 bytes) generated by a CSPRNG for every user account. It is prepended or appended to the password before hashing: $$\text{Hash} = \text{Argon2id}(\text{password}, \text{salt})$$

- **Defense Target**: Eliminates **Rainbow Table** attacks (precomputed tables of billions of hashed common passwords) and prevents duplicate passwords from generating identical hashes across different users.
- **Storage**: The salt is stored in plaintext in the database directly alongside the hash (or encoded directly into the PHC formatted hash string: `$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$...`). The salt does not need to be secret; its sole mathematical function is ensuring uniqueness.

### The Role of the Cryptographic Pepper

A **Pepper** is a high-entropy secret key (256 bits) that is combined with the password before hashing, but **never stored in the database**: $$\text{Hash} = \text{Argon2id}(\text{password} \parallel \text{Pepper}, \text{salt}) \quad \text{or} \quad \text{Hash} = \text{HMAC}_{\text{Pepper}}(\text{Argon2id}(\text{password}, \text{salt}))$$

- **Defense Target**: Protects against database leak dumps. If an attacker executes a SQL injection or exfiltrates a database snapshot, they acquire the hashes and salts, but cannot compute offline brute-force attacks because they lack the Pepper.
- **Storage**: The Pepper resides exclusively in a hardware HSM, Cloud KMS, or a dedicated secrets manager.

```mermaid
flowchart LR
    subgraph AppServer["Application Server Runtime"]
        Pass["User Password"]
        Salt["Random Salt (16B)"]
        ArgonEngine["Argon2id Engine"]
    end

    subgraph KMS["Hardware KMS / HSM (Secure Enclave)"]
        Pepper["Secret Pepper (256-bit Key)"]
    end

    subgraph Database["PostgreSQL Storage"]
        StoredRecord["User Record:<br/>- Salt (Plaintext)<br/>- Hash Output"]
    end

    Pass --> ArgonEngine
    Salt --> ArgonEngine
    Pepper -->|"Symmetric Injection"| ArgonEngine
    ArgonEngine --> StoredRecord
```

---

## 4. Breached Password Defense & $k$-Anonymity

Users routinely reuse passwords across multiple external web platforms. When a third-party site is breached, credential-stuffing bots immediately replay those username/password pairs against banking and SaaS logins.

To prevent users from selecting known compromised credentials, NIST SP 800-63B mandates checking candidate passwords against breached password databases (e.g. Troy Hunt's _Have I Been Pwned_ / HIBP, containing over 800 million compromised credentials).

### The Privacy Problem & The $k$-Anonymity Solution

An application cannot send the user's plaintext password (or its complete SHA-1/SHA-256 hash) across the network to an external API, as this would expose user credentials to the third-party service.

HIBP solves this using **$k$-Anonymity Mathematical Modeling**:

1. The client hashes the password with SHA-1: $$\text{SHA-1}("P@ssw0rd1") = \text{8382E094246E26601D9D994EAE352B118CD75EB4}$$
2. The client splits the 40-character hex string into a **5-character prefix** and a **35-character suffix**:
   - Prefix: `8382E`
   - Suffix: `094246E26601D9D994EAE352B118CD75EB4`
3. The client queries the public API with **only the 5-character prefix**: `GET https://api.pwnedpasswords.com/range/8382E`
4. The API returns a list of hundreds of hash suffixes that share that identical 5-character prefix, along with their empirical compromise frequency counts.
5. The client searches the returned suffix list locally in memory. If the local suffix appears in the list, the password is breached and rejected.

Because $16^5 = 1,048,576$ possible prefixes exist, every prefix maps to thousands of unrelated passwords. The external API learns nothing about which specific password the user entered.

```mermaid
sequenceDiagram
    autonumber
    actor User as User Browser
    participant App as App Backend
    participant HIBP as HIBP API (k-Anonymity)

    User->>App: Submit new password: "P@ssw0rd1"
    App->>App: Compute SHA-1: 8382E094246E...
    App->>App: Extract Prefix: "8382E" & Suffix: "094246E..."
    App->>HIBP: GET /range/8382E (Only 5 chars sent!)
    HIBP-->>App: Returns ~500 matching suffixes with breach counts
    App->>App: Match local suffix against downloaded list
    App-->>User: Rejection: "Password found in 241,892 breaches!"
```

![Argon2id Hybrid Memory-Hard Hashing and HIBP k-Anonymity Prefix Query Animation](../assets/03-argon2id-and-kanonymity-animated.svg)

_Step-by-step mechanics:_ (1) Argon2id fills its $19\text{ MiB}$ memory matrix using data-independent `Argon2i` addressing first to prevent cache-timing leaks, then switches to data-dependent `Argon2d` jumps to defeat GPU/ASIC cracking alongside a 16-byte CSPRNG salt and HSM pepper. (2) Before persisting, the app hashes candidate passwords locally with SHA-1 and sends only the 5-hex prefix (`8382E`) to the HIBP range API, scanning returned suffixes in memory without leaking the password.

### Online Guessing: Throttling, Lockout and Challenges

A slow hash protects a stolen database. It does not stop an attacker who sends guesses to the sign-in form. OWASP separates three forms of this attack. **Brute force** tests many passwords against one account. **Credential stuffing** replays pairs from the breach of another site. **Password spraying** tests one weak password against many accounts, so each account sees only one or two failures.

| Control | What it stops | Limit |
| :-- | :-- | :-- |
| **Growing wait per account** | Brute force against one account, also from many addresses | It is a temporary lockout: the owner waits too. It does not see spraying |
| **Hard lockout after a few failures** | The same | Anyone who knows the user name can lock the owner out |
| **Limit per IP address** | Simple bots | Proxy networks spread the requests, and users behind one shared address block each other |
| **CAPTCHA or bot challenge** | Cheap automation | Tools and paid services solve it, so it only raises the cost. Ask for it after some failures, not at every sign-in |
| **Breached-password check** | Stuffing and common spray passwords | It does not see a password that leaks later, unless the check runs again at sign-in |
| **Code or link by email** | Guessing, because there is no password | The account is as strong as the mailbox, and the link can be phished. NIST does not accept email as an out-of-band authenticator |
| **Passkey** | All three attacks | There is nothing to guess, but recovery can be weaker ([Module 09 §6](09-passkeys-webauthn-and-mfa.md#account-recovery-the-second-sign-in-path)) |

**The lockout trade-off.** A lockout is a denial-of-service tool for the attacker: a few wrong passwords for each known user name keep all these users out. [NIST SP 800-63B-4 §3.2.2](https://pages.nist.gov/800-63-4/sp800-63b/authenticators/#throttle) still requires an upper limit. After at most 100 consecutive failures the verifier disables that authenticator, and the user must bind it again. To keep an attacker from reaching this limit for the owner, NIST names a bot challenge before the attempt, a wait that grows for example from 30 seconds to one hour, and risk signals such as a known browser or address. After a successful sign-in the failure count goes back to zero.

Example: allow three failures, then wait $\min(30 \cdot 2^{f-3}, 3600)$ seconds after failure $f$. Requests during a wait are refused without a password check and do not count. An attacker who wants to disable the password must wait 327,810 seconds in total, about 91 hours. A hard lockout after five failures needs five requests. The wait delays the permanent loss of the password, but it does not keep the owner signed in: after ten failures, one wrong guess per hour is enough to block a user who has only a password. Three additions help. Count a browser that signed in before separately from strangers, with the same limits. Or let a browser pass the wait after a bot challenge; each wrong guess still counts toward the 100. Throttle only the guessed authenticator, so that a passkey still works. Keep account recovery open while the password is blocked, with its own proofs and its own limit. The rule is in [`examples/lib/03-online-guessing.ts`](../examples/lib/03-online-guessing.ts) and its test is [`examples/03-online-guessing.test.ts`](../examples/03-online-guessing.test.ts).

**Spraying needs a second counter.** Count the different accounts with a failed sign-in in a time window, and compare the number with the usual level. When it rises, ask for a challenge or a second factor on all sign-ins instead of locking accounts. Return the same error for a wrong password, an unknown user and a locked account, and count failures for unknown names too. Otherwise the form tells the attacker which names exist. Limiter algorithms are in [system-design · Module 08 §2](../../system-design/modules/08-rate-limiting-load-shedding-and-resilience.md#2-rate-limiting-algorithms-and-formal-proofs), and alerts on failed sign-ins in [Module 13](13-security-operations-and-detection.md).

---

## 5. Enterprise Secrets Management Architecture

Hardcoding API keys, private certificates, or database credentials inside source code repositories (or baking them into container images) guarantees catastrophic compromise.

### The Secret Lifecycle Hierarchy

```
Root of Trust (Hardware HSM / Cloud KMS Master Key)
  └── Key Encryption Key (KEK)
       └── Secrets Store (HashiCorp Vault / OpenBao / AWS Secrets Manager)
            ├── Dynamic Short-Lived Database Credentials (TTL = 1 hour)
            ├── Ephemeral Mutual-TLS Certificates (TTL = 24 hours)
            └── Static Third-Party API Keys (Encrypted with KEK)
```

### Static vs Dynamic Secrets

- **Static Secrets**: Long-lived API keys (e.g. Stripe API key). Vulnerable to leakage over time; requires manual rotation drills.
- **Dynamic Secrets (Vault / OpenBao Pattern)**: Credentials that do not exist until requested by an authenticated workload, generated on-the-fly with a strictly enforced Time-To-Live (TTL) (e.g. 15 minutes). When the TTL expires, the secrets manager connects directly to the database and executes `REVOKE` / `DROP ROLE`, ensuring that leaked credentials become inert automatically.

### Encrypted Git Repositories: SOPS with Age

For GitOps workflows where infrastructure configuration files must reside in Git, teams utilize **SOPS (Secrets OPerationS)**:

- SOPS encrypts only the sensitive values inside YAML/JSON files while leaving the keys and hierarchy unencrypted in plaintext (allowing clean `git diff` reviews).
- Values are encrypted using modern public-key cryptography (**Age**, RFC 9849) or Cloud KMS. Developers keep their private Age keys in local secure storage, preventing repository leaks from exposing infrastructure keys.

---

## 6. Then vs Now: Evolution of Credential Defense

| Dimension | Historical Paradigm (Then) | Modern Architecture (Now) |
| :-- | :-- | :-- |
| **Password Storage** | MD5 or single-round SHA-256 with static salts. | **Argon2id (RFC 9106)** with $m=19\text{ MiB}, t=2, p=1$ and KMS Pepper. |
| **Length Limits** | bcrypt with silent 72-byte truncation ceiling. | **Unbounded Argon2id** supporting multi-sentence passphrases. |
| **Breach Defense** | Enforcing arbitrary symbol/number rotation rules every 90 days. | **$k$-Anonymity Breached Database Checking** on selection; no forced expiration. |
| **Online Guessing** | Hard lockout after a few failures. | **Growing waits, bot challenges and risk signals**, with a hard limit of at most 100 consecutive failures. |
| **Secrets in Code** | Storing database passwords in local `.env` files checked into Git. | **Dynamic Secrets Managers (Vault)** and **SOPS-encrypted Age files** in GitOps. |
| **Secret Rotation** | Annual manual password change spreadsheets. | **Automated Ephemeral Dynamic Credentials** with sub-hour TTLs. |

---

<!-- algorithm: PASSWORD_HASH_ARGON2ID lib=../examples/lib/03-passwords.ts#hashPassword -->

## Algorithm: Argon2id Password Hashing and k-Anonymity Lookup

Implementation: [`examples/lib/03-passwords.ts`](../examples/lib/03-passwords.ts) and [`examples/lib/03-breached-index.ts`](../examples/lib/03-breached-index.ts).

```text
PASSWORD_HASH_ARGON2ID(password, salt, pepper)
1  h0 ← BLAKE2b(password, salt, pepper, params)
2  memory ← allocate 19 MiB matrix initialized from h0
3  for pass ← 1 to 2 do
4      // invariant: each block is derived from two previously computed blocks
5      fill memory with hybrid data-independent then data-dependent indexing
6  return finalize(memory) truncated to 32 bytes
```

Argon2id first fills the memory matrix with data-independent addressing to resist cache timing, then switches to data-dependent addressing to raise GPU/ASIC cost; the 16-byte salt prevents rainbow tables and the external pepper prevents offline cracking after a database dump.

<!-- algorithm: K_ANONYMITY_BREACH_LOOKUP lib=../examples/lib/03-breached-index.ts#BreachedHashIndex -->

```text
K_ANONYMITY_BREACH_LOOKUP(password, index)
1  digest ← SHA1(password)
2  prefix ← first 5 hex characters of digest
3  suffix ← remaining 35 hex characters of digest
4  candidates ← index.queryPrefix(prefix)
5  for candidate in candidates do
6      // invariant: only the 5-character prefix leaves the client boundary
7      if candidate = suffix then return BREACHED
8  return NOT_BREACHED
```

The prefix query leaks only an equivalence class of many passwords; matching the suffix locally means the external service never learns whether the candidate is present.

**Complexity:** Argon2id is $O(m)$ memory and $O(t \cdot m)$ work in the memory cost $m$ and passes $t$ ($m = 19\text{ MiB}$, $t = 2$ recommended); k-anonymity lookup is $O(\log B)$ hash plus $O(k)$ scan of returned suffixes for bucket size $k$.

**Optimizations:** Hard-coded 19 MiB memory fills are a deliberate anti-optimization that trades server CPU and RAM for GPU/ASIC resistance; constraining the HIBP query to a 5-hex prefix reduces both network transfer and privacy exposure but sends hundreds of suffix candidates that the client must scan locally.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Pepper rotated without versioning stored hashes**

- **Naive assumption / failure mode:** Rotating the KMS pepper in place and assuming every stored Argon2id hash will still verify because the salt lives in the database row.
- **Mechanism and observable signal:** Verification of existing users fails because the recomputed hash uses the new pepper while the stored hash used the old one; login failure rates jump for all accounts created before the rotation and only users who reset passwords recover.
- **Production practice and trade-off:** Store a pepper key version alongside each hash and verify with the old key during a dual-pepper overlap before retiring it; the trade-off is key-version metadata and a dual-read window versus mass account lockout.

**Case 2: Breach check bypassed when the range API is unavailable**

- **Naive assumption / failure mode:** Treating the HIBP range lookup as a best-effort call that falls through to allowing registration when the external API times out or rate-limits.
- **Mechanism and observable signal:** A registration spike with breached credentials proceeds during a network partition, visible as a drop in breach-check invocations while signup success rate rises and credential-stuffing alerts follow.
- **Production practice and trade-off:** Cache range responses or run a local breached-password dataset and fail closed for known-breached buckets while allowing bounded risk; the trade-off is additional storage and operational complexity against refusing all signups during outages.

## Expert and Niche Boundary Cases

- **Distinct salts defeat identical-password correlation — Trigger:** Two accounts choose the same password and receive independently generated 16-byte salts. **Observable signal:** Their stored Argon2id hashes differ despite identical plaintext. **Blast radius:** A single rainbow table or cross-account hash comparison would otherwise expose shared passwords. **Decision/containment rule:** Generate salts from a CSPRNG per credential and never reuse them. Proof: [`../examples/03-passwords-and-secrets.test.ts`](../examples/03-passwords-and-secrets.test.ts) › `"property test: different salts always produce distinct Argon2id hashes for identical passwords"` — asserts distinct hashes for random salt pairs across generated passwords.
- **Long passphrase beyond the 72-byte bcrypt ceiling — Trigger:** Two passphrases share their first 72 bytes and differ only after byte 72. **Observable signal:** Simulated bcrypt truncation produces an identical hash while Argon2id produces distinct hashes. **Blast radius:** Any bcrypt-backed credential with suffix-only entropy allows one password to authenticate as the other. **Decision/containment rule:** Use Argon2id for new credentials and reject or rehash legacy bcrypt beyond the ceiling. Proof: [`../examples/03-passwords-and-secrets.test.ts`](../examples/03-passwords-and-secrets.test.ts) › `"proves the bcrypt 72-byte truncation vulnerability vs Argon2id unbounded support"` — asserts equal truncated bcrypt hashes and unequal Argon2id hashes for the two long passwords.
- **Breached password detection without plaintext leakage — Trigger:** A user submits a known-breached password while the breach corpus is held remotely. **Observable signal:** The k-anonymity lookup returns breached only for the compromised password and not for a unique passphrase. **Blast radius:** If the full hash or password were sent, the breach service would learn the credential; local matching prevents that. **Decision/containment rule:** Query only the 5-character prefix and compare suffixes locally. Proof: [`../examples/03-passwords-and-secrets.test.ts`](../examples/03-passwords-and-secrets.test.ts) › `"demonstrates k-Anonymity breached password defense without leaking plaintext password"` — asserts breached detection for `P@ssw0rd1` and non-detection for an unbreached passphrase.
- **Password spraying under every per-account limit — Trigger:** One common password is tried once against 200 accounts within 20 seconds. **Observable signal:** Every account has one failure and its next attempt is allowed, while the number of accounts with a failure in the window rises to 200. **Blast radius:** Each account that uses the common password is opened without a lockout or a wait. **Decision/containment rule:** Keep a second counter over different accounts per time window and answer a rise with a challenge or a second factor, not with lockouts. Proof: [`../examples/03-online-guessing.test.ts`](../examples/03-online-guessing.test.ts) › `"shows password spraying only in the count across accounts"` — asserts that no per-account decision changes while the count across accounts reaches 200.

## Continuity

- **Previous module:** [Module 02: Cryptographic Primitives for Software Engineers](02-crypto-primitives-for-engineers.md) — supplies the hash/HMAC/KDF building blocks reused by Argon2id and HIBP lookups.
- **Next module:** [Module 04: Public Key Infrastructure, X.509 & Mutual TLS (mTLS)](04-pki-x509-and-mtls.md) — moves from human credentials to machine identities and certificate chains.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#2-mastery-ladder) — Stop 1 (Threat Models & Foundations); complete before the identity protocol stops.
- **Cross-track ownership:** [gitlab-ci · Module 08 §1: The Crisis of Static Credentials in CI/CD](../../../technologies/gitlab-ci/modules/08-secrets-management-and-cloud-oidc.md#1-the-crisis-of-static-credentials-in-cicd) owns CI/CD secret custody and OIDC-to-cloud federation mechanics; this track owns password hashing, pepper/salt architecture, breached-password checking, and secrets-at-rest theory.

## Interview Drill

<details><summary>1. A developer argues: "We don't need Argon2id because we pre-hash all passwords with SHA-256 before feeding them into bcrypt, which solves bcrypt's 72-byte limit and makes it super fast." Critique this architecture.</summary>

This proposal exhibits multiple fatal flaws:

1. **Pre-hashing Format Bugs**: If the developer hashes the password with SHA-256 and converts it to a standard hex string, the resulting string is 64 hexadecimal characters long (64 bytes), which happens to fit within bcrypt's 72-byte limit. However, if they change the hash or formatting, truncation resumes.
2. **GPU Acceleration of the Pre-image**: bcrypt possesses minimal memory hardness (~4 KB of Blowfish state). Because SHA-256 is blindingly fast, an attacker who obtains the bcrypt hashes can still spin up thousands of GPU threads to attack the combined function, whereas Argon2id's 19 MiB memory footprint completely cripples GPU parallelism.
3. **Needless Architectural Fragility**: Layering SHA-256 in front of bcrypt adds operational complexity and custom cryptographic assembly when modern runtimes (such as Node 26) natively provide standardized, battle-tested Argon2id out of the box with zero 72-byte truncation issues.

</details>

<details><summary>2. Explain how a Pepper differs from a Salt, where each is stored, and what threat model a Pepper defends against.</summary>

- **Salt**: A random bitstring (16+ bytes) generated uniquely for each user. It is stored directly alongside the hash in the database. Its purpose is to ensure that two identical passwords produce completely different hashes, destroying the utility of precomputed Rainbow Tables.
- **Pepper**: A single high-entropy secret key (256 bits) applied across all password hashes. It is **never** stored in the database; it resides in a secure external hardware enclave (Cloud KMS or HSM).
- **Threat Model**: A Pepper defends against offline brute-force cracking following a **database dump compromise** (e.g. via SQL injection or unauthorized backup access). An attacker possessing the database table has all salts and hashes, but without the external Pepper key, they cannot execute offline dictionary attacks.

</details>

<details><summary>3. In HIBP's $k$-anonymity API, why does the client send only the first 5 characters of the SHA-1 hash, and how does this protect user privacy?</summary>

A 5-character hexadecimal prefix represents $16^5 = 1,048,576$ possible buckets. Given the hundreds of millions of compromised passwords in existence, each 5-character prefix is shared by hundreds or thousands of completely different passwords. When the client transmits `GET /range/8382E`, the HIBP server only learns that the user's password falls into a bucket containing thousands of potential values. The server cannot determine which specific suffix in that bucket the user entered. The final search matching the 35-character suffix occurs entirely on the client's local machine, ensuring the user's password never leaves the application boundary.
</details>

<details><summary>4. What are Dynamic Secrets, and why are they fundamentally superior to static database passwords stored in environment variables?</summary>

Static credentials stored in environment variables (`DATABASE_PASSWORD=secret`) persist indefinitely. If an attacker breaches the application server or exploits a log injection vulnerability, that password remains valid until a human manually rotates it. Dynamic secrets managers (such as HashiCorp Vault) do not store pre-existing database credentials. When an application starts, it authenticates to Vault, which connects to PostgreSQL and dynamically executes: `CREATE ROLE app_worker_123 WITH LOGIN PASSWORD 'rand' VALID UNTIL 'in 1 hour';` Vault hands these ephemeral credentials to the application. If the credentials leak, they automatically expire within an hour. Furthermore, every application instance receives a unique database username, enabling granular forensic audit attribution.
</details>

<details><summary>5. Why does NIST SP 800-63B explicitly advise AGAINST periodic mandatory password expiration (e.g. forcing users to change passwords every 90 days)?</summary>

Empirical security research across millions of enterprise users demonstrated that forcing periodic password resets causes users to select predictable, mathematically weaker password patterns (e.g. `Spring2025!` $\to$ `Summer2025!`). NIST SP 800-63B recommends:

1. Allowing long, memorable passphrases without arbitrary complexity constraints.
2. Checking passwords against breached credential databases on creation and change.
3. Forcing password changes **only** upon confirmed evidence of account compromise.
4. Mandating phishing-resistant multi-factor authentication (WebAuthn / Passkeys).

</details>

<details><summary>6. A team wants to lock every account for a day after five wrong passwords. What do you change, and why?</summary>

The rule stops brute force, but it gives anyone who knows a user name a way to lock the owner out with five requests. It also misses password spraying, because spraying causes only one or two failures per account.

1. Replace the early lockout with a wait that grows with each failure. This is still a temporary lockout, so let a known browser or a solved bot challenge pass the wait.
2. Keep a hard limit. NIST SP 800-63B-4 requires that the authenticator is disabled after at most 100 consecutive failures.
3. Throttle only the guessed authenticator, so that the owner can still sign in with a passkey, and keep account recovery open.
4. Count the different accounts with failures per time window to see spraying.
5. Return the same error for a wrong password, an unknown user and a locked account.

</details>

# Module 09 — Passkeys, WebAuthn Level 3 & Multi-Factor Authentication (MFA)

Shared secrets (passwords, SMS codes, and standard TOTP tokens) are fundamentally vulnerable to real-time proxy phishing attacks. In a Man-in-the-Middle phishing attack, an attacker proxies user input to a legitimate website, capturing session cookies and MFA codes instantaneously. The **FIDO2 / W3C WebAuthn** standard eradicates this vulnerability by replacing shared secrets with hardware-backed, asymmetric public-key cryptography bound mathematically to the browser's cryptographic origin. With the adoption of **WebAuthn Level 3 (W3C Recommendation, August 2026)** and multi-device synced **Passkeys**, credentials roam seamlessly across user devices with zero shared passwords. This module analyzes WebAuthn mechanics, registration and authentication ceremonies, the mathematical foundation of phishing resistance, authenticator flags (UP, UV, BE, BS), sign counters, WebAuthn Level 3 capabilities (Related Origins, Conditional UI, PRF), and classic MFA vulnerabilities (Push Fatigue).

---

## 1. WebAuthn & FIDO2 Architecture

The FIDO2 architecture splits authentication into two protocol boundaries:

1. **CTAP2 (Client-to-Authenticator Protocol)**: Communicates between the host platform (browser/OS) and the physical or platform authenticator (TouchID, FaceID, Windows Hello, YubiKey) over USB, NFC, Bluetooth, or internal bus.
2. **WebAuthn (W3C Recommendation)**: A JavaScript API (`navigator.credentials.create()` and `navigator.credentials.get()`) allowing web applications (Relying Parties / RP) to interface with the platform authenticator securely.

```mermaid
flowchart LR
    subgraph ClientDevice["User Device (Laptop / Phone)"]
        Browser["Browser Platform<br/>(Enforces Origin &amp; TLS)"]
        Authenticator["Authenticator<br/>(Secure Enclave / TPM / YubiKey)"]
        Browser <-->|"CTAP2 Protocol"| Authenticator
    end

    RelyingParty["Relying Party (Web Server)<br/>(Verifies Signatures &amp; Public Keys)"]
    Browser <-->|"WebAuthn JavaScript API<br/>(HTTPS)"| RelyingParty
```

---

## 2. Why Passkeys Are Fundamentally Phishing-Resistant

In a classic reverse-proxy phishing attack (using tools like Evilginx):

1. An attacker lures a victim to `https://login.bank-phish.com`.
2. The attacker's proxy forwards the user's keystrokes to `https://login.bank.com` and displays the real login page.
3. If the user enters a password and a TOTP SMS/authenticator code, the proxy captures both, submits them to the real bank, captures the session cookie, and logs in.

```mermaid
sequenceDiagram
    autonumber
    actor Victim as User Browser
    participant Phish as Attacker Proxy (bank-phish.com)
    participant Bank as Real Bank (bank.com)

    Note over Victim: Attacker tricks user into visiting bank-phish.com
    Victim->>Phish: User attempts Passkey Login
    Phish->>Bank: Fetches Challenge from bank.com
    Bank-->>Phish: Challenge: 0x9A4F... (RP ID: bank.com)
    Phish-->>Victim: Forwards Challenge to Browser

    Note over Victim: BROWSER HARDWARE ORIGIN CHECK!<br/>Browser detects actual origin is 'bank-phish.com'.<br/>Queries Authenticator for RP ID: 'bank-phish.com'.
    Victim->>Victim: Authenticator finds NO keys matching 'bank-phish.com'!
    Victim-->>Phish: ERROR: Passkey Not Found / Origin Mismatch!
    Note over Phish: ATTACK COMPLETELY BLOCKED AT HARDWARE LAYER
```

### The Cryptographic Proof of Phishing Resistance

1. When the browser calls `navigator.credentials.get()`, the browser engine automatically measures the **actual, cryptographic origin** from the TLS connection (`https://bank-phish.com`) and hashes it into `clientDataJSON`.
2. The authenticator looks up its private key store indexed by **RP ID** (Relying Party Identifier, which must be an exact match or registrable suffix of the current origin, e.g. `bank.com`).
3. If the user is on `bank-phish.com`, the browser refuses to permit an RP ID of `bank.com`. The authenticator will not release or sign with the `bank.com` private key.
4. Even if an attacker modified the client script, the signed assertion includes a SHA-256 hash of `clientDataJSON`. When the real bank server receives the signature, it hashes `https://bank.com` and discovers the signature was calculated over `https://bank-phish.com`, immediately rejecting the transaction.

---

## 3. WebAuthn Ceremonies: Registration & Authentication

### 1. The Registration Ceremony (`create()`)

The Relying Party provisions a new public-private key pair on the user's authenticator:

```mermaid
sequenceDiagram
    autonumber
    actor User as User Browser
    participant RP as Relying Party (Server)
    participant Auth as Authenticator (Secure Enclave)

    RP->>User: 1. Generate random challenge (32B CSPRNG)<br/>Return PublicKeyCredentialCreationOptions (RP ID, User ID)
    User->>Auth: 2. navigator.credentials.create({ publicKey: options })
    Auth->>Auth: Prompt User Verification (Biometric / PIN)
    Auth->>Auth: Generate Asymmetric Key Pair (e.g. ES256 / EdDSA)
    Auth-->>User: 3. Return Attestation Object:<br/>- authData (RP ID Hash, Flags, SignCount, CredentialID, COSE Key)<br/>- clientDataJSON (Challenge, Origin, Type)
    User->>RP: 4. Transmit Attestation to Server
    RP->>RP: 5. Verify challenge, origin, RP ID hash, and store CredentialID & COSE Public Key
```

### 2. The Authentication Ceremony (`get()`)

The user proves possession of the private key without transmitting it:

1. **Server Challenge**: The RP generates a cryptographically random 32-byte challenge: `challenge = crypto.randomBytes(32)`
2. **Authenticator Signing**: The user verifies biometric presence (TouchID/FaceID). The authenticator assembles: $$\text{authenticatorData} = \text{SHA-256}(\text{RP ID}) \parallel \text{Flags (1 byte)} \parallel \text{SignCount (4 bytes)}$$ The authenticator computes the signature over: $$\text{Signature} = \text{Sign}_{K_{\text{priv}}}\Big(\text{authenticatorData} \parallel \text{SHA-256}(\text{clientDataJSON})\Big)$$
3. **Server Verification**: The server verifies the signature using the stored public key, confirms `clientDataJSON.challenge` matches the issued challenge, confirms `clientDataJSON.origin` matches the application origin, and checks that the RP ID hash matches its domain.

---

## 4. Authenticator Flags & The Sign Counter Dilemma

The `authenticatorData` binary payload includes a 1-byte **Flags bitfield** asserting hardware execution properties:

```
Bit 0: UP (User Presence)        --> Mandatory 1 (User touched/activated authenticator)
Bit 2: UV (User Verified)        --> 1 if Biometric (FaceID/Fingerprint) or PIN succeeded
Bit 3: BE (Backup Eligibility)   --> 1 if credential CAN be synced to cloud keychain
Bit 4: BS (Backup State)         --> 1 if credential IS CURRENTLY synced in cloud keychain
Bit 6: AT (Attestation Data)     --> 1 if credentialPublicKey is appended (Registration only)
Bit 7: ED (Extension Data)       --> 1 if authenticator extensions (PRF, largeBlob) included
```

### Sign Counters: Hardware Tokens vs Synced Passkeys

In the original FIDO2 specification, the authenticator maintained an internal 32-bit monotonic counter incremented on every authentication: $$\text{SignCount}_{t+1} > \text{SignCount}_t$$ If a physical YubiKey was cloned by an attacker, the legitimate user and the attacker would produce counter values out of sequence, allowing the server to detect the clone.

**The Synced Passkey Reality**: With modern multi-device passkeys (Apple iCloud Keychain, Google Password Manager, 1Password), a single passkey private key is synchronized across a user's MacBook, iPhone, and iPad. If the user signs in on their iPhone ($\text{Count} = 5$), the iPad authenticator has no local network connection to update its counter. Consequently, **cloud-synced passkeys intentionally report `SignCount = 0` permanently** (or monotonic behavior is not guaranteed). Servers identify synced passkeys via the `BE = 1` and `BS = 1` flags and must disable strict monotonic clone-detection checks when `SignCount` remains 0.

---

## 5. WebAuthn Level 3 Innovations (August 2026)

The **W3C WebAuthn Level 3 Recommendation** standardizes critical enterprise and user-experience capabilities:

### 1. Conditional UI (Autofill Passkeys)

Eliminates separate "Sign in with Passkey" buttons. When an input field specifies `autocomplete="username webauthn"`, the browser automatically displays available passkeys in the standard browser autofill dropdown. The user selects their account, touches the biometric sensor, and signs in instantly with zero typing.

### 2. Related Origins (`/.well-known/webauthn`)

Historically, a passkey registered on `company.com` could not be used on `company.co.uk` or `brand.com`. WebAuthn Level 3 introduces **Related Origin Requests**: A domain publishes an authoritative JSON file at `https://example.com/.well-known/webauthn`:

```json
{
  "origins": ["https://example.co.uk", "https://example.de", "https://brand.com"]
}
```

The browser validates mutual trust between the origins, allowing seamless single passkey usage across multiple top-level enterprise brands.

### 3. PRF (Pseudo-Random Function) Extension

Enables end-to-end client-side encryption. The authenticator derives a deterministic 256-bit symmetric encryption key using an internal HMAC secret evaluated over a server-provided salt: $$\text{SymmetricKey} = \text{HMAC-SHA256}(\text{PasskeySecret}, \text{Salt})$$ This allows zero-knowledge password managers, cryptocurrency wallets, and encrypted health records to decrypt client-side data using their biometric passkey without exposing the master key to the server.

---

## 6. Multi-Factor Authentication: TOTP & Push Notification Fatigue

While WebAuthn represents the gold standard, legacy architectures frequently rely on Time-Based One-Time Passwords (TOTP) or mobile Push Notifications.

### Time-Based One-Time Passwords (TOTP, RFC 6238)

TOTP generates an 8-character or 6-character numerical code based on a shared secret key $K$ and the current Unix time:

1. Divide current Unix time by the time step window (standard 30 seconds): $$T = \lfloor \text{CurrentTime} / 30 \rfloor$$
2. Compute the HMAC-SHA1 (or HMAC-SHA256) of counter $T$: $$\text{Digest} = \text{HMAC-SHA1}(K, T)$$
3. **Dynamic Truncation**: Extract a 4-byte integer from the digest based on the low 4 bits of the final byte, and take modulo $10^6$: $$\text{Code} = \text{Truncate}(\text{Digest}) \pmod{10^6}$$

![TOTP RFC 6238 Generation Animation: 30s Time Step, HMAC-SHA1, Dynamic Truncation, and Modulo Reduction](../assets/09-totp-rfc6238-animated.svg)

_Step-by-step mechanics:_ (1) Current Unix time is floored into 30-second steps $T = \lfloor \text{now}/30 \rfloor$ and hashed via $\text{HMAC-SHA1}(K, T)$ into a 20-byte digest. (2) Dynamic truncation uses the low nibble of byte 19 as an offset, masks the 31-bit MSB (`0x7fffffff`), and reduces modulo $10^6$ to emit a 6-digit OTP checked across $T \pm 1$ with single-use replay tracking.

### MFA Fatigue & Push Notification Spamming

In Push-based MFA (e.g. Duo, Okta Verify), an attacker who steals a user's password scripts a bot to trigger hundreds of push notification login requests to the victim's smartphone at 3:00 AM (MFA Fatigue / MFA Spamming). Overwhelmed or confused, the user taps "Approve" to silence their phone, granting the attacker entry.

- **Mitigation: Number Matching**: The login screen displays a two-digit random number (e.g. `42`). The user must manually type `42` into their mobile authenticator app. An automated attacker cannot communicate the number, defeating push fatigue.

### Account Recovery: The Second Sign-In Path

Account recovery replaces an authenticator that the user lost. It is therefore a second way to sign in, and an attacker chooses the weaker of the two ways. A passkey does not protect an account whose passkey can be replaced with one emailed link. [NIST SP 800-63B-4 §4.2](https://pages.nist.gov/800-63-4/sp800-63b/events/#recovery) sets the number of proofs by the strongest sign-in that the account supports. One passkey is already two factors when the device checks a PIN or a biometric before it signs (`UV = 1`), so an account with a single passkey belongs in the second row. The table is for accounts without identity proofing:

| Account can authenticate at | Proofs that recovery needs |
| :-- | :-- |
| At most one factor (AAL1) | One recovery code, saved or issued |
| Two factors (AAL2) | Two codes that came by different methods, or one code and a remaining single-factor authenticator, such as the password |

A **saved recovery code** is given to the user at enrollment and kept offline. It has at least 64 random bits, the server stores only a hash, and a used code is replaced with a new one. An **issued recovery code** is sent on request to an address that was verified before. It can be a link with a reset token. It is valid for at most 24 hours by email and 10 minutes by text message or voice. NIST also lets a trusted **recovery contact** receive an issued code, and an account that was identity-proofed can repeat the proofing. Attempts with any code are throttled as in [Module 03 §4](03-passwords-and-secrets-at-rest.md#online-guessing-throttling-lockout-and-challenges).

**Loss of the only passkey.** A synced passkey survives the loss of one device, but not the loss of the account that syncs it. A device-bound passkey is lost with its device. Ask the user to register a second authenticator early, because with a second one no recovery is needed. If the only passkey is lost and the account has no password, the user needs the saved code and an issued code. If the user has neither, only an account that was identity-proofed can repeat the proofing. For any other account the recovery must fail, and the user creates a new account. A help desk that makes an exception is the weakest path of all.

Rules for the reset flow, from the [OWASP Forgot Password Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html):

1. **No user enumeration.** Known and unknown accounts get the same text, status code and amount of work. Send the message from a queue, so that the mail server does not add time only for real accounts.
2. **A request does not touch the sign-in.** It must not lock the account, remove the old password or end sessions, because anyone can type a known address into the form. Limit the number of messages per account.
3. **Tokens are random, hashed at rest, single use and short-lived.** Check and consume the token in one atomic step, for example `UPDATE ... SET used_at = now() WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()`, and continue only when one row changed.
4. **Build the link from a configured host name**, never from the request's `Host` header, and set `Referrer-Policy: no-referrer` on the reset page.
5. **Success ends everything older.** Revoke the lost authenticator, all sessions and all outstanding codes. Notify every address on file, also the ones that were not used, so that the owner can object.

<!-- algorithm: RECOVER_ACCOUNT lib=../examples/lib/09-account-recovery.ts#AccountRecovery -->

```text
RECOVER_ACCOUNT(account, proofs, now)
1  valid ← 0
2  for each kind of code (saved, issued) that proofs contain do
3      stored ← hash of that kind on account, or a decoy hash if there is none
4      // invariant: unknown accounts cost the same number of hash checks as known ones
5      if code does not match stored or code is expired then mark the attempt invalid
6      else valid ← valid + 1
7  if account is unknown or the attempt is invalid then return FAILED
8  if account is limited to one factor then enough ← valid ≥ 1
9  else enough ← valid = 2 or (valid = 1 and a remaining authenticator was verified)
10 if not enough then return FAILED
11 // invariant: from here on no code of this recovery is accepted again
12 replace the saved code, delete the issued code, increment the session epoch
13 return the new saved code
```

Run lines 1 to 12 in one transaction that locks the account row, so that two requests cannot use the same code. The caller then revokes the lost authenticator, before it creates a session.

Implementation: [`examples/lib/09-account-recovery.ts`](../examples/lib/09-account-recovery.ts), with tests in [`examples/09-account-recovery.test.ts`](../examples/09-account-recovery.test.ts). The bounded model `examples/tla/09-account-recovery.tla.ts` interleaves requests, expiry and attempts with old and new codes. Within its bounds no code works twice and one method is never enough. The tests compare the reply and the number of hash operations for known and unknown accounts. They do not measure response time, so check that on the deployed endpoint.

**Complexity:** One recovery costs at most two hash checks and one new hash, with $O(1)$ state per account.

**Optimizations:** One outstanding issued code per account keeps the state at $O(1)$ and makes the newest message the only valid one, but a repeated request invalidates a link that is still in transit. A stranger can also send such requests, which is one more reason for the limit per account. A session epoch revokes all sessions with one write instead of one delete per session, but each request must compare the epoch of its session.

---

## 7. Then vs Now: Evolution of Authentication Architecture

| Authentication Dimension | Historical Paradigm (Then) | Modern Production Architecture (Now) |
| :-- | :-- | :-- |
| **Primary Credential** | Passwords stored in salted/peppered database tables. | **Passkeys (FIDO2 / WebAuthn)**; zero shared secrets. |
| **Phishing Posture** | Phishable via reverse-proxy MITM tools (Evilginx). | **Cryptographically Phishing-Resistant** via hardware origin binding. |
| **Credential Portability** | Hardware security keys (YubiKeys) tied to single ports. | **Synced Passkeys (Apple/Google Keychains)** with `BE`/`BS` flags. |
| **MFA Standards** | SMS codes (SIM-swapping risk) and basic TOTP. | **WebAuthn Level 3** or **Push with Number Matching**. |
| **Account Recovery** | Security questions, or one emailed link that also removes the second factor. | **Two independent proofs** for an account with two factors, single-use codes and a notification. |
| **Multi-Domain Login** | Complex cross-domain redirects and iframe cookies. | **WebAuthn Level 3 Related Origins** (`/.well-known/webauthn`). |

---

<!-- algorithm: PARSE_AUTH_DATA_FLAGS lib=../examples/lib/09-webauthn.ts#parseAuthDataFlags -->

## Algorithm: Authenticator Flags and TOTP Generation

Implementation: [`examples/lib/09-webauthn.ts`](../examples/lib/09-webauthn.ts).

```text
PARSE_AUTH_DATA_FLAGS(flagByte)
1  up ← (flagByte bit-and 0x01) ≠ 0
2  uv ← (flagByte bit-and 0x04) ≠ 0
3  be ← (flagByte bit-and 0x08) ≠ 0
4  bs ← (flagByte bit-and 0x10) ≠ 0
5  at ← (flagByte bit-and 0x40) ≠ 0
6  ed ← (flagByte bit-and 0x80) ≠ 0
7  return (up, uv, be, bs, at, ed)
// invariant: each bit maps to exactly its W3C WebAuthn flag position
```

Bit positions are fixed by WebAuthn §6.1, so the decoder must not infer flags from surrounding byte values or collapse `be`/`bs` into one synced-credential bit.

<!-- algorithm: COMPUTE_TOTP lib=../examples/lib/09-webauthn.ts#computeTOTP -->

```text
COMPUTE_TOTP(secret, timeSeconds, timeStep, digits)
1  counter ← floor(timeSeconds / timeStep)
2  digest ← HMAC-SHA1(secret, uint64_be(counter))
3  offset ← low nibble of digest[last]
4  binary ← 31-bit big-endian word at digest[offset..offset+3]
5  code ← binary mod 10^digits
6  return zero-pad(code, digits)
// invariant: counter and truncation are deterministic for a given secret and time window
```

The counter floor partitions time into fixed windows and dynamic truncation extracts a 31-bit value without bias; the verifier must add single-use replay tracking around this pure function.

**Complexity:** Flag decoding is $O(1)$; TOTP costs one HMAC-SHA1 plus $O(1)$ truncation, with $O(1)$ space.

**Optimizations:** Using the low nibble offset avoids scanning the digest and keeps truncation $O(1)$; encryption/authentication should prefer WebAuthn over TOTP because TOTP code remittance is phishable, trading deployment convenience for phishing resistance.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Synced passkey reports `SignCount = 0` and trips clone detection**

- **Naive assumption / failure mode:** Enforcing strict monotonic `SignCount` increases on every login because a hardware security key originally behaved that way.
- **Mechanism and observable signal:** A user signs in from a phone and then a laptop sharing an iCloud/Google passkey; both authenticators report `SignCount = 0`, the server flags clone activity and locks the account while `BS = 1` is present in the assertion flags.
- **Production practice and trade-off:** Inspect `BE`/`BS`, accept zero counters for synced passkeys, and reserve strict monotonic checks for hardware-bound non-backup credentials; the trade-off is weaker clone detection for cloud-synced credentials to avoid false lockouts.

**Case 2: TOTP code replayed inside the same 30-second window**

- **Naive assumption / failure mode:** Validating only `HMAC(secret, floor(now/30))` equality and treating a matched six-digit code as fresh.
- **Mechanism and observable signal:** An AiTM proxy or phished user submits a just-used code a second time within the same time step; both logins succeed unless the server records used `(secret, timeStep)` values or rejects recent codes.
- **Production practice and trade-off:** Record consumed TOTP steps per credential (or enforce a last-used counter) and prefer WebAuthn where possible; the trade-off is server-side replay state and allowable clock-skew handling.

## Expert and Niche Boundary Cases

- **Bitfield decoding of a synced biometric passkey — Trigger:** An assertion arrives with flags byte `0x1D` carrying UP, UV, BE, and BS bits. **Observable signal:** The decoder reports `up`, `uv`, `be`, `bs` true and `at`, `ed` false, while `0x01` reports only UP. **Blast radius:** Misreading BE/BS would either misclassify synced credentials as hardware-bound or reject legitimate biometric flags. **Decision/containment rule:** Decode each flag independently at its W3C bit position before policy decisions. Proof: [`../examples/09-passkey-webauthn-math.test.ts`](../examples/09-passkey-webauthn-math.test.ts) › `"unpacks WebAuthn authenticatorData flags bitfield accurately"` — asserts exact flag values for `0x1D` and `0x01`.
- **Phishing origin in `clientDataJSON` — Trigger:** An assertion signed by the legitimate key is presented with a `clientDataJSON` origin rewritten to a phishing site. **Observable signal:** Signature verification over `authenticatorData || SHA-256(clientDataJSON)` returns false for the phishing origin and true for the registered origin. **Blast radius:** Accepting a mismatched origin would defeat WebAuthn's origin-binding phishing resistance. **Decision/containment rule:** Verify the assertion signature over both authenticator data and the browser-supplied client-data hash, then compare challenge, origin, and RP ID hash. Proof: [`../examples/09-passkey-webauthn-math.test.ts`](../examples/09-passkey-webauthn-math.test.ts) › `"verifies WebAuthn assertion signature over authenticatorData and clientDataJSON"` — asserts the valid signature verifies and the phishing-origin client data fails.
- **RFC 6238 time-window determinism — Trigger:** The reference secret `"12345678901234567890"` is evaluated at time 59 and later at epoch 1111111109. **Observable signal:** Generation produces the published `287082` and `081804` vectors. **Blast radius:** An incorrect counter or truncation mismatch rejects all legitimate OTPs or accepts wrong windows. **Decision/containment rule:** Pin the time step and digits and validate against the RFC vectors when changing TOTP code. Proof: [`../examples/09-passkey-webauthn-math.test.ts`](../examples/09-passkey-webauthn-math.test.ts) › `"calculates deterministic RFC 6238 TOTP tokens matching reference test vector"` — asserts both RFC 6238 outputs.
- **Emailed reset link against an account with a passkey — Trigger:** Someone who controls only the mailbox opens a valid, unexpired reset link for an account that signs in with a passkey. **Observable signal:** Recovery fails with the generic result, although the code itself is correct; the same proof succeeds for an account that never had more than one factor. **Blast radius:** If the link were enough, every passkey account would be only as strong as its mailbox. **Decision/containment rule:** Take the required number of proofs from the strongest sign-in of the account, not from the reset form that was used. Proof: [`../examples/09-account-recovery.test.ts`](../examples/09-account-recovery.test.ts) › `"refuses an emailed code alone when the account can use two factors"` — asserts failure at AAL2 and success at AAL1 with one issued code.

## Continuity

- **Previous module:** [Module 08: JOSE Architecture, JWT Vulnerabilities & Sender-Constrained Tokens (DPoP)](08-tokens-jose-and-sender-constraining.md) — sender-constraining protects tokens after issuance; this module hardens the login ceremony itself.
- **Next module:** [Module 10: Authorization Models: RBAC, ABAC, ReBAC & Policy Engines](10-authorization-models.md) — authentication proves who; authorization decides what the authenticated principal may do.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#2-mastery-ladder) — Stop 2 (Identity, Tokens & PKI); the final stop before authorization engines and browser defence models.
- **Cross-track ownership:** [system-design · Module 26 §3: Architectural Authentication, Authorization, and Identity Taxonomy](../../system-design/modules/26-secure-by-design-architecture.md#3-architectural-authentication-authorization-and-identity-taxonomy) owns deployment-level authentication taxonomy and step-up session composition; this track owns WebAuthn ceremony verification, authenticatorData flags, passkey sync semantics, TOTP math, and push-fatigue defenses.

## Interview Drill

<details><summary>1. An attacker establishes a reverse proxy phishing site at `https://login-secure-bank.com` that mirrors the real banking site `https://bank.com`. Explain the exact cryptographic reason why WebAuthn passkey authentication will fail when the victim visits the phishing site.</summary>

When the victim attempts to log in on `https://login-secure-bank.com`, the browser's native WebAuthn implementation executes:

1. The browser engine determines the actual cryptographic TLS origin of the active tab, which is `https://login-secure-bank.com`.
2. The browser automatically constructs the `clientDataJSON` structure with `"origin": "https://login-secure-bank.com"`.
3. The browser queries the device's authenticator (e.g. TouchID/Keychain) for credentials registered to the Relying Party ID.
   - If the phishing server requests `rpId: "bank.com"`, the browser immediately halts and throws a security exception because the browser refuses to permit an application to assert an RP ID that is not an exact match or registrable suffix of the current origin.
   - If the phishing server requests `rpId: "login-secure-bank.com"`, the authenticator looks up its local key database and finds zero credentials registered for that domain, returning a "No credentials found" error. Even if an attacker attempts to forward a raw challenge from the real bank, the authenticator's signature covers `SHA-256(clientDataJSON)`. When the real bank server receives the assertion, it verifies that the origin inside `clientDataJSON` is `https://bank.com`. The hash of `https://login-secure-bank.com` will cause signature verification to fail immediately.

</details>

<details><summary>2. Why do cloud-synchronized passkeys (such as those in Apple iCloud Keychain or Google Password Manager) typically report a Sign Counter of 0, and how must a server handle this?</summary>

In the original FIDO2 standard designed for single-device hardware tokens (like YubiKeys), the authenticator maintained a strictly monotonic hardware counter incremented on every signature. If a counter ever decreased or repeated, the server assumed the physical token had been cloned. With multi-device synced passkeys, the private key is replicated across multiple independent devices (e.g. an iPhone and a MacBook) that may be offline and unable to synchronize a shared counter in real time. To prevent legitimate logins on one device from triggering false-positive clone alarms on another device, cloud-synced authenticators explicitly set `SignCount = 0` on all signatures. Servers must inspect the `BE` (Backup Eligibility) and `BS` (Backup State) flags in `authenticatorData`: if the credential is a synced passkey (`BS = 1`) or reports `SignCount = 0`, the server must bypass strict monotonic counter comparison.
</details>

<details><summary>3. What is the difference between User Presence (UP) and User Verification (UV) in WebAuthn authenticator flags?</summary>

- **User Presence (UP)**: The authenticator verifies that a human physically interacted with the device (e.g. simply touching a gold capacitive contact on a YubiKey). It does _not_ verify the human's identity—anyone touching the key satisfies UP.
- **User Verification (UV)**: The authenticator locally verifies the _specific authorized user's identity_ via a biometric sensor (TouchID, FaceID) or device PIN/password. In high-security authorization flows (e.g. financial transactions or sudo access), the Relying Party specifies `userVerification: "required"` in its options. The server confirms that Bit 2 (`UV`) is asserted (`1`) in `authenticatorData`. If the user only tapped a key without biometric/PIN verification, the server rejects the assertion.

</details>

<details><summary>4. Explain how the WebAuthn Level 3 PRF (Pseudo-Random Function) extension enables client-side zero-knowledge encryption.</summary>

The PRF extension allows a web application to use the user's hardware passkey to derive symmetric encryption keys. The application provides a cryptographically random salt to `navigator.credentials.get()`. The authenticator uses its internal hardware HMAC engine to compute a 256-bit symmetric key derived from a secret seed bound to that passkey and the salt. The web application uses this symmetric key to encrypt or decrypt sensitive data locally in the browser (e.g. an end-to-end encrypted notes vault) using AES-256-GCM. The server never sees the plaintext data or the symmetric key, and the key cannot be exported or derived without the user physically authenticating via their biometric passkey.
</details>

<details><summary>5. How does MFA Number Matching defeat Push Notification Fatigue attacks?</summary>

In an MFA Fatigue attack, an attacker spams a user with dozens of push notifications ("Approve Login? [Yes] [No]"), hoping the user will accidentally or impatiently tap "Yes" to silence their phone. In Number Matching, the login web page displays an unpredictable two-digit number (e.g. `74`). The push notification on the user's phone does not offer a simple "Yes/No" button; instead, it presents an input field requiring the user to look at the login screen and manually type `74` into the phone. Because the automated attacker cannot communicate the dynamic number to the user, the user cannot blindly approve the request, neutralizing push fatigue attacks.
</details>

<details><summary>6. A user of a passkey-only account lost the phone and asks support for a reset link by email. What should happen?</summary>

First ask whether the passkey is synced. If the user can sign in to the sync account on another device, the passkey is still there and no recovery is needed. If it is gone, an emailed link alone is not enough, because the account could sign in with two factors and the link proves only control of the mailbox. NIST SP 800-63B-4 asks for two recovery codes by different methods, or one code and a remaining single-factor authenticator, or repeated identity proofing where the account was proofed before.

A practical answer is the saved recovery code from enrollment and an issued code. After success, revoke the lost passkey, all sessions and all outstanding codes, issue a new saved code, notify all addresses on file and ask the user to register two authenticators. Support staff must not skip these proofs on request, because a caller with a good story is a common way to take over an account.

</details>

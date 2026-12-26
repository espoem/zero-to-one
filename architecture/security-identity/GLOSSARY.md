# Security & Identity Architecture Bilingual Terminology Glossary

This glossary provides authoritative English ↔ Czech definitions of core computer security principles, cryptographic algorithms, public key infrastructure, identity protocols, web security mechanisms, and zero-trust primitives. All explanations and definitions are written in English, pairing canonical English terminology with established Czech technical equivalents.

---

## 1. Threat Modeling, Security Principles & Governance

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **CIA Triad** | **Triáda CIA (Důvěrnost, Integrita, Dostupnost)** | The foundational information security model defining Confidentiality (preventing unauthorized disclosure), Integrity (preventing unauthorized modification), and Availability (ensuring timely, reliable access). | ISO/IEC 27000 |
| **Parkerian Hexad** | **Parkerova hexáda** | An expansion of the CIA triad formulated by Donn Parker adding Possession/Control, Authenticity, and Utility to capture nuanced asset loss states. | Information Security Principles |
| **STRIDE Methodology** | **Metodika STRIDE** | Threat modeling taxonomy developed by Praerit Garg and Loren Kohnfelder at Microsoft categorizing threats into: Spoofing, Tampering, Repudiation, Information Disclosure, Denial of Service, and Elevation of Privilege. | Microsoft Security Engineering |
| **Data Flow Diagram (DFD)** | **Diagram datových toků (DFD)** | Graphical modeling technique tracing processes, data stores, external entities, and data flows, across which Trust Boundaries are overlaid to systematically identify security threats. | OWASP Threat Modeling |
| **Trust Boundary** | **Hranice důvěry** | A perimeter separating entities with differing privilege levels and trust classifications; crossing a trust boundary mandates explicit cryptographic authentication and authorization. | NIST SP 800-207 |
| **Principle of Least Privilege (PoLP)** | **Princip nejmenších privilegií** | Security design rule mandating that every principal (user, service, process) must be granted only the minimum permissions strictly required to execute its authorized task. | Saltzer & Schroeder (1975) |
| **Fail-Closed (Fail-Safe Defaults)** | **Bezpečné selhání (uzavření přístupu při chybě)** | Architectural principle requiring that in the event of an unhandled exception, syntax failure, or timeout, security gates must deny access rather than permit it. | OWASP ASVS 5.0 |
| **Defense in Depth** | **Hloubková ochrana** | Layered security architecture ensuring that the failure or compromise of any single defensive barrier (e.g. firewall) is backed by redundant controls (e.g. mTLS, RBAC, WAF). | NSA Security Guidelines |
| **Zero Trust Architecture (ZTA)** | **Architektura nulové důvěry (Zero Trust)** | Security paradigm eliminating implicit trust based on network topology ("never trust, always verify"); every access request is dynamically authenticated, authorized, and encrypted. | NIST SP 800-207 |
| **Application Security Verification Standard (ASVS)** | **Standard pro ověřování bezpečnosti aplikací (ASVS)** | An open OWASP framework defining technical application security controls across three increasing rigor levels: Level 1 (opportunistic), Level 2 (standard commercial), and Level 3 (critical). | OWASP ASVS 5.0 |

---

## 2. Cryptographic Foundations, Ciphers & Randomness

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Cryptographically Secure PRNG (CSPRNG)** | **Kryptograficky bezpečný pseudonáhodný generátor (CSPRNG)** | A random number generator seeded with physical hardware entropy that satisfies the Next-Bit Test: no polynomial-time algorithm can predict the $(k+1)$-th bit with probability $>0.5$. | RFC 4086 |
| **Cryptographic Hash Function** | **Kryptografická hašovací funkce** | A deterministic one-way algorithm mapping arbitrary-length bitstrings to fixed-size digests exhibiting pre-image, second pre-image, and collision resistance. | NIST FIPS 180-4 |
| **Length Extension Attack** | **Útok prodloužením délky zprávy** | An exploit targeting Merkle-Damgård constructed hash functions (MD5, SHA-1, SHA-256) where an attacker knowing $H(\text{secret} \mathbin{\Vert} m)$ can append padding and arbitrary text $m'$ to compute $H(\text{secret} \mathbin{\Vert} m \mathbin{\Vert} \text{pad} \mathbin{\Vert} m')$ without knowing the secret. | Cryptographic Analysis |
| **Hash-Based Message Authentication Code (HMAC)** | **Hašovací autentizační kód zprávy (HMAC)** | A cryptographic construction ($\text{HMAC}(K, m) = H((K \oplus \text{opad}) \mathbin{\Vert} H((K \oplus \text{ipad}) \mathbin{\Vert} m))$) that guarantees authenticity and integrity while neutralizing length extension attacks. | RFC 2104 |
| **Constant-Time Comparison** | **Porovnání v konstantním čase** | An implementation technique executing algorithmic comparisons in identical CPU clock cycles regardless of byte match positions, eliminating side-channel timing leaks. | Cryptographic Engineering |
| **Authenticated Encryption with Associated Data (AEAD)** | **Autentizované šifrování s přidruženými daty (AEAD)** | A symmetric cipher mode (e.g. AES-GCM, ChaCha20-Poly1305) that simultaneously provides confidentiality for ciphertext and cryptographic integrity/authenticity for unencrypted metadata (AAD). | RFC 5116 |
| **AES-GCM Nonce Reuse Catastrophe** | **Katastrofální znovupoužití nonce v AES-GCM** | A critical failure mode where encrypting two messages under the identical key and nonce reveals the XOR difference of the plaintexts ($C_1 \oplus C_2 = P_1 \oplus P_2$) and allows mathematical derivation of the GHASH authentication key $H$. | Joux (2006) |
| **Perfect Forward Secrecy (PFS)** | **Dokonalá dopředná bezpečnost** | A property of key exchange protocols ensuring that the compromise of long-term server private keys does not compromise historical session keys derived via ephemeral Diffie-Hellman (ECDHE). | RFC 8446 (TLS 1.3) |
| **HKDF (HMAC-based Key Derivation Function)** | **Klíčová derivační funkce HKDF** | A two-step key derivation standard (Extract-and-Expand) that extracts a pseudorandom key from raw input keying material and expands it into multiple independent, uniformly distributed cryptographic keys. | RFC 5869 |
| **Ed25519** | **Digitální podpis Ed25519** | A fast, side-channel-resistant Edwards-curve Digital Signature Algorithm (EdDSA) operating over Curve25519 providing 128-bit security. | RFC 8032 |

---

## 3. Passwords, Secrets Management & KDFs

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Argon2id** | **Algoritmus Argon2id** | The standard memory-hard password hashing function (winner of the Password Hashing Competition) combining Argon2d (data-dependent memory access) and Argon2i (data-independent memory access) to defend against side-channel and GPU/ASIC attacks. | RFC 9106 |
| **Password Salt** | **Sůl hesla** | A unique, cryptographically random bitstring generated per user account and stored alongside the password hash to neutralize precomputed dictionary and rainbow table lookups. | NIST SP 800-63B |
| **Password Pepper** | **Pepř hesla** | An organization-wide secret cryptographic key combined with passwords before hashing and stored separately from the user database (e.g. in a KMS/HSM). | OWASP Guidelines |
| **Bcrypt 72-Byte Truncation** | **72bajtové oříznutí v algoritmu bcrypt** | An inherent architectural limitation of the Eksblowfish cipher in bcrypt where all password input characters beyond the 72nd byte are silently ignored. | Eksblowfish Specification |
| **Online Guessing Throttling** | **Omezení online hádání hesel** | Limits on failed sign-in attempts at the verifier: growing waits, challenges, and at most 100 consecutive failures before the authenticator is disabled. | NIST SP 800-63B-4 §3.2.2 |
| **Account Lockout** | **Uzamčení účtu** | Refusal of further sign-in attempts after a number of failures. It stops brute force, but a low limit lets an attacker keep the owner out. | OWASP Authentication Cheat Sheet |
| **k-Anonymity (HIBP)** | **k-anonymita (kontrola prolomených hesel)** | A privacy-preserving lookup protocol where clients query a compromised password database using only the first 5 hexadecimal characters of the password hash, downloading matching hash suffixes to verify breaches locally. | Troy Hunt (HIBP) |
| **Envelope Encryption** | **Obálkové šifrování** | A two-tier cryptographic storage architecture where data is encrypted locally with a Data Encryption Key (DEK), and the DEK is encrypted (wrapped) by a centralized Key Encryption Key (KEK) managed in an HSM/KMS. | NIST SP 800-57 |
| **Crypto-Shredding** | **Kryptografické skartování (Crypto-Shredding)** | The practice of permanently deleting the unique cryptographic key used to encrypt sensitive personal data, rendering immutable storage records irreversibly unrecoverable under GDPR Article 17. | NIST SP 800-88, GDPR Art. 17 |

---

## 4. Public Key Infrastructure & Workload Identity

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **X.509 Certificate** | **Certifikát X.509** | An ITU-T standard defining the ASN.1 structure binding an entity's identity to a public key via a digital signature created by a trusted Certificate Authority. | RFC 5280 |
| **Subject Alternative Name (SAN)** | **Alternativní jméno subjektu (SAN)** | An X.509 extension specifying multiple hostnames, IP addresses, and URIs for which a certificate is valid, formally deprecating the legacy Common Name (CN). | RFC 5280 |
| **Basic Constraints** | **Základní omezení (Basic Constraints)** | An X.509 extension (`id-ce-basicConstraints`, critical) indicating whether the certificate subject is authorized to act as a Certificate Authority (`cA: TRUE`) and setting path length limits. | RFC 5280 |
| **Extended Key Usage (EKU)** | **Rozšířené použití klíče (EKU)** | An X.509 extension defining specific operational purposes for which the certified public key may be used (e.g. `serverAuth`, `clientAuth`, `codeSigning`). | RFC 5280 |
| **Certificate Transparency (CT)** | **Transparentnost certifikátů (CT)** | An open framework requiring publicly trusted TLS certificates to be recorded in public, append-only, tamper-evident Merkle tree logs to detect unauthorized issuance. | RFC 6962 |
| **OCSP Stapling** | **Připojování OCSP odpovědí (OCSP Stapling)** | A TLS enhancement (RFC 6066) where the web server queries the CA's OCSP responder, caches the signed time-stamped status, and delivers it directly to the client during the TLS handshake. | RFC 6066 |
| **CRLite** | **Úsporná distribuce odvolaných certifikátů (CRLite)** | An efficient certificate revocation mechanism compiling global Certificate Transparency and CRL databases into cascading Bloom filters distributed to browsers. | IEEE S&P |
| **Automated Certificate Management Environment (ACME)** | **Protokol ACME (automatická správa certifikátů)** | A standardized protocol (RFC 8555) automating domain validation challenges (HTTP-01, DNS-01) and seamless issuance and renewal of TLS certificates. | RFC 8555 |
| **Mutual TLS (mTLS)** | **Vzájemné ověření TLS (mTLS)** | A bidirectional TLS connection where both client and server present X.509 certificates, authenticating both endpoints cryptographically before payload transfer. | RFC 8446 |
| **SPIFFE / SVID** | **Standard SPIFFE / dokument SVID** | Secure Production Identity Framework for Everyone; defines SPIFFE IDs (URIs) encoded in X.509 or JWT SVIDs to provide cryptographic identities to cloud-native workloads. | CNCF SPIFFE Standard |

---

## 5. Web & Browser Security Architecture

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Same-Origin Policy (SOP)** | **Pravidlo stejného původu (SOP)** | A fundamental browser security model permitting scripts running on one web page to access data on another page only if both pages share identical Scheme, Host, and Port. | W3C / WHATWG |
| **Cross-Site Scripting (XSS)** | **Skriptování mezi stránkami (XSS)** | A vulnerability allowing an attacker to inject and execute arbitrary malicious client-side JavaScript in a victim's browser session (Stored, Reflected, or DOM-based). | OWASP Top 10 |
| **Cross-Site Request Forgery (CSRF)** | **Padělání požadavku mezi stránkami (CSRF)** | An attack tricking an authenticated user's browser into submitting unauthorized state-changing HTTP requests to a target site that relies implicitly on browser-managed cookies. | OWASP Top 10 |
| **Cookie Security Flags** | **Bezpečnostní příznaky cookie (HttpOnly, Secure, SameSite)** | Attributes restricting cookie access: `HttpOnly` blocks JavaScript `document.cookie`, `Secure` forces transmission over HTTPS, and `SameSite` (`Strict`/`Lax`) restricts cross-site attachment. | RFC 6265bis |
| **`__Host-` Cookie Prefix** | **Předpona cookie `__Host-`** | A strict cookie prefix enforced by modern browsers requiring the cookie to carry `Secure`, omit `Domain` (preventing subdomain tampering), and specify `Path=/`. | RFC 6265bis |
| **Content Security Policy (CSP Level 3)** | **Zásady zabezpečení obsahu (CSP Level 3)** | An HTTP response header allowing site operators to restrict the resources (scripts, images, iframes) browsers are permitted to load, leveraging cryptographic nonces to mitigate XSS. | W3C CSP Level 3 |
| **Fetch Metadata (`Sec-Fetch-*`)** | **Metadata požadavků Fetch** | Security request headers (`Sec-Fetch-Site`, `Sec-Fetch-Mode`, `Sec-Fetch-Dest`) added by browsers enabling backend servers to enforce zero-token CSRF and cross-origin defenses. | W3C Fetch Metadata |
| **Backend-for-Frontend (BFF)** | **Vzor Backend-for-Frontend (BFF)** | An architectural design where an SPA communicates with a dedicated server-side backend via secure cookies; the BFF stores OAuth tokens server-side, preventing browser token exposure. | RFC 10017 |
| **Web Cache Deception (WCD)** | **Klamání webové mezipaměti (WCD)** | An attack exploiting path parsing discrepancies between caching reverse proxies and application backends to trick proxies into caching authenticated private dynamic user data. | Black Hat Security Research |

---

## 6. OAuth 2.1, OIDC & Federated Identity

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **OAuth 2.1** | **Autorizační rámec OAuth 2.1** | The consolidated specification modernizing OAuth 2.0: deprecates Implicit and ROPC grants, mandates PKCE for all clients, and requires exact string matching for redirect URIs. | IETF OAuth 2.1 Draft |
| **Authorization Code Flow** | **Tok s autorizačním kódem** | An OAuth redirection flow where the client receives a short-lived authorization code in the front channel and exchanges it for tokens directly over a back-channel TLS connection. | RFC 6749, OAuth 2.1 |
| **PKCE (Proof Key for Code Exchange)** | **Mechanismus PKCE (RFC 7636)** | A cryptographic extension binding authorization code requests to token redemption via a dynamic `code_verifier` and its SHA-256 hash (`code_challenge`), neutralizing interception attacks. | RFC 7636 |
| **Refresh Token Rotation (RTR)** | **Rotace obnovovacích tokenů (RTR)** | A security practice where a new refresh token is issued every time one is consumed; reusing an invalidated refresh token triggers immediate automated revocation of the entire token family. | OAuth 2.1 BCP |
| **OpenID Connect (OIDC Core)** | **Protokol OpenID Connect (OIDC)** | An identity layer built on top of OAuth 2.0 enabling clients to verify end-user identity and obtain basic profile data formatted as a cryptographically signed ID Token. | OpenID Foundation |
| **ID Token** | **Identifikační token (ID Token)** | A signed JSON Web Token (JWT) issued by an OpenID Provider asserting user authentication event details (`sub`, `iss`, `aud`, `iat`, `exp`, `at_hash`). | OIDC Core 1.0 |
| **JSON Web Key Set (JWKS)** | **Sada veřejných kryptografických klíčů (JWKS)** | A standard JSON data structure published at `/.well-known/jwks.json` containing the public keys used by an IdP to sign tokens, enabling automated key rotation. | RFC 7517 |
| **nOAuth Attack** | **Zranitelnost nOAuth** | An account takeover attack occurring when a relying party blindly trusts the `email` claim in an OIDC ID token without validating `email_verified: true`, allowing attackers to register victim emails at open IdPs. | Descope Security Advisory |
| **OIDC Back-Channel Logout** | **Odhlášení přes zpětný kanál (Back-Channel Logout)** | A logout specification where the Identity Provider delivers a signed Logout Token directly to the Relying Party backend via server-to-server HTTP POST, independent of browser iframes. | OpenID Foundation |

---

## 7. Tokens, JOSE & Sender-Constraining

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **JSON Object Signing and Encryption (JOSE)** | **Rámec JOSE (podepisování a šifrování JSON)** | The suite of specifications defining cryptographic representations in JSON: JWS (signatures), JWE (encryption), JWK (keys), JWA (algorithms), and JWT (tokens). | RFC 7515-7519 |
| **JSON Web Token (JWT)** | **Webový token JSON (JWT)** | A compact, URL-safe means of representing claims consisting of three base64url-encoded parts separated by dots: Header, Payload, and Signature (`header.payload.signature`). | RFC 7519 |
| **The `alg:none` Catastrophe** | **Zranitelnost s algoritmem "none"** | A critical vulnerability where a JWT library accepts tokens with `"alg": "none"` and an empty signature, allowing attackers to forge arbitrary claims if algorithm validation is omitted. | RFC 8725 |
| **RS256 / HS256 Algorithm Confusion** | **Záměna algoritmů RS256 a HS256** | An attack where an adversary alters a token header from asymmetric RS256 to symmetric HS256, signing the token using the server's public RSA key as the HMAC shared secret. | RFC 8725 |
| **Explicit Typing (`typ: "at+jwt"`)** | **Explicitní typování tokenů (RFC 9068)** | A profile requiring JWT access tokens to declare `{"typ": "at+jwt"}` in the header to prevent token confusion where an ID token is passed to an API expecting an access token. | RFC 9068 |
| **Demonstrating Proof-of-Possession (DPoP)** | **Prokázání držení klíče DPoP (RFC 9449)** | An application-layer sender-constraining mechanism where the client signs a unique ephemeral DPoP Proof JWT bound to the HTTP method, URI, and access token hash (`ath`). | RFC 9449 |
| **mTLS-Bound Access Tokens** | **Tokeny vázané na certifikát mTLS (RFC 8705)** | A sender-constraining mechanism embedding the SHA-256 fingerprint of the client's mutual TLS certificate in the access token's `cnf.x5t#S256` claim. | RFC 8705 |
| **Selective Disclosure JWT (SD-JWT)** | **Token SD-JWT s výběrovým zveřejněním** | A token standard (RFC 9901) enabling holders to selectively disclose specific claims (e.g. proving age $>21$ without disclosing date of birth or name) while preserving cryptographic integrity. | RFC 9901 |

---

## 8. Hardware-Backed MFA, WebAuthn & Passkeys

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **WebAuthn Level 3** | **Standard WebAuthn Level 3** | A W3C standard defining a JavaScript browser API for public-key authentication using on-device hardware authenticators (FIDO2/CTAP2). | W3C WebAuthn Level 3 |
| **Passkey** | **Přístupový klíč (Passkey)** | A user-friendly branding for FIDO2/WebAuthn credentials; consists of an asymmetric key pair where the private key never leaves the device or encrypted cloud keychain. | FIDO Alliance |
| **Phishing Resistance** | **Odolnost proti phishingu** | The property of WebAuthn where the browser signs the origin URL (`clientDataJSON`), preventing reverse-proxy phishing tools (Evilginx) from using harvested signatures on target domains. | FIDO Architecture |
| **User Presence (UP)** | **Fyzická přítomnost uživatele (UP)** | An authenticator verification bit (Bit 0 in `authenticatorData`) proving a human physically interacted with the hardware device (e.g. tapped a capacitive button). | W3C WebAuthn |
| **User Verification (UV)** | **Ověření identity uživatele (UV)** | An authenticator verification bit (Bit 2 in `authenticatorData`) proving the specific user was verified on-device via biometrics (fingerprint/face) or local device PIN. | W3C WebAuthn |
| **Synced Passkey** | **Synchronizovaný přístupový klíč** | A passkey backed up across a user's ecosystem devices via end-to-end encrypted cloud keychains (Apple iCloud Keychain, Google Password Manager). | FIDO Alliance |
| **Time-Based One-Time Password (TOTP)** | **Časově proměnné jednorázové heslo (TOTP)** | An algorithm (RFC 6238) computing 6-digit codes as $\text{HOTP}(K, \lfloor \text{time} / 30 \rfloor)$ based on a pre-shared secret key and 30-second time steps. | RFC 6238 |
| **MFA Push Fatigue (Prompt Bombing)** | **Útok zahlcením výzvami MFA (Push Fatigue)** | A social engineering attack where an adversary floods a victim's phone with repeated MFA push alerts until the user approves access; mitigated via Number Matching or WebAuthn. | CISA Advisory |
| **Account Recovery** | **Obnovení přístupu k účtu** | The process that lets a user bind a new authenticator after losing control of the ones needed to sign in. An account with two factors needs two independent proofs. | NIST SP 800-63B-4 §4.2 |
| **Saved Recovery Code** | **Uložený obnovovací kód** | A random single-use code of at least 64 bits that the user receives in advance and keeps offline. The server stores only its hash and issues a new code after use. | NIST SP 800-63B-4 §4.2.1.1 |
| **Issued Recovery Code (Reset Token)** | **Zaslaný obnovovací kód (token pro obnovu hesla)** | A random single-use code or link sent on request to a verified recovery address, valid for at most 24 hours by email and 10 minutes by text message or voice. | NIST SP 800-63B-4 §4.2.1.2; OWASP Forgot Password Cheat Sheet |

---

## 9. Authorization Models & Policy Engines

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Role-Based Access Control (RBAC)** | **Řízení přístupu na základě rolí (RBAC)** | An access model where permissions are grouped into static administrative roles and subjects are assigned to those roles. | ANSI/INCITS 359 |
| **Attribute-Based Access Control (ABAC)** | **Řízení přístupu na základě atributů (ABAC)** | A dynamic access model evaluating policies based on boolean expressions over attributes of the Subject, Resource, Action, and Environment. | NIST SP 800-162 |
| **Relationship-Based Access Control (ReBAC)** | **Řízení přístupu na základě vztahů (ReBAC)** | A graph-based access control paradigm evaluating permissions through multi-hop relationship edges between objects and subjects (inspired by Google Zanzibar). | Google Zanzibar (2019) |
| **Cedar Policy Language** | **Politický jazyk Cedar** | A formal, expressive authorization language with deterministic execution and explicit forbid-overrides-permit semantics developed by AWS. | Cedar Open Source Spec |
| **Broken Object Level Authorization (BOLA)** | **Porušená autorizace na úrovni objektů (BOLA / IDOR)** | An API vulnerability (OWASP API1:2023) where an endpoint fails to verify whether an authenticated user is authorized to perform actions on a requested database object ID. | OWASP API Security |
| **Zookies** | **Konzistentní tokeny Zookies** | Cryptographic consistency tokens used in Google Zanzibar to encode database revision timestamps, guaranteeing linearizable authorization checks and eliminating the New-Enemy problem. | Google Zanzibar Paper |

---

## 10. Web Application Vulnerabilities & Supply Chain

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Server-Side Request Forgery (SSRF)** | **Padělání požadavku na straně serveru (SSRF)** | A flaw allowing an attacker to coerce a server-side application into initiating arbitrary HTTP requests to internal network services or cloud instance metadata (169.254.169.254). | OWASP Top 10 |
| **DNS Rebinding** | **Útok DNS rebinding** | An exploit circumventing IP allowlists by returning a legitimate public IP during an application's validation check and a loopback/private IP during the subsequent socket connection. | Application Security Research |
| **Insecure Deserialization** | **Nezabezpečená deserializace objektů** | Converting untrusted serialization streams into language memory objects, enabling attackers to execute arbitrary code via structured gadget chains. | OWASP Top 10 |
| **Second-Order SQL Injection** | **SQL injection druhého řádu** | Text that is stored safely and becomes part of a command in a later query that concatenates it. | [Module 11 §3](modules/11-web-and-api-vulnerability-classes.md#1-sql-injection-sqli) |
| **XML External Entity (XXE)** | **Externí entita XML (XXE)** | An entity in a document that points to a file or URL. A parser that follows it reads the target with the rights of the server. | OWASP XXE Prevention Cheat Sheet |
| **Paranoia Level** | **Úroveň paranoie (paranoia level)** | The setting of the OWASP Core Rule Set, 1 to 4, that decides how many rules are active. | OWASP Core Rule Set |
| **Virtual Patch** | **Virtuální záplata** | A firewall rule that blocks a known attack until the vulnerable code is corrected. | OWASP Virtual Patching Cheat Sheet |
| **Dependency Confusion** | **Záměna závislostí (Dependency Confusion)** | A supply chain attack where an adversary publishes a package with the identical name as an unscoped private enterprise package on public repositories with a higher semantic version. | Alex Birsan (2021) |
| **Software Bill of Materials (SBOM)** | **Soupiska softwarových komponent (SBOM)** | A formal, machine-readable inventory of software components, dependencies, libraries, and licenses comprising an application (standardized via CycloneDX and SPDX). | US Executive Order 14028 |
| **Supply-chain Levels for Software Artifacts (SLSA)** | **Úrovně zabezpečení dodavatelského řetězce (SLSA)** | A security framework defining incremental levels of build integrity, isolated build runners, and non-falsifiable cryptographic provenance. | OpenSSF SLSA Spec |
| **Sigstore / Cosign** | **Podepisování softwaru Sigstore / Cosign** | An open-source standard for signing container images and build artifacts using ephemeral OIDC identities, transparent PKI (Fulcio), and append-only transparency logs (Rekor). | Linux Foundation |

---

## 11. Security Operations & Detection Signals

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Security Information & Event Management (SIEM)** | **Správa bezpečnostních informací a událostí (SIEM)** | A centralized system aggregating, normalizing, correlating, and alerting on log telemetry across enterprise infrastructure. | NIST SP 800-92 |
| **Security Orchestration, Automation & Response (SOAR)** | **Bezpečnostní orchestrace a automatizace (SOAR)** | Technology automating repetitive SOC workflows, executing pre-programmed incident containment and remediation playbooks. | Gartner IT Glossary |
| **Common Vulnerability Scoring System (CVSS v4.0)** | **Metrika závažnosti zranitelností (CVSS v4.0)** | An open industry standard providing qualitative and quantitative severity ratings (0.0 to 10.0) based on base, threat, and environmental metrics. | FIRST CVSS v4.0 |
| **Exploit Prediction Scoring System (EPSS)** | **Systém predikce zneužití zranitelnosti (EPSS)** | A machine learning-driven model estimating the empirical probability ($0.0 \text{ to } 1.0$) that a specific software vulnerability will be exploited in the wild within 30 days. | FIRST EPSS Standard |
| **Stakeholder-Specific Vulnerability Categorization (SSVC)** | **Kategorizace zranitelností dle kontextu (SSVC)** | A decision tree methodology categorizing vulnerability remediation actions into four clear operational decisions: Track, Track*, Attend, and Act. | CISA / CERT/CC |
| **Impossible Travel Anomaly** | **Anomálie nemožné rychlosti cestování (Impossible Travel)** | A detection rule flagging consecutive logins from distinct geographic locations where the calculated velocity exceeds physically possible aircraft speeds ($>900\text{ km/h}$). | Detection Engineering |
| **Incident Response Lifecycle** | **Životní cyklus řešení incidentů** | The four-stage incident management framework of NIST SP 800-61r2, replaced in April 2025 by revision 3 with the functions of CSF 2.0: Preparation, Detection & Analysis, Containment/Eradication/Recovery, and Post-Incident Activity. | NIST SP 800-61r2 |

---

## 12. Advanced & Post-Quantum Security

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Harvest Now, Decrypt Later (HNDL)** | **Ulož nyní, dešifruj později (HNDL)** | An adversary strategy where encrypted communications are captured and stored in bulk today, anticipating future quantum computers breaking classical asymmetric ciphers. | NSA / CISA Quantum Advisory |
| **Post-Quantum Cryptography (PQC)** | **Postkvantová kryptografie (PQC)** | Cryptographic ciphers designed to run on classical hardware while resisting attacks from quantum computers running Shor's or Grover's algorithms. | NIST PQC Standardization |
| **ML-KEM (FIPS 203)** | **Klíčový mechanismus ML-KEM (FIPS 203)** | NIST standard post-quantum Key Encapsulation Mechanism derived from CRYSTALS-Kyber, based on the hardness of the Module Learning with Errors (M-LWE) lattice problem. | NIST FIPS 203 |
| **ML-DSA (FIPS 204)** | **Digitální podpis ML-DSA (FIPS 204)** | NIST standard post-quantum digital signature algorithm derived from CRYSTALS-Dilithium, based on lattice mathematics. | NIST FIPS 204 |
| **Hybrid Key Exchange (X25519MLKEM768)** | **Hybridní výměna klíčů (RFC 10024)** | A transitional key exchange mechanism combining a classical ECDH secret ($K_{\text{classical}}$) and a post-quantum lattice secret ($K_{\text{PQ}}$) via HKDF, requiring both to be broken. | RFC 10024 |
| **Formal Protocol Verification** | **Formální verifikace bezpečnostních protokolů** | Mathematical analysis of cryptographic protocols (using tools like Tamarin or ProVerif) in symbolic models to verify secrecy and authentication against a Dolev-Yao adversary. | Computer Security Foundations |
| **Differential Privacy** | **Diferenciální soukromí** | A mathematical definition bounding information leakage, ensuring that an algorithm's output distribution remains virtually identical whether or not an individual's record is included. | Cynthia Dwork (2006) |

---

## 15. Security Vocabulary Primitives

| Canonical English Term | Czech Equivalent | Concise English Definition | Primary Source / Reference |
| :-- | :-- | :-- | :-- |
| **Attack Surface Minimization** | **Minimalizace útočné plochy** | Reducing exposed entry points (services, ports, dependencies, privileges) so fewer things can be attacked. | [Module 15 §4](modules/15-security-vocabulary-primitives.md); OWASP ASVS 5.0 |
| **Sandboxing / Process Isolation** | **Sandboxing / izolace procesů** | Constraining a process with kernel and hardware boundaries so compromise cannot escape its intended scope. | [Module 15 §4](modules/15-security-vocabulary-primitives.md); Saltzer & Schroeder (1975) |
| **Cryptographic Agility** | **Kryptografická agilita** | Designing so algorithms and keys can be replaced without rewriting protocols or data formats. | [Module 15 §2](modules/15-security-vocabulary-primitives.md); NIST SP 800-57 |
| **Ephemeral Credentials** | **Efemérní pověření** | Short-lived credentials minted for one use, limiting exposure from theft or leaks. | [Module 15 §1](modules/15-security-vocabulary-primitives.md); AWS IAM best practices |
| **Supply Chain Provenance** | **Provenience dodavatelského řetězce** | Verifiable evidence of an artifact's source, builder and inputs, expressed as attestations. | [Module 15 §5](modules/15-security-vocabulary-primitives.md); SLSA spec |
| **Tamper-Evident Audit Logging** | **Protokol auditu odolný proti nepozorované změně** | Append-only or hash-chained logs where modification is detectable, unlike ordinary logs. | [Module 15 §6](modules/15-security-vocabulary-primitives.md); NIST SP 800-92 |
| **Parameterized Execution** | **Parametrizované vykonávání** | Passing data as bound parameters to interpreters so it is never parsed as code. | [Module 15 §3](modules/15-security-vocabulary-primitives.md); OWASP Injection Prevention |
| **Phishing-Resistant MFA (WebAuthn / Passkeys)** | **MFA odolná proti phishingu (WebAuthn / passkeys)** | Origin-bound public-key authentication that cannot be relayed to another site. | FIDO2 / W3C WebAuthn; NIST SP 800-63B |
| **Session Fixation Prevention** | **Prevence fixace relace** | Issuing a fresh session ID and invalidating the old one at authentication and privilege change. | OWASP Session Management Cheat Sheet |
| **Refresh Token Rotation & Reuse Detection** | **Rotace refresh tokenů a detekce opětovného použití** | Issuing a new refresh token per use and invalidating the family when an old one reappears, detecting theft. | OAuth 2.0 Security BCP (RFC 9700) |
| **Sender-Constrained Tokens (DPoP / mTLS)** | **Tokeny vázané na odesílatele (DPoP / mTLS)** | Binding a token to a key the client proves possession of so it cannot be replayed elsewhere. | RFC 9449 (DPoP); RFC 8705 (mTLS) |
| **Step-Up Authentication** | **Stupňovaná autentizace** | Re-authenticating with a stronger or fresher factor before sensitive actions. | NIST SP 800-63B |
| **Just-in-Time (JIT) Privilege Elevation** | **Zvýšení oprávnění právě včas (JIT)** | Granting elevated access for a bounded, approved, audited window instead of standing admin rights. | NIST AC-6(9); CyberArk/BeyondTrust practice |
| **Separation of Duties (SoD)** | **Oddělení povinností (SoD)** | Requiring different principals for conflicting steps, enforced by policy. | Saltzer & Schroeder (1975); SOX ITGC |
| **Confused Deputy Prevention** | **Prevence zmateného zástupce** | A privileged component checks the caller's own authority before acting on its behalf. | Hardy (1988); OWASP Authorization Cheat Sheet |
| **Workload Identity Federation (SPIFFE)** | **Federace identit úloh (SPIFFE)** | Workloads obtain short-lived identity from platform attestation instead of static secrets. | SPIFFE/SPIRE spec; RFC 8693 |
| **Credential Stuffing & Brute-Force Mitigation** | **Zmírnění credential stuffing a hrubé síly** | Rate limits, breached-password checks and device signals making bulk guessing uneconomical. | OWASP Authentication Cheat Sheet |
| **Password Spraying** | **Password spraying (zkoušení jednoho hesla na mnoha účtech)** | One common password tried against many accounts to stay below the failure limit of each account. | MITRE ATT&CK T1110.003; OWASP Authentication Cheat Sheet |
| **Pretexting** | **Pretexting (smyšlená záminka)** | Social engineering with an invented role or story that makes a request look legitimate. | CompTIA SY0-701 objective 2.2; ENISA Threat Landscape 2023 |
| **Baiting** | **Baiting (návnada)** | Social engineering that promises something valuable, such as a free download, to get sensitive data from the victim. | ENISA Threat Landscape 2023 |
| **Account Enumeration Resistance** | **Odolnost proti enumeraci účtů** | Uniform responses and timing across existing and non-existing accounts in auth flows. | OWASP Authentication Cheat Sheet |
| **Break-Glass Emergency Access** | **Nouzový přístup (break-glass)** | A sealed, monitored, audited emergency path with rotation and post-incident review. | NIST AC-6(10); AWS break-glass patterns |
| **Token Revocation & Short TTL Windows** | **Odvolání tokenů a krátké TTL** | Short-lived, revocable tokens bounding the window of theft. | RFC 7009; RFC 9700 |
| **Key Derivation Functions (HKDF)** | **Funkce odvození klíče (HKDF)** | Extracting and expanding shared secrets into purpose-bound keys. | RFC 5869; NIST SP 800-108 |
| **Nonce & IV Uniqueness Discipline** | **Disciplína jedinečnosti nonce a IV** | Guaranteeing each key-nonce pair is used once; GCM reuse leaks keys and plaintexts. | NIST SP 800-38D; RFC 5116 |
| **Cryptographic Domain Separation** | **Kryptografické oddělení domén** | Tagging inputs per purpose so one primitive used in two contexts cannot be confused. | NIST SP 800-185 |
| **Key Rotation & Dual-Key Grace Windows** | **Rotace klíčů a přechodné okno dvou klíčů** | Replacing keys while accepting the previous for a bounded overlap during rollout. | NIST SP 800-57 Part 1 |
| **Digital Signatures & Asymmetric Verification (Ed25519)** | **Digitální podpisy a asymetrické ověřování (Ed25519)** | Proving authenticity with a private key and public verification. | RFC 8032 |
| **Certificate Pinning & Certificate Transparency** | **Pinning certifikátů a Certificate Transparency** | Restricting acceptable keys and logging issued certificates, raising CA-compromise cost. | RFC 6962; OWASP Pinning |
| **Zero-Knowledge Proofs (ZKP)** | **Důkazy s nulovou znalostí (ZKP)** | Proving a statement without revealing the witness, at the cost of proof generation and circuit correctness. | Goldwasser, Micali & Rackoff (1989) |
| **Blind Indexing for Encrypted Search** | **Slepé indexování pro šifrované hledání** | Keyed hashes beside encrypted values enabling equality search while leaking equality patterns. | OWASP Cryptographic Storage Cheat Sheet |
| **Shamir's Secret Sharing (Threshold Crypto)** | **Shamirovo sdílení tajemství** | Splitting a secret into $k$-of-$n$ shares where fewer than $k$ reveal nothing. | Shamir (1979) |
| **Post-Quantum Hybrid Cryptography (ML-KEM)** | **Postkvantová hybridní kryptografie (ML-KEM)** | Combining classical and post-quantum KEMs so security holds if either does. | NIST FIPS 203; RFC 9370 |
| **Padding Oracle Prevention** | **Prevence padding orákula** | Uniform errors and constant-time checks so validity signals reveal no plaintext. | Vaudenay (2002); OWASP |
| **Hash Length-Extension Resistance** | **Odolnost proti prodloužení hashe** | Using HMAC instead of `H(secret \|\| message)`, since Merkle-Damgård hashes allow appending. | RFC 2104 |
| **Cryptographic Erasure (Crypto-Shredding)** | **Kryptografické smazání (crypto-shredding)** | Destroying the key so ciphertext everywhere becomes unrecoverable. | NIST SP 800-88 Rev. 1 |
| **Context-Aware Output Encoding** | **Kontextově uvědomělé kódování výstupu** | Encoding for the exact sink context (HTML, attribute, URL, JS, CSS) rather than a generic escape. | OWASP XSS Prevention Cheat Sheet |
| **Cross-Site Request Forgery (CSRF) Defense** | **Ochrana proti CSRF** | Preventing ambient-credential abuse via `SameSite`, tokens or Fetch Metadata. | OWASP CSRF Prevention Cheat Sheet; RFC 6265bis |
| **Cookie Hardening (\_\_Host- Prefix)** | **Zpevnění cookies (prefix \_\_Host-)** | The `__Host-` prefix (Secure, Path=/, no Domain) plus `HttpOnly` and `SameSite` preventing subdomain shadowing. | RFC 6265bis §4.1.3 |
| **Strict CORS Allowlisting** | **Přísný allowlist CORS** | Returning only an exact allowlisted `Origin`, never `*` with credentials and never reflecting arbitrary origins. | Fetch Living Standard; OWASP CORS guidance |
| **Clickjacking Protection (frame-ancestors)** | **Ochrana proti clickjackingu (frame-ancestors)** | Restricting framing via CSP `frame-ancestors` / `X-Frame-Options`. | OWASP Clickjacking Defense; CSP Level 3 |
| **HSTS Preload (Strict-Transport-Security)** | **HSTS preload** | Forcing HTTPS for a max-age including subdomains, with preload removing the first-request downgrade. | RFC 6797 |
| **Subresource Integrity (SRI)** | **Integrita podzdrojů (SRI)** | Pinning hashes of external scripts so a compromised CDN cannot alter them. | W3C SRI |
| **BOLA / IDOR Prevention** | **Prevence BOLA / IDOR** | Per-object authorization on every access, since object-level checks are the top API risk. | OWASP API Security Top 10 (2023) |
| **Mass Assignment Prevention (Allowlist Binding)** | **Prevence hromadného přiřazení** | Binding only explicitly allowed fields so clients cannot set `role` or `balance`. | OWASP Mass Assignment Cheat Sheet |
| **Server-Side Request Forgery (SSRF) Defense** | **Ochrana proti SSRF** | Restricting user-influenced outbound requests by allowlist and blocking metadata ranges. | OWASP SSRF Prevention Cheat Sheet |
| **DNS Rebinding Protection** | **Ochrana proti DNS rebindingu** | Validating and pinning the resolved IP for a request, since DNS can answer differently on the second lookup. | OWASP SSRF Prevention |
| **Open Redirect Prevention** | **Prevence otevřeného přesměrování** | Never redirecting to arbitrary user URLs; allowlist relative paths or hosts. | OWASP Unvalidated Redirects |
| **HTTP Request Smuggling Defense** | **Ochrana proti HTTP request smuggling** | Consistent framing between front and back ends by rejecting ambiguous `Content-Length`/`Transfer-Encoding`. | RFC 9112; OWASP Request Smuggling |
| **Path Traversal Containment** | **Omezení path traversal** | Canonicalizing and enforcing root containment after resolution, not string-stripping `..`. | OWASP Path Traversal |
| **ReDoS (Regex DoS) Elimination** | **Eliminace ReDoS** | Linear-time engines, input caps and reviewed patterns against catastrophic backtracking. | OWASP ReDoS; Russ Cox (_Regular Expression Matching Can Be Simple And Fast_) |
| **Safe File Upload Quarantine & Sniffing Defense** | **Bezpečný upload do karantény a obrana proti sniffingu** | Content validation, random names outside the web root, safe content types and scanning before availability. | OWASP File Upload Cheat Sheet |
| **Microsegmentation & Default-Deny** | **Mikrosegmentace a výchozí zákaz** | Allowing only required network flows between workloads to block lateral movement. | NIST SP 800-207 (Zero Trust) |
| **Mutual TLS (mTLS) East-West** | **Vzájemné TLS (mTLS) mezi službami** | Both sides present certificates for workload identity and encryption inside the cluster. | RFC 8446; SPIFFE |
| **Linux Namespaces & Cgroups Isolation** | **Izolace Linux namespaces a cgroups** | Kernel isolation of PIDs, mounts, network, users plus resource limits; a substrate, not a full boundary. | `namespaces(7)`; `cgroups(7)`; [containers](../../technologies/containers/README.md) |
| **Seccomp-BPF Syscall Filtering** | **Filtrování syscallů Seccomp-BPF** | Restricting the syscall surface a process may invoke. | `seccomp(2)`; [containers](../../technologies/containers/README.md) |
| **Linux Capabilities Dropping (CAP_DROP=ALL)** | **Odebrání Linux capabilities** | Dropping root's split privileges and granting back only what is needed. | `capabilities(7)` |
| **Rootless Containers & User Namespace Remapping** | **Bezrootové kontejnery a remapping uživatelských namespace** | Running runtimes and workloads without host root by mapping container root to an unprivileged UID. | `user_namespaces(7)`; Podman docs |
| **Read-Only Root Filesystem** | **Kořenový souborový systém jen pro čtení** | Mounting the image read-only so runtime compromise cannot persist, with explicit writable mounts. | Kubernetes `readOnlyRootFilesystem` |
| **Mandatory Access Control (SELinux / AppArmor / Seatbelt)** | **Povinná řízená přístupová kontrola** | Kernel-enforced per-process policy even for root, beyond discretionary permissions. | SELinux docs; AppArmor docs; `sandbox_init(3)` |
| **MicroVM Hardware Isolation (Firecracker / Kata)** | **Hardwarová izolace microVM** | Per-workload minimal VMs giving a hardware boundary where shared-kernel containers are not. | Agache et al. (_Firecracker_, NSDI 2020) |
| **Distroless & Scratch Minimal Images** | **Minimální distroless obrazy** | Shipping only the runtime and app, shrinking attack surface and CVE inventory. | Google distroless docs |
| **Bastion-Free Zero-Trust Access** | **Přístup Zero Trust bez bastionu** | Identity-aware proxies replacing jump hosts with per-request authorization and audit. | NIST SP 800-207 |
| **Instance Metadata Service Hardening (IMDSv2)** | **Zpevnění metadata služby (IMDSv2)** | Requiring tokenized (and hop-limited) metadata requests to mitigate SSRF credential theft. | AWS IMDSv2 docs |
| **DNSSEC & Encrypted DNS (DoH / DoT)** | **DNSSEC a šifrované DNS (DoH / DoT)** | Authenticating answers and encrypting queries against spoofing and on-path observation. | RFC 4033; RFC 8484; RFC 7858 |
| **Web Application Firewall (WAF) Defense-in-Depth** | **Webový aplikační firewall (WAF)** | A signature/rule layer rejecting known patterns; complementary, never a substitute for correct code. | OWASP ModSecurity CRS |
| **Volumetric & Application-Layer DDoS Mitigation** | **Zmírnění DDoS** | Upstream capacity plus L7 shaping analysis, paired with graceful in-app load shedding. | Cloudflare/Akamai/AWS Shield docs |
| **Kernel Hardening & Memory Safety** | **Zpevnění jádra a paměťová bezpečnost** | Reducing kernel attack surface and preferring memory-safe implementations, since most exploits chain memory-safety bugs. | KSPP; NSA hardening guidance |
| **Row-Level Security (RLS) in Databases** | **Zabezpečení na úrovni řádků (RLS)** | Enforcing tenant/object authorization inside the database so application bugs cannot bypass it. | PostgreSQL RLS docs |
| **Encrypted Storage & Memory Zeroization** | **Šifrované úložiště a mazání paměti** | Encryption at rest plus explicit secret wiping, mindful of compiler optimization and core dumps. | NIST SP 800-88; `memset_s` |
| **OverlayFS Ephemeral Workspaces** | **Efemérní pracovní prostory OverlayFS** | Copy-on-write scratch space over a clean discardable base for builds and sandboxes. | `overlayfs` docs |
| **Machine-readable Software Bill of Materials (SBOM)** | **Strojově čitelný SBOM** | A structured component inventory (SPDX, CycloneDX) enabling vulnerability impact queries. | NTIA SBOM minimum elements; SPDX; CycloneDX |
| **Incremental SLSA (Supply-Chain Levels)** | **Inkrementální SLSA** | A maturity ladder of non-falsifiable provenance from source to artifact. | SLSA specification |
| **Hermetic & Reproducible Builds** | **Hermetické a reprodukovatelné buildy** | Network/clock/environment-isolated builds where identical source yields bit-identical outputs. | `reproducible-builds.org`; Bazel hermeticity docs |
| **Lockfile & Integrity Hash Pinning** | **Připnutí lockfile a integritních hashů** | Exact versions plus content hashes so installs are deterministic and tamper-evident. | npm `package-lock`, `cargo.lock`, `uv.lock` |
| **Typosquatting & Dependency Confusion Defense** | **Obrana proti typosquattingu a záměně závislostí** | Scoped private registries and source verification so internal names cannot resolve publicly. | Ohm et al. (2020); Sonatype guidance |
| **Secrets Scanning & Push Protection** | **Skenování tajemství a ochrana proti push** | Blocking credentials before they enter history, plus history scanning and rotation. | GitHub secret scanning docs; gitleaks |
| **Secretless CI/CD via OIDC Federation** | **CI/CD bez tajemství přes OIDC federaci** | Exchanging short-lived platform identity for cloud credentials instead of stored secrets. | GitLab CI OIDC docs; [gitlab-ci](../../technologies/gitlab-ci/README.md) |
| **Dynamic Secrets Management** | **Dynamická správa tajemství** | Brokers minting per-request short-lived credentials instead of shared long-lived passwords. | HashiCorp Vault docs |
| **Dynamic Application Security Testing (DAST)** | **Dynamické testování bezpečnosti (DAST)** | Exercising the running application like an attacker to find runtime and configuration flaws. | OWASP ZAP |
| **Software Composition Analysis (SCA) & VEX** | **Analýza složení softwaru (SCA) a VEX** | Inventorying dependencies against vulnerabilities, with VEX clarifying exploitability. | CycloneDX VEX; CISA VEX guidance |
| **Signed Commits & Protected Branch Governance** | **Podepsané commity a správa chráněných větví** | Cryptographically binding commits to authors and requiring review/checks before merge. | Git commit signing; GitHub branch protection docs |
| **Artifact Signing & Admission Verification** | **Podepisování artefaktů a ověření při nasazení** | Signing images and verifying signature and provenance before they run. | Sigstore cosign; SLSA; [gitlab-ci](../../technologies/gitlab-ci/README.md) |
| **Security Champions & Threat-Model Gates** | **Bezpečnostní šampioni a threat-model brány** | Embedding security expertise in teams and requiring threat models at design gates. | OWASP Security Champions Playbook |
| **Vulnerability Disclosure Policy (security.txt)** | **Zásady zveřejňování zranitelností (security.txt)** | A published, tested reporting channel with response expectations. | RFC 9116 |
| **Minimal-Privilege CI Runner Isolation** | **Izolace CI runnerů s minimem oprávnění** | Ephemeral, least-privileged runners without cross-job credential sharing, since CI runs untrusted code. | SLSA build environment guidance |
| **Safe-by-Construction Frameworks** | **Frameworky bezpečné konstrukcí** | APIs and templates where the secure usage is the default (auto-escaping, parameterized queries, typed CSRF), so security does not depend on remembering rules. | OWASP ASVS 5.0; Google (_Building Secure and Reliable Systems_) |
| **Data Minimization & Purpose Limitation** | **Minimalizace dat a účelové omezení** | Collecting only what a stated purpose needs and using it only for that purpose. | GDPR Art. 5(1)(c)(b) |
| **Pseudonymization vs. True Anonymization** | **Pseudonymizace vs. skutečná anonymizace** | Reversible-with-key pseudonymization remains personal data; anonymization must resist re-identification. | GDPR Recital 26; Art. 4(5) |
| **PII Redaction & Tokenization Vaults** | **Redakce PII a tokenizační trezory** | Replacing sensitive fields with tokens so analytics and logs never touch raw PII. | PCI DSS tokenization guidance; GDPR Art. 32 |
| **Security Telemetry & SIEM Correlation** | **Bezpečnostní telemetrie a korelace v SIEM** | Centralizing and correlating logs across identity, network and application to detect multi-step attacks. | NIST SP 800-92; MITRE ATT&CK |
| **Runtime Intrusion Detection (eBPF / Falco)** | **Detekce vniknutí za běhu (eBPF / Falco)** | Observing kernel process/network/file events to detect post-compromise behaviour. | Falco docs; eBPF docs |
| **Honeytokens & Canary Credentials** | **Honeytokeny a kanárková pověření** | Decoy credentials or data producing high-confidence alerts when touched. | Canary tokens practice; NIST SP 800-53 AU-13 |
| **Anomaly-Based Behavioral Detection** | **Behaviorální detekce anomálií** | Flagging deviations from baselines (impossible travel, volume spikes), high recall but triage-heavy. | Chandola et al. (_Anomaly Detection: A Survey_, 2009) |
| **Automated Containment & SOAR Playbooks** | **Automatizovaná izolace a SOAR playbooky** | Scripted response with approval gates, compressing detection-to-containment time. | NIST SP 800-61r3 |
| **Forensic Readiness & Chain of Custody** | **Forenzní připravenost a řetězec evidence** | Pre-positioned evidence handling that survives legal scrutiny. | NIST SP 800-86 |
| **Purple Teaming & Adversary Emulation** | **Purple teaming a emulace protivníka** | Attack simulations mapped to real techniques with defenders validating detection. | MITRE ATT&CK; NIST SP 800-115 |
| **Assumption of Breach Mindset** | **Přístup za předpokladu kompromitace** | Designing as if compromise occurred: segmentation, least privilege, monitoring, rather than betting on prevention. | NIST SP 800-207 |
| **Ransomware Immutable Backups (3-2-1-1-0)** | **Neměnné zálohy proti ransomwaru (3-2-1-1-0)** | Three copies, two media, one offsite, one immutable, zero verified errors. | NIST SP 800-209; CISA ransomware guide |
| **Timing & Cache Side-Channel Hardening** | **Zpevnění proti časovým a cache útokům** | Constant-time code and secret-independent memory access, since timing leaks defeat sound crypto. | Kocher (1996); Bernstein (_Cache-timing attacks on AES_) |
| **Security Regression Testing** | **Bezpečnostní regresní testování** | Encoding past vulnerabilities as automated tests (authz matrices, payloads, headers) so they cannot silently return. | OWASP ASVS 5.0; [Module 15 §6](modules/15-security-vocabulary-primitives.md) |
| **Abuse & Anti-Fraud Risk Scoring** | **Skórování zneužití a podvodů** | Detecting misuse (account takeover, scraping, payment fraud) with behavioural and reputation signals, trading friction against loss; scores need labels and review, not just thresholds. | OWASP Automated Threats; NIST SP 800-63B |
| **Policy-as-Code (OPA / Cedar)** | **Zásady jako kód (OPA / Cedar)** | Authorization and admission rules expressed as versioned, testable code evaluated by a policy engine, preventing policy drift hidden in dashboards and approvals. | [Module 15 §1](modules/15-security-vocabulary-primitives.md); Open Policy Agent docs |
| **Hardware Security Module (HSM)** | **Hardwarový bezpečnostní modul (HSM)** | Tamper-resistant certified hardware that generates, stores and uses keys without exporting them. | NIST FIPS 140-3; [Module 15 §2](modules/15-security-vocabulary-primitives.md) |
| **Key Management Service (KMS)** | **Správa klíčů (KMS)** | A managed key-lifecycle and policy API for creation, rotation, disablement, audit and envelope encryption, typically HSM-backed. | NIST SP 800-57; [Module 15 §2](modules/15-security-vocabulary-primitives.md) |
| **Trusted Types (DOM XSS Mitigation)** | **Trusted Types (mitigace DOM XSS)** | A browser mechanism allowing DOM sinks to receive only values from vetted sanitization policies, turning XSS into a checked type error. | W3C Trusted Types; [Module 15 §3](modules/15-security-vocabulary-primitives.md) |
| **Cloud Access Security Broker (CASB)** | **Cloud Access Security Broker (CASB)** | Inline or API-based control point between cloud users and SaaS/IaaS enforcing authentication, DLP, shadow-IT discovery and activity logging. | NIST SP 800-207; [Module 15 §4](modules/15-security-vocabulary-primitives.md) |
| **Evil Twin (Rogue Access Point)** | **Evil twin (falešný přístupový bod Wi-Fi)** | A Wi-Fi access point with the name of a real network that makes devices connect to the attacker. | MITRE ATT&CK T1557.004 |
| **Service-Level Agreement (SLA)** | **Smlouva o úrovni služeb (SLA)** | Contract specifying measurable availability, latency and support commitments plus remedies or penalties for breaches. | ITIL 4; [Module 15 §6](modules/15-security-vocabulary-primitives.md) |
| **NIST Cybersecurity Framework (CSF) 2.0** | **Rámec kybernetické bezpečnosti NIST (CSF) 2.0** | Risk-management framework organized around Govern, Identify, Protect, Detect, Respond and Recover functions. | NIST CSWP 29 |
| **SOC 2 (System and Organization Controls 2)** | **SOC 2 (System and Organization Controls 2)** | Independent AICPA attestation over controls against the Trust Services Criteria: security, availability, processing integrity, confidentiality and privacy. | AICPA Trust Services Criteria |
| **Plan of Action and Milestones (POA&M)** | **Plán opatření a milníků (POA&M)** | Governance register of known control weaknesses, remediation actions, owners and due dates. | NIST SP 800-53; FedRAMP |

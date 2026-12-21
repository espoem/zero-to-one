# Module 09: TLS 1.3 Wire Architecture, Handshake Mechanics & Post-Quantum Cryptography

Transport Layer Security (TLS) is the ubiquitous cryptographic protocol securing communications across the modern Internet. While foundational cryptographic theory (X.509 validation, certificate lifecycle, PKI trust stores, and mutual TLS identity) is owned by [`architecture/security-identity`](../../security-identity/), this module dissects the **wire protocol mechanics**: the elimination of legacy cipher suites, the 1-RTT handshake state machine, the HKDF key derivation schedule, 0-RTT Early Data and its replay vulnerabilities (RFC 8470), Encrypted Client Hello (ECH / RFC 9849), and the operational impact of Post-Quantum Hybrid Key Exchange (RFC 10024) on MTU fragmentation and middlebox traversal.

---

## 1. The TLS 1.3 Paradigm Shift (RFC 8446 / RFC 9846)

Published in August 2018 (RFC 8446) and formally consolidated in modern standards (RFC 9846), TLS 1.3 was not an iterative upgrade to TLS 1.2; it was a radical architectural rewrite that excised two decades of accumulated cryptographic vulnerabilities.

```
+---------------------------------------------------------------------------------------------------+
| Historical TLS 1.2 Baggage EXCISED in TLS 1.3:                                                    |
| - Static RSA Key Exchange (Vulnerable to Bleichenbacher's attack; NO Perfect Forward Secrecy)    |
| - CBC Mode Ciphers (Vulnerable to Padding Oracle attacks: POODLE, Lucky13)                        |
| - RC4 Stream Cipher (Vulnerable to statistical bias attacks)                                      |
| - SHA-1 & MD5 Hashing                                                                             |
| - Non-ephemeral Static Diffie-Hellman                                                             |
| - Custom Renegotiation Handshakes                                                                 |
| - Plaintext Server Certificate & Extensions                                                       |
+---------------------------------------------------------------------------------------------------+
```

### The 5 Standard TLS 1.3 AEAD Cipher Suites

TLS 1.3 mandates **Authenticated Encryption with Associated Data (AEAD)**, which integrates confidentiality and message authentication into a single cryptographic primitive:

1. `TLS_AES_128_GCM_SHA256`
2. `TLS_AES_256_GCM_SHA384`
3. `TLS_CHACHA20_POLY1305_SHA256`
4. `TLS_AES_128_CCM_SHA256`
5. `TLS_AES_128_CCM_8_SHA256`

Key exchange is strictly decoupled from the cipher suite and MUST use **Ephemeral Diffie-Hellman** (ECDHE over Curve25519/P-256 or DHE), guaranteeing **Perfect Forward Secrecy (PFS)**: even if a server's private key is compromised in the future, past recorded traffic sessions cannot be decrypted.

---

## 2. Handshake Wire Dissection: The 1-RTT State Machine

In TLS 1.2, establishing an encrypted session required a 2-RTT handshake before application data could be transmitted. TLS 1.3 cuts connection latency in half by enabling **1-RTT Handshakes** out of the box.

```mermaid
sequenceDiagram
    participant Client as "Client"
    participant Server as "Server"

    Note over Client: Generate ephemeral ECDH keypair (e.g., X25519)
    Client->>Server: 1. ClientHello (1-RTT begins)<br/>- Random (32B)<br/>- supported_versions: [TLS 1.3]<br/>- cipher_suites: [AES_128_GCM, CHACHA20]<br/>- key_share: Public Key X25519_Client<br/>- supported_groups: [X25519, P-256]<br/>- server_name (SNI): "api.example.com"<br/>- alpn: ["h2", "http/1.1"]

    Note over Server: Selects cipher & group.<br/>Generates ephemeral ECDH keypair.<br/>Computes Shared Secret!<br/>Derives Handshake Keys.
    Server->>Client: 2. ServerHello<br/>- Random (32B)<br/>- cipher_suite: TLS_AES_128_GCM_SHA256<br/>- key_share: Public Key X25519_Server

    Note over Server: ALL SUBSEQUENT PACKETS ARE ENCRYPTED!
    Server->>Client: 3. {EncryptedExtensions}<br/>- alpn: "h2"<br/>4. {Certificate}<br/>- Server X.509 Certificate Chain<br/>5. {CertificateVerify}<br/>- Digital signature over handshake transcript<br/>6. {Finished}<br/>- HMAC verification of handshake transcript

    Note over Client: Computes Shared Secret!<br/>Derives Handshake Keys.<br/>Verifies Certificate & Finished HMAC.<br/>Derives Application Traffic Keys.
    Client->>Server: 7. {Finished}<br/>- HMAC verification of handshake transcript

    Note over Client,Server: 1-RTT Complete! Bidirectional Application Data Flows!
    Client->>Server: {HTTP/2 GET /index.html}
    Server->>Client: {HTTP/2 200 OK}
```

### The HelloRetryRequest (HRR) Edge Case

The client speculatively transmits its public `key_share` for its most preferred cryptographic group (typically Curve25519 / `X25519`).

- If the server does not support the client's chosen group (e.g., server policy mandates NIST `secp256r1`), the server does not fail.
- Instead, it responds with a **`HelloRetryRequest` (HRR)**, instructing the client to provide a `key_share` for the server's preferred group.
- The client re-sends `ClientHello` with the requested group. The handshake succeeds, but incurs an extra round trip (**2-RTT total**).

### Mutual TLS (mTLS) & Zero Trust Identity on the Wire

Standard TLS provides **one-way authentication**: the client cryptographically validates the server's X.509 certificate, but the server accepts connections from any anonymous TCP peer. In modern cloud-native architectures, container orchestration (Kubernetes service meshes like Istio and Linkerd), and Zero Trust network perimeters, **Mutual TLS (mTLS)** mandates bidirectional cryptographic authentication.

Under TLS 1.3 (RFC 8446 Section 4.4.2), the server demands client authentication by injecting a **`CertificateRequest`** handshake message into its first flight immediately following `EncryptedExtensions`:

```mermaid
sequenceDiagram
    autonumber
    Client->>Server: ClientHello [X25519 KeyShare, SNI, ALPN]
    Server->>Client: ServerHello [X25519 KeyShare, Cipher]
    Note over Server: Encrypted Handshake Traffic
    Server->>Client: {EncryptedExtensions}
    Server->>Client: {CertificateRequest} [certificate_authorities, signature_algorithms]
    Server->>Client: {Certificate} [Server X.509 Chain]
    Server->>Client: {CertificateVerify} [Signature over Transcript]
    Server->>Client: {Finished}
    Note over Client: Client Proves Identity
    Client->>Server: {Certificate} [Client X.509 Chain / SPIFFE ID]
    Client->>Server: {CertificateVerify} [Client Signature over Transcript]
    Client->>Server: {Finished}
    Note over Client,Server: Bidirectional Workload Identity Established!
```

The client responds in its next flight with:

1. **`Certificate`**: The client's X.509 public certificate chain. In microservice environments, this certificate carries a **SPIFFE ID** (Secure Production Identity Framework for Everyone) encoded as a URI inside the Subject Alternative Name (SAN) extension (e.g., `spiffe://cluster.local/ns/prod/sa/order-service`).
2. **`CertificateVerify`**: A digital signature computed using the client's private key over the entire SHA-256/SHA-384 transcript of all preceding handshake messages. Because the signature covers the server's ephemeral key exchange, it prevents replay attacks.
3. **`Finished`**: The HMAC verifying handshake message integrity.

```bash
# Verify an internal mTLS service using client certificates
openssl s_client -connect order-service.prod.svc:8443 \
  -cert /etc/certs/client.crt \
  -key /etc/certs/client.key \
  -CAfile /etc/certs/mesh-ca.crt \
  -tls1_3
```

> [!WARNING]
> **Production Pitfalls: mTLS Outages in Service Meshes**
>
> 1. **Silent Certificate Expiration**: Short-lived mTLS certificates (e.g., 24-hour lifetimes issued by cert-manager or HashiCorp Vault) will trigger immediate `SSL_do_handshake() failed (SSL: error:0A000086:SSL routines::certificate verify failed)` connection resets across all east-west traffic if automated background rotation daemons stall.
> 2. **Missing Intermediate CA Chains**: If the client sends only its leaf certificate and omits intermediate issuing CAs, the server will reject the handshake with `unknown_ca` (Alert 48).
> 3. **Host Clock Drift**: Distributed nodes with NTP sync failures whose local clocks drift beyond the certificate's `notBefore` or `notAfter` boundaries will instantly fail validity checks.

---

Implementation: [`../examples/lib/09-tls-wire.ts`](../examples/lib/09-tls-wire.ts) exports `parseTLSRecordHeader` and `parseTLSClientHello`.

<!-- algorithm: TLS_RECORD_HEADER lib=../examples/lib/09-tls-wire.ts#parseTLSRecordHeader -->

```text
TLS_RECORD_HEADER(buffer)
  // invariant: the declared record length is validated against the buffer before payload slicing, so 5 + length <= buffer length
  1 if length(buffer) < 5 then return ERROR "truncated TLS record header"
  2 content_type <- buffer[0]
  3 version <- read_u16_be(buffer, 1)
  4 length <- read_u16_be(buffer, 3)
  5 if length(buffer) < 5 + length then return ERROR "truncated TLS record payload"
  6 return (record_header(content_type, version, length), slice(buffer, 5, 5 + length))
```

**Complexity:** $O(1)$ time and $O(1)$ space for the header parse (payload is a zero-copy view).

**Optimizations:** Reading the 5-byte header first permits framing multiple records from a TCP stream without buffering the entire stream; returning a slice avoids copying ciphertext before AEAD decryption. The trade-off is that the caller must reassemble partial records across TCP reads, since a TLS record boundary is not aligned with TCP segments.

<!-- algorithm: TLS_CLIENT_HELLO lib=../examples/lib/09-tls-wire.ts#parseTLSClientHello -->

```text
TLS_CLIENT_HELLO(handshake)
  // invariant: every length-prefixed field (handshake, session ID, cipher suites, extensions) is bounds-checked against the declared record extent
  1 if handshake[0] != 1 then return ERROR "not a ClientHello"
  2 body_len <- (handshake[1] << 16) | (handshake[2] << 8) | handshake[3]
  3 if length(handshake) < 4 + body_len then return ERROR "truncated ClientHello"
  4 offset <- 4
  5 legacy_version <- read_u16_be(handshake, offset); offset <- offset + 2
  6 client_random <- handshake[offset .. offset + 31]; offset <- offset + 32
  7 session_id <- read_length_prefixed(handshake, offset, 1 byte); offset <- after field
  8 cipher_suites <- read_length_prefixed_u16_list(handshake, offset); offset <- after field
  9 skip compression_methods(handshake, offset); offset <- after field
  10 extensions <- empty map; sni <- null; is_tls13 <- false
  11 if offset + 2 <= length(handshake) then
  12   ext_len <- read_u16_be(handshake, offset); offset <- offset + 2; ext_end <- offset + ext_len
  13   while offset + 4 <= ext_end do
  14     ext_type <- read_u16_be(handshake, offset); data_len <- read_u16_be(handshake, offset + 2)
  15     data <- handshake[offset + 4 .. offset + 4 + data_len]
  16     extensions[ext_type] <- data; offset <- offset + 4 + data_len
  17     if ext_type = 0x0000 then sni <- parse_server_name_list(data)
  18     if ext_type = 0x002b and 0x0304 in data then is_tls13 <- true
  19   end while
  20 end if
  21 return (legacy_version, client_random, session_id, cipher_suites, extensions, sni, is_tls13)
```

**Complexity:** $O(E)$ to scan $E$ extensions plus $O(C)$ for $C$ cipher-suite bytes; all operations are linear in the ClientHello size.

**Optimizations:** Walking extensions once records each extension in a map while extracting SNI and `supported_versions` in the same pass, avoiding a second decode; the byte-length guards ensure a malformed length cannot escape the record. The trade-off is that only host-name SNI and TLS 1.3 version are interpreted here; full handshake validation additionally requires AEAD key derivation and transcript hashing.

## 3. The TLS 1.3 Key Schedule (HKDF)

TLS 1.3 structures its cryptographic key derivation around the **HMAC-based Extract-and-Expand Key Derivation Function (HKDF / RFC 5869)**. Instead of deriving a single master secret, the key schedule progresses through three discrete phases as secrets become available:

```mermaid
graph TD
    PSK["Pre-Shared Key (Optional / 0-RTT)"] --> HKDF_Early["HKDF-Extract"]
    HKDF_Early --> EarlySecret["Early Secret"]
    EarlySecret --> ClientEarly["client_early_traffic_secret (0-RTT Data)"]

    ECDH["Diffie-Hellman Shared Secret (ECDHE)"] --> HKDF_Handshake["HKDF-Extract"]
    EarlySecret --> HKDF_Handshake
    HKDF_Handshake --> HandshakeSecret["Handshake Secret"]

    HandshakeSecret --> CH_Traffic["client_handshake_traffic_secret"]
    HandshakeSecret --> SH_Traffic["server_handshake_traffic_secret"]

    ZeroKey["0-Salt"] --> HKDF_Master["HKDF-Extract"]
    HandshakeSecret --> HKDF_Master
    HKDF_Master --> MasterSecret["Master Secret"]

    MasterSecret --> C_App["client_application_traffic_secret_0"]
    MasterSecret --> S_App["server_application_traffic_secret_0"]
    MasterSecret --> Resumption["resumption_master_secret (NewSessionTicket)"]
```

### The 3 Secrets Explained

1. **Early Secret**: Derived from a Pre-Shared Key (PSK) or all-zeros if no PSK is present. Used to protect 0-RTT application data.
2. **Handshake Secret**: Derived by mixing the Early Secret with the ephemeral Diffie-Hellman shared secret (`ECDH`). Used to encrypt the server's Certificate, CertificateVerify, and Finished messages. Eavesdroppers on the physical link cannot inspect the certificate chain!
3. **Master Secret**: Derived by mixing the Handshake Secret with zero-salt. Produces the independent bidirectional keys (`client_application_traffic_secret_0` and `server_application_traffic_secret_0`) used to encrypt post-handshake application payloads.

---

## 4. Session Resumption & The 0-RTT Replay Vulnerability (RFC 8470)

When a client reconnects to a previously visited server, it can resume the session using a **Pre-Shared Key (PSK) Ticket** delivered in a post-handshake `NewSessionTicket` message.

### 0-RTT Early Data

TLS 1.3 allows the client to transmit encrypted application payload (e.g., an HTTP GET request) **in its very first flight of packets alongside the `ClientHello`**, achieving **0-RTT connection establishment**:

```mermaid
sequenceDiagram
    participant Attacker as "On-Path Network Attacker"
    participant Client as "Client"
    participant Server as "Bank Web Server"

    Note over Client: 0-RTT: Client sends Early Data in Packet 1
    Client->>Server: ClientHello + Early Data: "POST /transfer?amount=100"
    Server-->>Client: Process Transfer: $100 Sent!

    Note over Attacker: Attacker captures Packet 1 on wire!<br/>Attacker replays Packet 1 to Server!
    Attacker->>Server: REPLAYED Packet 1 (ClientHello + Early Data)
    Server-->>Attacker: Process Transfer: ANOTHER $100 Sent! (VULNERABILITY!)
```

### The Replay Vulnerability & Mitigation Rules (RFC 8470)

Because 0-RTT data is encrypted under the static PSK established in the prior session, **it lacks ephemeral forward secrecy**. An on-path network eavesdropper who records the initial 0-RTT packet can replay the exact same byte sequence to the server minutes later.

- If the application request modifies database state (e.g., a credit card charge or account transfer), the server executes the mutation multiple times (**Double-Spend Vulnerability**).
- **RFC 8470 Engineering Constraints**:
  1. **Idempotency Restriction**: 0-RTT early data MUST ONLY be used for safe, idempotent HTTP methods (`GET`, `HEAD`, `OPTIONS`). Applications MUST reject `POST`, `PUT`, `DELETE` in 0-RTT.
  2. **HTTP 425 Too Early**: If a server receives an early-data request targeting a non-idempotent endpoint or during a risk window, the server MUST respond with **`HTTP 425 Too Early`**, instructing the client to retransmit the request after the 1-RTT handshake completes.
  3. **Anti-Replay Caches**: Servers deploy distributed Redis or memory-mapped bloom filters checking client ticket timestamps and nonces, rejecting observed tickets within a 10-second skew window.

---

## 5. Encrypted Client Hello (ECH / RFC 9849)

In standard TLS 1.2 and basic TLS 1.3, although the server's certificate is encrypted, the domain name the user is connecting to is broadcast in cleartext across the network inside the **Server Name Indication (SNI)** extension of the `ClientHello`. Any intermediate ISP, router, or nation-state surveillance engine can monitor and block user domain access.

**Encrypted Client Hello (ECH / RFC 9849)** resolves this privacy leak by encapsulating the real `ClientHello` inside a dummy outer wrapper using **Hybrid Public Key Encryption (HPKE / RFC 9180)**:

```mermaid
graph TD
    DNS["DNS Query for example.com (HTTPS RR)"] -->|Returns ECH Public Key| Client

    subgraph "The ECH Packet Dissection"
        Client --> Outer["Outer ClientHello (Plaintext on Wire)<br/>- Server Name: 'cloudflare-ech.com' (Public Dummy Name)<br/>- Extension: encrypted_client_hello"]

        Outer --> EncryptedPayload["Encrypted Payload (HPKE Ciphertext)"]

        EncryptedPayload -.->|Decrypted only by Destination Edge Server| Inner["Inner ClientHello (Protected Secret)<br/>- Server Name: 'target-private-bank.com'<br/>- Real Application ALPN, Keys, Cookies"]
    end
```

### The Operational Flow of ECH

1. **Discovery**: The client issues a DNS lookup for the domain's **`HTTPS` Resource Record (RFC 9460)** (as explored in Module 08), which returns the server's ECH public key configuration (`ech="AEx+..."`).
2. **Construction**:
   - **Inner ClientHello**: Contains the real sensitive SNI (`target-private-bank.com`), real ALPN, and extension parameters. The client encrypts this entire structure using HPKE and the server's ECH public key.
   - **Outer ClientHello**: A completely standard, unencrypted `ClientHello` containing an innocuous public "Outer SNI" (e.g., `cloudflare-ech.com`) and the encrypted inner payload embedded in the `encrypted_client_hello` extension.
3. **Transit**: Network eavesdroppers and intermediate ISPs inspect the packet and observe only a connection to `cloudflare-ech.com`.
4. **Edge Termination**: The destination CDN or edge load balancer possesses the private HPKE key, decrypts the Inner ClientHello, and routes the connection to `target-private-bank.com` seamlessly.

---

## 6. Post-Quantum Hybrid Cryptography (RFC 10024)

Modern public-key cryptography (RSA and Elliptic Curve Diffie-Hellman / ECDH) relies on mathematical problems (integer factorization and discrete logarithms) that can be solved in polynomial time by a sufficiently powerful quantum computer running **Shor's Algorithm**.

Under the **"Harvest Now, Decrypt Later"** threat model, adversarial state actors are recording vast volumes of encrypted Internet traffic today, anticipating the arrival of quantum machines capable of decrypting recorded ECDH exchanges retrospectively.

```
+───────────────────────────────────────────────────────────────────────────────────────────────────+
| Modern Post-Quantum Hybrid Group: X25519MLKEM768                                                  |
| 1. Classical Elliptic Curve: X25519 (Curve25519 ECDH)                                             |
| 2. Post-Quantum Lattice Kem: ML-KEM-768 (FIPS 203 / Kyber-768)                                    |
| Combined Secret = HKDF-Extract(X25519_Secret || MLKEM768_Secret)                                 |
+───────────────────────────────────────────────────────────────────────────────────────────────────+
```

### The Wire Impact: MTU Fragmentation & Middlebox Trapping

While classical X25519 keys are compact (32 bytes), post-quantum lattice public keys and ciphertexts are massive:

- **ML-KEM-768 Public Key**: **1,184 bytes**.
- **Combined Hybrid `key_share`**: **1,216 bytes**.

```
Standard TLS 1.3 ClientHello (X25519):     ~350 - 500 Bytes  (Fits cleanly in single 1500B MTU)
Hybrid PQ ClientHello (X25519MLKEM768):    ~1,600 - 2,000 Bytes (EXCEEDS STANDARD 1500B MTU!)
```

### The Middlebox Failure Mode

Because the post-quantum `ClientHello` exceeds the standard 1,500-byte Ethernet MTU:

1. The TCP transport layer segments the `ClientHello` across **two discrete IP packets**.
2. Legacy enterprise firewalls, deep packet inspection (DPI) boxes, and buggy load balancers historically assumed that the entire TLS `ClientHello` must fit inside a single packet.
3. Upon receiving the split segment, these buggy middleboxes fail to reassemble the TCP stream, drop the second segment, or return a TCP RST, causing the post-quantum connection to hang and time out.
4. Major browser engines (Chrome, Firefox, Safari) deployed fallback algorithms during the initial rollout of RFC 10024, retrying connections with classical X25519 if the hybrid handshake failed.

![TLS 1.3 1-RTT Handshake, HKDF Key Schedule, and X25519MLKEM768 Hybrid Animation](../assets/09-tls13-handshake-hkdf-pq-hybrid-animated.svg)

_Step-by-step mechanics:_ (1) The client transmits `ClientHello` carrying a `1,216 B` `X25519MLKEM768` hybrid `key_share` (`32 B` ECDHE + `1,184 B` ML-KEM-768, spanning two TCP segments past the `1,500 B` MTU). (2) The server replies with `ServerHello` and immediately AEAD-encrypts `{EncryptedExtensions, Certificate, CertificateVerify, Finished}` under the Handshake Secret. (3) The 3-stage HKDF schedule mixes `Early Secret` → `Handshake Secret` (`X25519_SS \|\| MLKEM768_SS`) → `Master Secret` to unlock 1-RTT bidirectional application traffic.

---

## 7. Decrypting Network Captures: `SSLKEYLOGFILE`

Because TLS 1.3 enforces ephemeral Diffie-Hellman key exchange for every connection, a network engineer capturing traffic with `tcpdump` or Wireshark **cannot decrypt the packet capture using the server's private certificate key**.

Modern browsers (Chrome, Firefox) and runtimes (Node.js, curl) support exporting ephemeral session secrets via the **`SSLKEYLOGFILE`** environment variable:

```bash
# Export TLS secrets to a local log file
export SSLKEYLOGFILE=/tmp/tls_secrets.log

# Run Node.js or curl against a secure service
node --experimental-fetch my-app.js
```

```text
# Sample /tmp/tls_secrets.log entries:
SERVER_HANDSHAKE_TRAFFIC_SECRET <ClientRandom> <SecretHex...>
CLIENT_HANDSHAKE_TRAFFIC_SECRET <ClientRandom> <SecretHex...>
SERVER_TRAFFIC_SECRET_0 <ClientRandom> <SecretHex...>
CLIENT_TRAFFIC_SECRET_0 <ClientRandom> <SecretHex...>
```

In Wireshark: Navigate to **Preferences $\to$ Protocols $\to$ TLS $\to$ (Pre)-Master-Secret log filename**, load `/tmp/tls_secrets.log`, and Wireshark decrypts all application payloads on the fly.

---

## 8. Then vs. Now: Transport Encryption Evolution

| Dimension | Legacy Practice (Then) | Modern Architecture (Now) | Rationale for Transition |
| :-- | :-- | :-- | :-- |
| **Handshake Latency** | 2-RTT handshake required before application data transmission. | 1-RTT standard; 0-RTT Early Data for idempotent requests. | Halves connection establishment latency across mobile and high-RTT connections. |
| **Forward Secrecy** | Optional; static RSA key exchange allowed decrypting past captures. | Mandatory; ephemeral Diffie-Hellman (ECDHE / ML-KEM) only. | Protects historic user data against retrospective private key compromise. |
| **Server Privacy** | Server certificate sent in plaintext, revealing host identity. | Certificate and extensions encrypted under Handshake Secret. | Prevents on-path network snoopers from identifying internal backend services. |
| **Domain Privacy** | Plaintext SNI broadcast over the wire in ClientHello. | Encrypted Client Hello (ECH / RFC 9849) with HPKE outer wrapping. | Eliminates ISP and middlebox domain surveillance and censorship. |
| **Quantum Resistance** | 128-bit/256-bit classical ECC susceptible to Shor's algorithm. | Post-Quantum Hybrid Key Exchange (X25519MLKEM768 / RFC 10024). | Neutralizes "Harvest Now, Decrypt Later" quantum decryption attacks. |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Regional 0-RTT Replay Against Non-Idempotent Endpoints**

- **Naive assumption / failure mode:** An edge platform enables 0-RTT for all resumed requests and keeps an anti-replay nonce cache only in each PoP's local memory, assuming a replay will return to the same region.
- **Mechanism and observable signal:** An attacker records a ClientHello with early data for a state-changing request and replays it to another Anycast PoP whose local cache has never seen the ticket; the server processes the request twice, visible as duplicate order/transfer identifiers from different edge regions within the ticket validity window.
- **Production practice and trade-off:** Restrict early data to safe idempotent methods and return `HTTP 425 Too Early` for mutations, and share replay state or bind tickets to a single region/PoP with a short acceptance window; global replay stores add cross-region write latency and state, while regional binding preserves latency at the cost of rejecting cross-PoP resume attempts.

**Case 2: ECH Enabled While DNS Resolution Still Leaks the Destination**

- **Naive assumption / failure mode:** A service enables Encrypted Client Hello and assumes an on-path observer can no longer learn which hostname a client is visiting.
- **Mechanism and observable signal:** Before the TLS handshake, the client queries the `HTTPS` resource record for the real hostname over plaintext DNS or through an untrusted resolver; the wire observer sees the query name even though the subsequent TLS SNI is encrypted, so privacy telemetry shows decrypted SNI not matching the actual destinations observed at the resolver.
- **Production practice and trade-off:** Combine ECH with encrypted DNS (DoH/DoT/DoQ) to a trusted resolver and monitor resolver query paths as part of the privacy boundary; encrypted resolution adds a dependency on resolver availability and latency and concentrates query metadata at the resolver, so resolver trust must be chosen deliberately.

**Case 3: Node-Local Session Ticket Keys Break Resumption Across PoPs**

- **Naive assumption / failure mode:** TLS 1.3 resumption is enabled to cut handshake latency, but each edge process generates its own random ticket encryption key at startup and assumes any node can decrypt any NewSessionTicket.
- **Mechanism and observable signal:** A client resumes on a different PoP than the one that issued the ticket; the new server cannot decrypt the PSK, so it falls back to a full handshake or rejects early data, and aggregate metrics show low resumption hit rate with elevated handshake RTT across load-balanced pools.
- **Production practice and trade-off:** Share ticket-encryption keys across the serving pool with a controlled rotation schedule or route resumption to the issuing node; shared keys restore hit rate and 0-RTT but require key distribution, rotation overlap, and careful forward-secrecy accounting because compromise of a ticket key affects all tickets issued under it.

## Expert and Niche Boundary Cases

- **TLS record header framing and ClientHello extension parsing find SNI and TLS 1.3 — Trigger:** A synthetic TLS record contains a 5-byte handshake record header wrapping a ClientHello with a server-name extension and a `supported_versions` extension listing `0x0304`. **Observable signal:** The record header reports content type 22 and legacy version `0x0303`, while ClientHello parsing extracts SNI `api.zero-to-one.internal`, marks TLS 1.3 support true, and lists cipher suite `0x1301`. **Blast radius:** Off-by-one extension lengths or ignoring compression-method bytes mislocate the extension block, causing SNI routing or version checks to fail for real handshakes. **Decision/containment rule:** Walk variable-length fields with explicit bounds checks and scan the extensions block for types `0x0000` and `0x002b`, reading the SNI name and supported version list from each extension payload. Proof: [`../examples/09-tls-wire-dissection.test.ts`](../examples/09-tls-wire-dissection.test.ts) › `"parses a synthetic TLS 1.3 ClientHello record and extracts SNI and version"` — asserts content type 22, version `0x0303`, parsed SNI `api.zero-to-one.internal`, `isTLS13 === true`, and presence of cipher suite `0x1301`.
- **HelloRetryRequest forces an extra round trip when groups disagree — Trigger:** A client sends a `key_share` for X25519 while the server policy only accepts P-256, so the server cannot derive the shared secret from the first ClientHello. **Observable signal:** The server responds with HelloRetryRequest instead of a ServerHello, the client sends a second ClientHello with the requested group, and the handshake completes in two round trips instead of one. **Blast radius:** Clients and servers with mismatched default groups pay an extra RTT on every cold connection and may trigger middlebox handshake-timeout alerts. **Decision/containment rule:** Align supported-groups policies with common client preferences and monitor HRR rates; HRR keeps interoperability but should be a rare fallback rather than the default path. Proof: non-executable — the suite in `../examples/` parses a single synthetic ClientHello record and does not simulate server group selection or HRR retransmission; see [§2](#2-handshake-wire-dissection-the-1-rtt-state-machine).
- **Early-data replay must be rejected at the application boundary — Trigger:** An attacker replays a captured 0-RTT ClientHello carrying early data for a non-idempotent request to the same or another server that accepts early data without anti-replay checks. **Observable signal:** The server executes the mutation once per replay, producing duplicate charges or state transitions with no new client participation. **Blast radius:** Any mutation endpoint that accepts early data can be replayed for the lifetime of the PSK ticket. **Decision/containment rule:** Reject non-idempotent early data with `HTTP 425 Too Early`, use single-use tickets or shared replay filters, and keep early data restricted to idempotent methods. Proof: non-executable — the suite in `../examples/` parses the ClientHello wire structure only and does not model 0-RTT acceptance or replay handling; see [§4](#4-session-resumption--the-0-rtt-replay-vulnerability-rfc-8470).

## Continuity

- **Previous module:** [Module 08: The Domain Name System (DNS), Wire Architecture & Modern Transports](08-dns.md) supplies DNS/HTTPS discovery and naming inputs that TLS uses for SNI, ECH keys, and encrypted transports.
- **Next module:** [Module 10: HTTP Evolution: Semantic Standards, HTTP/1.1 Smuggling & HTTP/2 Binary Multiplexing](10-http-1-1-and-http-2.md) frames application messages inside the encrypted records established here.
- **Study path:** Stop 4 of 6 (Naming, TLS & HTTP Framing) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-packet-foundations-to-linux-operations).
- **Cross-track ownership:** [architecture/security-identity · Module 04 §5: Mutual TLS (mTLS) & Workload Identity (SPIFFE/SPIRE)](../../security-identity/modules/04-pki-x509-and-mtls.md#5-mutual-tls-mtls--workload-identity-spiffespire) owns X.509 validation, certificate lifecycle, and workload identity; this track owns TLS 1.3 wire record/handshake framing, HKDF key schedule, 0-RTT/ECH/PQ transport mechanics.
- **Cross-track ownership:** [architecture/security-identity · Module 02 §7: Key Derivation (HKDF) & Envelope Encryption](../../security-identity/modules/02-crypto-primitives-for-engineers.md#7-key-derivation-hkdf--envelope-encryption) owns generic HKDF and AEAD primitives; this track owns their TLS 1.3 key-schedule application and post-quantum hybrid key-share wire impact.

## Interview Drill

<details><summary>1. Why is static RSA key exchange completely prohibited in TLS 1.3, and how does ephemeral Diffie-Hellman provide Perfect Forward Secrecy?</summary>

**Eliminating Retrospective Decryption Risk.**

- In static RSA key exchange (standard in TLS 1.2), the client generates a Pre-Master Secret, encrypts it using the server's public RSA certificate key, and sends it over the wire. The server decrypts it using its long-term private key.
- If an adversary records encrypted network traffic for months or years, and the server's private key is subsequently compromised (e.g., via subpoena, memory leak like Heartbleed, or decommissioned hard drives), the adversary can decrypt the Pre-Master Secret of every historical session and decrypt all recorded past communications.
- In **Ephemeral Diffie-Hellman (ECDHE)**, both client and server generate fresh, temporary mathematical keypairs for that specific connection and discard the private parts immediately after deriving the shared secret. Even if the server's long-term certificate private key is compromised later, the ephemeral keys no longer exist in memory anywhere on Earth, mathematically preventing retrospective decryption (**Perfect Forward Secrecy**).
- Ref: RFC 8446 Section 1.2; Rescorla, "The Transport Layer Security (TLS) Protocol Version 1.3".

</details>

<details><summary>2. What is the 0-RTT Early Data replay attack in TLS 1.3, and what HTTP constraints are mandated by RFC 8470 to mitigate it?</summary>

**The Non-Idempotent Mutation Replay Attack.**

- 0-RTT allows a client reconnecting with a pre-shared ticket to transmit encrypted application payload in its very first packet (`ClientHello + EarlyData`) without waiting for a server handshake response.
- Because this early data is encrypted using keys derived from a previous session ticket, it contains no fresh ephemeral Diffie-Hellman entropy. An on-path network eavesdropper who intercepts the packet can copy and replay the exact same byte string to the server seconds or minutes later.
- If the replayed packet contains a state-modifying action (e.g., `POST /api/pay?cents=5000`), the server would process the charge twice.
- **RFC 8470 Mitigations**:
  1. Clients and servers MUST restrict 0-RTT early data strictly to safe, idempotent HTTP methods (`GET`, `HEAD`, `OPTIONS`).
  2. If a server receives a non-idempotent request in 0-RTT, it MUST NOT execute it, and MUST return **`HTTP 425 Too Early`**, prompting the client to retransmit the request safely over the established 1-RTT connection.
- Ref: RFC 8446 Section 2.3; RFC 8470 Section 3.

</details>

<details><summary>3. Explain how Encrypted Client Hello (ECH / RFC 9849) conceals the Server Name Indication (SNI) from network eavesdroppers.</summary>

**HPKE Dual-Hello Architecture.**

1. The client queries the domain's DNS `HTTPS` Resource Record (RFC 9460) and retrieves the server's public ECH configuration (`ech="..."`).
2. The client splits the handshake into two structures:
   - **Inner ClientHello**: Contains the real, sensitive destination domain name (e.g., `SNI: private-health.com`), real ALPN, and extension parameters. The client encrypts this entire structure using Hybrid Public Key Encryption (HPKE / RFC 9180) and the server's ECH public key.
   - **Outer ClientHello**: A standard, unencrypted `ClientHello` containing an innocuous public dummy name (e.g., `SNI: cloudflare-ech.com`) and embeds the encrypted Inner ClientHello payload within the `encrypted_client_hello` extension.
3. Intermediate routers, ISPs, and network taps inspect the outer packet and observe only traffic bound for `cloudflare-ech.com`.
4. When the packet arrives at the destination edge infrastructure, the CDN server uses its private key to decrypt the inner payload and routes the request to `private-health.com`.

- Ref: RFC 9849; Cloudflare, "Goodbye SNI, Hello ECH".

</details>

<details><summary>4. Why does the adoption of Post-Quantum Hybrid Cryptography (X25519MLKEM768) cause connection failures with legacy network middleboxes?</summary>

**Packet MTU Fragmentation Traps.**

- Classical elliptic curve public keys (X25519) require only 32 bytes, allowing the entire TLS `ClientHello` (along with certificates and extensions) to fit easily within a single 1,500-byte Ethernet MTU packet (typically 350 to 500 bytes).
- Post-quantum lattice-based key encapsulation (ML-KEM-768 / Kyber) requires an extra **1,184 bytes** of key data. When bundled into the hybrid `key_share` extension, the total `ClientHello` size expands to **1,800 to 2,200 bytes**, exceeding the standard 1,500-byte MTU.
- The transport layer is forced to fragment the `ClientHello` across two TCP segments.
- Many legacy enterprise middleboxes, transparent proxies, and deep packet inspection firewalls were hard-coded with the buggy assumption that a `ClientHello` must never exceed one packet. When presented with a multi-segment `ClientHello`, they fail to reassemble the TCP stream, drop the subsequent packet, or reset the connection.
- Ref: RFC 10024; Google Chromium Post-Quantum Rollout Post-Mortem (2024).

</details>

<details><summary>5. Can an engineer decrypt a modern TLS 1.3 packet capture if they possess the server's private RSA/ECDSA certificate key? Explain why or why not.</summary>

**No. Ephemeral Key Isolation.**

- In TLS 1.3, the server's private certificate key is used **strictly for authentication (signing)** via the `CertificateVerify` message; it is **never used for key exchange or encryption**.
- The actual symmetric encryption keys protecting the session are derived via HKDF from an ephemeral Diffie-Hellman exchange (`ECDHE` or `ML-KEM`) generated uniquely for that specific connection. The server's certificate key cannot decrypt the ephemeral DH exchange.
- To decrypt TLS 1.3 traffic in tools like Wireshark, the engineer must export the per-session ephemeral symmetric secrets generated in runtime memory using the **`SSLKEYLOGFILE`** environment variable.
- Ref: RFC 8446 Section 4.1.2; Wireshark User Guide ("TLS Decryption").

</details>

# Module 12: Real-Time Protocols: WebSockets, Server-Sent Events & gRPC

Traditional HTTP is built upon a client-initiated, request-response exchange model. However, modern interactive applications—collaborative editing, financial ticker feeds, push notifications, and high-frequency microservice communication—require bidirectional, low-latency streaming. This module examines the wire framing and cryptographic masking of the WebSocket protocol (RFC 6455), WebSockets over HTTP/2 (RFC 8441), Server-Sent Events (SSE), and the length-prefixed framing, trailing status codes, and Layer 4 load balancing pitfalls of **gRPC over HTTP/2**.

---

## 1. Real-Time Protocol Taxonomy

When architecting real-time streaming interfaces, engineers evaluate four primary communication models:

| Dimension | Long Polling | Server-Sent Events (SSE) | WebSockets (RFC 6455) | WebTransport (W3C/IETF) |
| :-- | :-- | :-- | :-- | :-- |
| **Transport** | TCP (HTTP/1.1) | TCP (HTTP/1.1 or HTTP/2) | TCP (RFC 6455 / RFC 8441) | **UDP (QUIC / HTTP/3)** |
| **Directionality** | Unidirectional poll/wait | **Server-to-Client only** | **Full Duplex (Bidirectional)** | **Full Duplex (Bidirectional)** |
| **Multiplexing** | No | Yes (over HTTP/2) | Yes (via RFC 8441) | **Yes (Native QUIC streams)** |
| **Reliability** | Reliable | Reliable | Reliable | **Reliable streams & Unreliable datagrams** |
| **Reconnection** | Manual app loop | **Automatic (`Last-Event-ID`)** | Manual app logic | Manual app logic |
| **Binary Support** | Base64 strings | Base64 strings | **Native typed arrays** | **Native typed arrays** |
| **Primary Use Case** | Legacy fallback | LLM token streaming, feeds | Chat, gaming, collaborative editing | High-speed gaming, live video |

---

## 2. WebSockets on the Wire: The RFC 6455 Upgrade & Framing

The WebSocket protocol (RFC 6455) provides full-duplex, bidirectional communication over a single long-lived TCP connection. It initiates as a standard HTTP/1.1 transaction and switches protocols dynamically.

```mermaid
sequenceDiagram
    participant Client as "Client (Browser)"
    participant Server as "WebSocket Server"

    Note over Client: 1. HTTP/1.1 Protocol Upgrade Request
    Client->>Server: GET /chat HTTP/1.1<br/>Host: example.com<br/>Upgrade: websocket<br/>Connection: Upgrade<br/>Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==<br/>Sec-WebSocket-Version: 13

    Note over Server: 2. Validate Key & Compute Accept Hash:<br/>SHA1(Key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
    Server-->>Client: HTTP/1.1 101 Switching Protocols<br/>Upgrade: websocket<br/>Connection: Upgrade<br/>Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=

    Note over Client,Server: PROTOCOL SWITCHED! HTTP is replaced with RFC 6455 Binary Framing.
    Client->>Server: MASKED Frame (Opcode 0x1: "Hello Server")
    Server-->>Client: UNMASKED Frame (Opcode 0x1: "Hello Client")
```

### The Cryptographic Upgrade Handshake

To prevent accidental protocol upgrades caused by caching proxies, the handshake requires cryptographic proof of intent:

1. The client sends a randomized 16-byte base64-encoded string in `Sec-WebSocket-Key`.
2. The server concatenates this key with a globally fixed magic GUID string: $$\text{Magic GUID} = \texttt{"258EAFA5-E914-47DA-95CA-C5AB0DC85B11"}$$
3. The server computes the SHA-1 cryptographic hash of the concatenated string and returns it base64-encoded in `Sec-WebSocket-Accept`: $$\text{Accept Header} = \mathrm{Base64}(\mathrm{SHA\text{-}1}(\text{Sec-WebSocket-Key} + \text{Magic GUID}))$$
4. The client verifies the hash. If the hash matches, the connection transitions to raw binary framing.

---

## 3. WebSocket Binary Framing & Client Masking

Once established, data travels in binary-encoded WebSocket frames:

```
 0                   1                   2                   3
 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1
+-+-+-+-+-------+-+-------------+-------------------------------+
|F|R|R|R| opcode|M| Payload len |    Extended payload length    |
|I|S|S|S|  (4)  |A|     (7)     |             (16/64)           |
|N|V|V|V|       |S|             |   (if payload len==126 or 127)|
| |1|2|3|       |K|             |                               |
+-+-+-+-+-------+-+-------------+ - - - - - - - - - - - - - - - +
|     Extended payload length continued, if payload len == 127  |
+ - - - - - - - - - - - - - - - +-------------------------------+
|                               |Masking-key, if MASK set to 1  |
+-------------------------------+-------------------------------+
| Masking-key (continued)       |          Payload Data         |
+-------------------------------- - - - - - - - - - - - - - - - +
:                     Payload Data continued ...                :
+---------------------------------------------------------------+
```

### Frame Fields Dissected

- **FIN (1 bit)**: Indicates this is the final fragment in a message. (Allows fragmenting massive messages).
- **Opcode (4 bits)**:
  - `0x0`: Continuation Frame
  - `0x1`: Text Frame (MUST be validated as strictly valid UTF-8)
  - `0x2`: Binary Frame (Arbitrary byte array)
  - `0x8`: Connection Close Frame
  - `0x9`: Ping Frame
  - `0xA`: Pong Frame
- **MASK (1 bit)**: Specifies whether the payload is XOR-masked.
  - **MANDATORY for all frames sent from Client to Server**. If a server receives an unmasked frame from a client, RFC 6455 mandates the server MUST drop the connection with Protocol Error `1002`.
  - **FORBIDDEN for frames sent from Server to Client**.
- **Payload Length (7 bits, 7+16 bits, or 7+64 bits)**:
  - $0 - 125$: Actual payload length in bytes.
  - $126$: Following 16 bits encode unsigned integer length ($\le 65,535\text{ bytes}$).
  - $127$: Following 64 bits encode unsigned 64-bit integer length.

### Why Client Masking is Mandatory: The Proxy Poisoning Defense

Why does the specification mandate XOR masking from client to server?

- **The Attack Vector**: In 2011, researchers discovered that malicious JavaScript in a browser could open a WebSocket to an attacker's server and transmit a payload crafted to look exactly like an HTTP/1.1 GET request (`GET /sensitive.html HTTP/1.1`).
- If an intermediate transparent enterprise caching proxy intercepted the traffic, the proxy mistook the raw WebSocket stream for a standard HTTP pipelined connection. The proxy cached the attacker's response, serving malicious content to innocent corporate users (**Cache Poisoning**).
- **The Defense**: The browser client generates a fresh, randomized 4-byte **Masking Key** ($M$) for every frame and XORs the payload bytes ($P$): $$D[i] = P[i] \oplus M[i \pmod 4]$$ Because the bytes on the wire appear as completely randomized entropy, no intermediate proxy can ever misidentify the payload as an HTTP command. The server XORs the bytes again with the same 4-byte key to recover the plaintext data.

---

Implementation: [`../examples/lib/12-websocket-frame.ts`](../examples/lib/12-websocket-frame.ts) exports `computeWebSocketAcceptKey`, `maskWebSocketPayload`, `encodeWebSocketFrame`, and `parseWebSocketFrame`.

<!-- algorithm: WS_ACCEPT_KEY lib=../examples/lib/12-websocket-frame.ts#computeWebSocketAcceptKey -->

```text
WS_ACCEPT_KEY(client_key)
  // invariant: the magic GUID is appended verbatim before hashing, and the resulting 20-byte SHA-1 digest is Base64-encoded
  1 input <- concatenate(client_key, "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
  2 digest <- SHA1(ascii_bytes(input))
  3 return BASE64_ENCODE(digest)
```

**Complexity:** $O(1)$ over a fixed 24-byte key plus 36-byte GUID and a fixed-size SHA-1 compression.

**Optimizations:** Computing the accept token on the server side is a single hash update and digest with no key storage; clients compare the returned token exactly. The trade-off is that SHA-1 is used only as a protocol handshake proof of intent, not as a security boundary, so TLS remains the actual confidentiality/authentication control.

<!-- algorithm: WS_XOR_MASK lib=../examples/lib/12-websocket-frame.ts#maskWebSocketPayload -->

```text
WS_XOR_MASK(payload, mask_key)
  // invariant: mask_key has exactly 4 bytes and masking is its own inverse because (p XOR m) XOR m = p
  1 if length(mask_key) != 4 then return ERROR "mask key must be 4 bytes"
  2 result <- allocate(length(payload))
  3 for i <- 0 to length(payload) - 1 do
  4   result[i] <- payload[i] XOR mask_key[i mod 4]
  5 end for
  6 return result
```

**Complexity:** $O(n)$ time and $O(n)$ output space for an $n$-byte payload.

**Optimizations:** Repeating the 4-byte mask with modulo indexing avoids expanding a per-byte key array; in-place implementations are possible since each output byte depends only on its own input byte. The trade-off is that masking is obfuscation against transparent proxy misinterpretation, not cryptographic protection — an observer who sees the mask key or guesses it can recover the frame payload, so TLS is still required.

<!-- algorithm: WS_FRAME_PARSE lib=../examples/lib/12-websocket-frame.ts#parseWebSocketFrame -->

```text
WS_FRAME_PARSE(buffer)
  // invariant: extended length, mask key, and payload slices are bounds-checked before reading; masked payload is unmasked once with the frame's own 4-byte key
  1 if length(buffer) < 2 then return ERROR "truncated frame"
  2 b0 <- buffer[0]; b1 <- buffer[1]
  3 fin <- (b0 bitwise_and 0x80) != 0
  4 opcode <- b0 bitwise_and 0x0f
  5 masked <- (b1 bitwise_and 0x80) != 0
  6 payload_len <- b1 bitwise_and 0x7f; offset <- 2
  7 if payload_len = 126 then payload_len <- read_u16_be(buffer, offset); offset <- offset + 2
  8 else if payload_len = 127 then payload_len <- read_u64_be(buffer, offset); offset <- offset + 8
  9 end if
  10 if masked then mask_key <- buffer[offset .. offset + 3]; offset <- offset + 4
  11 raw <- buffer[offset .. offset + payload_len - 1]
  12 payload <- WS_XOR_MASK(raw, mask_key) if masked else raw
  13 return (fin, opcode, masked, mask_key, payload)
```

**Complexity:** $O(n)$ time and $O(n)$ output space for an $n$-byte payload due to unmasking; control fields are constant time.

**Optimizations:** Reading the 7-bit length first avoids extended-length reads for the common short frame; unmasking only after the full frame is bounded prevents partial writes from corrupting a frame. The trade-off is that RFC 6455 requires clients to mask frames and servers to reject unmasked client frames, so the parser must enforce masking direction at the connection layer rather than merely decoding bits.

## 4. WebSockets over HTTP/2 (RFC 8441) & HTTP/3 (RFC 9220)

In standard RFC 6455, every WebSocket consumes a dedicated TCP connection. If an application opens 5 WebSockets (e.g., chat, live notifications, real-time dashboard, presence), it wastes 5 TCP 3-way handshakes and 5 TLS handshakes.

**RFC 8441** specifies **Bootstrapping WebSockets with the HTTP/2 `CONNECT` Method**:

```http
:method: CONNECT
:protocol: websocket
:scheme: https
:authority: example.com
:path: /chat
sec-websocket-version: 13
sec-websocket-key: dGhlIHNhbXBsZSBub25jZQ==
```

- A client establishes a single shared HTTP/2 TCP connection.
- When opening a WebSocket, it sends a `HEADERS` frame using the `:protocol: websocket` pseudo-header.
- The server responds with `:status: 200`.
- The single HTTP/2 **Stream** transitions into an independent WebSocket channel.
- **Benefit**: Dozens of independent WebSockets share the **exact same single TCP + TLS connection**, interleaved alongside standard HTTP requests with zero handshake overhead!

---

## 5. Server-Sent Events (SSE) & LLM Token Streaming

For applications where communication is strictly unidirectional from server to client (e.g., streaming Large Language Model token generation or real-time metrics dashboards), **Server-Sent Events (SSE)** is vastly simpler and more resilient than WebSockets.

### Wire Formatting (`text/event-stream`)

An SSE connection is a standard persistent HTTP request (`GET`) returning `Content-Type: text/event-stream`:

```http
HTTP/1.1 200 OK
Content-Type: text/event-stream
Cache-Control: no-cache
Connection: keep-alive

event: update
id: 1042
data: {"temperature": 21.5, "unit": "C"}

event: token
id: 1043
data: Hello

event: token
id: 1044
data:  world!

```

### The Architectural Beauty of SSE

1. **Plain HTTP Semantics**: Operates natively over standard HTTP/1.1 and HTTP/2. Fully compatible with standard corporate firewalls, API gateways, load balancers, and authentication headers (`Bearer` tokens).
2. **Built-in Browser Resilience (`EventSource`)**: If the connection drops due to a network glitch:
   - The browser automatically waits (default 3 seconds) and reconnects.
   - The browser automatically passes the **`Last-Event-ID: 1044`** header on reconnection.
   - The server inspects the header, replays any events missed since ID 1044 from an in-memory queue, and resumes streaming with zero data loss!

---

## 6. gRPC over HTTP/2: Architecture & Wire Framing

**gRPC** (developed by Google) is a high-performance Remote Procedure Call (RPC) framework. Unlike REST/JSON APIs, gRPC relies on **Protocol Buffers (Protobuf)** for strict contract definitions and compact binary serialization, running exclusively over **HTTP/2**.

```mermaid
graph LR
    subgraph "gRPC Wire Layout inside HTTP/2 Stream"
        H["HTTP/2 HEADERS Frame<br/>:method: POST<br/>:path: /users.UserService/GetUser<br/>content-type: application/grpc<br/>te: trailers"]

        D["HTTP/2 DATA Frame (Length-Prefixed Message)<br/>- 1-byte Compressed Flag (0x00)<br/>- 4-byte Big-Endian Length (0x00000010 = 16 bytes)<br/>- 16-byte Serialized Protobuf Binary Payload"]

        T["HTTP/2 HEADERS Frame (Trailing Metadata)<br/>grpc-status: 0 (OK)<br/>grpc-message: Success<br/>END_STREAM Flag"]

        H --> D --> T
    end
```

### The 5-Byte Length-Prefixed Message Framing

Unlike REST where an HTTP body contains a single JSON string, a single gRPC HTTP/2 stream can carry multiple request and response messages (Streaming RPC). Every gRPC message inside an HTTP/2 `DATA` frame begins with a **5-byte prefix**:

1. **Compressed-Flag (1 byte)**: `0` = Uncompressed; `1` = Compressed using algorithm specified in `grpc-encoding` (e.g., gzip or snappy).
2. **Message-Length (4 bytes)**: 32-bit unsigned integer (big-endian) specifying the exact byte size of the following Protocol Buffer payload.
3. **Message Data**: The raw binary Protocol Buffer serialized bytes.

### The Trailing Status Architecture (`grpc-status`)

Standard HTTP APIs return status codes in the initial response headers (`200 OK` or `500 Internal Server Error`).

- However, in long-running streaming RPCs, a server might stream 1,000 items successfully over 10 minutes before encountering a database failure on item 1,001.
- Because headers were sent 10 minutes ago, the server cannot change the HTTP status code.
- **The gRPC Solution**: The HTTP status code in the initial headers is **always `200 OK`**. The true operational outcome is delivered at the end of the stream in the **HTTP/2 Trailing Headers**:
  - **`grpc-status`**: Integer status code (`0` = OK, `1` = CANCELLED, `3` = INVALID_ARGUMENT, `4` = DEADLINE_EXCEEDED, `14` = UNAVAILABLE).
  - **`grpc-message`**: Error explanation string.

---

## 7. The gRPC Layer 4 Load Balancing Dilemma

A common and critical production failure occurs when engineering teams deploy gRPC microservices behind standard **Layer 4 (L4) TCP Load Balancers** (e.g., AWS NLB, standard Kubernetes ClusterIP, or classic round-robin TCP proxies):

```mermaid
graph TD
    Client["gRPC Client (Service A)"] -->|1 long-lived TCP connection| L4["Layer 4 TCP Load Balancer"]

    L4 -->|Pins TCP Connection exclusively to Pod 1| Pod1["Backend Pod 1 (100% CPU OVERLOADED!)"]
    L4 -.->|No Traffic!| Pod2["Backend Pod 2 (0% CPU Idle)"]
    L4 -.->|No Traffic!| Pod3["Backend Pod 3 (0% CPU Idle)"]

    classDef red fill:#ffebee,stroke:#c62828,stroke-width:2px;
    classDef green fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px;
    class Pod1 red;
    class Pod2,Pod3 green;
```

### The Failure Mechanism

- In HTTP/1.1 REST, clients frequently open and close connections or make short requests across multiple connections.
- A gRPC client establishes a **single, persistent HTTP/2 TCP connection** upon boot and multiplexes thousands of RPCs across that single socket.
- An L4 load balancer routes at the _TCP packet layer_. It picks a backend node (Pod 1) during the initial TCP 3-way handshake and forwards all subsequent packets over that connection to Pod 1.
- **The Result**: Pod 1 receives 100% of all RPC traffic and crashes under load, while Pods 2 and 3 sit completely idle! Adding new pods via horizontal autoscaling provides zero relief because existing clients never open new TCP connections.

### 3 Production Solutions

1. **Layer 7 (L7) Reverse Proxy**: Deploy an L7 load balancer (e.g., Envoy, AWS ALB in gRPC mode, or Traefik) that terminates HTTP/2, parses individual gRPC stream requests, and balances RPCs round-robin across backend pods.
2. **Client-Side Load Balancing (gRPC Name Resolver)**: The gRPC client queries DNS or Kubernetes headless service endpoints directly, learns all backend pod IPs, opens persistent connections to all pods, and balances RPCs locally across them using a round-robin subchannel picker.
3. **`MAX_CONNECTION_AGE` Enforcement**: Servers configure a maximum connection lifetime (e.g., 5 minutes). When the timer expires, the server sends an HTTP/2 `GOAWAY` frame, prompting the client to gracefully reconnect and re-balance against the L4 load balancer.

---

## 8. Then vs. Now: Real-Time Communication Evolution

| Dimension | Legacy Practice (Then) | Modern Architecture (Now) | Rationale for Transition |
| :-- | :-- | :-- | :-- |
| **Bidirectional Comms** | Polling / Long Polling (opening continuous HTTP requests). | Full-duplex WebSockets (RFC 6455) or WebTransport (UDP). | Eliminates HTTP request header overhead ($1\text{ KB}$ per poll) and cuts latency to zero. |
| **WebSocket Transport** | 1 physical TCP connection per WebSocket session. | Multiplexing WebSockets over HTTP/2 (RFC 8441) streams. | Prevents port exhaustion and amortizes TLS handshakes across multiple app channels. |
| **Unidirectional Feeds** | WebSockets forced for one-way server-to-client updates. | Server-Sent Events (SSE) with `Last-Event-ID`. | WebSockets lack native HTTP authentication, caching, and automatic browser reconnection. |
| **Microservice RPC** | REST APIs exchanging textual JSON over HTTP/1.1. | gRPC exchanging binary Protocol Buffers over HTTP/2. | Protobuf serialization is 5-10x faster than JSON and enforces strict contract typing. |
| **gRPC Load Balancing** | Standard L4 TCP load balancing causing single-pod saturation. | L7 proxying (Envoy) or client-side headless subchannel picking. | Distributes individual RPC streams rather than coarse physical TCP sockets. |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Proxy Idle Timeout Drops gRPC Trailing Status**

- **Naive assumption / failure mode:** A team deploys gRPC behind an L7 proxy with default idle timeouts and treats an initial `200 OK` as success because the HTTP status was already sent.
- **Mechanism and observable signal:** A long-running server stream keeps the initial headers at `200 OK` but sends no body chunk within the proxy idle window; the proxy closes the TCP/HTTP2 stream before the trailing `grpc-status` frame, so clients observe a missing status, an `UNKNOWN`/transport error, or a retry of a stream that may have partially executed.
- **Production practice and trade-off:** Configure proxy idle and request timeouts above the maximum expected streaming interval, propagate gRPC deadlines, and send keepalive or periodic metadata when streams are quiet; longer idle timeouts hold connections and memory for stalled clients, while aggressive keepalives add bandwidth and can trip server-side ping-rate limits.

**Case 2: Buffering Proxy Delays or Coalesces SSE Token Events**

- **Naive assumption / failure mode:** An LLM streaming service returns `text/event-stream` through a standard reverse proxy and compression layer, assuming each `data:` line is flushed to users as soon as it is written.
- **Mechanism and observable signal:** The proxy or gzip filter buffers bytes until a block fills, so clients see no tokens for hundreds of milliseconds or receive several events at once; incrementally generated events lose their low-latency benefit even though server-side generation timestamps show immediate writes.
- **Production practice and trade-off:** Disable response buffering and compression for `text/event-stream`, set the correct content type and cache policy, and verify flush points end-to-end; disabling compression increases bandwidth and may reduce cross-origin/edge compatibility with proxies that treat SSE differently if headers are wrong.

**Case 3: Unmasked Client Frames Accepted by a Noncompliant WebSocket Server**

- **Naive assumption / failure mode:** A custom WebSocket server accepts frames without enforcing RFC 6455's client-to-server masking rule because its own test client happens to send masked frames correctly.
- **Mechanism and observable signal:** A noncompliant client or attack tool sends unmasked frames that the server accepts; when such traffic traverses a caching proxy, the raw bytes can resemble plain HTTP requests and poison cache entries or confuse intermediaries, while interoperability tests fail against clients that assume close code 1002 on protocol errors.
- **Production practice and trade-off:** Enforce masking direction in both client and server frame parsers, close with protocol error `1002` on violations, and keep proxy parsing strict; strict rejection can break embedded or legacy clients that implemented masking incorrectly, so compatibility exceptions must be handled at the edge rather than by weakening frame validation.

## Expert and Niche Boundary Cases

- **RFC 6455 accept key equals Base64(SHA-1(key + GUID)) — Trigger:** The client challenge key `dGhlIHNhbXBsZSBub25jZQ==` is processed by the WebSocket handshake. **Observable signal:** The computed `Sec-WebSocket-Accept` value equals the RFC 6455 example `s3pPLMBiTxaQ9kYGzzhZRbK+xOo=`. **Blast radius:** A wrong GUID, digest algorithm, or Base64 encoding makes every compliant client reject the upgrade with a protocol error. **Decision/containment rule:** Concatenate the exact ASCII key and the fixed magic GUID, hash with SHA-1, and Base64-encode the 20-byte digest. Proof: [`../examples/12-websocket-framing.test.ts`](../examples/12-websocket-framing.test.ts) › `"correctly calculates the Sec-WebSocket-Accept key per RFC 6455 spec example"` — asserts the computed accept value is `s3pPLMBiTxaQ9kYGzzhZRbK+xOo=`.
- **Masked text frame round-trips FIN, opcode, mask flag, and UTF-8 payload — Trigger:** A client encodes `Hello Zero-to-One WebSockets!` as a final masked text frame and the server parses the wire bytes. **Observable signal:** The parser reports `fin === true`, `opcode === 1`, `masked === true`, and the unmasked UTF-8 payload equals the original message. **Blast radius:** Dropping the mask key, reading the wrong length tier, or applying the mask twice corrupts every client message and breaks proxy poisoning defenses. **Decision/containment rule:** Set FIN and opcode in byte 0, set MASK and length code in byte 1, include the 4-byte mask key before the payload, and XOR the payload with the repeating key on decode. Proof: [`../examples/12-websocket-framing.test.ts`](../examples/12-websocket-framing.test.ts) › `"encodes and decodes masked text frame from client"` — asserts the parsed frame flags and payload equal the original text.
- **XOR masking is an involution for arbitrary payloads and 4-byte keys — Trigger:** Property-based arbitrary payloads of length 0..500 are masked with an arbitrary 4-byte key and masked again with the same key. **Observable signal:** The second masking restores the exact original byte array for every generated case. **Blast radius:** If the mask index is not taken modulo 4 or if the key length is not exactly 4, unmasking fails and payloads are silently corrupted. **Decision/containment rule:** Require a 4-byte key and compute `output[i] = payload[i] XOR key[i mod 4]` for every byte; symmetry guarantees decode equals encode. Proof: [`../examples/12-websocket-framing.test.ts`](../examples/12-websocket-framing.test.ts) › `"property test: XOR masking is an involution (masking twice yields original bytes)"` — asserts masking an arbitrary payload twice with the same 4-byte mask yields bytes deep-equal to the original.

## Continuity

- **Previous module:** [Module 11: QUIC Transport, HTTP/3 Architecture & Non-Blocking Streams](11-quic-and-http-3.md) establishes independent transport streams and HTTP/3 framing that long-lived and streaming RPC patterns build on.
- **Next module:** [Module 13: Edge Architecture: L4/L7 Load Balancing, CDNs & NAT Mechanics](13-load-balancing-cdn-nat.md) moves from application protocols to the edge tiers that terminate, balance, and cache them.
- **Study path:** Stop 5 of 6 (QUIC, Real-Time & Edge) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-packet-foundations-to-linux-operations).
- **Cross-track ownership:** [architecture/system-design · Module 03 §4: Real-Time Client-Server Transport Composition](../../system-design/modules/03-networking-edge-and-cdn-composition.md#4-real-time-client-server-transport-composition) owns SSE/WebSocket/WebRTC transport-selection composition at the edge; this track owns RFC 6455 wire framing/masking, HTTP/2 WebSocket bootstrapping, gRPC length-prefixed/trailing-status framing, and SSE wire format.

## Interview Drill

<details><summary>1. Why does the WebSocket specification (RFC 6455) strictly require client-to-server frames to be masked, while server-to-client frames remain unmasked?</summary>

**Preventing Proxy Cache Poisoning Attacks.**

- If client frames were unmasked, malicious JavaScript running in a browser could open a WebSocket to an attacker's domain and transmit a payload carefully crafted to mimic an HTTP/1.1 GET request (`GET /target.html HTTP/1.1`).
- If an intermediate transparent corporate proxy or caching firewall inspected the link, it could misinterpret the byte stream as a valid HTTP pipelined request. The proxy would then cache the server's reply against `/target.html`, poisoning the cache and serving attacker content to other users on the network.
- **The XOR Masking Solution**: By forcing the client browser to XOR-mask every payload byte with a randomized 4-byte key generated per frame, the bytes on the wire appear as completely randomized entropy. No intermediate proxy can recognize patterns or misinterpret the stream as HTTP commands.
- Masking from server to client is unnecessary because clients do not act as transparent proxies to other downstream users.
- Ref: RFC 6455 Section 5.3; Huang et al., "Talking to Computers in Their Own Language: Vulnerabilities in Network Intermediaries".

</details>

<details><summary>2. What is the gRPC Layer 4 load balancing problem, and how do client-side load balancing and Envoy proxies resolve it?</summary>

**HTTP/2 Long-Lived Connection Pinning.**

- gRPC uses HTTP/2, multiplexing hundreds of RPC calls over a **single long-lived TCP connection**.
- Layer 4 (L4) load balancers operate at the TCP layer. When a client connects, the L4 balancer assigns the TCP connection to a single backend pod. All subsequent RPC requests transmitted by that client traverse that exact same connection and land on the same pod.
- This creates severe load imbalance: one backend pod becomes saturated and crashes while other pods remain idle.
- **Solutions**:
  1. **Layer 7 (L7) Proxy (e.g., Envoy)**: The proxy terminates the client's HTTP/2 connection, inspects individual gRPC request frames, and balances individual streams across backend pods.
  2. **Client-Side Load Balancing**: The gRPC client queries a DNS headless service or service discovery registry, discovers all backend pod IPs, opens connections to each pod, and balances calls locally using an internal round-robin picker.
- Ref: gRPC Documentation ("Load Balancing in gRPC"); Envoy Proxy Architecture.

</details>

<details><summary>3. How does the cryptographic handshake in RFC 6455 prove that a server actually understands the WebSocket protocol?</summary>

**The Sec-WebSocket-Key / Accept Verification.**

- The client generates a random 16-byte base64-encoded string and passes it in the `Sec-WebSocket-Key` header.
- If a server is just a standard HTTP server or misconfigured proxy that blindly echoes headers, it cannot complete the handshake.
- The specification dictates that a compliant WebSocket server MUST:
  1. Take the client's key string.
  2. Append the globally fixed magic GUID: `258EAFA5-E914-47DA-95CA-C5AB0DC85B11`.
  3. Compute the SHA-1 cryptographic hash of the combined string.
  4. Base64-encode the resulting binary hash and return it in `Sec-WebSocket-Accept`.
- The client verifies this computation. Only a server explicitly written to implement RFC 6455 will produce the correct hash, preventing accidental protocol confusion on misconfigured endpoints.
- Ref: RFC 6455 Section 1.3.

</details>

<details><summary>4. Why are gRPC status codes (`grpc-status`) delivered in HTTP/2 Trailing Headers rather than standard initial response headers?</summary>

**Deferred Status in Long-Running Streams.**

- In REST/JSON APIs, requests are short transactions where success or failure is known immediately, so the status code (`200` or `500`) is returned in the initial header block.
- gRPC supports **Streaming RPCs** (e.g., server streaming thousands of database rows or real-time event logs).
- The initial HTTP/2 `HEADERS` frame must be sent immediately to open the stream and start delivering data. The server returns HTTP status `200 OK`.
- If an error occurs 5 minutes into the transfer (e.g., database timeout on record 40,000), the initial headers have already been transmitted and cannot be modified.
- By placing `grpc-status` in the **HTTP/2 Trailing Headers** (the final `HEADERS` frame terminating the stream with `END_STREAM`), the server can deliver rich error codes (`UNAVAILABLE`, `DEADLINE_EXCEEDED`) and error messages at the conclusion of any streaming interaction.
- Ref: gRPC Over HTTP/2 Protocol Specification; RFC 9113.

</details>

<details><summary>5. Describe the architectural advantages of Server-Sent Events (SSE) over WebSockets for Large Language Model (LLM) token streaming.</summary>

**Simplicity, HTTP Infrastructure Compatibility, and Native Reconnection.**

1. **Unidirectional Match**: LLM token streaming is strictly unidirectional (prompt sent by client, tokens streamed from server to client); bidirectional WebSocket framing introduces unnecessary complexity.
2. **Standard HTTP/2 Compatibility**: SSE is standard HTTP (`text/event-stream`), so it natively traverses corporate firewalls, API gateways, load balancers, and authentication proxies without requiring protocol upgrades (`101 Switching Protocols`) or special proxy timeouts.
3. **Automatic Reconnection with State Resume**: The browser's native `EventSource` API automatically reconnects if the connection drops and sends the `Last-Event-ID` header, allowing the server to resume token delivery without application-layer reconnect logic.
4. **Header Compression**: Under HTTP/2, SSE benefits from HPACK header compression and native multiplexing over existing connection pools.

- Ref: W3C Server-Sent Events Recommendation; WHATWG HTML Standard Section 9.2.

</details>

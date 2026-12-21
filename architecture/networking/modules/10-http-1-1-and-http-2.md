# Module 10: HTTP Evolution: Semantic Standards, HTTP/1.1 Smuggling & HTTP/2 Binary Multiplexing

The Hypertext Transfer Protocol (HTTP) is the universal application layer of the World Wide Web, microservice architectures, and modern cloud APIs. In 2022, the IETF formalized a fundamental architectural demarcation by splitting the HTTP standard: **RFC 9110** defines core semantic invariants (methods, status codes, header processing, and content negotiation), decoupled from transport-specific wire framing specifications—**RFC 9112** for HTTP/1.1, **RFC 9113** for HTTP/2, and **RFC 9114** for HTTP/3. This module examines the text framing of HTTP/1.1, HTTP Request Smuggling vulnerabilities (CL.TE and TE.CL), the binary frame architecture of HTTP/2, HPACK header compression, stream prioritization, the Rapid Reset attack (CVE-2023-44487), and the structural TCP Head-of-Line blocking bottleneck.

---

## 1. Specification Architecture: Semantics vs. Wire Framing

Prior to 2022, HTTP specifications intertwined application semantics (e.g., what a `POST` method means) with ASCII wire serialization (e.g., carriage-return line-feeds). The modern IETF standard cleanly segregates these concerns:

```mermaid
graph TD
    Semantics["RFC 9110: HTTP Semantics<br/>(Methods: GET, POST, PUT; Status Codes: 200, 404, 500; Caching rules; Headers)"]

    Semantics --> H1["RFC 9112: HTTP/1.1 Framing<br/>- ASCII text-based<br/>- CRLF delimiters<br/>- Chunked Transfer Encoding<br/>- 1 request per TCP socket at a time"]
    Semantics --> H2["RFC 9113: HTTP/2 Framing<br/>- Binary frame-based<br/>- Stream multiplexing over 1 TCP socket<br/>- HPACK compression (RFC 7541)<br/>- Flow control per stream"]
    Semantics --> H3["RFC 9114: HTTP/3 Framing<br/>- Binary frame-based over QUIC (UDP)<br/>- QPACK compression (RFC 9204)<br/>- Independent transport streams"]
```

Regardless of whether an endpoint communicates over plaintext HTTP/1.1, binary HTTP/2, or UDP-encapsulated HTTP/3, the higher-level application contract—headers, cookies, status codes, and idempotency guarantees—remains semantically identical.

### HTTP Method Semantics, Status Classes & URI Taxonomy (RFC 9110 / RFC 3986)

RFC 9110 defines **safe** (does not modify application state) and **idempotent** (replaying the request has the same intended effect as sending it once) as separate properties. Every safe method is also idempotent (RFC 9110 §9.2.2), but not every idempotent method is safe. Retry safety depends on idempotence, not on safety, and a retried request is only safe to repeat automatically when the method is idempotent or the client supplies an idempotency contract. Idempotence constrains the **intended effect**, not the response status: a repeated `DELETE` may return `204` then `404`, and a repeated `PUT` may return `200` then `409`/`412` under conditional headers, while the intended effect is unchanged. PATCH is neither safe nor idempotent by specification; it becomes conditionally idempotent only when the patch document itself is idempotent (RFC 5789).

| Method | Safe | Idempotent | Typical semantics |
| :-- | :-: | :-: | :-- |
| `GET`, `HEAD`, `OPTIONS` | Yes | Yes | Read or metadata retrieval; must not mutate application state |
| `TRACE` | Yes | Yes | Diagnostic loopback of the request; usually disabled on production servers |
| `PUT` | No | Yes | Replace a known resource state; repeated identical requests converge |
| `DELETE` | No | Yes | Remove a resource; repeated deletes converge to absent, status may differ |
| `POST` | No | No | Create or process; repeated requests may create duplicates unless an idempotency key is enforced |
| `PATCH` | No | No by spec | Partial update; idempotent only if the patch semantics are idempotent and the contract says so |
| `CONNECT` | No | No | Establish a tunnel through an intermediary (for example TLS via `CONNECT host:443`); retrying establishes a new tunnel |

Status codes are grouped by class: `1xx` informational, `2xx` success (e.g., `200 OK`, `201 Created`, `204 No Content`), `3xx` redirection (`301`/`302` may rewrite `POST` to `GET` historically, while `307`/`308` must preserve method and body; `304 Not Modified` is cache validation), `4xx` client errors (`400 Bad Request`, `401 Unauthorized` requires authentication/challenge, `403 Forbidden` is authenticated-but-denied, `404 Not Found`, `409 Conflict`, `422 Unprocessable Content` semantic validation failure, `429 Too Many Requests` with `Retry-After`), and `5xx` server errors (`500`, `502`, `503`). Application error envelopes and retry contracts are composed in [`system-design` Module 04](../../system-design/modules/04-api-design-data-modeling-and-id-generation.md).

For identifiers, RFC 3986 defines a **URI** as the generic syntax for identifying a resource; a **URL** also provides a means of locating the resource, and a **URN** names the resource without asserting location. These are informal functional/scheme classifications, not formal mutually exclusive subtypes: every URL is a URI, not every URI is a URL, and the categories can overlap depending on use. Examples: `https://example.com/docs#intro` is a URL (and URI), `urn:isbn:0451450523` is a URN, and a scheme's role can be argued from how it is used. An API endpoint is the pair `(HTTP method, URI template)` rather than a bare path string.

### Cross-Origin Resource Sharing (CORS) on the Wire & Preflight Handshake

A critical application-layer boundary enforced by modern web browsers is the **Same-Origin Policy (SOP)**: client-side JavaScript executing in origin A (`https://app.example.com:443`) is strictly prohibited from reading HTTP responses from origin B (`https://api.example.com:443`) unless origin B explicitly permits it via **Cross-Origin Resource Sharing (CORS)** headers.

Two origins are identical if and only if their **Scheme**, **Host**, and **Port** tuples match exactly. For cross-origin requests, browsers categorize operations into **Simple Requests** and **Preflighted Requests**:

1. **Simple Requests**: Standard `GET`, `HEAD`, or `POST` requests carrying only basic headers (`Accept`, `Accept-Language`, `Content-Language`) and simple content types (`text/plain`, `multipart/form-data`, `application/x-www-form-urlencoded`). The browser sends the request immediately with an `Origin: https://app.example.com` header. If the response lacks `Access-Control-Allow-Origin`, the browser suppresses the response from JavaScript.
2. **Preflighted Requests**: Any request that mutates state with non-simple verbs (`PUT`, `DELETE`, `PATCH`), carries custom application headers (`Authorization`, `X-Custom-Header`), or transmits JSON payloads (`Content-Type: application/json`).

```mermaid
sequenceDiagram
    autonumber
    participant Browser as Browser (Origin: https://app.dev)
    participant Server as API Server (api.example.com)
    Note over Browser,Server: 1. Preflight OPTIONS Handshake
    Browser->>Server: OPTIONS /v1/users HTTP/1.1<br/>Origin: https://app.dev<br/>Access-Control-Request-Method: POST<br/>Access-Control-Request-Headers: authorization, content-type
    Server->>Browser: HTTP/1.1 204 No Content<br/>Access-Control-Allow-Origin: https://app.dev<br/>Access-Control-Allow-Methods: GET, POST, OPTIONS<br/>Access-Control-Allow-Headers: Authorization, Content-Type<br/>Access-Control-Max-Age: 86400
    Note over Browser: Preflight Approved & Cached (86400s)
    Note over Browser,Server: 2. Actual Data Transmission
    Browser->>Server: POST /v1/users HTTP/1.1<br/>Origin: https://app.dev<br/>Authorization: Bearer eyJ...<br/>Content-Type: application/json<br/><br/>{"username": "admin"}
    Server->>Browser: HTTP/1.1 201 Created<br/>Access-Control-Allow-Origin: https://app.dev<br/><br/>{"id": 42}
```

```bash
# Debugging CORS preflight headers directly via CLI
curl -i -X OPTIONS https://api.example.com/v1/users \
  -H "Origin: https://app.dev" \
  -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: Authorization, Content-Type"
```

> [!WARNING]
> **Production Pitfall: Wildcard Origin with Credentials** A common production error occurs when configuring CORS for authenticated single-page applications: returning `Access-Control-Allow-Origin: *` alongside `Access-Control-Allow-Credentials: true`. The W3C Fetch standard explicitly mandates that browsers **must reject** any response where credentials (cookies, HTTP basic auth, TLS client certs) are permitted if the origin is a wildcard `*`. The server must dynamically reflect the exact incoming `Origin` header (after verifying it against an internal allowlist) in `Access-Control-Allow-Origin` and append `Vary: Origin` to ensure downstream HTTP caches do not serve cached responses across different client origins.

---

## 2. HTTP/1.1 Wire Mechanics: Chunked Transfer & Pipelining

HTTP/1.1 (RFC 9112) is an ASCII-delimited, human-readable text protocol. A message consists of a start line, followed by header fields separated by CRLF (`\r\n`), an empty line (`\r\n`), and an optional message body.

```http
GET /api/users?page=1 HTTP/1.1\r\n
Host: api.example.com\r\n
User-Agent: curl/8.4.0\r\n
Accept: application/json\r\n
Connection: keep-alive\r\n
\r\n
```

### Chunked Transfer Encoding

When a web server generates dynamic content on the fly (e.g., streaming a large database query or video segment), it does not know the final payload size in advance and cannot supply a `Content-Length` header. HTTP/1.1 resolves this via **Chunked Transfer Encoding (`Transfer-Encoding: chunked`)**:

```http
HTTP/1.1 200 OK\r\n
Content-Type: text/plain\r\n
Transfer-Encoding: chunked\r\n
\r\n
7\r\n
Mozilla\r\n
9\r\n
Developer\r\n
7\r\n
Network\r\n
0\r\n
\r\n
```

- Each chunk begins with the **hexadecimal size** of the chunk payload, followed by `\r\n`.
- The chunk data follows, terminated by `\r\n`.
- Transmission terminates with a **terminal chunk of size zero (`0\r\n`)**, followed by optional trailing headers and a final `\r\n`.

Implementation: [`../examples/lib/10-http-framing.ts`](../examples/lib/10-http-framing.ts) exports `parseChunkedBody`, `encodeHTTP2FrameHeader`, `parseHTTP2FrameHeader`, and `HpackDynamicTable`.

<!-- algorithm: HTTP_CHUNKED_DECODE lib=../examples/lib/10-http-framing.ts#parseChunkedBody -->

```text
HTTP_CHUNKED_DECODE(buffer)
  // invariant: each iteration consumes exactly one hex size line, that many payload bytes, and the CRLF after the chunk; a zero size terminates the loop
  1 offset <- 0; chunks <- empty list
  2 while offset < length(buffer) do
  3   crlf <- find(buffer, "\r\n", offset)
  4   if crlf = -1 then break
  5   size_text <- ascii(buffer[offset .. crlf - 1])
  6   chunk_size <- parse_hex_int(size_text)
  7   if chunk_size is invalid then return ERROR
  8   offset <- crlf + 2
  9   if chunk_size = 0 then break
  10   append buffer[offset .. offset + chunk_size - 1] to chunks
  11   offset <- offset + chunk_size + 2
  12 end while
  13 return concatenate(chunks)
```

**Complexity:** $O(B)$ over $B$ input bytes (linear scan plus one concatenation).

**Optimizations:** Parsing each chunk size line only up to the next CRLF avoids splitting the whole message eagerly; collecting byte slices and concatenating once avoids quadratic buffer growth. The trade-off is that the parser is permissive about missing trailing CRLFs and does not reject conflicting `Content-Length` headers, which request-smuggling defenses must enforce before decoding a chunked body.

### The Pipelining Failure

HTTP/1.1 supports **Keep-Alive Persistent Connections**, allowing multiple consecutive requests over a single TCP socket. To improve throughput, HTTP/1.1 proposed **Pipelining**: sending requests 1, 2, and 3 back-to-back without waiting for response 1.

- **The Failure Mode**: The specification strictly mandates that responses MUST be returned in the exact chronological order of requests (**FIFO Order**). If request 1 takes 5 seconds to query a slow database, while requests 2 and 3 require 2 milliseconds, response 2 and 3 MUST be held in server memory until response 1 finishes.
- Furthermore, buggy intermediate enterprise proxies frequently corrupted pipelined socket boundaries, mixing responses between distinct users. As a result, pipelining was universally disabled across all major browsers.

---

## 3. HTTP Request Smuggling: CL.TE & TE.CL Attacks

In modern cloud architectures, a client connects to a **Front-End Reverse Proxy** (e.g., Cloudflare, AWS ALB, Nginx), which proxies requests over shared, persistent backend TCP connections to an **Application Server** (e.g., Node.js, Python Gunicorn, Java Netty).

**HTTP Request Smuggling** occurs when the front-end proxy and backend server interpret ambiguous request framing boundaries differently.

```mermaid
sequenceDiagram
    participant Attacker as "Attacker"
    participant Front as "Front-End Proxy (Uses Content-Length)"
    participant Back as "Backend Server (Uses Transfer-Encoding)"
    participant Victim as "Victim User"

    Note over Attacker: Smuggled Request Packet:<br/>Content-Length: 13<br/>Transfer-Encoding: chunked<br/>Payload: 0\r\n\r\nGPOST /admin...
    Attacker->>Front: Transmit Malicious Request
    Note over Front: Front-end reads 13 bytes according to Content-Length.<br/>Forwards entire block to Backend over shared socket.
    Front->>Back: Forward Packet
    Note over Back: Backend prioritizes Transfer-Encoding!<br/>Reads '0\r\n\r\n' as end of Request 1!<br/>LEAVES 'GPOST /admin...' BUFFERED IN SOCKET!

    Victim->>Front: Normal Request: GET /index.html
    Front->>Back: Forward: GET /index.html on shared socket
    Note over Back: Backend prepends leftover buffer!<br/>Executes: GPOST /admin...GET /index.html<br/>VICTIM HIJACKED OR CREDENTIALS STOLEN!
```

### The Two Classic Desynchronization Vectors

1. **CL.TE (Front-end uses `Content-Length`, Backend uses `Transfer-Encoding`)**: The attacker provides both headers. The front-end proxy routes the request based on the long `Content-Length`. The backend prioritizes `Transfer-Encoding: chunked`, encounters the terminal chunk `0\r\n\r\n` early, and treats the remaining payload bytes as the start of the _next_ pipelined request on the shared socket.
2. **TE.CL (Front-end uses `Transfer-Encoding`, Backend uses `Content-Length`)**: The attacker obfuscates the `Transfer-Encoding` header (e.g., `Transfer-Encoding: xchunked` or `Transfer-Encoding: [tab]chunked`). The front-end accepts the chunked encoding, while the backend fails to parse it, falls back to `Content-Length`, and leaves the trailing chunk body buffered in the socket queue.

### Impact & Hardening

- **Impact**: Attackers can hijack subsequent users' requests, capture session authentication cookies, bypass IP allowlists, or poison web cache proxies globally.
- **Defensive Hardening**:
  - RFC 9112 Section 6.1 explicitly mandates: _If a message arrives with both `Content-Length` and `Transfer-Encoding`, the server MUST reject it with `400 Bad Request` or strip the `Content-Length`._
  - Modern runtimes (including Node.js `llhttp`) enforce strict parsing rules. The dangerous flag `--insecure-http-parser` disables this protection and MUST never be enabled in production.
  - End-to-end HTTP/2 eliminates smuggling because binary frames have unambiguous lengths.

---

## 4. HTTP/2 Binary Framing & Multiplexing (RFC 9113)

HTTP/2 replaces textual parsing with a strict **Binary Framing Layer**. Every transmission over an HTTP/2 connection is divided into discrete, binary-encoded frames.

```
HTTP/2 Frame Layout (Fixed 9-Byte Header + Variable Payload):
 0                   1                   2                   3
 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1 2 3 4 5 6 7 8 9 0 1
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                 Length (24 bits)              |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|   Type (8)    |   Flags (8)   |R|      Stream Identifier (31) |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
|                     Frame Payload (0...Length)                |
+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+-+
```

### The 9-Byte Frame Header Breakdown

1. **Length (24 bits)**: The length of the frame payload (excluding the 9-byte header). Maximum default payload is $2^{14} = 16,384\text{ bytes}$ (expandable to $16\text{ MB}$ via `SETTINGS_MAX_FRAME_SIZE`).
2. **Type (8 bits)**: The functional discriminator of the frame:
   - `0x00` (`DATA`): Carries application body payloads.
   - `0x01` (`HEADERS`): Carries compressed request/response metadata.
   - `0x02` (`PRIORITY`): Stream dependency guidance (deprecated in favor of RFC 9218).
   - `0x03` (`RST_STREAM`): Abruptly cancels an individual stream.
   - `0x04` (`SETTINGS`): Negotiates connection configuration parameters.
   - `0x05` (`PUSH_PROMISE`): Server push notification (widely disabled).
   - `0x06` (`PING`): Round-trip heartbeat and latency measurement.
   - `0x07` (`GOAWAY`): Initiates graceful connection teardown.
   - `0x08` (`WINDOW_UPDATE`): Credit-based flow control adjustment.
   - `0x09` (`CONTINUATION`): Extends oversized header blocks.
3. **Flags (8 bits)**: Context-dependent flags:
   - `END_STREAM` (`0x01`): Signals that this frame is the final transmission for the stream.
   - `END_HEADERS` (`0x04`): Signals the end of a header block.
   - `ACK` (`0x01` on SETTINGS/PING): Confirms receipt of settings or ping.
4. **Stream Identifier (31 bits)**:
   - `0x00`: Reserved strictly for connection-level control frames (SETTINGS, PING, GOAWAY).
   - **Odd Numbers (1, 3, 5...)**: Client-initiated streams.
   - **Even Numbers (2, 4, 6...)**: Server-initiated streams (Server Push).

---

<!-- algorithm: HTTP2_FRAME_HEADER lib=../examples/lib/10-http-framing.ts#parseHTTP2FrameHeader -->

```text
HTTP2_FRAME_HEADER(buffer)
  // invariant: header parse reads exactly 9 bytes and masks the reserved MSB of Stream Identifier so only the 31-bit ID is returned
  1 if length(buffer) < 9 then return ERROR "truncated HTTP/2 frame header"
  2 length <- (buffer[0] << 16) | (buffer[1] << 8) | buffer[2]
  3 type <- buffer[3]
  4 flags <- buffer[4]
  5 stream_id <- read_u32_be(buffer, 5) bitwise_and 0x7fffffff
  6 return (length, type, flags, stream_id)
```

**Complexity:** $O(1)$ time and $O(1)$ space (fixed 9-byte header decode).

**Optimizations:** Decoding the 24-bit length from three byte shifts and masking the 31-bit stream ID in one word read avoids variable-length parsing and lets a receiver read frame boundaries before copying payload. The trade-off is that the 9-byte parse must be paired with a buffered byte stream because a frame payload can span many TCP segments.

## 5. Full-Duplex Multiplexing & Stream States

In HTTP/2, a single TCP connection hosts dozens or hundreds of concurrent, bidirectional **Streams**. A stream is an independent, bidirectional sequence of frames exchanged between client and server.

```mermaid
graph TD
    subgraph "Single Shared TCP Connection"
        F1["Stream 1: HEADERS (GET /index.html)"]
        F2["Stream 3: HEADERS (GET /style.css)"]
        F3["Stream 1: DATA (HTML Payload part 1)"]
        F4["Stream 3: DATA (CSS Payload) [END_STREAM]"]
        F5["Stream 5: HEADERS (GET /api/data)"]
        F6["Stream 1: DATA (HTML Payload part 2) [END_STREAM]"]
    end
```

Frames from distinct streams are interleaved over the wire without blocking one another, completely eliminating application-level Head-of-Line blocking.

### The Stream State Lifecycle

```
                           +--------+
                   send PP |        | recv PP
                  ==> o <==|  idle  |==> o <==
                 /         |        |         \
                /          +--------+          \
               /                                \
              v                                  v
        +----------+                        +----------+
        |          |                        |          |
        | reserved |                        | reserved |
        | (local)  |                        | (remote) |
        |          |                        |          |
        +----------+                        +----------+
               \                                /
                \          +--------+          /
                 \         |        |         /
                  v        |  open  |        v
               send H ==> o|        |o <== recv H
                           +--------+
```

- A stream transitions from `idle` to `open` upon transmitting or receiving a `HEADERS` frame.
- It enters `half-closed` when one side sets the `END_STREAM` flag.
- It enters `closed` when both sides have asserted `END_STREAM` or an endpoint sends `RST_STREAM`.

---

## 6. HPACK: Header Compression (RFC 7541)

In HTTP/1.1, clients repeatedly transmit identical strings of headers (`User-Agent`, `Cookie`, `Authorization`, `Accept`) on every request, wasting kilobytes of bandwidth. Applying standard gzip/deflate compression directly to encrypted HTTP headers leads to the **CRIME (Compression Ratio Info-leak Made Easy)** attack: an attacker observing compressed TLS length changes can deduce the exact bytes of secret session cookies.

**HPACK (RFC 7541)** was engineered to provide high-ratio compression without side-channel leaks:

```mermaid
graph LR
    subgraph "HPACK Decoding Architecture"
        Input["Compressed Wire Bytes"] --> TypeCheck{"Integer / String Parsing"}

        TypeCheck -->|Static Index 1-61| Static["Static Table (61 immutable entries)<br/>e.g., Index 2 = :method: GET"]
        TypeCheck -->|Dynamic Index > 61| Dynamic["Dynamic Table (Sliding Window FIFO)<br/>e.g., Index 62 = cookie: session_id=..."]
        TypeCheck -->|Literal + Huffman| Huffman["Static Canonical Huffman Decoder"]

        Static --> Output["Decoded Header: :method: GET"]
        Dynamic --> Output
        Huffman --> Output
    end
```

### The 3 HPACK Pillars

1. **Static Table (61 Immutable Entries)**: Hard-coded in RFC 7541 for the most common HTTP headers (e.g., Index 2 is `:method: GET`, Index 8 is `:status: 200`, Index 14 is `:status: 500`). Transmitting `:method: GET` over the wire takes exactly **1 byte** (`0x82`).
2. **Dynamic Table (Sliding-Window FIFO Cache)**: As new headers are exchanged (e.g., `authorization: Bearer xyz`), they are added to an in-memory dynamic table shared across the connection. Subsequent requests reference that header by integer index, shrinking 1,000-byte authorization headers into a single 2-byte integer.
3. **Static Canonical Huffman Coding**: Strings that are not indexed are encoded using a precomputed, static Huffman code tree based on global character frequencies across the web, reducing text size by approximately 30%.

![HTTP/2 HPACK Header Compression Static Table, Dynamic Ring Table, and Huffman Animation](../assets/10-hpack-header-compression-animated.svg)

_Step-by-step mechanics:_ (1) Common fields hit the 61-entry immutable Static Table (e.g., `:method: GET` → index `2` → `0x82`, `1` byte). (2) Novel literals such as `authorization: Bearer ...` use Static Canonical Huffman encoding (immune to CRIME adaptive compression leaks) and insert at Dynamic Table head index `62`. (3) Subsequent requests reference index `62` (`0xBE`) in `1` byte while older tail entries evict FIFO when exceeding `SETTINGS_HEADER_TABLE_SIZE`.

---

<!-- algorithm: HPACK_DYNAMIC_TABLE lib=../examples/lib/10-http-framing.ts#HpackDynamicTable -->

```text
HPACK_DYNAMIC_TABLE(table, name, value)
  // invariant: sum of (name bytes + value bytes + 32) over retained entries never exceeds maxSizeBytes; newest entry is at index 62
  1 entry_size <- utf8_byte_length(name) + utf8_byte_length(value) + 32
  2 while table.current_size_bytes + entry_size > table.max_size_bytes and length(table.entries) > 0 do
  3   evicted <- remove_last(table.entries)  // FIFO: oldest entry sits at the tail
  4   table.current_size_bytes <- table.current_size_bytes - (utf8_byte_length(evicted.name) + utf8_byte_length(evicted.value) + 32)
  5 end while
  6 prepend (name, value) to table.entries
  7 table.current_size_bytes <- table.current_size_bytes + entry_size
  8 return table
```

**Complexity:** Amortized $O(1)$ per insertion; each entry is inserted and evicted at most once, and lookup by index is $O(1)$.

**Optimizations:** Storing newest entries at the head makes dynamic index 62 a constant-offset array lookup while eviction pops the tail; accounting size on insert and evict avoids scanning entries to compute table size. The trade-off is that the dynamic table is connection-wide mutable state, so a dropped stream that inserted an entry must be synchronized before another stream can reference it — the pressure that QPACK later removes by moving updates onto a dedicated encoder stream.

## 7. The Rapid Reset Attack (CVE-2023-44487)

In October 2023, cloud providers (Google, Cloudflare, AWS) disclosed the largest Distributed Denial of Service (DDoS) attack in Internet history, peaking at **398 million requests per second**. The attack exploited an architectural blind spot in the HTTP/2 protocol specification known as **Rapid Reset (CVE-2023-44487)**.

```mermaid
sequenceDiagram
    participant Attacker as "Attacker (Client)"
    participant Server as "Target HTTP/2 Server"

    loop Rapid Reset Loop (Millions of times per second)
        Attacker->>Server: 1. Send HEADERS (Stream 1, GET /costly-query)
        Note over Server: Allocates stream state in memory!<br/>Dispatches expensive database query!
        Attacker->>Server: 2. Send RST_STREAM (Stream 1, CANCEL)
        Note over Server: Resets stream state. Active stream count returns to 0!
        Attacker->>Server: 3. Send HEADERS (Stream 3)
        Attacker->>Server: 4. Send RST_STREAM (Stream 3)
    end
    Note over Server: CPU & Memory Exhaustion: Server Crashes!
```

### The Mechanism of the Exploit

- HTTP/2 servers enforce `SETTINGS_MAX_CONCURRENT_STREAMS` (typically 100) to prevent memory exhaustion.
- The attacker transmits a `HEADERS` frame initiating a stream, which forces the server to allocate internal data structures, parse HPACK headers, and dispatch backend application tasks.
- **Immediately afterward (in the exact same TCP packet)**, the attacker sends a `RST_STREAM` frame with error code `CANCEL`.
- Because `RST_STREAM` closes the stream instantly, the server decrements its active stream counter back to zero.
- **The Vulnerability**: The server spent expensive CPU and memory allocating and processing the request, but the active stream count never crossed the 100-stream limit. The attacker blasted millions of requests without hitting any connection concurrency throttle.
- **Mitigation**: Modern HTTP/2 servers (including Node.js, Envoy, and Nginx) enforce **RST_STREAM rate limits**: if a client resets more than a specific ratio of streams per second, the server terminates the TCP connection with a `GOAWAY` frame.

---

## 8. The Architectural Limitation: TCP Head-of-Line Blocking

While HTTP/2 successfully solved _application-layer_ Head-of-Line blocking by multiplexing multiple streams over a single connection, it created an unavoidable **transport-layer Head-of-Line blocking vulnerability**:

```
TCP Byte Stream (Carrying 50 HTTP/2 Streams Multiplexed):
[ Frame S1 ] [ Frame S2 ] [ Frame S3 (DROPPED!) ] [ Frame S4 ] [ Frame S5 ]
                                  │
                                  ▼
TCP Receiver Buffer: BLOCKS ALL STREAMS! (Streams 4 and 5 must wait for retransmit of S3)
```

- TCP guarantees an **in-order, contiguous byte stream**.
- If a single packet carrying a frame for Stream 3 is dropped due to Wi-Fi jitter or congestion, the receiver's operating system kernel **buffers all subsequent packets (Streams 4, 5, 6...) in the TCP receive queue**.
- The kernel will NOT deliver any bytes to the user-space HTTP/2 parser until the missing packet for Stream 3 is retransmitted and acknowledged.
- **The Paradox**: On lossy networks (e.g., mobile 4G/5G with 2% packet loss), HTTP/2 frequently exhibits **worse latency than HTTP/1.1** (where 6 independent TCP connections isolate packet drops to a single request).
- Resolving this physical limitation required abandoning TCP entirely and engineering a new transport protocol over UDP: **QUIC and HTTP/3**.

---

## 9. Then vs. Now: Web Transport Protocol Evolution

| Dimension | Legacy Practice (Then) | Modern Architecture (Now) | Rationale for Transition |
| :-- | :-- | :-- | :-- |
| **Framing** | Human-readable ASCII text lines delimited by `\r\n`. | Strict 9-byte binary frame header with typed payloads. | Binary parsing is vastly faster and eliminates text-delimited smuggling ambiguities. |
| **Multiplexing** | One request at a time per TCP socket; failed pipelining. | True full-duplex stream multiplexing over a single connection. | Eliminates TCP connection setup latency and reduces server socket memory footprints. |
| **Header Overhead** | Redundant text headers repeated across every HTTP request. | HPACK (RFC 7541) static table + dynamic sliding-window compression. | Reduces header bandwidth overhead by 85% to 90% without CRIME side-channel vulnerabilities. |
| **Stream Control** | None; closing a request requires closing the physical TCP socket. | In-flight stream cancellation via `RST_STREAM` frames. | Allows clients to cancel image or video downloads immediately when users scroll past. |
| **Transport Dependency** | Strictly tied to TCP transport in-order byte stream. | Migrating to QUIC/UDP (HTTP/3) to eliminate transport HOL blocking. | Resolves multi-stream stalling caused by single-packet drops on modern mobile links. |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: HTTP/2-to-HTTP/1.1 Downgrade Reintroduces Request Smuggling**

- **Naive assumption / failure mode:** An edge proxy terminates HTTP/2 and assumes that downgrading to HTTP/1.1 for legacy backends preserves unambiguous framing because the client spoke binary HTTP/2.
- **Mechanism and observable signal:** The proxy maps HTTP/2 pseudo-headers into HTTP/1.1 headers, and if it forwards both `Transfer-Encoding` and `Content-Length` or accepts ambiguous header names, the backend picks a different delimiter than the proxy; subsequent requests on the reused upstream connection are desynchronized, showing up as unexplained 400 responses or misrouted responses for other users.
- **Production practice and trade-off:** Normalize and reject messages with conflicting framing headers at the proxy, strip or reconstruct hop-by-hop headers during translation, and prefer end-to-end HTTP/2 where possible; strict translation breaks noncompliant clients and legacy backends unless they are upgraded alongside the edge policy.

**Case 2: HPACK Dynamic Table Desynchronization After a Reset Stream**

- **Naive assumption / failure mode:** A receiver discards state for a reset HTTP/2 stream and assumes that skipping decoding of that stream's header block cannot affect future streams.
- **Mechanism and observable signal:** HPACK dynamic table insertions are connection-wide and ordered on the TCP stream; if a header block that inserted an entry is not processed, a later stream's reference resolves to the wrong table index or fails decompression, producing connection-level `COMPRESSION_ERROR` and tearing down all multiplexed streams.
- **Production practice and trade-off:** Always process HPACK state for every complete header block on the connection even when the associated stream is already closed or reset, and bound dynamic table size and concurrency; keeping connection-wide compression state preserves wire efficiency but couples stream lifetime to a single connection-level dependency.

**Case 3: Pipelined Responses Buffer Memory Behind One Slow Request**

- **Naive assumption / failure mode:** A server or proxy enables HTTP/1.1 pipelining to improve connection utilization, assuming responses can be generated as fast as requests queue.
- **Mechanism and observable signal:** FIFO ordering requires the server to buffer responses to fast requests until the slow first request completes; per-connection memory grows with queued pipelined responses, producing client timeouts or memory pressure on a few connections while CPU is idle.
- **Production practice and trade-off:** Disable HTTP/1.1 pipelining and let clients open separate connections or use HTTP/2 stream multiplexing, and cap per-connection buffered bytes; bounded buffering protects the server but causes clients to see connection resets or retries when they pipeline aggressively.

## Expert and Niche Boundary Cases

- **Chunked transfer decoding consumes hex sizes and terminal zero chunk — Trigger:** A chunked body contains `7\r\nMozilla\r\n9\r\nDeveloper\r\n0\r\n\r\n`. **Observable signal:** Parsing each size line yields exactly 7 bytes `Mozilla` and 9 bytes `Developer`, stops at the zero-size chunk, and returns the concatenated payload with no residual chunk framing. **Blast radius:** Misreading the CRLF after each chunk or failing to stop at size zero makes a smuggled suffix appear as body data or triggers parse errors on valid streamed responses. **Decision/containment rule:** Parse the hex size up to the next CRLF, require the exact chunk payload plus trailing CRLF, and terminate on size zero. Proof: [`../examples/10-http-framing-and-hpack.test.ts`](../examples/10-http-framing-and-hpack.test.ts) › `"correctly parses an HTTP/1.1 Chunked Transfer Encoding payload"` — asserts the assembled payload equals `MozillaDeveloper`.
- **HTTP/2 9-byte frame header round-trips length, type, flags, and 31-bit stream ID — Trigger:** A HEADERS frame with payload length 256, type `0x01`, flags `0x05`, and stream ID 3 is serialized to the 9-byte header and parsed back. **Observable signal:** The encoded header is exactly 9 bytes and parsing returns length 256, type 1, flags 5, and stream id 3 with the reserved bit excluded. **Blast radius:** A 24-bit length or 31-bit stream-id decoding error corrupts frame boundaries and demultiplexing for every stream on the connection. **Decision/containment rule:** Encode and decode the three-byte big-endian length, one-byte type, one-byte flags, and masked 31-bit stream ID in fixed positions. Proof: [`../examples/10-http-framing-and-hpack.test.ts`](../examples/10-http-framing-and-hpack.test.ts) › `"encodes and decodes an HTTP/2 9-byte frame header"` — asserts encoded length 9 and parsed `{ length: 256, type: 0x01, flags: 0x05, streamId: 3 }`.
- **HPACK static lookups plus dynamic table insertion at index 62 — Trigger:** A dynamic table configured to 256 bytes performs static lookups for `:method: GET` (index 2) and `:status: 200` (index 8), then inserts `x-custom-tenant: tenant-12345`. **Observable signal:** Static lookups return the exact immutable pairs, and the newly inserted pair is returned at dynamic index 62. **Blast radius:** Shifting the dynamic index base or mutating the static table breaks interoperability with every peer's HPACK decoder. **Decision/containment rule:** Index static entries 1..61 from the immutable table and dynamic entries starting at 62 from the newest-first table with capacity-bounded FIFO eviction. Proof: [`../examples/10-http-framing-and-hpack.test.ts`](../examples/10-http-framing-and-hpack.test.ts) › `"manages HPACK static lookups and dynamic table FIFO sliding-window insertion"` — asserts get(2) is `[':method','GET']`, get(8) is `[':status','200']`, and get(62) is the inserted custom header.

## Continuity

- **Previous module:** [Module 09: TLS 1.3 Wire Architecture, Handshake Mechanics & Post-Quantum Cryptography](09-tls-1-3-and-pki-on-the-wire.md) encrypts the transport records that carry HTTP/1.1 and HTTP/2 messages.
- **Next module:** [Module 11: QUIC Transport, HTTP/3 Architecture & Non-Blocking Streams](11-quic-and-http-3.md) replaces TCP's byte stream to remove the transport-layer head-of-line blocking identified here.
- **Study path:** Stop 4 of 6 (Naming, TLS & HTTP Framing) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-packet-foundations-to-linux-operations).
- **Cross-track ownership:** [architecture/system-design · Module 04 §1.3: API Error Contracts and Retry Semantics](../../system-design/modules/04-api-design-data-modeling-and-id-generation.md#13-api-error-contracts-and-retry-semantics) owns API contract design, error-envelope semantics, and safe retry policy; this track owns HTTP/1.1/2 framing, chunked encoding, request-smuggling mechanics, stream multiplexing, and HPACK compression.

## Interview Drill

<details><summary>1. Explain how an HTTP Request Smuggling (CL.TE) vulnerability occurs between a front-end reverse proxy and a backend server.</summary>

**Desynchronization of Message Delimiters.**

- In a CL.TE attack, the attacker crafts an HTTP/1.1 request containing BOTH a `Content-Length` header and a `Transfer-Encoding: chunked` header.
- The **Front-End Proxy** prioritizes `Content-Length`. It measures the full payload length declared in the header and forwards the entire packet across a persistent, reused TCP connection to the backend server.
- The **Backend Server** prioritizes `Transfer-Encoding: chunked`. It begins reading chunked frames, encounters the terminal zero-length chunk (`0\r\n\r\n`) early in the payload, and concludes that Request 1 is finished.
- The remaining bytes sent by the attacker (which the front-end thought belonged to Request 1) remain sitting in the backend socket's receive buffer.
- When an innocent next user sends a request across that same reused TCP connection, the backend server reads the leftover smuggled bytes as the start of the next request, executing the attacker's arbitrary command or stealing the victim's session tokens.
- Ref: RFC 9112 Section 6.1; PortSwigger Research, "HTTP Desync Attacks".

</details>

<details><summary>2. How does HPACK (RFC 7541) compress HTTP headers without introducing the CRIME side-channel security vulnerability?</summary>

**Deterministic Two-Table Lookups Over Entropy Compression.**

- The **CRIME attack** targeted general-purpose LZ77/Deflate compression algorithms. When an attacker-controlled query parameter is compressed in the same stream as a secret authentication cookie, identical byte sequences produce shorter compressed output, allowing an observer to brute-force cookies character-by-character based on packet length.
- **HPACK's Solution**: HPACK completely avoids sliding-window byte matching across arbitrary user strings. Instead, it relies on two deterministic tables:
  1. An immutable **Static Table** of 61 predefined header fields.
  2. A connection-specific **Dynamic Table** that caches exact `(name, value)` pairs previously observed.
  3. Literal strings not in the tables are encoded using a precomputed, static canonical **Huffman Table** that does not adapt dynamically to the payload contents. Because string representations are static and independent of adjacent secret values, length variations do not leak secret cookie content.
- Ref: RFC 7541 Section 1.1; Prado et al., "Cryptography: The CRIME Attack".

</details>

<details><summary>3. Describe the mechanics of the HTTP/2 Rapid Reset attack (CVE-2023-44487). Why did standard stream concurrency limits fail to protect servers?</summary>

**Zero-Duration Stream State Reset.**

- HTTP/2 implementations enforce `SETTINGS_MAX_CONCURRENT_STREAMS` (typically 100) to cap concurrent in-flight requests and prevent server memory saturation.
- Under Rapid Reset, the attacker transmits a `HEADERS` frame to open Stream $N$, forcing the server to parse headers, allocate stream context, and dispatch backend application tasks.
- In the exact same TCP packet, the attacker immediately follows with a `RST_STREAM` frame for Stream $N$ with error code `CANCEL`.
- Because `RST_STREAM` instantly transitions the stream state from `open` to `closed`, the server decrements its active stream counter back to zero.
- The attacker repeats this sequence continuously across millions of stream IDs. The server consumes enormous CPU and memory cycles constantly creating and tearing down requests, but because the active stream count never exceeds 1, the concurrency limit of 100 is never breached, causing the server to collapse.
- Ref: CVE-2023-44487; Cloudflare, Google, AWS Joint Security Advisory (Oct 2023).

</details>

<details><summary>4. What is the purpose of the 9-byte HTTP/2 frame header, and what is the significance of Stream Identifier `0x00`?</summary>

**Universal Frame Demuxing and Connection-Level Control.**

- Every HTTP/2 frame begins with a fixed 9-byte header:
  - 3 bytes (24 bits) for **Payload Length**.
  - 1 byte (8 bits) for **Frame Type** (DATA, HEADERS, SETTINGS, etc.).
  - 1 byte (8 bits) for **Flags** (`END_STREAM`, `END_HEADERS`, `ACK`).
  - 4 bytes (31 bits + 1 reserved bit) for the **Stream Identifier**.
- **Stream Identifier `0x00`**: Designates **Connection-Level Control**. Any frame with Stream ID 0 applies to the entire physical TCP connection as a whole rather than an individual application request. Frames that MUST use Stream ID 0 include `SETTINGS` (negotiating connection limits), `PING` (connection keepalive and RTT measurement), and `GOAWAY` (initiating graceful connection teardown).
- Ref: RFC 9113 Section 4.1; Belshe et al., "Hypertext Transfer Protocol Version 2 (HTTP/2)".

</details>

<details><summary>5. Why can HTTP/2 perform worse than HTTP/1.1 on high-loss mobile networks? What physical transport bottleneck is responsible?</summary>

**Transport-Layer Head-of-Line Blocking.**

- In HTTP/1.1, browsers open up to 6 separate TCP connections per domain. If a packet on Connection 1 is lost, Connections 2 through 6 continue streaming data unaffected.
- In HTTP/2, all requests (HTML, CSS, JavaScript, images) are multiplexed over a **single shared TCP connection**.
- TCP guarantees strictly sequential, in-order byte delivery. If a single IP packet carrying a frame for one stream is dropped by a lossy mobile link (e.g., 2% packet loss), the receiver's operating system kernel halts delivery of all subsequent packets in its receive buffer.
- The kernel will not release _any_ data to user space until the lost segment is retransmitted and acknowledged, stalling all multiplexed HTTP/2 streams simultaneously.
- On lossy networks, this transport-level stall degrades total page load time significantly below that of 6 independent HTTP/1.1 connections, motivating the design of HTTP/3 over QUIC.
- Ref: RFC 9000 Section 1; Grigorik, "High Performance Browser Networking", Chapter 12.

</details>

<details><summary>6. Which HTTP methods are safe and idempotent, how does PATCH's idempotence depend on its patch document, and when should a client choose 307/308 over 302/301?</summary>

**Method properties constrain retries, not identical status codes.** `GET`, `HEAD`, `OPTIONS`, and `TRACE` are safe and therefore idempotent; `PUT` and `DELETE` are idempotent but not safe; `POST` and `CONNECT` are neither safe nor idempotent; `PATCH` is neither by specification and is idempotent only when the contract makes the patch document idempotent (RFC 5789). `PUT`/`DELETE` may return different status codes on replay while keeping the same intended effect, so automatic retries are gated on idempotence or an explicit idempotency key. Use `307`/`308` when the redirected request must preserve method and body (for example a `POST` after a temporary redirect); `301`/`302` historically allowed clients to rewrite `POST` to `GET`.

- Ref: RFC 9110 §§9.1–9.3; RFC 5789; [modules/10-http-1-1-and-http-2.md](10-http-1-1-and-http-2.md#http-method-semantics-status-classes--uri-taxonomy-rfc-9110--rfc-3986)

</details>

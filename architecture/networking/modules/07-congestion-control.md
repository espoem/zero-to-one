# Module 07: Congestion Control, Loss Recovery & Modern Pacing Engines

While flow control protects the receiving host's memory buffers from being overwhelmed by a fast sender, **congestion control** protects the shared intermediate network fabric—routers, switches, and transmission links—from catastrophic collapse. Following the historic 1986 Internet congestion collapse, Van Jacobson engineered algorithmic pacing that transformed TCP from an uncontrolled packet burst mechanism into a self-stabilizing distributed feedback system. This module examines the mathematical foundations of Additive Increase / Multiplicative Decrease (AIMD), the cubic curve mechanics of RFC 9438 (CUBIC), Google's model-based Bottleneck Bandwidth and RTT (BBR) paradigm, Active Queue Management (AQM), Explicit Congestion Notification (ECN), and Low Latency, Low Loss, Scalable Throughput (L4S).

---

## 1. Flow Control vs. Congestion Control & The 1986 Collapse

In October 1986, the data throughput along the 400-mile 32 kbps LBL-to-UC Berkeley link collapsed from 32,000 bps to 40 bps—a **factor of 1,000 throughput destruction**. The collapse was not caused by broken hardware or truncated packets, but by an unmanaged feedback loop: when packet arrival exceeded link capacity, router FIFO buffers overflowed, dropping packets. Sending endpoints timed out and retransmitted identical packets into an already saturated buffer, compounding queueing delay and causing every packet to time out before reaching the receiver.

```
                              THE CONGESTION FEEDBACK LOOP
+───────────────────────────────────────────────────────────────────────────────────────────+
| Overloaded Router Buffer ──> Packet Dropped ──> Sender Retransmission Timeout (RTO)        |
|          ▲                                                          │                     |
|          └──────────── Inject Duplicate Packets Into Network <──────┘                     |
+───────────────────────────────────────────────────────────────────────────────────────────+
```

### The Effective Transmission Window

A TCP sender calculates its usable transmission window ($W_{\text{effective}}$) as the minimum of the receiver's advertised flow control window (`rwnd`) and the sender's calculated congestion window (`cwnd`):

$$W_{\text{effective}} = \min(\text{cwnd}, \text{rwnd})$$

- **`rwnd` (Receive Window)**: Enforces end-to-end host capacity (advertised in segment headers).
- **`cwnd` (Congestion Window)**: Enforces network pipe capacity (tracked purely in sender kernel memory; never transmitted over the wire).

---

## 2. Mathematical Stability: Chiu & Jain's AIMD Axiom

In 1989, Dah-Ming Chiu and Raj Jain published the foundational mathematical proof governing resource allocation in distributed networks (_Analysis of the Increase and Decrease Strategies for Congestion Avoidance in Computer Networks_). They proved that among all linear control algorithms, **Additive Increase / Multiplicative Decrease (AIMD)** is the only mechanism that converges to both **efficiency** (full link utilization) and **fairness** (equal bandwidth sharing among competing flows).

```
                               EFFICIENCY LINE (x1 + x2 = Capacity)
        x2 (Flow 2)              ▲
            │                   /
            │                  /
            │                 /  <-- AIMD Vector drifts toward fairness
            │                /
            │    Fairness   /
            │    Vector    /
            │    (x1=x2)  /
            │       ▲    /
            │       │   /
            │       │  /
            │       │ /
            └───────┴────────────────────────> x1 (Flow 1)
```

### The AIMD Rules

1. **Additive Increase (Congestion Avoidance)**: In the absence of loss, probing the network by incrementing `cwnd` linearly: $$\text{cwnd}_{t + 1} = \text{cwnd}_t + \alpha \quad (\alpha = 1\text{ MSS per RTT})$$
2. **Multiplicative Decrease (Loss Event)**: Upon detecting packet loss, halving the window multiplicatively: $$\text{cwnd}_{t + 1} = \text{cwnd}_t \times \beta \quad (\beta = 0.5 \text{ in classic Reno, } 0.7 \text{ in CUBIC})$$

Implementation: [`../examples/lib/07-congestion.ts`](../examples/lib/07-congestion.ts) exports `AimdSimulator`, `CubicModel`, and `TokenBucket`.

<!-- algorithm: AIMD_UPDATE lib=../examples/lib/07-congestion.ts#AimdSimulator -->

```text
AIMD_UPDATE(cwnd, ssthresh, mss, event)
  // invariant: slow start adds one MSS per ACK; congestion avoidance adds mss^2/cwnd per ACK; loss sets cwnd = ssthresh >= 2*mss
  1 if event = ACK then
  2   if cwnd < ssthresh then
  3     cwnd <- cwnd + mss
  4   else
  5     cwnd <- cwnd + (mss * mss) / cwnd
  6   end if
  7 else if event = LOSS then
  8   ssthresh <- max(2 * mss, floor(cwnd / 2))
  9   cwnd <- ssthresh
  10 end if
  11 return (cwnd, ssthresh)
```

**Complexity:** $O(1)$ arithmetic per ACK or loss event.

**Optimizations:** Slow Start doubles the window per RTT by adding one MSS per ACK rather than computing a new window at RTT boundaries; Congestion Avoidance divides by the current window to approximate +1 MSS per RTT. The trade-off is that per-ACK floating-point division executes on every acknowledgment, whereas integer window counters can batch accounting per RTT.

If an algorithm used Multiplicative Increase (MIMD) or Additive Decrease (AIAD), competing flows would either diverge into extreme unfairness (one flow starving all others) or oscillate violently without stabilizing.

---

## 3. The Classic Loss-Based Pipeline: Tahoe, Reno & NewReno

Classic TCP algorithms infer network congestion exclusively from **packet drops** (either 3 duplicate ACKs or an RTO timeout).

```mermaid
graph TD
    subgraph "TCP Congestion Control Lifecycle"
        SS["Slow Start<br/>cwnd < ssthresh<br/>cwnd += 1 MSS per ACK (Exponential: 2^n)"] -->|"cwnd >= ssthresh"| CA["Congestion Avoidance<br/>cwnd += 1/cwnd per ACK (Linear: +1 MSS/RTT)"]

        CA -->|"3 Duplicate ACKs (Fast Retransmit)"| FR["Fast Recovery<br/>ssthresh = cwnd / 2<br/>cwnd = ssthresh"]
        FR -->|"New ACK Arrives"| CA

        CA -->|"RTO Timeout (Severe Loss)"| RTO_State["Timeout Recovery<br/>ssthresh = cwnd / 2<br/>cwnd = 1 MSS (Full Reset)"]
        RTO_State --> SS
    end
```

### The 3 Classical Phases

1. **Slow Start**: When a connection begins, `cwnd` is initialized to an Initial Window (IW $\approx 10\text{ MSS}$ per RFC 6928). To rapidly probe available capacity, for every ACK received, `cwnd` is incremented by 1 MSS: $$\text{cwnd} \leftarrow \text{cwnd} + 1\text{ MSS}$$ Because an entire window of packets produces an entire window of ACKs, `cwnd` **doubles every RTT** ($2, 4, 8, 16 \dots$). Slow Start terminates when `cwnd` reaches the Slow Start Threshold (`ssthresh`).
2. **Congestion Avoidance**: Once $\text{cwnd} \ge \text{ssthresh}$, growth switches to linear additive increase to cautiously probe line capacity without causing buffer overflow: $$\text{cwnd} \leftarrow \text{cwnd} + \frac{1}{\text{cwnd}}\text{ MSS per ACK} \implies \text{Increases by } 1\text{ MSS per full RTT}$$
3. **Fast Retransmit & Fast Recovery (RFC 5681)**:
   - When 3 duplicate ACKs arrive, TCP avoids dropping `cwnd` to 1 MSS (which destroys throughput).
   - `ssthresh` is set to $\frac{\text{cwnd}}{2}$.
   - The missing segment is retransmitted immediately (Fast Retransmit).
   - In **Reno**, `cwnd` is set to $\text{ssthresh} + 3\text{ MSS}$ and continues in Congestion Avoidance (Fast Recovery).
   - Only a hard **Retransmission Timeout (RTO)** forces `cwnd` back to 1 MSS.

---

## 4. The Modern Linux Standard: CUBIC (RFC 9438)

Standard Reno scaling broke down with the emergence of high-speed optical links. On a 10 Gbps transatlantic link with an 80 ms RTT, after a packet drop, standard Reno requires over **one hour** of linear additive increase (+1 packet per RTT) to climb back to 10 Gbps line saturation!

Formalized in **RFC 9438** (and the default Linux congestion control algorithm since kernel 2.6.19), **CUBIC** replaces linear increase with a mathematical cubic growth function centered around the previous maximum window size before loss:

$$W_{\text{cubic}}(t) = C(t - K)^3 + W_{\text{max}}$$

Where:

- $W_{\text{max}}$: The window size in packets immediately prior to the most recent loss event.
- $C$: A scaling factor fixed at $0.4$.
- $t$: Elapsed time in seconds since the most recent window reduction.
- $K$: The time period required for the cubic function to climb from the reduced window back to $W_{\text{max}}$: $$K = \sqrt[3]{\frac{W_{\text{max}} \cdot (1 - \beta)}{C}} \quad (\text{where multiplicative decrease } \beta = 0.7)$$

```
Window Size (cwnd)
      ▲
W_max │             . . - - - . .              <-- Concave plateau near W_max
      │          .                 .                (Stability & High Utilization)
      │        .                     .
      │       .                        .       <-- Convex probing for new capacity
      │      /                           .
      │     /                              .
      │    /
W_min ├───┘
      └────────────────────────────────────────> Time (t)
      0                 t = K
```

### The Architectural Beauty of CUBIC

1. **RTT Independence**: Notice that $t$ is real elapsed time (in seconds), NOT counted in RTTs. Unlike Reno (where short-RTT flows grow drastically faster and starve long-RTT flows), two competing CUBIC flows scale at the exact same rate regardless of geographic distance.
2. **Concave Region ($t < K$)**: As `cwnd` approaches the previous saturation point $W_{\text{max}}$, growth flattens and slows down, stabilizing near line capacity with minimal packet loss.
3. **Convex Region ($t > K$)**: Once the connection has safely operated at $W_{\text{max}}$ for a period without loss, CUBIC accelerates exponentially upward to probe for newly available bandwidth (e.g., if a competing flow disconnected).

<!-- algorithm: CUBIC_WINDOW lib=../examples/lib/07-congestion.ts#CubicModel -->

```text
CUBIC_WINDOW(w_max, C, beta, t)
  // invariant: at t = K the window equals w_max, and the curve is concave for t < K and convex for t > K
  1 K <- cube_root((w_max * (1 - beta)) / C)
  2 diff <- t - K
  3 return C * (diff * diff * diff) + w_max
```

**Complexity:** $O(1)$ arithmetic per evaluation.

**Optimizations:** Precomputing the inflection time $K$ from $W_{\text{max}}$ makes each window sample three multiplications and an add; elapsed time $t$ is real time, so flows with different RTTs grow at the same wall-clock rate. The trade-off is reliance on a remembered $W_{\text{max}}$ that can become stale when available bandwidth changes sharply, requiring convex probing beyond $K$ to rediscover capacity.

---

## 5. Model-Based Congestion Control: BBR (Bottleneck Bandwidth and RTT)

Despite CUBIC's success, all loss-based algorithms suffer from a catastrophic structural defect: **Bufferbloat**.

```mermaid
graph TD
    subgraph "Loss-Based Control (CUBIC / Reno)"
        L1["Increases cwnd until packet is dropped"] --> L2["Fills entire router FIFO buffer to 100%"]
        L2 --> L3["Bufferbloat: Introduces hundreds of ms of queueing delay!"]
        L3 --> L4["Packet finally drops -> Drops cwnd by 30%"]
    end

    subgraph "Model-Based Control (Google BBR)"
        B1["Measures physical Bottleneck Bandwidth (BtlBw)"]
        B2["Measures minimum Round-Trip Propagation Delay (RTprop)"]
        B1 & B2 --> B3["Kleinrock Optimal Operating Point:<br/>Inflight = BtlBw * RTprop (BDP)"]
        B3 --> B4["Paces packets precisely at line rate -> ZERO QUEUEING DELAY!"]
    end
```

### Kleinrock’s Optimal Operating Point

In 1979, Leonard Kleinrock proved that optimal network throughput occurs at the exact boundary where:

1. In-flight data matches the true **Bandwidth-Delay Product (BDP)**: $$\text{BDP} = \text{BtlBw} \times \text{RTprop}$$
2. Throughput reaches the maximum physical bottleneck rate ($\text{BtlBw}$).
3. Round-trip time is equal to the minimum physical propagation delay ($\text{RTprop}$).

Any data injected beyond the BDP does not increase throughput; it merely accumulates in router memory buffers, inflating queueing delay (**Bufferbloat**).

### The BBR State Machine

Engineered by Van Jacobson, Neal Cardwell, and Yuchung Cheng at Google, **BBR (draft-ietf-ccwg-bbr)** abandons loss as a congestion indicator. Instead, BBR continuously models the physical path:

```
        +─────────────+
        |   STARTUP   | ─── BtlBw plateau reached ───┐
        +─────────────+                              │
               ▲                                     ▼
               │                              +─────────────+
        ProbeRTT (every 10s)                  |    DRAIN    |
               │                              +─────────────+
               │                                     │ Drain buffer to BDP
               │                                     ▼
        +─────────────+                       +─────────────+
        |  PROBE_RTT  | <── 10s without min ── |  PROBE_BW   |
        +─────────────+                        +─────────────+
```

1. **STARTUP**: Exponential search (growth gain $2/\ln 2 \approx 2.89$) until bottleneck bandwidth stops increasing.
2. **DRAIN**: Paces at $\frac{1}{2.89}$ to drain excess queueing buffers accumulated during STARTUP back down to exactly 1 BDP.
3. **PROBE_BW**: The steady state. Cycles through an 8-phase pacing cycle: briefly probes upward ($1.25 \times \text{BtlBw}$), drains excess ($0.75 \times \text{BtlBw}$), and cruises at line rate ($1.0 \times \text{BtlBw}$).
4. **PROBE_RTT**: Every 10 seconds, BBR drops `cwnd` to 4 packets for 200 ms to drain all queues, allowing it to accurately measure true physical propagation delay ($\text{RTprop}$).

### Packet Pacing

Traditional TCP bursts an entire window of packets into the NIC back-to-back, overwhelming shallow router buffers. BBR uses kernel pacing timers (`SO_MAX_PACING_RATE`) via the Fair Queueing (FQ) scheduler, spacing packet transmissions evenly across the entire RTT:

$$\text{pacing-rate} = \text{pacing-gain} \times \text{BtlBw}$$

---

## 6. Active Queue Management (AQM), ECN & L4S

To prevent Dumb FIFO router buffers from filling to capacity, modern network switches and routers implement **Active Queue Management (AQM)**.

### CoDel (Controlled Delay / RFC 8289) & FQ-CoDel

Instead of measuring queue length in bytes or packets, **CoDel** measures the **sojourn time** (the actual dwell time a packet spends sitting in the queue):

- If the minimum sojourn time over a 100 ms sliding window exceeds **5 ms**, CoDel declares persistent bufferbloat.
- It begins dropping packets (or marking ECN) at an increasing rate to force senders to back off.
- **FQ-CoDel (RFC 8290)**: Hashes packets into independent flow queues (Fair Queueing) and runs CoDel independently per flow, preventing a single heavy bittorrent stream from degrading latency for interactive DNS or SSH packets.

### Explicit Congestion Notification (ECN / RFC 3168)

ECN allows intermediate routers to signal impending congestion **without dropping packets**:

```
 0   1   2   3   4   5   6   7
+---+---+---+---+---+---+---+---+
|       DSCP (6 bits)   | ECN   |  <-- In IPv4 TOS / IPv6 Traffic Class Octet
+---+---+---+---+---+---+---+---+
                         │   │
                         └───┴── 00: Non ECN-Capable Transport (Not-ECT)
                                 01: ECN Capable Transport (ECT(1))
                                 10: ECN Capable Transport (ECT(0))
                                 11: Congestion Experienced (CE)
```

1. **Signalling**: The sender marks packets with `ECT(0)` or `ECT(1)`.
2. **Marking**: An AQM router experiencing buffer growth rewrites the bits to `11` (**Congestion Experienced - CE**) instead of discarding the packet.
3. **Reflection**: The receiver sees `CE=11`, and sets the **`ECE` (ECN-Echo)** flag in its TCP header ACK segment back to the sender.
4. **Reduction**: The sender receives `ECE`, reduces its congestion window as if a drop had occurred, and sets **`CWR` (Congestion Window Reduced)** in its next data packet to acknowledge receipt of the congestion signal.

### Low Latency, Low Loss, Scalable Throughput (L4S / RFC 9330–9332)

Standard ECN still drops the congestion window by 30% to 50% upon receiving an ECE signal, causing window oscillation. Formalized in 2023, **L4S** introduces **Prague Congestion Control** and **DualPI2 AQM**:

- Uses `ECT(1)` to identify L4S flows.
- Routers emit microscopic, step-wise CE marks proportionally.
- Senders adjust `cwnd` continuously and smoothly by fractions of a percent, eliminating packet drops entirely and achieving **sub-millisecond queueing delay** over public Internet links.

---

## 7. Traffic Shaping, Token Bucket Algorithms & Rate Limiting

While congestion control algorithms run inside the transport layer of endpoint hosts to infer bottleneck capacity, network edge infrastructure and intermediate routers enforce **traffic policing** and **traffic shaping** to protect upstream services from denial-of-service floods, enforce service-level agreements (SLAs), and eliminate noisy-neighbor tenant starvation.

### Token Bucket vs. Leaky Bucket Mechanics

Two foundational algorithms govern packet rate limiting and smoothing:

```mermaid
flowchart TD
    subgraph TokenBucket["Token Bucket (Allows Bounded Bursts)"]
        direction TB
        Gen["Token Generator<br/>(Refill Rate r tokens/sec)"] -->|"Tokens added up to Capacity B"| Bucket[("Token Bucket<br/>(Max Capacity B tokens)")]
        Arrival["Incoming Packets"] --> Gate{"Sufficient<br/>Tokens?"}
        Bucket -.->|"Consume tokens"| Gate
        Gate -->|"Yes (Tokens present)"| Conform["Transmitted Immediately<br/>(Peak Rate = Wire Speed)"]
        Gate -->|"No (Empty bucket)"| DropOrWait["Dropped (Policer)<br/>or Queued (Shaper)"]
    end

    subgraph LeakyBucket["Leaky Bucket (Strict Constant Egress Rate)"]
        direction TB
        BurstIn["Bursty Packet Inflow"] --> FifoQ[("FIFO Buffer Queue<br/>(Finite Capacity C)")]
        FifoQ -->|"Constant Leak Rate<br/>(Exact Fixed Speed r)"| SmoothOut["Constant Smooth Output"]
        FifoQ -->|"Buffer Overflow"| Discard["Tail Dropped Packets"]
    end
```

| Dimension | Token Bucket Algorithm | Leaky Bucket Algorithm |
| :-- | :-- | :-- |
| **Burst Tolerance** | **Permits bounded bursts**: Can transmit at wire speed up to bucket capacity $B$ if tokens have accumulated. | **Zero burst tolerance**: Enforces a strict, constant-rate output regardless of upstream burstiness. |
| **Refill Mechanism** | Tokens continuously refill the bucket at rate $r$ tokens/sec up to maximum capacity $B$. | Packets enter a FIFO queue and leak out at a constant rate $r$ bytes/sec. |
| **Empty / Full State** | When empty, incoming packets must either wait for new tokens (shaping) or be immediately dropped (policing). | When the queue is full, subsequent arriving packets are immediately tail-dropped. |
| **Mathematical Bound** | Maximum bytes $M$ transmitted in any time interval $T$: $M(T) = B + r \cdot T$. | Maximum rate is permanently clamped to $r$ bytes/sec ($\lim_{T \to 0} \frac{M(T)}{T} = r$). |
| **Primary Use Case** | Cloud API gateways (Envoy, NGINX), AWS/GCP token bucket limits, and TCP traffic shaping. | Constant Bit Rate (CBR) audio/video encoding, ATM networks, and strict egress policing. |

Traffic shaping pairs with **Differentiated Services (DiffServ, RFC 2474)** classification: the 6-bit **Differentiated Services Code Point (DSCP)** in the IPv4 Type of Service / IPv6 Traffic Class byte marks each packet into a forwarding class, and routers schedule queues by that codepoint. **Expedited Forwarding (EF, codepoint 46)** designates low-latency, low-jitter voice traffic for priority treatment, Assured Forwarding (AF) classes carry video or bulk traffic, and Best Effort (CS0) is the default; DSCP is plaintext classification, not encryption or hop counting.

<!-- algorithm: TOKEN_BUCKET lib=../examples/lib/07-congestion.ts#TokenBucket -->

```text
TOKEN_BUCKET(state, now_ms, cost)
  // invariant: 0 <= tokens <= capacity and cumulative admitted bytes over interval T are <= capacity + refill_rate*T
  1 if now_ms < state.last_refill_ms then return ERROR "clock rollback"
  2 elapsed_s <- (now_ms - state.last_refill_ms) / 1000
  3 state.tokens <- min(capacity, state.tokens + elapsed_s * refill_rate)
  4 state.last_refill_ms <- now_ms
  5 if state.tokens >= cost then
  6   state.tokens <- state.tokens - cost
  7   return ALLOWED
  8 end if
  9 return REJECTED
```

**Complexity:** $O(1)$ time and $O(1)$ state per admission.

**Optimizations:** Lazy refill computes accrued tokens only when a packet arrives, avoiding a timer per bucket; clamping to `capacity` bounds burstiness after idle periods while preserving the long-term average rate `refill_rate`. The trade-off is that bursts up to `capacity` pass at wire speed, so an application needing strict constant pacing must reduce capacity or add a leaky-bucket shaper behind the policer.

### Linux Traffic Control: `tc-tbf` (Token Bucket Filter)

In the Linux kernel, traffic shaping is configured via the `tc` subsystem using the Token Bucket Filter (`tbf`) queueing discipline:

```bash
# Clamp egress bandwidth on eth0 to 20 Mbps with a 10 KB burst buffer and max latency of 50ms
tc qdisc add dev eth0 root tbf rate 20mbit burst 10kb latency 50ms
```

### Application-Layer Rate Limiting & DDoS Mitigation

Modern reverse proxies (Envoy, HAProxy) and edge CDNs (Cloudflare) enforce rate limiting at Layer 7 using distributed in-memory stores (e.g., Redis sliding-window counters or local token buckets). When a client exceeds its allocation, the server returns an **HTTP 429 Too Many Requests** response tagged with rate-limiting telemetry headers:

```http
HTTP/1.1 429 Too Many Requests
Retry-After: 30
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 1731024000
Content-Type: application/json

{"error": "rate_limit_exceeded", "message": "API allocation depleted. Retry in 30 seconds."}
```

At Layer 3/4, volumetric denial-of-service floods (such as UDP reflection and SYN floods) saturate kernel memory before socket processing can occur. Advanced architectures deploy **eBPF with XDP (eXpress Data Path)** directly at the network interface card (NIC) driver level. By executing packet inspection in the device driver ring buffer, malicious traffic is discarded via `XDP_DROP` in sub-microsecond time, processing over 20 million packets per second per CPU core without allocating Linux kernel `sk_buff` data structures.

![TCP AIMD, CUBIC, BBR State Machine, and FQ-CoDel / tc-tbf Animation](../assets/07-tcp-congestion-aimd-cubic-bbr-fqcodel-animated.svg)

_Step-by-step mechanics:_ (1) Classical AIMD doubles `cwnd` in Slow Start, climbs `+1 MSS/RTT` in Congestion Avoidance, and cuts by `0.5×` on 3 duplicate ACKs (or resets to `1 MSS` on RTO). (2) CUBIC (RFC 9438) tracks elapsed time $t$ with a concave stability plateau before $t=K$ and convex probing after $t=K$. (3) BBR cycles through `STARTUP` (`2.89×`), `DRAIN`, steady `PROBE_BW` pacing at `BtlBw`, and periodic `PROBE_RTT` (`cwnd=4`) to sample `RTprop`. (4) FQ-CoDel isolates sparse flows and drops bulk packets exceeding `5 ms` sojourn time while `tc-tbf` shapes egress bursts.

> [!WARNING]
> **Production Pitfall: Carrier-Grade NAT (CGNAT) Rate-Limiting Collisions** Implementing rate limiting purely based on client source IP (`req.ip`) in internet-facing APIs frequently causes mass outages for legitimate mobile and broadband users. Under Carrier-Grade NAT (CGNAT / RFC 6598 `100.64.0.0/10`), thousands of independent mobile cellular subscribers share a single public IPv4 egress IP address. Rate-limiting by raw IP causes one abusive scraper on a cellular network to exhaust the shared token pool, resulting in widespread HTTP 429 errors for all innocent users on that mobile carrier. Robust rate limiters key on cryptographically authenticated tokens (e.g., API keys, OAuth client IDs, or session cookies) rather than transient Layer 3 IP addresses.

---

## 8. Linux Socket Inspection: Deciphering `ss -ti`

Network systems engineers inspect active TCP congestion states using `ss -ti`:

```bash
ss -ti '( dport = :443 )'
```

```text
ESTAB  0  0  192.168.1.100:54210  203.0.113.50:443
   cubic wscale:7,7 rto:240 rtt:38.2/1.4 ato:40 mss:1440 rcvspace:131072
   ssthresh:28 cwnd:42 pacing_rate 25.4Mbps delivery_rate 24.1Mbps
   bytes_acked:184520 bytes_received:4210 segs_out:132 segs_in:88
   data_segs_out:128 send 12.6Mbps lastsnd:12 lastrcv:14 lastack:12
   pacing_rate 25.4Mbps delivery_rate 24.1Mbps retrans:0/1
```

### Key Diagnostic Fields

- **`cubic` / `bbr`**: The active congestion control module.
- **`wscale:7,7`**: Window scaling factors for send and receive ($2^7 = 128$).
- **`rtt:38.2/1.4`**: Smoothed RTT ($38.2\text{ ms}$) and RTT variation / jitter ($1.4\text{ ms}$).
- **`rto:240`**: Retransmission Timeout ($240\text{ ms}$). If no ACK arrives within this window, packet is declared lost.
- **`cwnd:42`**: Current congestion window in packets ($42 \times 1440\text{ bytes} \approx 60.4\text{ KB}$ in flight).
- **`ssthresh:28`**: Slow start threshold. Once `cwnd` reaches 28, additive linear increase begins.
- **`pacing_rate`**: Kernel transmit pacing speed enforced by the queueing discipline.
- **`retrans:0/1`**: Currently retransmitting 0 segments; total 1 segment retransmitted over connection lifetime.

---

## 9. Then vs. Now: Congestion Control Evolution

| Dimension | Legacy Practice (Then) | Modern Architecture (Now) | Rationale for Transition |
| :-- | :-- | :-- | :-- |
| **Loss Detection** | Packet loss inferred only from drop timeouts (RTO) or 3 duplicate ACKs. | Time-based RACK-TLP (RFC 8985) and proactive ECN congestion marking. | Eliminates long timeout stalls on tail drops and high-bandwidth small flows. |
| **Congestion Signal** | Buffer overflow packet drops (Loss-based). | Bottleneck bandwidth & minimum RTT tracking (Model-based BBRv3 / L4S). | Prevents Bufferbloat from inflating interactive round-trip latency by hundreds of milliseconds. |
| **Transmit Cadence** | Bursty window dumping: blasting entire `cwnd` back-to-back upon receiving an ACK. | Fair Queueing (FQ) kernel hardware-paced packet scheduling. | Spreads packet transmissions evenly over time, preventing micro-burst switch buffer drops. |
| **Initial Window** | Initial Window = 1 or 2 MSS ($1.5\text{ KB}$ to $3\text{ KB}$). | Initial Window = 10 MSS (RFC 6928, $\sim 14.6\text{ KB}$) standard. | Allows small web requests (HTML, TLS certificates) to complete within the initial RTT without stalling. |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Bufferbloat from Loss-Based Probing in a Deep FIFO**

- **Naive assumption / failure mode:** Operators believe adding a large router or modem buffer prevents drop-induced throughput loss, so loss-based congestion control will deliver better performance.
- **Mechanism and observable signal:** CUBIC or Reno increases `cwnd` until the FIFO is full, then drops packets and backs off; throughput stays pinned near link capacity while standing queue inflates RTT from about 20 ms to hundreds of milliseconds, and interactive DNS, voice, or SSH flows sharing the link stall even though bulk throughput looks healthy.
- **Production practice and trade-off:** Deploy AQM such as FQ-CoDel and modern pacing congestion control at bottlenecks; early marking or dropping lowers the standing queue and protects latency, but trades a small amount of bulk-flow throughput and requires tuning queue targets for the access-link rate.

**Case 2: BBR Without Pacing Overruns a Shallow Policer**

- **Naive assumption / failure mode:** A team enables BBR on servers and assumes its model-based rate estimate alone will pace traffic correctly, leaving default bursty FIFO qdiscs and an upstream token-bucket policer in place.
- **Mechanism and observable signal:** BBR's startup and probe cycles dump bursts at the estimated bottleneck rate; without FQ pacing those bursts overflow a shallow policer, causing drops that BBR does not treat as congestion signals, so retransmissions and tail latency rise while `ss -ti` shows a high `pacing_rate` that is not actually realized on the wire.
- **Production practice and trade-off:** Pair BBR with fair queueing and kernel pacing, verify shaping matches the path, and watch policer drops during startup; pacing adds timer and CPU overhead and can under-utilize a path if the bandwidth estimate is stale, so monitoring delivery rate against send rate is essential.

**Case 3: ECN Black Hole from a Middlebox That Drops Congestion-Experienced Packets**

- **Naive assumption / failure mode:** Enabling ECN end-to-end is assumed to be strictly better because routers can mark instead of drop, so negotiation success is treated as proof that the path honors ECN.
- **Mechanism and observable signal:** An older firewall or tunnel device drops or clears packets marked `CE=11`, or strips the TCP `ECE/CWR` feedback; connections negotiate ECN (`ECT`) but retransmit after marks vanish or stall until timeout, producing loss spikes correlated with AQM marking while non-ECN flows are unaffected.
- **Production practice and trade-off:** Roll out ECN with path monitoring and automatic fallback per route, or disable ECN where middleboxes mishandle the bits; fallback restores connectivity but gives up AQM's drop-free signaling benefit and requires observability to distinguish ECN black holes from ordinary loss.

## Expert and Niche Boundary Cases

- **Slow Start doubles per RTT and Congestion Avoidance adds about one MSS per RTT — Trigger:** A flow starts at `cwnd=1`, `ssthresh=4`, `mss=1` and receives acknowledgments across the threshold. **Observable signal:** After one ACK `cwnd` is 2, after two more it reaches 4, and after four ACKs in Congestion Avoidance it grows by about 1 MSS within the test's 0.15 tolerance. **Blast radius:** A flow that keeps doubling past `ssthresh` overshoots capacity and causes drop bursts, while one that never enters additive growth under-utilizes the link. **Decision/containment rule:** Add one MSS per ACK below `ssthresh` and `mss^2/cwnd` per ACK at or above it, switching regimes exactly at the threshold. Proof: [`../examples/07-congestion-control-sim.test.ts`](../examples/07-congestion-control-sim.test.ts) › `"simulates Slow Start exponential doubling and Congestion Avoidance linear increase"` — asserts the 1->2->4 trajectory and that four Congestion Avoidance ACKs increase `cwnd` by 1.0 within `0.15`.
- **CUBIC reaches `W_max` exactly at `t = K` and probes convexly beyond — Trigger:** A CUBIC flow with `wMax=100`, `C=0.4`, and `beta=0.7` is evaluated at `t=0`, `t=K`, and `t=K+2`. **Observable signal:** The window at `t=0` is near `beta*wMax` (about 70), equals `wMax` at `t=K` within floating tolerance, and exceeds `wMax` after `K`. **Blast radius:** Mis-computing `K` or the cubic sign flips the curve, either failing to recover after a loss or collapsing instead of probing new capacity. **Decision/containment rule:** Compute `K = cbrt(wMax*(1-beta)/C)` from the remembered maximum and evaluate `C*(t-K)^3 + wMax` with elapsed real time `t`. Proof: [`../examples/07-congestion-control-sim.test.ts`](../examples/07-congestion-control-sim.test.ts) › `"proves CUBIC (RFC 9438) reaches wMax at t = K and expands convexly beyond"` — asserts `w(0)` is within 1.0 of 70, `w(K)` equals 100 within `1e-9`, and `w(K+2) > 100`.
- **Token bucket admits a bounded burst then refills at the configured rate — Trigger:** A bucket with capacity 3 and refill rate 2 tokens/second receives four immediate arrivals, then traffic resumes after 1 second and after an additional 0.5 second. **Observable signal:** Only three immediate arrivals are allowed, exactly two are admitted at `t=1000 ms`, one at `t=1500 ms`, and long idle time never exceeds the capacity cap. **Blast radius:** Without the capacity clamp, idle time accumulates arbitrary credits and permits bursts larger than the configured shaper; without continuous refill, steady-state throughput is suppressed. **Decision/containment rule:** Refill lazily from elapsed monotonic time, clamp to `capacity`, and reject when tokens are below the packet cost. Proof: [`../examples/07-congestion-control-sim.test.ts`](../examples/07-congestion-control-sim.test.ts) › `"enforces bounded token-bucket burst and refill arithmetic"` — asserts the fourth immediate admission is `false`, two admissions succeed at 1000 ms, and one succeeds at 1500 ms.

## Continuity

- **Previous module:** [Module 06: TCP Internals, State Machine & Connection Dynamics](06-tcp-internals.md) establishes sequence numbers, flow-control windows, and loss detection that congestion control regulates.
- **Next module:** [Module 08: The Domain Name System (DNS), Wire Architecture & Modern Transports](08-dns.md) turns from transport capacity to the naming hierarchy and DNS wire/transport behavior.
- **Study path:** Stop 3 of 6 (Transport Semantics, TCP & Congestion) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-packet-foundations-to-linux-operations).
- **Cross-track ownership:** [architecture/system-design · Module 08 §2.1: Token Bucket](../../system-design/modules/08-rate-limiting-load-shedding-and-resilience.md#21-token-bucket) owns application and gateway rate-limiting algorithm composition and distributed limiter architecture; this track owns transport congestion control, AQM/ECN/L4S, and Linux traffic-shaping mechanics.

## Interview Drill

<details><summary>1. Why does Additive Increase / Multiplicative Decrease (AIMD) guarantee convergence to both efficiency and fairness, whereas Multiplicative Increase / Multiplicative Decrease (MIMD) does not?</summary>

**Geometric Vector Convergence.** In Chiu and Jain's phase plot (where axes represent the allocation of two competing flows $x_1$ and $x_2$):

- **Efficiency** is the line $x_1 + x_2 = C$ (full link capacity).
- **Fairness** is the line $x_1 = x_2$ (equal bandwidth sharing).
- **Additive Increase** adds a fixed constant $\alpha$ to both flows: $(x_1 + \alpha, x_2 + \alpha)$. Geometrically, this moves the operating point along a $45^\circ$ vector parallel to the fairness line, increasing fairness relative to the origin.
- **Multiplicative Decrease** multiplies both flows by a factor $\beta < 1$: $(\beta x_1, \beta x_2)$. Geometrically, this scales the operating point along a vector pointing directly toward the origin.
- The combination of a $45^\circ$ increase followed by a radial decrease causes the trajectory to oscillate along a stable limit cycle that steadily converges directly toward the intersection of efficiency and fairness.
- Under **MIMD**, both increase and decrease vectors point along radial lines toward and away from the origin; competing flows maintain their initial ratio and never converge toward fairness.
- Ref: Chiu & Jain, ACM Computer Communication Review (1989); Kurose & Ross 9th ed.

</details>

<details><summary>2. Explain the Bufferbloat phenomenon. Why do loss-based congestion control algorithms like Reno and CUBIC cause it?</summary>

**Queue Saturation to Packet Drop.**

- Loss-based algorithms increase `cwnd` continuously until an intermediate router buffer overflows and **drops a packet**.
- If intermediate routers and home broadband modems have large memory buffers (engineered to "prevent packet loss"), TCP fills the entire buffer.
- Because throughput is bounded by the bottleneck link speed, adding packets to a full buffer does not increase data delivery rate; it merely forces packets to wait behind hundreds of megabytes of queued data.
- This inflates the connection's Round-Trip Time from $20\text{ ms}$ to $500\text{ ms}$ or higher (**Bufferbloat**), destroying interactive performance (voice calls, gaming, DNS queries) while transferring large files.
- Ref: Gettys & Nichols, "Bufferbloat: Dark Buffers in the Internet", CACM; RFC 8289.

</details>

<details><summary>3. How does BBR estimate the Bottleneck Bandwidth (`BtlBw`) and Round-Trip Propagation Time (`RTprop`), and why can it not measure both simultaneously?</summary>

**The Heisenberg-like Uncertainty of Network Measurement.**

- **Bottleneck Bandwidth ($\text{BtlBw}$)**: To measure maximum bandwidth, the network pipe must be fully filled with in-flight data, which intentionally creates a small queue at the bottleneck link.
- **Propagation Delay ($\text{RTprop}$)**: To measure minimum physical propagation delay, the network queues must be completely empty so that queueing delay is strictly zero ($d_{\text{queue}} = 0$).
- **The Paradox**: You cannot measure maximum bandwidth without creating a queue, and you cannot measure minimum latency without draining the queue.
- **BBR's Solution**: BBR alternates states over time:
  1. It tracks the max delivery rate observed over a sliding window (estimating $\text{BtlBw}$).
  2. Every 10 seconds, it enters `PROBE_RTT`, throttling `cwnd` down to 4 packets for 200 ms to drain all queues, recording the lowest observed RTT as $\text{RTprop}$.
- Ref: Cardwell et al., "BBR: Congestion-Based Congestion Control", ACM Queue 2016.

</details>

<details><summary>4. In CUBIC (RFC 9438), what is the purpose of the parameter $W_{\text{max}}$, and how does the cubic curve behave when $t < K$ versus $t > K$?</summary>

**Target Memory and Stability Concavity.**

- $W_{\text{max}}$ is the saturation window size in packets immediately before the most recent packet drop occurred.
- $K = \sqrt[3]{\frac{W_{\text{max}} (1 - \beta)}{C}}$ is the mathematical time required to scale back up to $W_{\text{max}}$.
- **When $t < K$ (Concave Region)**: The window grows toward $W_{\text{max}}$, but the rate of growth decelerates as it approaches $W_{\text{max}}$, forming a flat plateau. This provides high stability and maximizes link utilization without triggering another drop.
- **When $t > K$ (Convex Region)**: The window has operated safely at $W_{\text{max}}$ without loss. CUBIC assumes background conditions have improved or cross-traffic has departed, and accelerates its growth rate exponentially upward to probe for new capacity.
- Ref: RFC 9438 Section 3.1; Ha et al., "CUBIC: A New TCP-Friendly High-Speed TCP Variant".

</details>

<details><summary>5. How does Explicit Congestion Notification (ECN) allow an AQM router to signal congestion without dropping packets? What headers and flags are modified?</summary>

**In-Band Congestion Feedback via IP and TCP Flags.**

1. **Sender Marking**: The sender marks the 2-bit ECN field in the IPv4 TOS or IPv6 Traffic Class byte as `ECT(0)` (`10`) or `ECT(1)` (`01`), indicating ECN support.
2. **Router Marking**: When an intermediate AQM router observes queue dwell time crossing threshold, instead of dropping the packet, it rewrites the 2-bit IP field to `CE` (`11` - Congestion Experienced).
3. **Receiver Reflection**: The receiver inspects the IP header. If `CE` is set, it sets the **`ECE` (ECN-Echo)** flag in the TCP header of its next outgoing cumulative ACK.
4. **Sender Backoff**: When the sender receives an ACK with `ECE=1`, it reduces its congestion window (`cwnd`) as if a packet loss had occurred. It then sets the **`CWR` (Congestion Window Reduced)** flag in its next data packet to acknowledge the signal, allowing the receiver to stop asserting `ECE`. Zero packets are dropped, avoiding retransmission overhead while preventing queue overflow.

- Ref: RFC 3168; Floyd, "TCP and Explicit Congestion Notification".

</details>

<details><summary>6. What is the fundamental operational difference between the Token Bucket algorithm and the Leaky Bucket algorithm in traffic shaping?</summary>

**Burst Tolerance vs Constant Smoothing.**

- **Token Bucket**: Accumulates tokens up to bucket depth $B$ at refill rate $r$. When a burst arrives, if enough tokens exist, packets transmit immediately at full wire line rate. It **allows bounded traffic bursts** up to $B$ bytes while enforcing long-term average rate $r$.
- **Leaky Bucket**: Places packets into a finite FIFO queue and releases them at a strictly constant rate $r$, regardless of arrival volume. It **completely smooths bursts** into an unvarying stream, introducing artificial queueing delay to all burst packets and tail-dropping excess arrivals once the queue fills.
- **Engineering Application**: Token bucket is favored by cloud API gateways and web services where legitimate burstiness (e.g. initial page loads, API batch calls) should proceed without unnecessary serialization delays.
- Ref: Kurose & Ross 9th ed., Section 7.5; Stevens TCP/IP Illustrated Vol. 1.

</details>

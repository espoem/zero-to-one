# Module 01: Network Layering, Packet Encapsulation & Latency Economics

Computer networking is the disciplined study of transmitting structured digital information across heterogeneous, unreliable physical media. Every communication system on the modern Internet balances mathematical physical limits—propagation delay, transmission serialization, queueing dynamics, and processing overhead—against architectural modularity. This module establishes the structural foundations of packet-switched communication, dissects binary encapsulation from the physical wire to application streams, formally analyzes the latency budget and Bandwidth-Delay Product (BDP), and dissects the binary architecture of the standard libpcap packet capture format.

---

## 1. Architectural Models: OSI Reference vs. TCP/IP Implementation

Modern network engineering often conflates the theoretical seven-layer Open Systems Interconnection (OSI) Reference Model (ISO/IEC 7498-1) with the four-layer Internet Protocol Suite (RFC 1122). In production software systems, the OSI model is a descriptive vocabulary for separation of concerns, whereas the TCP/IP stack represents the actual operational architecture implemented in operating system kernels and network interface controllers (NICs).

```mermaid
graph LR
    subgraph "OSI 7-Layer Model (Conceptual)"
        L7["Layer 7: Application"]
        L6["Layer 6: Presentation"]
        L5["Layer 5: Session"]
        L4_OSI["Layer 4: Transport"]
        L3_OSI["Layer 3: Network"]
        L2_OSI["Layer 2: Data Link"]
        L1_OSI["Layer 1: Physical"]
    end

    subgraph "TCP/IP 4-Layer Architecture (Operational)"
        A["Application Layer<br/>(HTTP, DNS, TLS, SSH)"]
        T["Transport Layer<br/>(TCP, UDP, QUIC)"]
        I["Internet Layer<br/>(IPv4, IPv6, ICMP)"]
        L["Link / Network Access Layer<br/>(Ethernet, Wi-Fi, ARP)"]
    end

    L7 -.-> A
    L6 -.-> A
    L5 -.-> A
    L4_OSI -.-> T
    L3_OSI -.-> I
    L2_OSI -.-> L
    L1_OSI -.-> L
```

The OSI Presentation layer (syntax translation, encryption, compression) and Session layer (session checkpointing, token management, multiplexing) were never realized as independent kernel abstractions in UNIX or POSIX systems. Instead, application developers manage session state and presentation encodings directly in user space through libraries such as OpenSSL, BoringSSL, protobuf, and JSON parsers.

### Protocol Data Units (PDUs) and Encapsulation

As application data traverses down the protocol stack toward the physical medium, each layer prepends a protocol-specific header (and occasionally appends a checksum trailer). This process is known as **encapsulation**. The inverse process on the receiving host is **decapsulation**.

| Architectural Layer | Unit of Data (PDU) | Common Protocols | Primary Identifier / Addressing |
| :-- | :-- | :-- | :-- |
| **Application** | Message / Stream | HTTP/2, DNS, gRPC, TLS | URI, Hostname, Session ID |
| **Transport** | Segment (TCP) / Datagram (UDP) | TCP, UDP, QUIC, SCTP | Port Number (16-bit) |
| **Internet / Network** | Packet / Datagram | IPv4, IPv6, ICMP, IPsec | IP Address (32-bit / 128-bit) |
| **Data Link** | Frame | Ethernet II, 802.11, PPP | MAC Address (48-bit EUI-48) |
| **Physical** | Bit / Symbol | 1000BASE-T, Optical NRZ/PAM4 | Electrical voltage, Optical pulse |

```
+-------------------------------------------------------------------------------------------------+
| Ethernet Frame (L2): Preamble | Dest MAC | Src MAC | EtherType (0x0800)                         |
| +---------------------------------------------------------------------------------------------+ |
| | IPv4 Packet (L3): Version, IHL, Total Length, TTL, Protocol (0x06), Src IP, Dest IP         | |
| | +-----------------------------------------------------------------------------------------+ | |
| | | TCP Segment (L4): Src Port, Dest Port, Seq Number, Ack Number, Flags, Window Size      | | |
| | | +-------------------------------------------------------------------------------------+ | | |
| | | | Application Payload (L7): HTTP/1.1 GET /index.html CRLF CRLF                        | | | |
| | | +-------------------------------------------------------------------------------------+ | | |
| | +-----------------------------------------------------------------------------------------+ | |
| +---------------------------------------------------------------------------------------------+ |
| Ethernet Trailer: Frame Check Sequence (FCS / CRC32)                                            |
+-------------------------------------------------------------------------------------------------+
```

### Packet Switching vs. Circuit Switching & Statistical Multiplexing

The architectural foundation of the Internet rests upon **packet switching** rather than the **circuit switching** model used in legacy Public Switched Telephone Networks (PSTN). In a circuit-switched network, a dedicated, continuous physical or time-slotted communication path (via Frequency-Division Multiplexing [FDM] or Time-Division Multiplexing [TDM]) is pre-allocated between endpoints before transmission begins. While circuit switching provides deterministic transmission latency and guaranteed bandwidth, it suffers from severe resource underutilization during idle periods (the "bursty" nature of application traffic) and requires blocking connection setup overhead.

In a packet-switched network, application messages are partitioned into discrete, independent chunks termed **packets** (Protocol Data Units). Intermediate network routers forward packets hop-by-hop using a **store-and-forward** transmission mechanism: the router must receive the entire packet before it can begin transmitting the first bit onto the outbound egress link.

```mermaid
flowchart LR
    subgraph CircuitSwitching["Circuit Switching (Pre-Allocated Dedicated Path)"]
        direction LR
        HostA["Host A"] -->|"Dedicated Bandwidth Reservation (FDM / TDM)"| Node1["Switch 1"]
        Node1 -->|"Dedicated Time Slot (Fixed Latency, Idle Waste)"| Node2["Switch 2"]
        Node2 -->|"Dedicated Circuit"| HostB["Host B"]
    end

    subgraph PacketSwitching["Packet Switching (Dynamic Store-and-Forward)"]
        direction LR
        Src["Host A"] -->|"Packet P1 (Header + Payload)"| R1["Router R1"]
        R1 -->|"Statistical Multiplexing (Shared Queue)"| R2["Router R2"]
        R2 -->|"Dynamic Path Selection (Independent Routing)"| Dst["Host B"]
    end
```

Packet switching achieves superior link efficiency through **statistical multiplexing**: independent data flows dynamically share transmission capacity on demand. If $N$ independent users each require bandwidth $B$ during active periods but are active only a fraction of time $p$, the probability that more than $k$ users transmit simultaneously on a shared link of capacity $C = k \cdot B$ follows the binomial distribution:

$$P(\text{congestion}) = \sum_{i=k+1}^{N} \binom{N}{i} p^i (1 - p)^{N - i}$$

For example, on a 1 Gbps link with users requiring 100 Mbps when active, circuit switching strictly caps capacity at 10 simultaneous users. Under statistical multiplexing where users are active 10% of the time ($p = 0.1$), 35 users can share the same link with a congestion probability of less than 0.0004 (0.04%), increasing infrastructure utilization by 350%.

However, statistical multiplexing introduces trade-offs that dictate modern internet systems engineering:

1. **Queueing Latency and Bufferbloat**: If momentary aggregate burst arrivals exceed link transmission speed, packets must wait in router buffers (FIFO queues), introducing variable queueing delay $d_{\text{queue}}$ and potential tail-drop packet loss.
2. **Packet Reordering**: Because routers evaluate routing tables independently (via Equal-Cost Multi-Path [ECMP] or dynamic interior gateway updates), individual packets within the same flow may traverse different physical links, arriving out of order at the destination.
3. **TCP Fast Retransmit Triggering**: When receiving out-of-order packets, the TCP receiver immediately emits Duplicate ACKs. If packets are reordered beyond the threshold (conventionally 3 Duplicate ACKs), the sender mistakenly infers packet loss and triggers unnecessary Fast Retransmit and congestion window throttling.

---

## 2. Binary Framing, Byte Order & Endianness

Network communication links connect disparate computer architectures. Systems such as x86-64 and modern ARM processors predominantly use **Little-Endian** byte ordering (least significant byte at the lowest memory address), whereas network protocol standards mandate **Big-Endian** byte ordering (most significant byte at the lowest memory address), designated universally as **Network Byte Order**.

When serializing multi-byte integers (such as 16-bit port numbers, 32-bit IPv4 addresses, or 32-bit sequence numbers) into network buffers, software must convert between Host Byte Order and Network Byte Order using standard primitives:

- `htons()` / `ntohs()`: Host to Network (and inverse) Short (16-bit).
- `htonl()` / `ntohl()`: Host to Network (and inverse) Long (32-bit).

```
32-bit Integer: 0x12345678 (Decimal: 305419896)

Little-Endian (Host Memory on x86/ARM):
Address:    [ 0x00 ] [ 0x01 ] [ 0x02 ] [ 0x03 ]
Value:      | 0x78   | 0x56   | 0x34   | 0x12   |

Big-Endian / Network Byte Order (Wire Transmit Order):
Byte Index: [ Byte 0 ] [ Byte 1 ] [ Byte 2 ] [ Byte 3 ]
Value:      | 0x12     | 0x34     | 0x56     | 0x78     |
```

In modern high-performance runtimes such as Node.js, `Buffer.prototype.readUInt16BE()` and `Buffer.prototype.writeUInt32BE()` handle these conversions explicitly, bypassing the underlying processor's native memory ordering.

---

## 3. Dissecting the Wire: The Libpcap Binary Architecture

The de facto standard for capturing and persisting raw network traffic is the **libpcap** file format (used by Wireshark, `tcpdump`, and Linux kernel packet taps). A pcap capture file consists of a 24-byte Global File Header, followed by a contiguous sequence of packet records. Each packet record contains a 16-byte Packet Record Header followed immediately by the raw, unpadded link-layer frame bytes.

```mermaid
classDiagram
    class PcapGlobalHeader {
        +uint32 magic_number (0xa1b2c3d4)
        +uint16 version_major (2)
        +uint16 version_minor (4)
        +int32 thiszone (GMT offset)
        +uint32 sigfigs (accuracy)
        +uint32 snaplen (max packet bytes)
        +uint32 network (LinkType, 1 = Ethernet)
    }

    class PcapPacketHeader {
        +uint32 ts_sec (seconds since epoch)
        +uint32 ts_usec (microseconds)
        +uint32 incl_len (captured bytes in file)
        +uint32 orig_len (actual length on wire)
    }

    class RawEthernetFrame {
        +byte[14] Ethernet_Header
        +byte[20] IPv4_Header
        +byte[20] TCP_Header
        +byte[] Payload
    }

    PcapGlobalHeader --> PcapPacketHeader : Followed by N records
    PcapPacketHeader --> RawEthernetFrame : Precedes frame bytes
```

### 1. Libpcap Global Header (24 Bytes)

| Byte Offset | Field Name | Data Type | Purpose & Canonical Value |
| :-- | :-- | :-- | :-- |
| `0x00 - 0x03` | `magic_number` | `uint32` | Identifies file format and endianness: `0xa1b2c3d4` indicates identical host endianness; `0xd4c3b2a1` indicates swapped endianness. |
| `0x04 - 0x05` | `version_major` | `uint16` | Major format version number (Standard: `2`). |
| `0x06 - 0x07` | `version_minor` | `uint16` | Minor format version number (Standard: `4`). |
| `0x08 - 0x0B` | `thiszone` | `int32` | GMT to local correction in seconds (typically `0`). |
| `0x0C - 0x0F` | `sigfigs` | `uint32` | Accuracy of timestamps in the capture (typically `0`). |
| `0x10 - 0x13` | `snaplen` | `uint32` | Snapshot length: maximum number of bytes captured per packet (e.g., `65535` or `262144`). |
| `0x14 - 0x17` | `network` | `uint32` | Data Link Type (DLT). `1` = `LINKTYPE_ETHERNET` (10/100/1000Mbps Ethernet frames). |

Implementation: [`../examples/lib/01-pcap-parser.ts`](../examples/lib/01-pcap-parser.ts) exports `parsePcapGlobalHeader` and `parsePcapPacketRecord`.

<!-- algorithm: PARSE_PCAP_GLOBAL_HEADER lib=../examples/lib/01-pcap-parser.ts#parsePcapGlobalHeader -->

```text
PARSE_PCAP_GLOBAL_HEADER(buffer)
  // invariant: every field read stays inside the 24-byte header and uses the endianness selected by magic_number
  1 if length(buffer) < 24 then return ERROR "too small"
  2 magic <- read_u32_be(buffer, 0)
  3 little_endian <- (magic = 0xd4c3b2a1)
  4 if magic != 0xa1b2c3d4 and not little_endian then return ERROR "bad magic"
  5 version_major <- read_u16(buffer, 4, little_endian)
  6 version_minor <- read_u16(buffer, 6, little_endian)
  7 this_zone <- read_i32(buffer, 8, little_endian)
  8 sig_figs <- read_u32(buffer, 12, little_endian)
  9 snap_len <- read_u32(buffer, 16, little_endian)
  10 network <- read_u32(buffer, 20, little_endian)
  11 return header(magic, version_major, version_minor, this_zone, sig_figs, snap_len, network)
```

**Complexity:** $O(1)$ time and $O(1)$ auxiliary space (seven fixed-offset header fields).

**Optimizations:** Rejecting short buffers before any decode avoids partial-state errors; choosing one endianness flag once removes per-field branches; returning a fixed-shape object lets callers read all seven fields without reparsing. The trade-off is that the original magic value is preserved alongside decoded fields, so callers must still inspect endianness when interpreting subsequent record headers.

### 2. Libpcap Packet Record Header (16 Bytes)

| Byte Offset | Field Name | Data Type | Purpose & Canonical Value |
| :-- | :-- | :-- | :-- |
| `0x00 - 0x03` | `ts_sec` | `uint32` | UNIX timestamp seconds when packet arrived at network interface. |
| `0x04 - 0x07` | `ts_usec` | `uint32` | Microsecond fraction of arrival timestamp (or nanoseconds in nanosecond pcap). |
| `0x08 - 0x0B` | `incl_len` | `uint32` | Number of packet bytes actually captured and saved in this record ($\le \text{snaplen}$). |
| `0x0C - 0x0F` | `orig_len` | `uint32` | Actual length of packet as transmitted over the physical wire. |

<!-- algorithm: PARSE_PCAP_PACKET_RECORD lib=../examples/lib/01-pcap-parser.ts#parsePcapPacketRecord -->

```text
PARSE_PCAP_PACKET_RECORD(buffer, offset)
  // invariant: 0 <= offset and offset + 16 + incl_len <= length(buffer) before the frame slice is returned
  1 if length(buffer) - offset < 16 then return ERROR "truncated record"
  2 ts_sec <- read_u32_be(buffer, offset)
  3 ts_usec <- read_u32_be(buffer, offset + 4)
  4 incl_len <- read_u32_be(buffer, offset + 8)
  5 orig_len <- read_u32_be(buffer, offset + 12)
  6 frame_start <- offset + 16
  7 frame_end <- frame_start + incl_len
  8 if frame_end > length(buffer) then return ERROR "truncated frame"
  9 frame <- slice(buffer, frame_start, frame_end)
  10 return (record_header(ts_sec, ts_usec, incl_len, orig_len), frame, frame_end)
```

**Complexity:** $O(1)$ time excluding the zero-copy frame slice; $O(1)$ auxiliary space.

**Optimizations:** Reading the 16-byte record header at a computed offset avoids rescanning earlier records; returning `frame_end` as `nextOffset` makes sequential file walks a single linear pass. The slice is a view rather than a copy, trading memory retention of the capture buffer for zero-copy parsing.

If `incl_len < orig_len`, the packet was truncated during capture due to the configured `snaplen` parameter.

---

## 4. Latency Economics & The Four Delay Components

Network throughput measures the quantity of data transferred per unit time, but user-perceived performance is overwhelmingly governed by **round-trip latency**. The total nodal delay ($d_{\text{nodal}}$) experienced by a packet traversing a link from node $A$ to node $B$ is the sum of four discrete physical and computational components:

$$d_{\text{nodal}} = d_{\text{proc}} + d_{\text{queue}} + d_{\text{trans}} + d_{\text{prop}}$$

### 1. Processing Delay ($d_{\text{proc}}$)

The time required by a router, switch, or host CPU to inspect packet headers, verify checksums, parse routing tables (Longest Prefix Match), and execute firewall rules or NAT translations. On modern hardware equipped with hardware ternary content-addressable memory (TCAM) or eBPF/XDP offload, $d_{\text{proc}}$ is typically in the range of microseconds ($\mu\text{s}$) or sub-microseconds.

### 2. Queueing Delay ($d_{\text{queue}}$)

The time a packet sits in switch or router memory buffers awaiting transmission onto the outbound transmission link. Queueing delay is non-deterministic and dynamic. If $L$ is the packet size in bits, $R$ is transmission rate in bits/second, and $a$ is the average packet arrival rate (packets/second), the **traffic intensity** $I$ is:

$$I = \frac{L \cdot a}{R}$$

- If $I \approx 0$: Queueing delay approaches zero.
- As $I \to 1$: Queueing delay increases asymptotically toward infinity as queues fill.
- If $I > 1$: Inflow exceeds link capacity; buffer queues overflow and packets are dropped.

### 3. Transmission Delay / Serialization Delay ($d_{\text{trans}}$)

The physical time required to push all bits of a packet into the physical transmission medium. It is strictly a function of packet length and link bit-rate, completely independent of geographic distance:

$$d_{\text{trans}} = \frac{L}{R}$$

Where $L$ is packet length in bits and $R$ is link transmission speed in bits/second ($\text{bps}$).

- _Example_: Pushing a 1500-byte (12,000 bits) packet onto a 1 Gbps link requires: $$d_{\text{trans}} = \frac{12,000\text{ bits}}{10^9\text{ bps}} = 12\,\mu\text{s}$$
- Pushing the same packet onto a 10 Mbps legacy link requires: $$d_{\text{trans}} = \frac{12,000\text{ bits}}{10^7\text{ bps}} = 1.2\text{ ms}$$

### 4. Propagation Delay ($d_{\text{prop}}$)

The time required for an electromagnetic or optical bit to physically travel through the transmission medium from source to destination. It is strictly a function of physical distance and the speed of light in the physical medium, completely independent of packet size or link bandwidth:

$$d_{\text{prop}} = \frac{d}{s}$$

Where $d$ is the physical path distance (in meters) and $s$ is the propagation speed of the signal in the medium. In fiber optic glass ($c_{\text{glass}} \approx \frac{2}{3} c \approx 200,000\text{ km/s}$), light travels roughly 1 millisecond per 200 km (or $5\,\mu\text{s}$ per kilometer).

- _Transatlantic fiber (London to New York, $\approx 5,500\text{ km}$)_: $$d_{\text{prop}} = \frac{5,500\text{ km}}{200,000\text{ km/s}} \approx 27.5\text{ ms} \quad (\text{One-way propagation})$$ $$\text{Minimum theoretical physical RTT} \approx 55\text{ ms}$$

No software optimization, compression algorithm, or high-bandwidth link can ever reduce this physical propagation floor.

---

## 5. The Bandwidth-Delay Product (BDP)

The **Bandwidth-Delay Product (BDP)** defines the volume of data that can be "in flight" across a communication network at any given instant. It represents the capacity of the network pipe between sender and receiver:

$$\text{BDP} = R \times \text{RTT}$$

Where $R$ is the bottleneck transmission capacity (bits/second) and $\text{RTT}$ is the round-trip time (seconds).

```
Sender ═════════════════════════════════════════════════════════════════> Receiver
        [ Packet 3 ]   [ Packet 2 ]   [ Packet 1 ] (In flight on wire)
<═════════════════════════════════════════════════════════════════
        [ ACK 0 ]                                  (In flight return)

Total Pipe Capacity = Bandwidth × Round-Trip Time
```

### Engineering Implications of High BDP Networks

Consider a transatlantic 10 Gbps cloud interconnect with an RTT of 80 ms: $$\text{BDP} = 10 \times 10^9\text{ bps} \times 0.080\text{ s} = 800,000,000\text{ bits} = 100\text{ Megabytes}$$

If a TCP sender has a maximum socket receive window (`SO_RCVBUF`) capped at 64 KB (the historical 16-bit TCP window size without RFC 7323 Window Scaling), the sender can transmit at most 64 KB before stopping to wait for an acknowledgment. The maximum achievable throughput is bounded by:

$$\text{Throughput}_{\text{max}} \le \frac{\text{Window Size}}{\text{RTT}} = \frac{65,535 \times 8\text{ bits}}{0.080\text{ s}} = 6.55\text{ Mbps}$$

Despite paying for a 10 Gbps pipe, a single TCP stream achieves less than 0.07% link utilization unless TCP Window Scaling is enabled and kernel socket buffers are tuned to match the BDP.

---

## 6. Then vs. Now: Architectural Evolution

| Dimension | Legacy Practice (Then) | Modern Architecture (Now) | Rationale for Transition |
| :-- | :-- | :-- | :-- |
| **Layer Isolation** | Strict OSI boundary separation; kernel space handles L2-L4, user space handles L7 via standard POSIX sockets. | Cross-layer optimization; eBPF/XDP processes packets at driver layer; user-space network stacks (DPDK, QUIC). | Kernel context-switch overhead and socket lock contention degrade 100 Gbps line-rate processing. |
| **TCP Window Limit** | Fixed 16-bit window field in TCP header limiting in-flight data to 64 KB ($65,535\text{ bytes}$). | RFC 7323 Window Scaling option up to factor $2^{14}$, enabling 1 GB receive windows. | BDP of high-speed gigabit and transatlantic links drastically exceeded historical memory limits. |
| **Latency Mitigation** | Adding raw bandwidth (upgrading T1 $\to$ 100Mbps $\to$ 1Gbps). | Edge termination, Anycast CDNs, 0-RTT handshakes, protocol coalescing (QUIC). | Latency is bounded by the speed of light; adding bandwidth does not reduce physical propagation delay. |
| **Packet Inspection** | Slow user-space `libpcap` copies every packet across kernel-user boundary using `recvfrom()`. | Zero-copy `AF_XDP` sockets and memory-mapped ring buffers (`PACKET_MMAP`). | Eliminates packet memory copies and TLB cache invalidation under multi-million packet-per-second loads. |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Snaplen Truncation Misread as Malformed Payload**

- **Naive assumption / failure mode:** A pipeline assumes every captured record contains the complete on-wire packet and parses transport payloads from `incl_len` bytes without checking `orig_len`.
- **Mechanism and observable signal:** When `snaplen` is smaller than the frame, `incl_len` records the captured prefix while `orig_len` retains the wire length; the frame slice ends early, so application payload decoders see truncated TLS/DNS records and emit parse errors or bogus payload lengths on frames that were valid on the wire.
- **Production practice and trade-off:** Preserve both lengths in capture metadata and make analyzers distinguish capture truncation from protocol malformation; raising `snaplen` restores payload visibility at the cost of capture disk I/O and retention of sensitive payload bytes, while lowering it saves space but loses application evidence.

**Case 2: High-BDP Path Starved by an Unscaled Window**

- **Naive assumption / failure mode:** Operators upgrade a transatlantic path to 10 Gbps and assume single-stream throughput will scale because propagation delay and link rate are unchanged from the WAN design point.
- **Mechanism and observable signal:** With an 80 ms RTT the BDP is roughly 100 MB, so an unscaled 64 KB window bounds one stream near 6.55 Mbps; link utilization stays low while every request pays the full RTT serialization cadence, visible as low throughput with low loss on a high-RTT path.
- **Production practice and trade-off:** Negotiate RFC 7323 window scaling, size socket buffers to the path BDP, and pair large windows with pacing or AQM; the larger in-flight window raises per-connection memory and can deepen queues on bottleneck links unless queue management bounds delay.

**Case 3: Full-Payload Capture Perturbing a Busy Tap**

- **Naive assumption / failure mode:** An engineer attaches a default full-packet capture to a high-rate interface during an incident, assuming capture is passive and cannot change the traffic it observes.
- **Mechanism and observable signal:** Copying every packet across the kernel-user boundary and writing it to disk consumes CPU and ring buffer space; once the capture ring overflows the kernel increments drop counters and missing packets distort retransmission and timing analysis, while the capture process itself appears busy.
- **Production practice and trade-off:** Scope captures with a tight BPF filter, bounded snap length, and ring-buffered file rotation, or use zero-copy `AF_PACKET`/`AF_XDP` taps when line rate demands it; tighter filters and shorter snapshots reduce perturbation but may omit the bytes needed to prove payload-level corruption.

## Expert and Niche Boundary Cases

- **Checksum self-exclusion during incremental IPv4 verification — Trigger:** A router or host recomputes the IPv4 header checksum by summing all 16-bit words including bytes 10–11 where the old checksum is stored. **Observable signal:** The computed field mismatches a valid packet, or a packet whose checksum is valid is rejected after TTL decrement because the checksum words were summed twice. **Blast radius:** Every forwarded packet on the affected path fails verification or is silently dropped by checksum-offloading NICs and middleboxes. **Decision/containment rule:** Zero or skip the checksum field before folding the one's-complement sum, and validate recomputation by checking that including the stored checksum folds to all ones. Proof: [`../examples/01-pcap-and-packet-parser.test.ts`](../examples/01-pcap-and-packet-parser.test.ts) › `"property test: IPv4 checksum calculation satisfies one-complement property"` — generates headers with varying addresses and IDs, writes the computed checksum at bytes 10–11, and asserts `parseIPv4Header` reports `isValidChecksum === true`.
- **Opposite-endian pcap global header swaps every multi-byte field — Trigger:** A capture written on a little-endian host is parsed on a big-endian reader so the magic reads as `0xd4c3b2a1` and all later 16/32-bit fields are byte-swapped. **Observable signal:** `versionMajor`, `snapLen`, and `network` decode to implausible values unless each field is read with the swapped endianness selected from the magic. **Blast radius:** Whole capture files become unreadable or silently yield wrong snapshot limits and link types. **Decision/containment rule:** Select per-file endianness from the two valid magic values before decoding any field and reject all other magic values. Proof: non-executable — the suite in `../examples/` exercises only the native big-endian magic path and does not construct a byte-swapped header; see [§3](#3-dissecting-the-wire-the-libpcap-binary-architecture).
- **Truncated trailing packet record must fail before slicing — Trigger:** A capture file is cut mid-record after the 16-byte record header or partway through `incl_len` frame bytes. **Observable signal:** `frameEnd` exceeds `buffer.length`, so a slice without a bounds check silently returns short bytes that look like a malformed Ethernet frame. **Blast radius:** Downstream dissectors misattribute corruption and can read stale offsets from a partially loaded buffer. **Decision/containment rule:** Validate `offset + 16 + incl_len <= buffer.length` before creating any frame slice and treat the record as truncated. Proof: non-executable — the suite in `../examples/` covers global-header and IPv4 parsing but has no packet-record fixture; see [§3](#3-dissecting-the-wire-the-libpcap-binary-architecture).

## Continuity

- **Next module:** [Module 02: Link Layer Mechanics, Switching & Physical MTU Dynamics](02-link-layer-and-switching.md) descends into the Ethernet frame, VLAN tags, ARP/NDP, and MTU boundaries that carry the packets dissected here.
- **Study path:** Stop 1 of 6 (Packet Foundations & Link Boundary) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-packet-foundations-to-linux-operations).
- **Cross-track ownership:** [languages/javascript · Module 11 §2: Typed arrays and DataView](../../../languages/javascript/modules/11-binary-data-memory-model.md#2-typed-arrays-and-dataview) owns binary buffer views and host byte-order handling in the language runtime; this track owns wire-order layout, encapsulation, capture file headers, and latency economics.

## Interview Drill

<details><summary>1. Why is the OSI model described as an architectural taxonomy rather than an implementation standard?</summary>

**Operational vs Conceptual Design.** The OSI model defines a clean 7-layer theoretical separation of concerns, but no major commercial operating system ever implemented it directly. The Internet evolved on the 4-layer TCP/IP suite (RFC 1122), where Layers 5 (Session) and 6 (Presentation) were absorbed entirely into user-space application runtimes. Furthermore, high-performance modern architectures deliberately break layer boundaries: NIC hardware performs L4 TCP segmentation offload (TSO) and L3 checksum verification, while eBPF filters packets at Layer 2/3 before the kernel network stack even allocates an `sk_buff`.

- Ref: Kurose & Ross 9th ed., Section 1.5; Stevens TCP/IP Illustrated Vol. 1.

</details>

<details><summary>2. A 1 Gbps link connects two datacenters separated by 2,000 km of optical fiber. What is the one-way transmission delay and propagation delay for a standard 1,500-byte frame?</summary>

**Calculations:**

1. **Transmission Delay ($d\_{\text{trans}} = \frac{L}{R}$)**: $$L = 1,500\text{ bytes} \times 8 = 12,000\text{ bits}$$ $$R = 10^9\text{ bps}$$ $$d_{\text{trans}} = \frac{12,000}{10^9} = 1.2 \times 10^{-5}\text{ s} = 12\,\mu\text{s}$$
2. **Propagation Delay ($d\_{\text{prop}} = \frac{d}{s}$)**: $$s \approx 200,000\text{ km/s} \quad (\text{speed of light in optical silica fiber})$$ $$d = 2,000\text{ km}$$ $$d_{\text{prop}} = \frac{2,000}{200,000} = 0.01\text{ s} = 10\text{ ms}$$ Notice that $d_{\text{prop}}$ ($10,000\,\mu\text{s}$) is nearly 833 times larger than $d_{\text{trans}}$ ($12\,\mu\text{s}$). Upgrading the link to 10 Gbps reduces transmission delay to $1.2\,\mu\text{s}$, but propagation delay remains completely fixed at 10 ms.

- Ref: RFC 1122; Kurose & Ross 9th ed., Section 1.4.

</details>

<details><summary>3. What is the magic number in a standard libpcap header, and how does a parser use it to determine file endianness?</summary>

**Endianness Detection.** The first 4 bytes of a standard libpcap global header contain the magic number `0xa1b2c3d4`. When a parser reads these 4 bytes into a 32-bit unsigned integer:

- If the integer evaluates to `0xa1b2c3d4`, the capture file was written using the same endianness as the host machine running the parser.
- If the integer evaluates to `0xd4c3b2a1` (the reversed byte sequence), the capture file was generated on an architecture with the opposite byte ordering. The parser must swap all subsequent multi-byte header fields (`snaplen`, `network`, `ts_sec`, `incl_len`) when reading.
- A value of `0xa1b23c4d` indicates a nanosecond-resolution pcap variant.
- Ref: libpcap file format specification; tcpdump man page.

</details>

<details><summary>4. If a transatlantic connection has an RTT of 70 ms and a bottleneck link speed of 40 Gbps, calculate the required TCP window size to achieve 100% link utilization.</summary>

**Bandwidth-Delay Product:** $$\text{BDP} = R \times \text{RTT}$$ $$\text{BDP} = 40 \times 10^9\text{ bps} \times 0.070\text{ s} = 2.8 \times 10^9\text{ bits} = 350,000,000\text{ bytes} \approx 333.78\text{ MiB}$$ To fully saturate this link without stalling for ACKs, the sender and receiver must negotiate TCP Window Scaling (RFC 7323) and allocate at least $350\text{ MB}$ of socket buffer space (`net.ipv4.tcp_wmem` and `net.ipv4.tcp_rmem`). With historical unscaled 16-bit windows (max 64 KB), the maximum achievable throughput is only $7.49\text{ Mbps}$, utilizing less than 0.02% of available bandwidth.

- Ref: RFC 7323; Jacobson et al., "TCP Extensions for High Performance".

</details>

<details><summary>5. In packet capture analysis, what is the difference between `incl_len` and `orig_len` in the packet record header? Under what condition are they unequal?</summary>

**Snapshot Truncation.**

- `orig_len` (Original Length) is the exact number of bytes the packet had as it traversed the physical wire.
- `incl_len` (Included Length) is the number of bytes actually saved into the pcap file. They are unequal whenever the packet capture was initiated with a **snaplen** (snapshot length) parameter smaller than the packet size. For example, running `tcpdump -s 96` records only the first 96 bytes (capturing L2, L3, and L4 headers for protocol inspection while discarding payload data for performance and privacy). In this scenario, for a 1500-byte packet, `orig_len` is 1500 while `incl_len` is 96.
- Ref: libpcap file format standard; tcpdump documentation.

</details>

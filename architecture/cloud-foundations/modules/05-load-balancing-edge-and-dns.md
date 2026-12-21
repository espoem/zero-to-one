# Module 05: Load Balancing, Edge and DNS

Distributing traffic across redundant compute fleets is essential for cloud reliability and scalability. Engineers must understand the boundaries between transport-layer (Layer 4) and application-layer (Layer 7) routing, the mechanics of health checking and connection draining, CDN edge caching semantics, and the operational limitations of DNS-based failover.

## 1. Layer 4 vs. Layer 7 Load Balancing

Cloud load balancers operate at two distinct layers of the OSI model:

| Dimension | Layer 4 (Transport / NLB) | Layer 7 (Application / ALB) |
| :-- | :-- | :-- |
| **Protocol Inspection** | Evaluates TCP / UDP packets, IP addresses, and ports | Evaluates HTTP / HTTPS headers, paths, query params, cookies |
| **Connection Termination** | Connection passthrough / proxy without decoding TLS application data | Full reverse proxy; terminates client TLS and initiates a new TCP connection to target |
| **Throughput & Latency** | Extreme throughput (millions of requests/sec) with ultra-low latency ($\mu\text{s}$) | High throughput with processing latency (typically $1 - 5\text{ ms}$) |
| **Client IP Preservation** | Preserved natively in IP header (with passthrough) or via PROXY protocol | Client IP rewritten; original client IP forwarded via `X-Forwarded-For` header |
| **Routing Intelligence** | Round-robin / 5-tuple hash based on source/dest IP and port | Path-based routing (`/api` vs. `/static`), host headers, HTTP method, and gRPC routing |

```mermaid
flowchart TD
    Client["Client Request"] --> LB{"Load Balancer Tier"}
    LB -->|"L4: Direct TCP Passthrough"| TargetL4["Target Fleet: Preserves Source IP natively"]
    LB -->|"L7: Terminates TLS & Inspects HTTP"| ReverseProxy["ALB Reverse Proxy: Reads Headers, Path & Cookie"]
    ReverseProxy -->|"Injects X-Forwarded-For"| TargetL7["Target Fleet: Decoded HTTP Payload"]
```

## 2. Anycast vs. Regional Routing

- **Regional Load Balancing (e.g., AWS ALB / NLB)**: The load balancer's VIPs (Virtual IPs) resolve to specific IP addresses assigned to local Availability Zones within a single geographic region. Client packets traverse the public internet until reaching the region's border routers.
- **Global Anycast Load Balancing (e.g., Google Cloud Global External Application LB, Cloudflare)**: The load balancer advertises the exact same public IPv4/IPv6 address from hundreds of Edge Point-of-Presence (POP) locations worldwide using BGP Anycast routing. Client packets enter the provider's private fiber network at the nearest edge datacenter and traverse high-speed private backbone lines to the target compute region, dramatically reducing TCP handshake and TLS negotiation latency.

## 3. Health Checks and Connection Draining

To maintain high availability, load balancers continuously probe backend targets to detect failures before routing production traffic.

```mermaid
sequenceDiagram
    autonumber
    participant LB as "Application Load Balancer"
    participant T as "Target Instance / Pod"

    loop Continuous Monitoring
        LB->>T: HTTP GET /healthz
        T-->>LB: 200 OK
    end
    Note over T: Instance begins shutting down / failing
    LB->>T: HTTP GET /healthz
    T-->>LB: 500 Internal Error (Check 1 fails)
    LB->>T: HTTP GET /healthz
    T-->>LB: 500 Internal Error (Check 2 fails - Unhealthy Threshold reached!)
    Note over LB: Target deregistered: Stops sending NEW requests
    loop Connection Draining (e.g. 300s)
        LB->>T: Allows existing in-flight HTTP requests to complete
    end
    Note over T: All connections closed. Target safely terminated.
```

- **Health Check Thresholds**: Configured with a consecutive success count (e.g., 2 healthy checks to register) and consecutive failure count (e.g., 2 failed checks to deregister).
- **Connection Draining (Deregistration Delay)**: When a target fails health checks or is scheduled for termination (e.g., during deployment or autoscaling scale-in), the load balancer immediately stops directing _new_ requests to it. It keeps existing active TCP connections open for a configured window (typically 300 seconds) to allow in-flight transactions to drain gracefully without throwing HTTP 502/504 errors to end users.

## 4. Edge Caching and Content Delivery Networks (CDNs)

A Content Delivery Network (e.g., Amazon CloudFront, Cloudflare, Azure Front Door) caches static assets and API responses at edge points of presence close to users.

### The Cache Key

The **Cache Key** is the unique identifier used by the CDN to determine whether an incoming request can be served from cache or must be forwarded to the origin server.

- Default Cache Key: `Protocol + Hostname + URL Path`.
- Cache Key Inflation Trap: Including dynamic HTTP headers (such as `User-Agent` or all cookies) in the cache key fragments the cache. If `User-Agent` is included, identical requests from Chrome 120.1 and Chrome 120.2 generate separate cache misses, reducing the cache hit ratio to near zero.
- **Best Practice for Asset Updates**: Rather than calling expensive and slow CDN cache invalidations, deploy static assets with content-hashed URLs (e.g., `bundle.8a7b9c.js`) and configure an immutable cache header: `Cache-Control: public, max-age=31536000, immutable`.

## 5. DNS-Based Failover and the TTL Caching Reality

Global Server Load Balancing (GSLB) uses DNS routing (e.g., AWS Route 53 latency or failover routing policies) to steer users across multiple cloud regions.

### The DNS TTL Caching Problem

While DNS failover is widely used for disaster recovery, engineers must understand that **DNS is not an instantaneous routing protocol**.

```mermaid
flowchart TD
    Origin["Region A Fails (Outage Detected in 30s)"] --> DNS["Route 53 Updates A Record to Region B"]
    DNS -.->|"TTL = 60s"| Resolver["Public Recursive Resolvers (ISP / 8.8.8.8)"]
    Resolver -.->|"JVM Caches Indefinitely"| Client["Enterprise Java Client (Caches Old IP)"]
    Client -->|"CONTINUES SENDING TRAFFIC TO DEAD REGION A"| Broken["Dead Region A (Black Hole)"]
```

1. **Resolver Caching**: Even if a DNS record has a configured TTL of 60 seconds, thousands of intermediate ISP recursive resolvers enforce a minimum TTL floor (often 300 seconds or higher), ignoring low TTL values.
2. **Client-Side JVM Caching**: Many runtime environments (most notably the Java Virtual Machine) historically cache DNS resolutions forever in memory (`networkaddress.cache.ttl = -1`). Even when public DNS updates, the application process never issues another DNS lookup until the process is restarted.
3. **Architectural Takeaway**: DNS failover is appropriate for multi-minute regional disaster recovery scenarios, but cannot be relied upon for sub-second, zero-downtime microservice failovers. Sub-second failover requires Anycast routing or active global reverse proxies.

## 6. Executable Proofs

The DNS failover timeline calculations, JVM caching latency bounds, and L4 vs. L7 protocol inspection differences are verified in our test suite:

| Assertion / Invariant | Implementation Mechanism | Test File Reference |
| :-- | :-- | :-- |
| **DNS Failover Stale Window** | Calculates maximum client-side traffic black-holing latency under TTL caching | [`../examples/05-load-balancing-and-dns-failover.test.ts`](../examples/05-load-balancing-and-dns-failover.test.ts) |
| **Layer 4 vs Layer 7 Boundaries** | Proves protocol inspection and client IP preservation invariants | [`../examples/05-load-balancing-and-dns-failover.test.ts`](../examples/05-load-balancing-and-dns-failover.test.ts) |

## 7. Then vs. Now: Traffic Management Paradigm Shift

- **Then**: Single regional hardware load balancers, DNS failover with 3600s TTLs, and manual CDN purge scripts run after every deployment.
- **Now**: Global Anycast edge ingress, Layer 7 content-based routing with automated connection draining, and immutable content-hashed cache keys with `max-age=31536000`.

## 8. Provider Mapping Matrix

| Concept | AWS | Google Cloud | Microsoft Azure | Cloudflare |
| :-- | :-- | :-- | :-- | :-- |
| **Layer 7 Load Balancer** | Application Load Balancer (ALB) | Global External Application LB | Application Gateway | Cloudflare Load Balancing |
| **Layer 4 Load Balancer** | Network Load Balancer (NLB) | Regional External Passthrough NLB | Azure Load Balancer (Standard) | Cloudflare Spectrum |
| **Authoritative DNS** | Amazon Route 53 | Cloud DNS | Azure DNS | Cloudflare DNS (1.1.1.1) |
| **Global CDN** | Amazon CloudFront | Cloud CDN | Azure Front Door | Cloudflare CDN |
| **Anycast Edge Accelerator** | AWS Global Accelerator | External Application LB (Native) | Azure Front Door | Cloudflare Global Network |

## 9. Algorithm: DNS Failover Stale Window Bound

<!-- algorithm: DNS_STALE_WINDOW lib=../examples/lib/05-edge-and-dns.ts#calculateMaximumClientStaleWindow -->

```text
DNS_STALE_WINDOW(config)
1  effectiveCache := max(config.configuredTtlSeconds, config.jvmDnsCacheSeconds)
2  // invariant: effectiveCache is at least both the configured resolver TTL and the client-side cache lifetime, so the stale window cannot be smaller than either caching layer
3  staleWindow := config.detectionSeconds + effectiveCache
4  return staleWindow
```

**Optimizations:** Reducing the bound to a constant-time maximum of two cache timers avoids simulating every recursive resolver in the path; the trade-off is that a stricter model can add resolver-imposed TTL floors as another term. **Complexity:** $O(1)$ time and $O(1)$ space.

Implementation: [`examples/lib/05-edge-and-dns.ts`](../examples/lib/05-edge-and-dns.ts).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Cache key inflation from volatile headers**

- **Naive assumption / failure mode:** Including `User-Agent`, all cookies, and every query parameter in the CDN cache key is assumed to improve correctness without hurting cacheability.
- **Mechanism and observable signal:** Each browser or cookie variation becomes a distinct cache key, so the edge hit ratio collapses toward zero and origin request volume rises; the signal is a near-zero edge cache hit ratio alongside increased origin latency and egress.
- **Production practice and trade-off:** Normalize the cache key to protocol, host, path, and only the query parameters that alter content, and publish immutable content-hashed asset URLs; the trade-off is a deliberate invalidation and versioning discipline instead of relying on header fragmentation.

**Case 2: Deployment terminating targets before in-flight requests finish**

- **Naive assumption / failure mode:** Deregistering or terminating old instances immediately after a health check change is assumed to be safe because new instances are already healthy.
- **Mechanism and observable signal:** Active requests on the draining target are cut when the process exits, producing a burst of HTTP 502 or 504 responses during the rollout; the signal is error spikes aligned with deployment timestamps and healthy new targets.
- **Production practice and trade-off:** Combine health-check thresholds with a deregistration delay and application-level graceful shutdown so new traffic stops first and in-flight requests drain; the trade-off is slower deployments and longer-lived target capacity during rollouts.

**Case 3: Client-side DNS cache extending a failover window**

- **Naive assumption / failure mode:** Lowering the authoritative record TTL to a few seconds is assumed to make DNS failover near-instantaneous during a regional outage.
- **Mechanism and observable signal:** Recursive resolvers may enforce a TTL floor and some client runtimes cache resolutions independently, so clients keep sending traffic to the failed region; the signal is continued timeouts from a subset of clients after the DNS record already points to the healthy region.
- **Production practice and trade-off:** Use DNS failover for multi-minute regional recovery and front critical endpoints with anycast or a global reverse proxy for sub-second steering; the trade-off is additional global ingress cost and configuration complexity.

## Expert and Niche Boundary Cases

- **DNS stale window bound — Trigger:** A regional endpoint fails and clients depend on DNS failover while the runtime caches a resolved address longer than the configured record TTL. **Observable signal:** The computed stale window is detection time plus the larger of the configured TTL and the client cache duration: 90 seconds for a standard client and 330 seconds when the JVM cache is 300 seconds. **Blast radius:** Underestimating the stale window leaves client traffic black-holed to the failed region longer than the recovery runbook predicts. **Decision/containment rule:** Size the failover RTO from the maximum cache layer in the actual client population, not only the authoritative TTL. Proof: [`../examples/05-load-balancing-and-dns-failover.test.ts`](../examples/05-load-balancing-and-dns-failover.test.ts) › `"models DNS TTL caching latency and client-side failover delay"` — asserts 90 seconds for the standard client and 330 seconds for the client with a 300-second JVM cache.
- **Layer 4 passthrough versus Layer 7 inspection — Trigger:** A load balancer must either preserve the source IP without inspecting HTTP headers or inspect headers and forward the original client IP explicitly. **Observable signal:** The Layer 4 model reports no HTTP header inspection and native source IP preservation, while the Layer 7 model reports header inspection and requires `X-Forwarded-For` or PROXY protocol. **Blast radius:** Assuming Layer 4 path routing or Layer 7 native source IP preservation breaks security rules that key on client IP or routing policy. **Decision/containment rule:** Select the load-balancer layer from protocol inspection and source-IP requirements, and ensure application logs consume the agreed forwarding header. Proof: [`../examples/05-load-balancing-and-dns-failover.test.ts`](../examples/05-load-balancing-and-dns-failover.test.ts) › `"differentiates L4 connection passthrough from L7 TLS-terminating reverse proxies"` — asserts header inspection is false and native IP preservation true for L4, and the inverse for L7.
- **Anycast edge versus regional VIP route convergence — Trigger:** A client must reach a failed regional endpoint while BGP anycast withdraws and reconverges routes globally. **Observable signal:** Regional DNS and virtual IP steering converge on network timescales while client caches and application connection pools lag behind. **Blast radius:** Treating anycast advertisement as an instant application failover signal leaves stale connections pinned to the failed region. **Decision/containment rule:** Place anycast at globally replicated edge ingress and treat regional VIP failover as a multi-minute steering mechanism. Proof: non-executable — BGP anycast route convergence and regional VIP steering are not simulated by the deterministic suite in `../examples/`; see [Anycast vs. Regional Routing](#2-anycast-vs-regional-routing).

## Continuity

- **Previous module:** [Module 04: Virtual Networking and CIDR Planning](04-virtual-networking.md)
- **Next module:** [Module 06: Compute Models and Elasticity](06-compute-models.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 5 of 14 on the ordered route: covers global traffic distribution and its DNS caching limits before compute elasticity.
- **Cross-track ownership:** [networking · Module 13 §1: Layer 4 vs. Layer 7 Load Balancing Architecture](../../../architecture/networking/modules/13-load-balancing-cdn-nat.md#1-layer-4-vs-layer-7-load-balancing-architecture) owns load-balancer architecture and distribution algorithms; this track adds managed cloud health checks, connection draining, and anycast acceleration.
- **Cross-track ownership:** [networking · Module 13 §5: Content Delivery Networks (CDNs) & RFC 9111 Caching](../../../architecture/networking/modules/13-load-balancing-cdn-nat.md#5-content-delivery-networks-cdns--rfc-9111-caching) owns CDN and HTTP caching mechanics; this track adds cloud cache-key inflation and immutable asset versioning.
- **Cross-track ownership:** [networking · Module 08 §6: Caching Dynamics: Negative Caching & Serve-Stale](../../../architecture/networking/modules/08-dns.md#6-caching-dynamics-negative-caching--serve-stale) owns DNS resolver caching dynamics; this track adds cloud GSLB failover and client-side DNS cache limits.

---

## Interview Drill

<details><summary>1. When should an architect choose a Network Load Balancer (Layer 4) over an Application Load Balancer (Layer 7)?</summary>

An architect should select a Layer 4 Network Load Balancer (NLB) when: (1) The application requires non-HTTP protocols (e.g., raw TCP, UDP, gaming protocols, VoIP, or proprietary binary RPCs); (2) The workload demands extreme, unpredictable traffic spikes (millions of requests per second) where an ALB would require pre-warming; (3) Ultra-low sub-millisecond latency is required; (4) The backend instances require preserving the client's source IP address directly in the TCP packet without parsing `X-Forwarded-For` HTTP headers; (5) Static, fixed public IP addresses are required for client firewall allowlisting.
</details>

<details><summary>2. How does connection draining (deregistration delay) prevent HTTP 502/504 errors during rolling deployments?</summary>

When an autoscaling group or CI/CD pipeline deploys a new version, old instances must be terminated. If an instance is abruptly stopped while processing an in-flight request, the TCP connection drops and the client receives an HTTP 502 Bad Gateway. Connection draining instructs the load balancer to immediately stop directing _new_ requests to the terminating instance, while allowing active in-flight requests to complete within a bounded grace period (e.g., 300 seconds) before sending the final SIGTERM/SIGKILL signals.
</details>

<details><summary>3. Why is cache invalidation considered an anti-pattern compared to content-hashed asset versioning in CDNs?</summary>

CDN cache invalidation is slow, eventually consistent, and expensive: invalidation requests can take several minutes to propagate across hundreds of global edge POPs, during which users receive inconsistent mixes of old and new assets. Furthermore, cloud providers charge fees for large invalidation batches. Content-hashed versioning (e.g., `main.4f1b2c.js`) guarantees instant cache coherence: because the new release has a unique URL, edge POPs fetch the new asset immediately on first request, while old cached assets naturally age out.
</details>

<details><summary>4. Why can DNS-based global failover not guarantee an immediate, zero-downtime failover during an Availability Zone or regional catastrophe?</summary>

DNS is an eventually consistent, distributed caching system. Even if an administrator sets a low TTL (e.g., 60 seconds), many intermediate recursive DNS resolvers and client runtimes (such as Java JVMs or mobile operating systems) cache IP addresses for longer durations or ignore TTL expiry entirely. Consequently, clients continue sending HTTP requests to the failed IP address long after the authoritative DNS server has updated the record.
</details>

<details><summary>5. What is the "Cache Key Inflation" problem in CDN configuration, and how does it degrade performance?</summary>

Cache key inflation occurs when excessive or highly volatile request components (such as all query parameters, dynamic cookies, or client `User-Agent` headers) are included in the CDN cache key. Because almost every incoming request carries slight variations in these headers, the CDN treats them as distinct resources and cannot serve cached responses. This collapses the cache hit ratio, floods the origin backend server with redundant traffic, and negates the latency benefits of the CDN.
</details>

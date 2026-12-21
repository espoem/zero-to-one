# Module 05: Workers KV and Eventual Consistency

Cloudflare Workers KV is a globally distributed, low-latency, key-value data store designed for ultra-high read throughput. Unlike traditional relational or transactional in-memory databases (such as Redis or PostgreSQL), Workers KV trades strong consistency and high write throughput for global edge read latency. Operating KV effectively requires understanding its central-store-and-edge-cache architecture, eventual consistency propagation windows, negative lookup behavior, and distinct anti-patterns.

---

## 1. Internal Architecture: Central Storage and Distributed Edge Caches

Workers KV is physically partitioned into two distinct infrastructure tiers:

1. **Central Durable Store**: A globally centralized, highly available transactional storage tier (backed by distributed clusters situated in core regions). Writes to Workers KV always commit synchronously to this central store before returning success to the caller.
2. **Edge PoP Caches**: Distributed read caches collocated within every Cloudflare Point of Presence (PoP) worldwide.

```mermaid
flowchart TD
    subgraph EdgePRG ["Prague Edge PoP"]
        WorkerPRG["Worker Isolate (Prague)"] --> ReadPRG{"Check Local Edge Cache"}
        ReadPRG -- "Hit" --> ReturnLocal["Return Value (< 1 ms)"]
        ReadPRG -- "Miss" --> FetchCentral["Fetch from Central Store (25-50 ms)"]
        FetchCentral --> CacheAtEdge["Store in Edge Cache (TTL: 60s)"]
        CacheAtEdge --> ReturnLocal
    end

    subgraph CentralTier ["Central Durable Store Cluster"]
        CentralDB[("Primary KV Central Store")]
    end

    subgraph EdgeSFO ["San Francisco Edge PoP"]
        WorkerSFO["Worker Isolate (San Francisco)"] --> WriteSFO["await env.KV.put(key, val)"]
        WriteSFO -->|"Synchronous Write Commitment"| CentralDB
    end

    FetchCentral --> CentralDB
    CentralDB -.->|"Asynchronous Invalidation Signal"| ReadPRG
```

### Read Lifecycle Mechanics

- **Edge Cache Hit**: When a Worker invokes `await env.KV.get("config:tier")`, the local data center's memory and NVMe cache is queried. If the key exists and its local TTL has not expired, the value is returned in under **1 millisecond**.
- **Edge Cache Miss**: If the key is not present locally, the edge node queries the central durable store over Cloudflare's private backbone network. The fetched value is returned to the Worker and simultaneously cached locally for future requests.

---

## 2. Eventual Consistency and Propagation Latency

Because edge PoPs cache values locally, Workers KV exhibits **eventual consistency**.

- When a write (`env.KV.put()`) occurs, the change is written to the central store.
- Existing edge caches worldwide are **not** updated synchronously. Instead, an asynchronous invalidation message propagates across the network.
- Edge caches continue serving the previously cached value until either:
  1. The local cache TTL (`cacheTtl`) expires (default is 60 seconds).
  2. The asynchronous invalidation broadcast is received and processed by that data center.
- **Propagation Window**: Full global convergence typically takes up to **60 seconds**. In degraded network conditions, propagation may take slightly longer.

---

## 3. Negative-Lookup Caching

A frequent source of production bugs is **negative-lookup caching**:

- If a client requests a key that does **not** exist in the KV namespace (`await env.KV.get("user:999")`), the central store reports a miss (`null`).
- To protect the central store from being overwhelmed by cache stampedes on missing keys, the local edge PoP caches this negative result (`null`) for the duration of `cacheTtl`.
- If another process creates `"user:999"` immediately afterward, queries arriving at that specific edge PoP will continue returning `null` until the negative cache TTL expires.

```mermaid
sequenceDiagram
    autonumber
    participant ClientA as Client at Tokyo PoP
    participant EdgeTokyo as Tokyo Edge Cache
    participant Central as Central KV Store
    participant ClientB as Worker at London PoP

    ClientA->>EdgeTokyo: get("token:xyz")
    EdgeTokyo->>Central: Lookup "token:xyz"
    Central-->>EdgeTokyo: Key Not Found (null)
    Note over EdgeTokyo: Cache Negative Result (null) for 60s
    EdgeTokyo-->>ClientA: Returns null

    ClientB->>Central: put("token:xyz", "valid_token")
    Note over Central: Key Committed in Central Store

    ClientA->>EdgeTokyo: get("token:xyz") (5 seconds later)
    Note over EdgeTokyo: Negative Cache Hit! Still within 60s TTL
    EdgeTokyo-->>ClientA: Returns null (Stale negative read!)
```

---

## 4. API Capabilities: Values, Metadata, and List Pagination

```typescript
export interface Env {
  SETTINGS_KV: KVNamespace;
}

export interface UserMetadata {
  role: string;
  tier: string;
  lastUpdated: number;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // 1. Put with TTL and custom JSON metadata (metadata max 1024 bytes)
    await env.SETTINGS_KV.put(
      'user:42',
      JSON.stringify({ name: 'Alice', email: 'alice@example.com' }),
      {
        expirationTtl: 86400, // Expires in 24 hours
        metadata: { role: 'admin', tier: 'enterprise', lastUpdated: Date.now() },
      },
    );

    // 2. Read with explicit cacheTtl and metadata retrieval
    const { value, metadata } = await env.SETTINGS_KV.getWithMetadata<UserMetadata>('user:42', {
      type: 'json',
      cacheTtl: 300, // Cache locally at edge for 5 minutes
    });

    // 3. Paginated prefix listing
    const listResult = await env.SETTINGS_KV.list({
      prefix: 'user:',
      limit: 100,
    });

    for (const key of listResult.keys) {
      console.log(`Found key: ${key.name}, metadata:`, key.metadata);
    }

    return Response.json({ value, metadata, totalListed: listResult.keys.length });
  },
};
```

### Storage Limits

| Dimension | Constraint Limit | Architectural Implication |
| --- | --- | --- |
| Max Key Length | 512 bytes | Sufficient for hierarchical strings (e.g. `tenant:101:user:42:profile`). |
| Max Value Size | 25 MiB | Designed for configuration, HTML snippets, and small JSON; large files belong in R2. |
| Max Metadata Size | 1,024 bytes (1 KiB) | Enables fast filtering during `list()` operations without reading full values. |
| Minimum `cacheTtl` | 60 seconds | Values cannot be cached at edge PoPs for less than 60 seconds via `cacheTtl`. |
| Max Write Frequency | ~1 write/sec per key | High-frequency concurrent writes trigger HTTP 429 rate limits on central stores. |

---

## 5. Architectural Selection: Best Uses vs Critical Anti-Patterns

```mermaid
flowchart TD
    Req{"Select Storage Layer"} --> IsHighRead{"Read-to-Write Ratio > 100:1?"}
    IsHighRead -- "Yes" --> NeedsStrong{"Requires Immediate Linearizability?"}
    NeedsStrong -- "No (Eventual Consistency OK)" --> UseKV["Use Workers KV (Feature flags, redirects, static profiles)"]
    NeedsStrong -- "Yes" --> UseDO["Use Durable Objects / SQLite (Strong consistency, atomic state)"]
    IsHighRead -- "No (Write-heavy / High-Frequency)" --> IsLargeBlob{"Large Object > 25 MiB?"}
    IsLargeBlob -- "Yes" --> UseR2["Use Cloudflare R2 (S3-compatible, zero egress)"]
    IsLargeBlob -- "No" --> NeedsRelational{"Structured SQL Queries?"}
    NeedsRelational -- "Yes" --> UseD1["Use Cloudflare D1 (Relational SQLite at edge)"]
    NeedsRelational -- "No" --> UseDO
```

### Critical Anti-Patterns in Workers KV

1. **Atomic Counters / Rate Limiting**:
   - `const val = await env.KV.get('counter'); await env.KV.put('counter', val + 1);`
   - **Failure**: Lost updates occur under concurrency because KV lacks atomic increments or Compare-And-Swap (CAS).
2. **Distributed Locks**:
   - Setting a key as a lock flag fails because multiple isolates across different PoPs can observe the lock as absent simultaneously due to eventual propagation latency.
3. **High-Frequency Writes**:
   - Attempting to log live metrics or click streams directly to KV will trigger throttling. Writes must be batched through Cloudflare Queues or Logpush.

---

## 6. Then vs Now: Workers KV Evolution

| Dimension | Then (Workers KV Launch 2018) | Now (Modern KV 2026) | Why It Changed |
| --- | --- | --- | --- |
| Metadata Support | None (values only) | 1 KiB arbitrary JSON metadata embedded in keys | Required reading entire values to filter search results; metadata enables rapid serverless indexing. |
| Value Size Ceiling | 2 MiB, then 10 MiB | 25 MiB per key | Accommodates rich compiled client assets, localized translation bundles, and machine learning embeddings. |
| Listing API | Basic unpaginated listing | Cursor-based streaming pagination with metadata | Enabled managing millions of keys within a single namespace without isolate memory timeouts. |
| Local Simulation | In-memory Node map | Native SQLite-backed Miniflare 3 local state | Eliminates behavioral drift and provides realistic persistence during local debugging. |

---

## 7. Production Gotchas and Edge Failure Modes

1. **The "Write Then Read" Bug in Multi-Region Workflows**: Writing to KV in New York and immediately directing the user's browser to read from London will frequently return outdated data because the edge cache in London has not invalidated yet.
2. **Over-Relying on KV for Authentication Sessions**: Storing revokable user session tokens in KV means that when a user clicks "Log Out", their session token may remain valid in other data centers for up to 60 seconds until edge caches invalidate.
3. **Ignoring `list_complete` Cursors**: In large namespaces, `env.KV.list()` returns at most 1,000 keys per call. Forgetting to loop using `cursor` leaves data sets truncated.

---

## 8. Architectural Case Study: Global Feature Flag Engine with Edge Fallback

The following implementation delivers a zero-latency feature flag engine using KV with local memory caching and default fallbacks.

```typescript
export interface FeatureFlags {
  enableNewCheckout: boolean;
  maintenanceMode: boolean;
  betaFeatures: string[];
}

const DEFAULT_FLAGS: FeatureFlags = {
  enableNewCheckout: false,
  maintenanceMode: false,
  betaFeatures: [],
};

// Warm isolate memory cache (sub-millisecond lookup)
let memoryCache: { flags: FeatureFlags; cachedAt: number } | null = null;

export default {
  async fetch(
    request: Request,
    env: { CONFIG_KV: KVNamespace },
    ctx: ExecutionContext,
  ): Promise<Response> {
    const now = Date.now();

    // 1. Isolate Memory Cache Check (valid for 10 seconds)
    if (memoryCache && now - memoryCache.cachedAt < 10_000) {
      return Response.json({ flags: memoryCache.flags, source: 'isolate-memory' });
    }

    try {
      // 2. Workers KV Read with 5-minute edge cache TTL
      const flags = await env.CONFIG_KV.get<FeatureFlags>('flags:global', {
        type: 'json',
        cacheTtl: 300,
      });

      const effectiveFlags = flags ?? DEFAULT_FLAGS;
      memoryCache = { flags: effectiveFlags, cachedAt: now };

      return Response.json({
        flags: effectiveFlags,
        source: flags ? 'edge-kv' : 'default-fallback',
      });
    } catch (err) {
      // 3. Graceful degradation on network or binding failure
      console.error('KV Read Error:', err);
      return Response.json({
        flags: memoryCache?.flags ?? DEFAULT_FLAGS,
        source: 'emergency-fallback',
      });
    }
  },
};
```

---

## 9. Executable Model: Edge Cache Read Path

<!-- algorithm: KV_EDGE_CACHE_GET lib=../examples/lib/edge-models.ts#EdgePoPKVStore -->

```text
KV_EDGE_CACHE_GET(pop, key, nowMs)
1   entry = pop.localCache.get(key)
2   // invariant: a cached entry is reusable only while nowMs - entry.cachedAtMs < entry.ttlMs
3   if entry exists and nowMs - entry.cachedAtMs < entry.ttlMs
4       if entry.value == null then return (null, NEGATIVE_CACHE)
5       return (entry.value, EDGE_CACHE)
6   record = pop.centralStore.readPrimary(key)
7   if record is missing
8       pop.localCache.set(key, {value: null, cachedAtMs: nowMs, ttlMs: pop.defaultCacheTtlMs})
9       return (null, NEGATIVE_CACHE)
10  pop.localCache.set(key, {value: record.value, cachedAtMs: nowMs, ttlMs: pop.defaultCacheTtlMs, metadata: record.metadata})
11  return (record.value, CENTRAL)
```

The TTL guard on line 3 enforces the freshness invariant before any hit is returned; a miss populates the PoP cache with either the central value or a cached negative result, which explains why newly created keys can remain invisible at a PoP until expiry or invalidation. Implemented in [`../examples/lib/edge-models.ts`](../examples/lib/edge-models.ts) (`EdgePoPKVStore`) and bounded-checked in `../examples/tla/05-kv-edge-cache.tla.ts` (bounds: two PoPs, TTL 1, clock 0–3, 5 actions). Complexity is O(1) expected per local-map lookup plus one central round trip on a miss.

**Optimizations:** negative caching prevents repeated central lookups for missing keys (trade-off: a newly created key stays hidden at that PoP until TTL expiry or invalidation); storing metadata alongside the cached value makes `list()`-style filtering possible without reading full values (trade-off: bounded 1 KiB metadata budget and extra per-entry memory).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Layered TTLs extend flag staleness past the propagation window**

- **Naive assumption / failure mode:** a KV write propagates globally within 60 seconds, so a feature flag flips everywhere within that minute.
- **Mechanism and observable signal:** the case-study flag engine combines a 10-second isolate memory cache with `cacheTtl: 300`; the isolate refreshes from a KV edge cache that can itself be five minutes stale, so the effective staleness window becomes roughly five minutes rather than 60 seconds, visible as delayed flag flips in one region.
- **Production practice and trade-off:** size `cacheTtl` and in-isolate caches together against the product's staleness budget, or move strict toggles to a Durable Object; the trade-off is more central reads and latency in exchange for bounded convergence.

**Case 2: Metadata growth crosses the 1 KiB key budget**

- **Naive assumption / failure mode:** arbitrary JSON can be added to KV metadata to power `list()` filtering without changing stored values.
- **Mechanism and observable signal:** metadata is capped at 1,024 bytes, so adding an index field causes `put()` to reject while local mocks accept it; `list()` views in production lack the new field and code filtering on it drops or misclassifies keys.
- **Production practice and trade-off:** keep metadata to a small stable schema and store rich payloads in the value or R2; the trade-off is an extra value read for rich filtering in exchange for predictable write success and metadata size.

**Case 3: The 60-second `cacheTtl` floor hides a five-second intent**

- **Naive assumption / failure mode:** passing `cacheTtl: 5` makes an edge PoP refresh a key every five seconds.
- **Mechanism and observable signal:** the platform floors `cacheTtl` at 60 seconds, so a config change or rollback appears not to take effect for up to a minute while the caller's code suggests five-second freshness; the signal is a stale read window matching the platform minimum rather than the configured value.
- **Production practice and trade-off:** design flag and config tolerances around the 60-second minimum, or use a strongly consistent store for low-latency revocation; the trade-off is reduced central-store load versus accepting a longer minimum staleness window.

## Expert and Niche Boundary Cases

- **First read misses to central, second read hits the edge cache — Trigger:** a key is read twice at the same PoP within its cache TTL. **Observable signal:** the first call returns `hit: "central"` with the stored value and the second returns `hit: "edge-cache"` without a central read. **Blast radius:** a warm cache hit serves stale data for up to TTL; a miss path that unexpectedly repeats points to imminent expiry or eviction. **Decision/containment rule:** instrument hit-source ratios and alert on central-miss spikes instead of assuming every read is local. Proof: [`../examples/02-kv-consistency.test.ts`](../examples/02-kv-consistency.test.ts) › `"serves reads from edge cache and hits central store on initial miss"` — asserts the first read is a `central` hit with the stored value and the second is an `edge-cache` hit.
- **Negative lookup blocks a newly created key — Trigger:** a PoP caches a missing-key result and the key is created in the central store before that negative entry expires. **Observable signal:** subsequent reads keep returning `null` from `negative-cache` even though the central value is non-null, and only eviction or TTL expiry reveals the value. **Blast radius:** newly provisioned tokens, aliases, or routes fail to resolve in the PoP that observed the miss first. **Decision/containment rule:** avoid negative-sensitive security decisions in KV and invalidate or version keys after creation when immediate visibility is required. Proof: [`../examples/02-kv-consistency.test.ts`](../examples/02-kv-consistency.test.ts) › `"simulates negative-lookup caching where missing keys are cached as null"` — asserts the created value stays invisible until explicit eviction, after which the read returns the value from central.
- **Read-modify-write has no atomic primitive — Trigger:** two Workers in different PoPs read a counter or lock key concurrently and write a derived value back. **Observable signal:** lost increments or two concurrent holders of a supposed lock, because KV offers no compare-and-swap or increment operation. **Blast radius:** counters drift downward and mutual exclusion fails across regions. **Decision/containment rule:** implement atomic counters, leases, and locks in a single-threaded Durable Object and keep KV for read-heavy, write-light data. Proof: non-executable — the hermetic model runs single-writer sequential reads and writes and cannot interleave concurrent isolates or lost updates; see [§5 Architectural Selection: Best Uses vs Critical Anti-Patterns](#5-architectural-selection-best-uses-vs-critical-anti-patterns).

## Continuity

- **Previous module:** [Module 04: Caching and Edge Content Delivery](04-caching-and-edge-content-delivery.md) covers HTTP cache objects and invalidation; KV adds a globally replicated key-value store with explicit `cacheTtl` bounds.
- **Next module:** [Module 06: Durable Objects and Actor Model](06-durable-objects-and-actor-model.md) introduces the strongly consistent single-threaded actor alternative for state that cannot tolerate KV's eventual consistency.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Module 05 is route stop 5 of 12.
- **Cross-track ownership:** [data-systems · Module 09 §4: Cache Stampede (Thundering Herd) and the XFetch Algorithm](../../../architecture/data-systems/modules/09-caching-theory-and-consistency.md#4-cache-stampede-thundering-herd-and-the-xfetch-algorithm) owns stampede prevention and cache penetration theory; this track adds KV negative-lookup caching and its 60-second minimum edge TTL.
- **Cross-track ownership:** [distributed-systems · Module 04 §2: The Consistency Hierarchy](../../../architecture/distributed-systems/modules/04-consistency-models-and-linearizability.md#2-the-consistency-hierarchy) owns eventual consistency and session-guarantee definitions; this track adds central-store plus edge-cache propagation behavior and KV anti-patterns.

---

## Interview Drill

<details><summary>1. Explain the architectural trade-offs of Workers KV's central store and edge cache design.</summary>

Workers KV separates storage into a durable, centralized primary store and distributed edge PoP caches. The primary advantage is ultra-low read latency (sub-millisecond) for high-frequency reads across 300+ edge locations, as requests hit local cache rather than traversing the globe. The trade-off is eventual consistency: writes must commit to the central store and propagate asynchronously to edge data centers, resulting in a propagation delay of up to 60 seconds. KV is therefore optimal for read-heavy, write-infrequent workloads (like feature flags or routing tables) and unsuitable for strong consistency requirements (like financial ledgers or counters).

</details>

<details><summary>2. Why does reading a non-existent key from Workers KV cause negative-lookup caching, and how does it impact application workflows?</summary>

When an isolate queries a key that does not exist in the central store, the local edge PoP records a negative cache entry (`null`) for that key for the duration of the cache TTL (default 60 seconds). This protects central storage clusters from being overwhelmed by cache stampedes when malicious or automated traffic probes non-existent keys. However, if an application checks for a user token, receives `null`, and subsequently creates that token, subsequent reads at that same edge PoP will continue returning `null` until the negative cache TTL expires, creating temporary authentication failures.

</details>

<details><summary>3. Why is using Workers KV to implement an atomic counter or distributed lock considered an architectural anti-pattern?</summary>

Workers KV provides no atomic mutation primitives (such as `INCR`, `DECR`, or Compare-And-Swap). A counter requires reading the current value, incrementing it in JavaScript, and writing it back (`put`). In a concurrent edge environment, multiple isolates executing across different data centers will read the same stale value and overwrite each other's increments, resulting in massive lost updates. Similarly, distributed locks fail because eventual consistency allows multiple isolates to believe they acquired the lock before the write propagates globally. Atomic counters and locks must be implemented in Durable Objects.

</details>

<details><summary>4. What is the role of key metadata in Workers KV, and how does it optimize listing operations?</summary>

Each key in Workers KV can store up to 1 KiB of arbitrary JSON metadata alongside the key name. When invoking `env.KV.list()`, the returned manifest includes the metadata for each key without requiring the Worker to fetch the actual key value. This enables developers to build high-performance search indices, store tags, and perform filtering (e.g., checking expiration dates, user roles, or content types) across thousands of keys while paying only for a single list operation and avoiding thousands of subrequests.

</details>

<details><summary>5. How should an architect design an edge application when a user must immediately observe the results of their own write across different geographic locations?</summary>

If an application requires read-your-writes consistency across different geographical PoPs (e.g., updating a profile in New York and immediately viewing it from London), Workers KV should not be used as the primary data store. The architect should use Cloudflare Durable Objects (which provide strong consistency through a single-threaded actor model) or Cloudflare D1 with the Sessions API (which uses cryptographic bookmarks to ensure read replicas have synchronized to the write version before responding). Alternatively, write updates can be returned directly in the response payload to update client-side state locally.

</details>

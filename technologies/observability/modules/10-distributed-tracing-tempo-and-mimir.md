# Module 10: Distributed Tracing and Horizontally Scalable Metrics: Grafana Tempo, TraceQL, Span Metrics, and Mimir Hash Rings

## 1. Grafana Tempo Architecture and TraceQL

Distributed tracing tracks the propagation of requests across distributed microservice boundaries. Traditional tracing backends (such as Jaeger or Zipkin with Elasticsearch) build heavy inverted indices over every span attribute, trace ID, and service name, resulting in severe storage amplification. **Grafana Tempo** eliminates trace indexing entirely. Tempo stores raw span data compressed in object storage (S3, GCS), indexing only trace IDs in a lightweight, distributed backend (using block lists or Bloom filters).

### 1.1 Tempo Ingestion and Metrics Generator Pipeline

```mermaid
flowchart TD
    A["OTel Collector / Applications"] -->|OTLP gRPC / HTTP| B["Tempo Distributor"]
    B --> C["Tempo Ingester Ring (Consistent Hash Ring)"]
    C -->|Flush Compressed Blocks| D["Object Storage (S3 / GCS)"]
    C --> E["Tempo Metrics Generator"]
    E -->|Extract Span Metrics & Service Graphs| F["Grafana Mimir / Prometheus Remote Write"]
    G["Grafana UI / TraceQL Query"] --> H["Tempo Querier / Query Frontend"]
    H -->|Search Block Bloom Filters| D
```

### 1.2 TraceQL Query Language Semantics

TraceQL is Tempo's query language designed to navigate complex trace trees and span relationships without relying on relational database joins. TraceQL queries operate on spans using scope selectors and hierarchical combiners (`.`, `>`).

```traceql
{
  resource.service.name = "payment-api"
  && span.http.status_code >= 500
}
>
{
  resource.service.name = "database-service"
  && duration > 500ms
}
```

---

## 2. Horizontally Scalable Metrics with Grafana Mimir Hash Rings

Grafana Mimir provides a horizontally scalable, highly available, multi-tenant Prometheus-compatible metrics backend. Mimir decouples ingestion, querying, and storage compaction across a stateless microservice architecture coordinated by consistent hash rings.

### 2.1 Consistent Hashing and Replication in Mimir Ingesters

Mimir ingesters participate in a consistent hash ring (powered by memberlist or Consul). Every incoming time series is mapped to a token space using the series fingerprint (hash of metric name and label set). To ensure durability and high availability during node failures, Mimir replicates each time series across a configurable replication factor $RF = 3$.

```mermaid
flowchart LR
    A["Mimir Distributor"] -->|"Hash Fingerprint"| B["Consistent Hash Ring"]
    B --> C["Ingester Node A (Token Range 0-33%)"]
    B --> D["Ingester Node B (Token Range 34-66%)"]
    B --> D2["Ingester Node C (Token Range 67-100%)"]
    C --> E["WAL & Head Block Storage"]
    D --> F["WAL & Head Block Storage"]
    D2 --> G["WAL & Head Block Storage"]
```

---

## 3. CLRS-Style Pseudocode: Consistent Hash Ring Token Allocation

<!-- algorithm: CONSISTENT_HASH_RING_LOOKUP lib=../examples/ts/lib/observability-model.ts#ConsistentHashRing -->

```text
CONSISTENT_HASH_RING_LOOKUP(ring, key)
 1  if ring has no tokens then return null
 2  hash = H(key)
 3  // invariant: sortedTokens lists the same token set as the ring map in ascending order
 4  for each token t in sortedTokens in ascending order do
 5      if hash <= t then return ring[t]
 6  end for
 7  return ring[sortedTokens[0]] -- wrap around to the first token
```

**Optimizations:** The demonstration keeps tokens in a sorted array, paying $O(T \log T)$ sorting per lookup; a production ring stores tokens in a balanced search tree or keeps the sorted order incrementally so lookup is $O(\log T)$. Adding virtual nodes increases $T$ to smooth key distribution, trading memory per node for lower load variance across nodes.

Canonical runnable implementation: [`examples/ts/lib/observability-model.ts`](../examples/ts/lib/observability-model.ts) (`ConsistentHashRing.addNode` and `getNode`). The TypeScript sketch below shows the token-allocation layout used for exposition.

Below is a deterministic TypeScript implementation of a consistent hash ring allocator used by distributed metrics and tracing routers, cross-referencing [Hashing and Hash Tables](../../../algorithms/dsa/modules/03-hashing-and-hash-tables.md).

```typescript
/**
 * Implements a consistent hash ring with virtual nodes for distributed component routing.
 * Loop Invariant: At the start of iteration i, all virtual nodes for node i-1
 * have been correctly placed onto the sorted token ring.
 */
export class ConsistentHashRing {
  private ring: Map<number, string> = new Map();
  private sortedKeys: number[] = [];
  private virtualNodes: number;

  constructor(virtualNodes: number = 64) {
    this.virtualNodes = virtualNodes;
  }

  public addNode(nodeId: string): void {
    for (let i = 0; i < this.virtualNodes; i++) {
      const hash = this.hashFunction(`${nodeId}-vnode-${i}`);
      this.ring.set(hash, nodeId);
      this.sortedKeys.push(hash);
    }
    this.sortedKeys.sort((a, b) => a - b);
  }

  public getNode(key: string): string {
    if (this.sortedKeys.length === 0) {
      throw new Error('Hash ring is empty');
    }
    const hash = this.hashFunction(key);
    for (const ringKey of this.sortedKeys) {
      if (hash <= ringKey) {
        return this.ring.get(ringKey)!;
      }
    }
    return this.ring.get(this.sortedKeys[0])!;
  }

  private hashFunction(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }
}
```

---

## 4. Then vs Now: Evolution of Tracing and Scalable Metrics

| Dimension | Legacy Jaeger / Prometheus HA (Pre-2020) | Modern Tempo 3.x & Mimir 3.2 (2026) |
| :-- | :-- | :-- |
| **Tracing Index** | Heavy Elasticsearch / Cassandra inverted index | Zero index (Object storage + Bloom filter trace ID lookup) |
| **Metrics Scalability** | Single-node Prometheus with manual federation | Horizontally scalable Mimir hash rings with S3 block storage |
| **Span Metrics** | Manual instrumentation / custom recording rules | Automated extraction via Tempo Metrics Generator |
| **Query Language** | Custom UI filters or basic Lucene queries | **TraceQL** structured tree queries |

---

## 5. Exam Delta & Certification Alignment

> [!IMPORTANT]
> **CNCF & Observability Certification Notes**: Exams test distributed tracing mechanics, specifically how Tempo avoids indexing span attributes and how trace ID lookup relies on Bloom filters. For Mimir, understand consistent hashing, replication factors, and how distributors route Remote Write traffic to ingesters without data loss.

---

## 6. Production Failure Modes & Gotchas

1. **Hash Ring Split-Brain in Mimir**: Network partitions in memberlist gossip communication can cause ingester ring fragmentation, leading to temporary metric ingestion rejections or duplicate blocks.
2. **Tempo Block Retention Misconfiguration**: Setting object storage lifecycle rules too aggressively on Tempo WAL/blocks deletes trace data prematurely before investigation.
3. **High Cardinality Span Attributes**: Attaching unique database query strings or dynamic URLs as span attributes in Tempo bloats block sizes and degrades TraceQL query performance.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: TraceQL attribute filtering scans far more blocks than a trace lookup**

- **Naive assumption / failure mode:** TraceQL queries that filter on span attributes are assumed to be as cheap as trace-ID lookups.
- **Mechanism and observable signal:** Tempo indexes trace IDs rather than span attributes, so a TraceQL query that has no trace ID and covers a wide time window must read and scan compressed blocks to evaluate attribute predicates; the observable signal is query latency and scanned-block counts rising sharply as the time range and attribute selectivity loosen.
- **Production practice and trade-off:** Narrow the time window, start from an exemplar or trace ID, and use span-derived metrics for fleet-wide aggregates, accepting a two-step investigation in exchange for bounded query cost.

**Case 2: Replication factor three still loses a series when two replicas of its token range fail**

- **Naive assumption / failure mode:** A replication factor of three is assumed to survive any two simultaneous ingester failures.
- **Mechanism and observable signal:** Each series is written to three consecutive ring owners; two failures outside the same replica set leave every series covered, but two failures inside the same replica set remove all three copies of the series until the ring rebalances and the failed nodes recover; the observable signal is missing recent samples for a subset of series while other series remain intact.
- **Production practice and trade-off:** Spread replicas across failure domains and alert on ring health and under-replicated ranges, accepting cross-domain replication cost for a meaningful failure budget.

**Case 3: Span metrics extracted from unbounded span attributes explode Mimir cardinality**

- **Naive assumption / failure mode:** Forwarding every span attribute as a dimension of generated span metrics is assumed to be safe because Tempo itself stores spans without indexing attributes.
- **Mechanism and observable signal:** The Tempo metrics generator converts spans into Prometheus series and remote-writes them to Mimir; attributes such as raw URL paths, user IDs, or request IDs become label values and multiply series on every request, observable as Mimir series growth and ingestion rejections right after enabling metrics generation.
- **Production practice and trade-off:** Whitelist bounded dimensions (service, operation, status class) in the metrics generator and keep high-cardinality identifiers on spans and exemplars, trading per-request metric granularity for bounded series.

## Expert and Niche Boundary Cases

- **Ring lookup resolves a series key to a registered ingester — Trigger:** a distributor hashes an incoming series key against a ring with two registered ingester nodes. **Observable signal:** the lookup returns one of the added ingester names rather than `null` or an unregistered node, so the write can be forwarded to a ring member. **Blast radius:** routing to an unregistered node or `null` fails ingestion for that series until ring state stabilizes. **Decision/containment rule:** verify ring membership before routing and keep a consistent ring view across distributors. Proof: [`../examples/ts/10-distributed-tracing-tempo-and-mimir.test.ts`](../examples/ts/10-distributed-tracing-tempo-and-mimir.test.ts) › "10 - Mimir consistent hash ring routing (Gotcha #6)" — asserts a repeated lookup of a deterministic key returns one of the two added ingester names; the test does not assert wrap-around or distribution.
- **Hash above the largest token wraps to the first ring token — Trigger:** a series key hashes to a value greater than every virtual-node token currently on the ring. **Observable signal:** the lookup that misses every token comparison wraps to the lowest token's owner instead of returning no node; without the wrap the keys that hash above the largest token fail. **Blast radius:** omitting the wrap drops every key above the ring's maximum token, a whole slice of the key space. **Decision/containment rule:** keep wrap-around in the lookup and cover determinism and membership with the bounded TLA-ts ring model as well as example tests. Proof: non-executable — the active ring test asserts only one key's membership, while wrap-around and repeated-lookup determinism are checked by the bounded TLA-ts spec `examples/ts/tla/10-consistent-hash-ring.tla.ts`.
- **TraceQL structural combiners match descendants at any depth — Trigger:** a TraceQL query chains two scopes with the descendant combiner `>` while the intermediate spans vary in depth. **Observable signal:** the second scope matches any descendant span under the first, not only an immediate child, so reversing or flattening the hierarchy changes the returned traces. **Blast radius:** a query written as an immediate-child filter silently matches too much, or reversed order matches too little, distorting root-cause analysis. **Decision/containment rule:** model the expected parent-child hierarchy explicitly and validate TraceQL queries against known trace fixtures before relying on them in alerts. Proof: non-executable — TraceQL evaluation requires a live Tempo querier and is not exercised by the hermetic examples.

## Continuity

- **Previous module:** [Module 09: Logs at Scale with Grafana Loki](09-logs-at-scale-grafana-loki-and-logql.md) covers label-indexed log storage; this module applies the same object-storage philosophy to traces and scales metrics with hash rings.
- **Next module:** [Module 11: Grafana Dashboards as Code and Correlations](11-grafana-dashboards-as-code-and-correlations.md) connects metrics, logs, and traces through dashboards, exemplars, and Git-based provisioning.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) places this module at ordered route stop 10 of 13 inside the logs, traces, and scale-out stage.
- **Cross-track ownership:** [dsa · Module 13 §5: Consistent Hashing Algorithms](../../../algorithms/dsa/modules/13-probabilistic-data-structures-and-randomized-algorithms.md#5-consistent-hashing-algorithms) owns consistent-hashing algorithm theory; this track adds Mimir's ingester ring ownership and replication routing.
- **Cross-track ownership:** [data-systems · Module 06 §2: The Write-Ahead Logging (WAL) Protocol](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md#2-the-write-ahead-logging-wal-protocol) owns WAL durability and recovery theory; this track adds Mimir ingester WAL replay before rejoining the ring.

## Interview Drill

<details><summary>1. How does Grafana Tempo achieve sub-second trace retrieval across petabytes of data without maintaining an inverted index?</summary>

Tempo relies on direct object storage (S3/GCS) storage of compressed blocks. Instead of indexing every span attribute or token, Tempo indexes only trace IDs in lightweight block-level Bloom filters and index files. When a TraceQL query specifies a trace ID, Tempo queries the block index directly, downloads the exact compressed block from object storage, and streams the spans into memory.
</details>

<details><summary>2. Explain how Grafana Mimir uses consistent hashing and replication rings to scale metric ingestion horizontally.</summary>

Mimir distributors hash incoming metric time series signatures against a consistent hash ring populated by ingester virtual nodes. To guarantee high availability and fault tolerance, each time series is written concurrently to $RF = 3$ consecutive ingesters on the ring. If an ingester fails, the ring rebalances ownership automatically without dropping active remote write traffic.
</details>

<details><summary>3. What is the role of the Tempo Metrics Generator, and what signals does it produce?</summary>

The Tempo Metrics Generator consumes spans streamed from distributors and extracts aggregated RED metrics (Request rate, Error rate, Duration histograms) and Service Graphs (dependency topologies between microservices), forwarding them via Prometheus Remote Write to Mimir or Prometheus.
</details>

<details><summary>4. How does TraceQL differ from traditional log or query languages like SQL?</summary>

TraceQL is hierarchical and tree-aware. Instead of treating records as isolated rows or log lines, TraceQL queries evaluate parent-child span relationships, durations, and attribute conditions across distributed execution paths using structural combiners like `>`.
</details>

<details><summary>5. What happens when a Mimir ingester crashes and restarts?</summary>

Mimir ingesters maintain a local Write-Ahead Log (WAL) on persistent disk. Upon restart, the ingester replays the WAL to recover in-memory time series chunks before re-joining the consistent hash ring, ensuring zero data loss during node restarts.
</details>

<details><summary>6. How do you correlate a Prometheus metric anomaly with a distributed trace in Tempo?</summary>

Engineers use **Exemplars**. Prometheus metrics embed the specific trace ID of a representative request inside the metric sample value. In Grafana dashboards, clicking an exemplar sample point opens the exact distributed trace in Tempo, instantly bridging macro-level metric degradation with micro-level span analysis.
</details>

---

## 8. Proof Map

| Claim in Module | Verified in Test File | Test Case Description |
| --- | --- | --- |
| Consistent hash ring routing | `../examples/ts/10-distributed-tracing-tempo-and-mimir.test.ts` | `"10 - Mimir consistent hash ring routing (Gotcha #6)"` — asserts a key maps to one of the registered nodes deterministically |
| Multi-tenant series isolation | `../examples/ts/10-distributed-tracing-tempo-and-mimir.test.ts` | `"10 - Mimir multi-tenant series isolation"` — asserts each tenant sees only its own series and unknown tenant is empty |
| TraceQL attribute filter matching | `../examples/ts/10-distributed-tracing-tempo-and-mimir.test.ts` | `"10 - TraceQL attribute filter matching"` — asserts numeric >= and boolean equality boundaries |
| HA replica label deduplication | `../examples/ts/10-distributed-tracing-tempo-and-mimir.test.ts` | `"10 - Prometheus HA pair external label deduplication"` — asserts replica A/B series collapse by removing replica label |

Hierarchical TraceQL syntax validation and Mimir replication-factor configuration are described as production behavior; the hermetic suite models ring routing, tenant isolation, attribute filters and HA dedup.

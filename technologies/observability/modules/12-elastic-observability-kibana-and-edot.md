# Module 12: Elastic Observability and Kibana 9.5: EDOT OTel Ingestion, APM Data Streams, Lens, ES\|QL Analytics, and LGTM Comparison

## 1. Elastic Observability and EDOT Architecture

While the Grafana LGTM stack (Loki, Grafana, Tempo, Mimir/Prometheus) provides a modular, open-source telemetry stack, **Elastic Observability** offers a unified, document-centric platform powered by Elasticsearch, Kibana 9.5, and the **Elastic Distributions of OpenTelemetry (EDOT)**. EDOT provides production-ready OpenTelemetry collectors and SDK distributions pre-configured to output telemetry into Elasticsearch Data Streams.

### 1.1 Elastic Data Streams and Index Lifecycle Management (ILM)

Elastic Observability organizes telemetry (logs, metrics, traces) into **Data Streams**, which map under the hood to write-once, read-many time-series indices managed by Index Lifecycle Management (ILM) tiers: Hot, Warm, Cold, and Frozen.

```mermaid
flowchart TD
    A["EDOT OTel Collector / Elastic Agent"] -->|OTLP / Bulk API| B["Elasticsearch Ingest Node"]
    B --> C["Elastic Common Schema (ECS) Normalization Pipeline"]
    C --> D["Data Streams (.ds-logs- *, .ds-traces- *)"]
    D --> E["Hot Tier (NVMe SSD / Write Index)"]
    E --> F["Warm Tier (Standard Disk)"]
    F --> G["Cold / Frozen Tier (Searchable Snapshots on Object Storage)"]
```

---

## 2. ES\|QL Analytics in Kibana 9.5

Kibana 9.5 introduces deep integration with **ES\|QL** (Elasticsearch Query Language), a pipe-based query language that enables fast, iterative data exploration and transformation directly inside Kibana dashboards and Discover views.

```esql
from logs-observability-*
| keep @timestamp, service.name, http.response.status_code, url.path
| where http.response.status_code >= 500
| stats error_count = count(*) by service.name, url.path
| sort error_count desc
| limit 10
```

---

## 3. Cross-References & Elasticsearch Foundation

For deep technical fundamentals on Elasticsearch storage engines, inverted indices, mappings, and ES\|QL query algebra, cross-reference [Cluster Architecture and Near Real-Time Search](../../elasticsearch/modules/02-cluster-architecture-and-near-real-time-search.md), [Mappings, Field Types, and Templates](../../elasticsearch/modules/03-mappings-field-types-and-templates.md), and [ES\|QL Analytics](../../elasticsearch/modules/06-esql.md).

---

## 4. CLRS-Style Pseudocode: ES\|QL Pipeline Operator Evaluator

<!-- algorithm: EXECUTE_ESQL_STATS lib=../examples/ts/lib/observability-model.ts#ESQLSimulator -->

```text
EXECUTE_ESQL_STATS(events, query)
 1  // invariant: every input event contributes to exactly one service bucket when the query contains STATS
 2  if query does not contain "STATS" then return events unchanged
 3  counts = empty map from service name to count
 4  for each event e in events do
 5      service = e.service when present, otherwise "unknown"
 6      counts[service] = counts[service] + 1
 7  end for
 8  return list of (service, count) pairs from counts
```

**Optimizations:** One pass over $n$ events is $O(n)$ time with at most $O(s)$ memory for $s$ distinct services; real ES|QL pushes filters before stats and computes aggregations on data nodes, so a simulator that ignores `WHERE` trades fidelity for simplicity and can overcount relative to a filtered query.

Canonical runnable implementation: [`examples/ts/lib/observability-model.ts`](../examples/ts/lib/observability-model.ts) (`ESQLSimulator.execute`). The TypeScript sketch below shows a multi-stage pipeline variant for exposition.

Below is a deterministic TypeScript implementation simulating ES\|QL pipe-based execution over observability document streams.

```typescript
/**
 * Simulates ES|QL pipe operator execution (from -> where -> stats -> sort).
 * Loop Invariant: At the start of pipeline stage i, input documents have been
 * filtered and transformed by all preceding stages 0 through i-1.
 */
export interface TelemetryDoc {
  timestamp: number;
  serviceName: string;
  statusCode: number;
  latencyMs: number;
}

export class ESQLSimulator {
  public static executePipeline(
    docs: TelemetryDoc[],
    serviceFilter: string,
    minStatus: number,
  ): { serviceName: string; errorCount: number }[] {
    // Stage 1: where filter
    const filtered = docs.filter(
      (d) => d.serviceName === serviceFilter && d.statusCode >= minStatus,
    );

    // Stage 2: stats aggregation (group by serviceName)
    const counts = new Map<string, number>();
    for (const doc of filtered) {
      const current = counts.get(doc.serviceName) ?? 0;
      counts.set(doc.serviceName, current + 1);
    }

    // Stage 3: sort and format
    const results: { serviceName: string; errorCount: number }[] = [];
    for (const [serviceName, errorCount] of counts.entries()) {
      results.push({ serviceName, errorCount });
    }

    results.sort((a, b) => b.errorCount - a.errorCount);
    return results;
  }
}
```

---

## 5. Then vs Now: LGTM vs Elastic Observability

| Dimension | Grafana LGTM Stack | Elastic Observability 9.5 (EDOT + ES\|QL) |
| :-- | :-- | :-- |
| **Architecture** | Modular microservices (Loki, Tempo, Mimir, Grafana) | Unified Elasticsearch cluster + Kibana 9.5 |
| **Storage Engine** | Object storage (S3/GCS) with TSDB index | Elasticsearch indices with Data Streams & ILM tiers |
| **Query Languages** | Promtail/LogQL, TraceQL, PromQL | **ES\|QL** (pipe-based), Lucene Query DSL |
| **Telemetry Ingestion** | OpenTelemetry Collector / Grafana Alloy | EDOT (Elastic Distributions of OTel) / Elastic Agent |

---

## 6. Exam Delta & Certification Alignment

> [!IMPORTANT]
> **Elastic Certified Observability Engineer Alignment**: Certification exams focus on setting up EDOT collectors, configuring Elastic APM agents, building Lens visualizations in Kibana 9.5, and authoring ES\|QL queries for incident root-cause analysis.

---

## 7. Production Failure Modes & Gotchas

1. **Mapping Explosions from Unconstrained Dynamic Fields**: Ingesting arbitrary JSON logs with unpredictable keys into Elasticsearch without explicit mappings creates thousands of fields, exhausting the cluster mapping limit (default 1,000) and rejecting documents.
2. **Kibana Task Manager Overload**: Kibana alerting rules and machine learning jobs rely on the Kibana Task Manager index. When overloaded, alert evaluations are silently delayed.
3. **EDOT Collector Memory Limit Exceeded**: Running EDOT collectors without proper `memory_limiter` configurations under high telemetry load triggers OOM kills, dropping spans and metrics.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Frozen-tier searchable snapshots raise query latency while lowering storage cost**

- **Naive assumption / failure mode:** Moving old telemetry indices to the frozen tier is assumed to cut cost with no visible change to dashboard and incident query behaviour.
- **Mechanism and observable signal:** Frozen-tier indices are searchable snapshots backed by object storage rather than local disk, so a query covering frozen indices reads data over the object-storage path and returns more slowly; the observable signal is dashboard timeouts and rising search latency for time ranges that cross into the frozen tier while hot-tier queries stay fast.
- **Production practice and trade-off:** Route exploratory and dashboard queries to hot and warm tiers and reserve frozen-tier searches for deliberate retention lookups, accepting a shorter default dashboard time range in exchange for predictable latency and lower storage cost.

**Case 2: Grouping an ES|QL STATS query by a high-cardinality field exhausts query memory**

- **Naive assumption / failure mode:** Adding `url.path` or another raw request field to a `STATS ... BY` clause is assumed to be cheap because ES|QL is optimized for analytics.
- **Mechanism and observable signal:** A `STATS ... BY` groups by every distinct combination present in the scanned data, so an unbounded field creates as many groups as distinct values; the observable signal is rising search task memory and query failures or cancellations as cardinality grows, especially across wide time ranges.
- **Production practice and trade-off:** Group by normalized, bounded fields and keep raw paths or identifiers as filtered examples rather than grouping keys, accepting coarser analytics in exchange for bounded memory per query.

**Case 3: A write-index disk watermark breach rejects bulk telemetry after an ingestion spike**

- **Naive assumption / failure mode:** ILM rollover and retention are assumed to protect the hot tier from a sudden telemetry spike without intervention.
- **Mechanism and observable signal:** When the hot tier's write index reaches its disk watermark, Elasticsearch rejects further writes to that index, so bulk requests carrying logs or metrics fail until ILM creates space or the index rolls; the observable signal is bulk rejections in the collector and gaps in the data stream for the spike window.
- **Production practice and trade-off:** Size hot-tier storage and rollover thresholds for peak ingest and alert on disk watermark headroom, accepting more nodes or shorter hot retention to preserve write availability during spikes.

## Expert and Niche Boundary Cases

- **Unfiltered STATS groups event counts by service — Trigger:** an ES|QL-like query asks for counts grouped by service over a batch of telemetry events. **Observable signal:** the result contains one entry per distinct service with counts matching the number of events per service, here two services with payment counted twice. **Blast radius:** a miscounted stats result feeds wrong error-rate conclusions into dashboards or alerts. **Decision/containment rule:** verify aggregation grouping against a representative event fixture whenever the query stage changes. Proof: [`../examples/ts/12-elastic-observability-kibana-and-edot.test.ts`](../examples/ts/12-elastic-observability-kibana-and-edot.test.ts) › "12 - Elastic Observability ES|QL simulation and stats grouping" — asserts the query returns two service groups and that payment has count 2.
- **A query containing `WHERE` still counts every event in the simulator — Trigger:** a query combines a predicate such as `status >= 500` with `STATS`, while the simulator only checks whether the query text contains `STATS`. **Observable signal:** the simulator's counts include matching and non-matching events alike, so filtered error totals are overstated relative to real ES|QL. **Blast radius:** alert thresholds or tests validated against the simulator would expect non-error traffic to count as errors. **Decision/containment rule:** do not treat the simulator as a query-semantics oracle for predicates; validate filtered pipeline behavior against a real Elasticsearch query or extend the implementation before asserting on it. Proof: non-executable — the active example exercises only an unfiltered STATS query, so WHERE handling is unasserted.
- **Mapping limits are enforced by the cluster, not the client — Trigger:** a log producer emits dynamic JSON keys that push a backing index past the field-mapping limit. **Observable signal:** the cluster rejects the document once the mapping would exceed its limit; client-side checks in the examples only model a numeric threshold and cannot observe which index would be affected. **Blast radius:** all documents in the affected data stream fail to index until mappings are corrected or an index template is updated and rolled over. **Decision/containment rule:** enforce explicit index templates with dynamic mapping disabled for unstructured payloads and alert on mapping-field counts before the cluster limit is reached. Proof: non-executable — mapping-limit enforcement belongs to a running Elasticsearch cluster and is not exercised by the hermetic examples.

## Continuity

- **Previous module:** [Module 11: Grafana Dashboards as Code and Correlations](11-grafana-dashboards-as-code-and-correlations.md) runs the Grafana LGTM stack; this module implements the Elastic Observability alternative and compares ingestion, storage, and query semantics.
- **Next module:** [Module 13: Production Observability Cost and Meta-Monitoring](13-production-observability-cost-and-meta-monitoring.md) folds both stacks into cost governance, meta-monitoring, and production operations.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) places this module at ordered route stop 12 of 13 as the Elastic shelf before production operations.
- **Cross-track ownership:** [elasticsearch · Module 06 §1: Shape of a Query](../../elasticsearch/modules/06-esql.md#1-shape-of-a-query) owns Elasticsearch storage, mappings, and ES|QL execution semantics; this track adds Kibana dashboards, EDOT ingestion, data-stream ILM, and observability query patterns.

## Interview Drill

<details><summary>1. When should an organization choose the Grafana LGTM stack versus Elastic Observability?</summary>

Organizations choose Grafana LGTM when operating heavily on Kubernetes with native Prometheus/PromQL expertise, preferring cheap object storage (S3/GCS) for logs and traces, and wanting modular open-source decoupling. Organizations choose Elastic Observability when they already operate Elasticsearch for full-text search, require advanced machine learning anomaly detection, need powerful ad-hoc text search across arbitrary log fields using ES\|QL, and prefer a unified single-vendor interface (Kibana).
</details>

<details><summary>2. What is EDOT (Elastic Distributions of OpenTelemetry)?</summary>

EDOT consists of Elastic-curated, enterprise-tested OpenTelemetry collector distributions and SDKs pre-configured with semantic conventions, security patches, and optimal exporters to ingest telemetry natively into Elasticsearch Data Streams.
</details>

<details><summary>3. Explain how ES\|QL differs from Elasticsearch Query DSL.</summary>

ES\|QL is a pipe-based query language inspired by modern data processing pipelines (similar to SQL or LogQL). Instead of nested JSON queries (Query DSL), ES\|QL processes data sequentially through pipes (`| filter`, `| stats`, `| sort`), making complex aggregations and tabular data transformations significantly easier to read and write.
</details>

<details><summary>4. How do Elastic Data Streams manage log and trace data retention automatically?</summary>

Elastic Data Streams utilize Index Lifecycle Management (ILM) policies to transition indices automatically across Hot (NVMe SSD), Warm (standard disk), Cold (searchable snapshots), and Delete phases based on age or storage size thresholds.
</details>

<details><summary>5. What causes a field mapping explosion in Elasticsearch, and how do you prevent it?</summary>

Mapping explosions occur when log producers send documents with dynamic, uncontrolled keys (e.g., user-submitted form parameters or random UUIDs as keys). Each unique key creates a new field in the Elasticsearch mapping. This is prevented by enforcing strict index templates and ECS (Elastic Common Schema) guidelines, or disabling dynamic mapping for unstructured fields.
</details>

<details><summary>6. How does Kibana Lens simplify dashboard creation for operators?</summary>

Kibana Lens provides a drag-and-drop visualization builder that automatically infers field types from Elasticsearch mappings, suggesting optimal chart types (bars, lines, heatmaps) and generating underlying ES\|QL or aggregations instantly without manual JSON authoring.
</details>

---

## 9. Proof Map

| Claim in Module | Verified in Test File | Test Case Description |
| --- | --- | --- |
| ES\|QL stats grouping | `../examples/ts/12-elastic-observability-kibana-and-edot.test.ts` | `"12 - Elastic Observability ES\|QL simulation and stats grouping"` — asserts two services aggregate counts 2 and 1 |
| EDOT span-to-document mapping | `../examples/ts/12-elastic-observability-kibana-and-edot.test.ts` | `"12 - EDOT (Elastic Distribution of OpenTelemetry) telemetry pipeline"` — asserts trace.id, service.name and status map into the Elastic document |
| Dynamic mapping field limit rejection | `../examples/ts/12-elastic-observability-kibana-and-edot.test.ts` | `"12 - Elasticsearch dynamic mapping field explosion limit rejection"` — asserts 1000 fields allowed and 1200 throws |
| Kibana task queue saturation | `../examples/ts/12-elastic-observability-kibana-and-edot.test.ts` | `"12 - Kibana task manager queue saturation check"` — asserts 50,000 queued tasks is saturated while 5,000 is not |

Elasticsearch cluster mapping enforcement and Kibana task-manager internals are operational systems; the suite models the pure threshold and mapping helpers.

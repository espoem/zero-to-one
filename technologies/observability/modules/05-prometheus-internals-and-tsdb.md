# Module 05: Prometheus 3 Internals: Data Model, Relabeling, TSDB Head Block, WAL, Compaction, Native Histograms, and OTLP Ingestion

## Introduction

Prometheus is the de facto standard metric monitoring engine for cloud-native infrastructure, particularly within Kubernetes ecosystems. Prometheus 3.0 (released in late 2024) introduced major architectural enhancements, including native OTLP ingestion, native histograms, UTF-8 metric and label names, and Remote Write 2.0. This module examines Prometheus 3 internals: the multidimensional data model, exposition formats, service discovery and relabeling engines, TSDB head block architecture, Write-Ahead Log (WAL) mechanics, compaction algorithms, and native histograms. Cross-references include [`../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md`](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md) and [`../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md`](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md).

## The Prometheus Data Model and Exposition Formats

Prometheus stores all data as time series identified by a metric name and a set of key-value pairs (labels). Formally, a time series is defined as:

$$
S = \{ (t_1, v_1), (t_2, v_2), \dots, (t_n, v_n) \}
$$

where $t_i$ is a discrete Unix timestamp in milliseconds and $v_i$ is a 64-bit float value. Prometheus ingests data via pull-based scraping of HTTP endpoints exposing plaintext text formats, OpenMetrics exposition formats, or native OTLP/Protobuf streams. Prometheus 3.0 adds native support for UTF-8 characters in metric names and label keys, lifting previous ASCII restrictions (e.g., allowing labels like `kubernetes.io/pod.name` without mangling dots to underscores).

## Scrape Mechanics, Service Discovery, and Relabeling

Prometheus operates primarily on a pull model: the server periodically sends HTTP GET requests to statically configured targets or dynamically discovered service endpoints (Kubernetes API, Consul, AWS EC2). **Relabeling** is a powerful pipeline engine executed prior to scraping or storing time series. Relabeling rules use regular expressions to:

- Drop unwanted scrape targets before scraping (`action: drop`).
- Rewrite, construct, or combine label dimensions (`action: replace`, `action: labelmap`).
- Keep only specific security-critical namespaces (`action: keep`).

## TSDB Internals: Head Block, WAL, and Compaction

The Prometheus Time Series Database (TSDB) is optimized for write-heavy time-series workloads, sustaining millions of samples per second on single nodes.

### The Head Block and WAL

Active incoming samples are written simultaneously to an in-memory database structure called the **Head Block** and appended to the **Write-Ahead Log (WAL)** on disk. The WAL guarantees durability: if Prometheus crashes, restarting replays the WAL to reconstruct the in-memory Head Block without data loss.

### Compaction and Chunk Persistence

The Head Block spans a fixed time window (typically 2 hours). Once the window closes, the Head Block is frozen and flushed to disk as immutable block files containing chunks (compressed sample data) and index files (inverted index mapping label values to series IDs). A background **compactor** merges smaller blocks into larger blocks over time (e.g., 2h -> 8h -> 24h), optimizing index traversal and enforcing retention policies.

```mermaid
flowchart TD
    A["Scrape Targets / OTLP Ingestion"] -->|"Append Samples"| B["Write-Ahead Log (WAL) on Disk"]
    A -->|"Insert into Memory"| C["TSDB Head Block (Active 2-Hour Window)"]
    B -.->|"Crash Recovery Replay"| C
    C -->|"Flush Block (Every 2 Hours)"| D["Immutable On-Disk Blocks (Chunks & Inverted Index)"]
    D --> E["Background Compactor (Merge 2h -> 8h -> 24h)"]
    E --> F["Long-Term Storage / S3 Remote Write"]
```

## Native Histograms

Classic Prometheus histograms require users to pre-define static bucket boundaries (e.g., `le="0.1"`, `le="0.5"`, `le="1.0"`). Choosing poor boundaries makes p99 quantile calculations inaccurate or impossible. **Native Histograms** (introduced in Prometheus 2.40+ and fully matured in Prometheus 3.x) eliminate static buckets by using exponential bucket schemas where bucket boundaries grow by a geometric factor $2^{-2^s}$ (where $s$ is the schema resolution factor). Native histograms store thousands of observations in a compact memory footprint with high mathematical precision, allowing PromQL to compute exact quantiles across dynamically shifting latency distributions.

<!-- algorithm: NATIVE_HISTOGRAM_QUANTILE lib=../examples/ts/lib/observability-model.ts#NativeHistogram -->

```text
NATIVE_HISTOGRAM_QUANTILE(buckets, quantile)
 1  total = sum of b.count for every bucket b in buckets
 2  target = total * quantile
 3  cumulative = 0
 4  // invariant: cumulative equals the total count of all buckets preceding the current bucket in upperBound order
 5  for each bucket b in buckets ordered by ascending upperBound do
 6      cumulative = cumulative + b.count
 7      if cumulative >= target then
 8          return b.upperBound
 9      end if
10  end for
11  return upperBound of the last bucket or 0 when buckets is empty
```

**Optimizations:** Summing counts and scanning buckets is $O(b)$ time for $b$ buckets and $O(1)$ space; precomputed prefix sums allow binary search in $O(\log b)$, and choosing a schema $s$ trades bucket count and memory for quantile resolution. This implementation returns a bucket's upper bound rather than interpolating, trading within-bucket precision for simplicity.

Canonical runnable implementation: [`examples/ts/lib/observability-model.ts`](../examples/ts/lib/observability-model.ts) (`NativeHistogram.evaluate`).

## Then vs Now

| Prometheus Version | Era | Key Architecture & Capabilities | Migration & Breaking Changes |
| --- | --- | --- | --- |
| Prometheus 2.x | 2018–2024 | Classic custom TSDB, classic histograms, ASCII metric names only | High memory footprint for sparse classic histograms; lacked native OTLP ingestion. |
| Prometheus 3.x | 2024–Present | Native OTLP ingestion, Native Histograms, UTF-8 metric/label names, Remote Write 2.0 | Upgrading requires validating UTF-8 handling in downstream custom exporters and dashboards. |

## Algorithmic Mechanics and CLRS Pseudocode

<!-- algorithm: COMPACT_TSDB_BLOCKS lib=../examples/ts/lib/observability-model.ts#TSDBCompactor -->

```text
COMPACT_TSDB_BLOCKS(blocks)
 1  minTime = +infinity
 2  maxTime = -infinity
 3  samples = 0
 4  // invariant: [minTime, maxTime] spans every block processed so far and samples is their sample-count sum
 5  for each block b in blocks do
 6      minTime = min(minTime, b.minTime)
 7      maxTime = max(maxTime, b.maxTime)
 8      samples = samples + b.samples
 9  end for
10  return block(minTime, maxTime, samples)
```

**Optimizations:** One streaming pass takes $O(n)$ time and $O(1)$ extra space over the block list; reading block metadata lazily avoids loading chunk payloads during planning, and pre-sorted blocks remove the need for repeated scans when merging many overlapping windows.

### Loop Invariant and Formal Proof

**Initialization**: Before the loop `minTime = +infinity`, `maxTime = -infinity`, and `samples = 0`, which is the identity for min, max, and sum over an empty processed prefix.

**Maintenance**: Each iteration folds one block's start, end, and sample count into the accumulators, so after $i$ iterations `minTime` is the minimum start, `maxTime` is the maximum end, and `samples` is the sum over the first $i$ blocks.

**Termination**: After the final block the returned metadata describes the compacted range covering all input blocks with the exact total sample count.

**Complexity:** $O(n)$ time over $n$ blocks and $O(1)$ auxiliary space.

Canonical runnable implementation: [`examples/ts/lib/observability-model.ts`](../examples/ts/lib/observability-model.ts) (`TSDBCompactor.compactBlocks`).

## Production Configuration and Implementation

Below is a production-grade configuration illustrating telemetry collection, metric labeling, and sampling rules.

```yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
processors:
  memory_limiter:
    check_interval: 1s
    limit_percentage: 80
    spike_limit_percentage: 20
  tail_sampling:
    decision_wait: 10s
    num_traces: 10000
    expected_new_traces_per_sec: 2000
    policies:
      - name: drop-successful-traces
        type: probabilistic
        probabilistic:
          sampling_percentage: 1.0
exporters:
  otlp:
    endpoint: tempo:4317
service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter, tail_sampling]
      exporters: [otlp]
```

## Exam Delta: PCA Domain Mapping

For candidates preparing for the **Prometheus Certified Associate (PCA)** exam, core topics include:

- Writing relabeling configurations (`source_labels`, `target_label`, `regex`, `action`).
- Understanding TSDB head block retention, WAL replay, and block compaction.
- Differentiating between classic histogram buckets and native exponential histograms.
- Configuring scrape intervals, evaluation intervals, and static vs. dynamic service discovery.

> [!IMPORTANT]
> **Exam Delta Note**: PCA exam questions frequently test advanced relabeling syntax (such as regex capturing groups with `$1`, `$2`) and troubleshooting TSDB storage performance bottlenecks during high-cardinality ingestion spikes.

## Production Failure Modes & Gotchas

1. **WAL Corruption on Sudden Power Loss**: Filesystem synchronization issues causing WAL corruption, requiring manual WAL recovery procedures (`promtool tsdb analyze`).
2. **Excessive Scrape Interval Squeezing**: Setting `scrape_interval` to 1s across 10,000 targets, overwhelming the Prometheus scraper thread pool and causing scrape timeouts.
3. **Relabeling Regex Backtracking Traps**: Writing poorly bounded regex patterns in relabeling rules that trigger catastrophic backtracking, freezing the Prometheus discovery loop.
4. **Out-of-Order Sample Rejection**: Ingesting samples with timestamps older than the current TSDB head block window, resulting in `out_of_order_samples` ingestion errors.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A coarse native-histogram schema merges low-latency buckets**

- **Naive assumption / failure mode:** One native-histogram schema resolution is assumed precise enough for every latency range in the fleet.
- **Mechanism and observable signal:** Exponential bucket boundaries grow by $2^{-2^s}$, so a coarse schema makes wide buckets in the sub-millisecond tail; `histogram_quantile` then jumps between bucket upper bounds, observable as a staircase p99 and abrupt quantile shifts when latency crosses a bucket edge.
- **Production practice and trade-off:** Choose a finer schema for the latency range that alerts depend on or keep classic buckets around the SLO threshold, accepting more buckets and larger head-block memory in exchange for tail resolution.

**Case 2: Metric relabeling drops noisy series only after scraping them**

- **Naive assumption / failure mode:** Adding a `metric_relabel_configs` drop rule is assumed to prevent the cost of scraping noisy series.
- **Mechanism and observable signal:** Metric relabeling runs after the target has been fetched and parsed, so high-cardinality samples still consume scrape time and network bandwidth before being dropped; the observable signal is stored series falling while `scrape_duration_seconds` and response size stay high.
- **Production practice and trade-off:** Drop entire targets at discovery with `relabel_configs` or filter at a collector before Prometheus scrapes when the whole target is noise, accepting coarser target-level control than per-series relabeling.

**Case 3: A Prometheus HA pair without distinct external labels duplicates alerts**

- **Naive assumption / failure mode:** Two identical Prometheus servers scraping the same targets are assumed to present one logical series stream downstream.
- **Mechanism and observable signal:** Both replicas evaluate the same rules and emit the same alert labels, so Alertmanager or a remote-write deduplicator sees duplicate notifications unless replicas are distinguished by external labels; the observable signal is duplicate pages or duplicate identical series at the receiver.
- **Production practice and trade-off:** Give each replica a distinct external label such as `prometheus_replica` and deduplicate on query or alert routing, accepting one extra label dimension on every exported series.

## Expert and Niche Boundary Cases

- **Compaction folds block ranges and sums samples — Trigger:** a background compactor merges several adjacent head blocks into one larger block. **Observable signal:** the compacted block's minimum start equals the earliest input start, its maximum end equals the latest input end, and its sample count equals the sum of input counts. **Blast radius:** an off-by-one in the range or a double-counted sample makes a whole time window invisible or double-counted in range queries. **Decision/containment rule:** validate compiled block metadata against the source block list and keep block time ranges aligned on known boundaries. Proof: [`../examples/ts/05-prometheus-internals-and-tsdb.test.ts`](../examples/ts/05-prometheus-internals-and-tsdb.test.ts) › "05 - TSDB block compaction aggregates adjacent blocks" — asserts the compacted metadata spans 0 to 2000 and sums 50 + 60 samples to 110.
- **Quantile evaluation returns the first bucket whose cumulative count reaches the target — Trigger:** a histogram quantile's target count falls inside a bucket rather than on its boundary. **Observable signal:** `NativeHistogram.evaluate` returns that bucket's upper bound, so a p99 whose target lands in the last bucket reports the last upper bound. **Blast radius:** tail alerts can overstate latency by up to the active bucket's width when the schema is coarse. **Decision/containment rule:** choose schema resolution for the SLO range and treat the returned bound as an upper approximation when comparing against thresholds. Proof: [`../examples/ts/05-prometheus-internals-and-tsdb.test.ts`](../examples/ts/05-prometheus-internals-and-tsdb.test.ts) › "05 - NativeHistogram quantile selects first cumulative bucket covering target" — asserts the 0.99 quantile of cumulative buckets [10, 80, 10] returns the final upper bound 1.0 and the 0.5 quantile returns 0.5.
- **UTF-8 metric names break ASCII-only consumers — Trigger:** Prometheus 3 stores a metric or label name containing dots, slashes, or spaces and a dashboard, exporter, or alert template assumes the legacy ASCII identifier grammar. **Observable signal:** queries or rule evaluations fail to parse or silently reference a mangled name while Prometheus itself stores the series normally. **Blast radius:** dashboards and alerts for the renamed metric stop resolving even though ingestion is healthy. **Decision/containment rule:** keep metric and label names inside the legacy ASCII grammar when any downstream consumer depends on it, and audit every consumer before enabling UTF-8 names. Proof: non-executable — compatibility with external dashboards and exporters is a cross-system integration property not exercised by the hermetic examples.

## Continuity

- **Previous module:** [Module 04: OpenTelemetry Collector and Grafana Alloy](04-opentelemetry-collector-and-alloy.md) routes telemetry into backends; this module explains the Prometheus TSDB head block and compaction those metrics land in.
- **Next module:** [Module 06: PromQL Mastery and Recording Rules](06-promql-mastery-and-recording-rules.md) queries the series and histograms this storage engine keeps.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) places this module at ordered route stop 5 of 13 inside the metrics storage and query stage.
- **Cross-track ownership:** [data-systems · Module 02 §3: Append-Only Storage Engines: Log-Structured Merge-Trees (LSM)](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md#3-append-only-storage-engines-log-structured-merge-trees-lsm) owns general storage-engine and compaction theory; this track adds Prometheus head-block windows, immutable block layout, and compaction cadence.
- **Cross-track ownership:** [data-systems · Module 06 §2: The Write-Ahead Logging (WAL) Protocol](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md#2-the-write-ahead-logging-wal-protocol) owns WAL durability and crash-recovery theory; this track adds Prometheus TSDB WAL append and replay mechanics on restart.

## Interview Drill

<details><summary><strong>Q1. Explain the internal architecture of the Prometheus TSDB Head Block and Write-Ahead Log (WAL). How does Prometheus guarantee crash recovery?</strong></summary>

Incoming samples are ingested into an in-memory **Head Block** while simultaneously being appended to the disk-based **Write-Ahead Log (WAL)**. The WAL is an append-only log of raw sample mutations. If Prometheus crashes or loses power, restarting the process triggers the TSDB startup sequence, which reads and replays the WAL from disk, reconstructing the in-memory Head Block state up to the exact moment of failure. Once a 2-hour time window closes, the Head Block is flushed to disk as immutable blocks, and the WAL is truncated.
</details>

<details><summary><strong>Q2. What problem do Native Histograms solve compared to classic Prometheus histogram buckets? How do exponential schemas work?</strong></summary>

Classic histograms require operators to pre-define static bucket boundaries (e.g., `le="0.1"`, `le="1.0"`). If traffic latency shifts outside those boundaries, quantile calculations become inaccurate. Native Histograms use exponential bucket schemas where bucket boundaries grow by a geometric factor $2^{-2^s}$. This allows Prometheus to dynamically record thousands of observations with high mathematical precision across any latency range without requiring manual bucket tuning.
</details>

<details><summary><strong>Q3. Write a Prometheus relabeling snippet that drops any target where the Kubernetes namespace is not `production` or `staging`.</strong></summary>

```yaml
metric_relabel_configs:
  - source_labels: [__meta_kubernetes_namespace]
    regex: '^(production|staging)$'
    action: keep
```

If the namespace label does not match the regex, the `keep` action discards the target before scraping begins.
</details>

<details><summary><strong>Q4. What is the difference between Prometheus scrape intervals and evaluation intervals, and what happens if evaluation intervals are set too low?</strong></summary>

- **Scrape Interval**: How frequently Prometheus pulls metrics from target exposition endpoints.
- **Evaluation Interval**: How frequently Prometheus evaluates recording rules and alerting rules against the TSDB. If the evaluation interval is set too low (e.g., faster than the time required to compute complex PromQL aggregations), rule evaluations overlap, CPU usage spikes, and rule execution falls behind, leading to delayed alerts.

</details>

<details><summary><strong>Q5. How does Prometheus 3.0 support for UTF-8 metric and label names impact existing exporters and scraping infrastructure?</strong></summary>

Prometheus 2.x restricted metric and label names strictly to ASCII characters matching `[a-zA-Z_:][a-zA-Z0-9_:]*`. Prometheus 3.0 lifts this restriction, allowing full UTF-8 characters and special symbols (such as dots `/` or spaces) in metric and label names. While this aligns Prometheus natively with OpenTelemetry semantic conventions, operators must ensure downstream dashboards, custom exporters, and alerting rules correctly handle UTF-8 string encoding without breaking older API consumers.
</details>

<details><summary><strong>Q6. Why does a single Prometheus instance lack native high availability (HA), and how is HA traditionally achieved?</strong></summary>

A single Prometheus instance is intentionally designed as a standalone, self-contained server with no distributed consensus or cluster coordination to avoid split-brain complexities and network overhead. HA is traditionally achieved by running two identical Prometheus servers scraping the exact same targets in parallel. To prevent duplicate alerts and storage bloat in downstream long-term storage (like Mimir or Cortex), external labels are attached, and a deduplication layer or Thanos/Mimir receiver merges the streams.
</details>

## Proof Map

| Claim in Module | Verified in Test File | Test Case Description |
| --- | --- | --- |
| Block compaction range and sample aggregation | `../examples/ts/05-prometheus-internals-and-tsdb.test.ts` | `"05 - TSDB block compaction aggregates adjacent blocks"` — asserts minTime 0, maxTime 2000 and samples 50+60=110 |
| Native histogram bucket quantile selection | `../examples/ts/05-prometheus-internals-and-tsdb.test.ts` | `"05 - NativeHistogram quantile selects first cumulative bucket covering target"` — asserts 0.99 returns 1.0 and 0.5 returns 0.5 |
| Prometheus relabel keep/drop/replace rules | `../examples/ts/05-prometheus-internals-and-tsdb.test.ts` | `"05 - Prometheus relabeling keep/drop and replace rules"` — asserts keep retains matching labels, drop returns null and replace writes a new label |
| TSDB out-of-order sample rejection | `../examples/ts/05-prometheus-internals-and-tsdb.test.ts` | `"05 - TSDB out-of-order sample rejection check"` — asserts timestamp 900 after 1000 throws while 1001 is accepted |

WAL crash-recovery replay is described as operational Prometheus behavior; the hermetic model covers block compaction, relabeling, out-of-order rejection and histogram quantiles.

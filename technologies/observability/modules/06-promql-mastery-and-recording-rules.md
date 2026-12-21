# Module 06: PromQL Mastery: Instant/Range Vectors, Rate Extrapolation, Vector Matching Algebra, Histogram Quantiles, and Subqueries

## Introduction

PromQL (Prometheus Query Language) is a functional query language designed specifically for time-series data, enabling operators to select, aggregate, extrapolate, and transform metric streams in real time. Mastering PromQL requires deep understanding of vector types, rate extrapolation arithmetic, vector matching algebra, histogram quantile computations, and subqueries. This module provides comprehensive coverage of PromQL mastery for production observability engineers.

## Instant Vectors vs. Range Vectors

PromQL operates on two fundamental data types:

- **Instant Vector**: A set of time series containing a single scalar timestamp and value for each series (e.g., `http_requests_total`).
- **Range Vector**: A set of time series containing a range of data points over a specified time window back from the current evaluation instant (e.g., `http_requests_total[5m]`). Range vectors cannot be graphed directly in time-series charts; they serve as input to range functions like `rate()`, `increase()`, and `deriv()`.

## Rate Extrapolation and Counter Reset Handling

Counters in Prometheus only increase and reset to zero upon service restarts. To compute per-second rates from cumulative counters, engineers use `rate()` or `increase()`. `rate(v[d])` calculates the per-second average rate of increase of the time series over the range vector duration $d$. Crucially, PromQL automatically handles counter resets: when a counter drops from 150 to 20 because the process restarted and restarted again from 0 to 20, `rate()` treats the post-reset sample as the reset contribution (adding 20, not `20 + 150`), so `100 → 150 → 20 → 70` yields a corrected increase of `50 + 20 + 50 = 120`. Prometheus then extrapolates the observed interval toward the range-vector edges when the first or last sample lies inside the window; the simplified runnable model below computes the reset-corrected increase over the supplied samples divided by `rangeSeconds` and intentionally omits edge extrapolation, which is recorded as a non-executable boundary in Study Case 1.

```mermaid
flowchart TD
    A["Raw Counter Series (Monotonic Increasing)"] -->|"Sample Scrapes over 5m Window"| B["Detect Counter Reset (Value Drop)"]
    B -->|"Adjust Delta Calculation"| C["Apply Linear Extrapolation"]
    C --> D["Compute Per-Second Rate via rate()"]
```

## Vector Matching Algebra (`on`, `ignoring`, `group_left`, `group_right`)

When performing binary operations between two instant vectors (e.g., dividing request counts by total limits), Prometheus must match time series labels.

- **`ignoring(label_list)`**: Ignores specified labels during matching.
- **`on(label_list)`**: Restricts matching exclusively to the listed labels.
- **`group_left` / `group_right`**: Enables many-to-one or one-to-many matching. For example, joining a metric with a static configuration label table: `rate(requests_total[5m]) * on(service) group_left(tier) service_metadata`.

## Histogram Quantiles and Subqueries

To compute percentiles (such as p99 latency) from classic histogram buckets, operators use `histogram_quantile(0.99, sum(rate(http_request_duration_seconds_bucket[5m])) by (le))`. Crucially, aggregation (`sum()`) **must** occur **inside** the rate function grouped by `le` (latency boundary). Summing rates _after_ calculating percentiles is mathematically invalid. **Subqueries** allow running range queries over a sliding time window (e.g., `rate(http_requests_total[5m])[30m:1m]`), enabling operators to calculate moving averages of rates or evaluate volatile alerts over sustained windows.

## Then vs Now

| PromQL Era | Features & Enhancements | Key Limitation / Why It Changed |
| --- | --- | --- |
| Early Prometheus (2016) | Basic instant/range vectors, simple aggregations | Lacked subqueries, native histogram quantile functions, and complex vector matching. |
| Modern PromQL (Prometheus 2.x–3.x) | Subqueries, `@` modifier, offset modifier, native histogram functions (`histogram_fraction`) | Requires strict adherence to aggregation rules to avoid vector matching errors. |

## Algorithmic Mechanics and CLRS Pseudocode

<!-- algorithm: RATE_WITH_COUNTER_RESET lib=../examples/ts/lib/observability-model.ts#PromQLEngine -->

```text
RATE_WITH_COUNTER_RESET(samples, rangeSeconds, scrapeIntervalSeconds)
 1  if rangeSeconds < 2 * scrapeIntervalSeconds or length(samples) < 2 then
 2      return null -- range too short to estimate a rate
 3  end if
 4  totalDelta = 0
 5  // invariant: totalDelta is the sum of reset-corrected increments across consecutive samples processed so far
 6  for i = 1 to length(samples) - 1 do
 7      diff = samples[i].value - samples[i - 1].value
 8      if diff < 0 then
 9          diff = samples[i].value -- counter reset: counter restarted at 0 and reached this value
10      end if
11      totalDelta = totalDelta + diff
12  end for
13  return totalDelta / rangeSeconds
```

**Optimizations:** One pass over $n$ samples is $O(n)$ time and $O(1)$ extra space; the two-times-scrape-interval guard avoids returning noisy rates from fewer than two samples, and divisor reuse across samples keeps the inner loop arithmetic minimal. Streaming the running delta avoids storing normalized samples. The model deliberately stops at the sampled interval; production PromQL adds range-edge extrapolation on top of this corrected delta, which is not modeled here (see Study Case 1).

### Loop Invariant and Formal Proof

**Initialization**: Before iteration `i = 1`, `totalDelta = 0`, the empty sum over the prefix of zero differences.

**Maintenance**: Each iteration computes the increment between samples `i-1` and `i`; when the value drops, the reset branch contributes the post-reset sample value (the counter restarted at 0 and reached that value), so `totalDelta` equals the sum of reset-corrected increments over the processed prefix.

**Termination**: After the last pair, dividing `totalDelta` by `rangeSeconds` yields the per-second rate over the requested window, or `null` when the guard rejected the window.

**Complexity:** $O(n)$ time for $n$ samples and $O(1)$ extra space.

Canonical runnable implementation: [`examples/ts/lib/observability-model.ts`](../examples/ts/lib/observability-model.ts) (`PromQLEngine.rate`).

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

For candidates preparing for the **Prometheus Certified Associate (PCA)** exam, PromQL mastery accounts for **28% of the exam weight**. Exam questions rigorously test:

- Distinguishing between `rate()`, `irate()`, and `increase()`.
- Correctly applying `by` vs `without` aggregations.
- Troubleshooting vector matching errors (`no overlapping matching series`).
- Computing p90/p99 quantiles from histogram buckets.

> [!IMPORTANT]
> **Exam Delta Note**: PCA exam questions frequently test the distinction between `rate()` (which averages over the entire range vector) and `irate()` (which calculates the per-second rate using only the last two data points), warning against using `irate()` in alerting rules due to high noise.

## Production Failure Modes & Gotchas

1. **Summing Counters Before Rate Calculation**: Writing `sum(rate(x[5m]))` vs `rate(sum(x)[5m])`. Summing raw counters before taking the rate destroys counter reset tracking and produces incorrect mathematical results.
2. **Averaging Percentiles Across Instances**: Evaluating `avg(histogram_quantile(0.99, ...))` across multiple service instances. Averaging pre-computed percentiles is mathematically invalid; one must aggregate underlying histogram buckets first (`sum by (le)`), then compute the quantile.
3. **Range Window Shorter Than 2x Scrape Interval**: Executing `rate(metric[3m])` when `scrape_interval` is 60s, resulting in gappy or missing data points because fewer than two scrape samples fall inside the window.
4. **Unmatched Labels in Binary Operations**: Performing binary division between vectors with differing label sets without specifying `on(...)` or `ignoring(...)`, resulting in empty query results.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Extrapolation inflates the increase of a counter that started mid-window**

- **Naive assumption / failure mode:** The difference between the last and first samples in a range vector is assumed to equal the counter's true increase over the requested window.
- **Mechanism and observable signal:** `rate()` and `increase()` extrapolate observed samples toward the window edges, so a counter whose first sample is not near the window start or a low-traffic series with sparse samples can report an increase larger than the observed delta; the observable signal is `increase()` exceeding the measured final-minus-initial delta, most visibly on low-traffic services.
- **Production practice and trade-off:** Require enough samples per window and interpret boundary effects when alerting on low-volume series, or use a longer window that bounds the extrapolation error, trading alert latency for numeric accuracy.

**Case 2: A many-to-one join fans out when the one-side has duplicate labels**

- **Naive assumption / failure mode:** A metadata metric joined with `group_left` is assumed to have exactly one series per matching label group.
- **Mechanism and observable signal:** Many-to-one matching multiplies each left-hand series by every matching right-hand series and raises a duplicate-group error when the one-side has more than one match; the observable signal is an executed query returning duplicate labels or a PromQL error reporting multiple matches for the group.
- **Production practice and trade-off:** Aggregate the one-side down to a unique key (for example with `max by` or `sum by`) before joining, accepting one extra aggregation stage in exchange for a deterministic join.

**Case 3: A subquery step shorter than the scrape interval multiplies evaluations without new samples**

- **Naive assumption / failure mode:** Setting a subquery resolution finer than the scrape interval is assumed to improve temporal precision.
- **Mechanism and observable signal:** A subquery evaluates its inner range expression on its own time grid; with a step smaller than the scrape interval, many grid points read the same underlying samples and still execute the inner function, so query work and duration rise while the result carries repeated values; the observable signal is a slow query whose sampled values change only at scrape-aligned steps.
- **Production practice and trade-off:** Choose a subquery step at or above the scrape interval and precompute expensive inner expressions as recording rules, trading temporal resolution for query speed and reduced load on the TSDB.

## Expert and Niche Boundary Cases

- **Range shorter than twice the scrape interval returns no rate — Trigger:** an alert or dashboard evaluates `rate(metric[range])` where the range is less than two scrape intervals, such as 20 seconds for a 15-second scrape. **Observable signal:** `PromQLEngine.rate` returns `null` instead of a tiny or noisy number, so the series is absent from the result rather than rendered as zero. **Blast radius:** dashboards show gaps and alert rules that treat absence as safe can miss the condition entirely. **Decision/containment rule:** enforce a minimum range of at least twice the scrape interval in rule templates and handle no-data explicitly in alert expressions. Proof: [`../examples/ts/06-promql-mastery-and-recording-rules.test.ts`](../examples/ts/06-promql-mastery-and-recording-rules.test.ts) › "06 - PromQL rate calculation with counter reset correction and interval guard (Gotcha #7)" — asserts the rate helper returns `null` for a 20-second range with a 15-second scrape interval.
- **Counter reset correction adds the post-reset value — Trigger:** a counter sample is lower than the previous sample because the process restarted or the counter reset inside the range window, for example `100 → 150 → 20 → 70` over 90 seconds. **Observable signal:** the reset branch substitutes the post-reset sample value (20) for the negative difference, so the corrected 90-second increase is `50 + 20 + 50 = 120` and the returned rate is `120/90 ≈ 1.333`. **Blast radius:** an uncorrected negative delta produces negative rate panels, while the wrong `curr + prev` formula overstates the reset contribution as 270 and suppresses alert thresholds during restarts. **Decision/containment rule:** keep reset correction on every rate path and pin the exact numeric result with a reset fixture whenever the counter pipeline changes. Proof: [`../examples/ts/06-promql-mastery-and-recording-rules.test.ts`](../examples/ts/06-promql-mastery-and-recording-rules.test.ts) › "06 - PromQL rate with counter reset and valid range" — asserts the reset fixture returns exactly `120/90` within `1e-12`.
- **An `on()` join silently drops series with no partner — Trigger:** a binary operation restricts matching with `on(service)` and one operand lacks a series for a service present on the other side. **Observable signal:** the result vector contains only matched services, with unmatched series absent rather than zero-filled, so a ratio panel shows gaps for those services. **Blast radius:** alerts and capacity comparisons silently exclude the services whose metadata is missing. **Decision/containment rule:** audit cardinality of label sets on both sides of the join and add an explicit fallback or absent-series alert for services expected to have a partner. Proof: [`../examples/ts/06-promql-mastery-and-recording-rules.test.ts`](../examples/ts/06-promql-mastery-and-recording-rules.test.ts) › `"06 - Vector matching algebra (on, group_left)"` — asserts the `on(service)` join returns only the matched service and drops the unmatched left series.

## Continuity

- **Previous module:** [Module 05: Prometheus 3 Internals](05-prometheus-internals-and-tsdb.md) defines the TSDB series and native histograms that this module queries.
- **Next module:** [Module 07: Alerting Architecture and Alertmanager](07-alerting-architecture-and-alertmanager.md) turns PromQL evaluations into alerting rules, routing, grouping, and inhibition.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) places this module at ordered route stop 6 of 13 at the end of the metrics storage and query stage.
- **Cross-track ownership:** [system-design · Module 11 §2: Multi-Window Multi-Burn-Rate Alerting Math](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md#2-multi-window-multi-burn-rate-alerting-math) owns SLO reliability math and error-budget governance; this track adds the PromQL rate, vector-matching, and quantile computations that implement those signals.

## Interview Drill

<details><summary><strong>Q1. Explain the mathematical difference between `rate()` and `irate()`. Why is `rate()` strongly recommended for alerting rules over `irate()`?</strong></summary>

`rate()` calculates the per-second average rate of increase of a counter over the entire specified range vector (e.g., `[5m]`), smoothing out short-term jitter and accounting for all data points in the window. `irate()` calculates the instantaneous rate of increase using _only the last two data points_ in the range window. `irate()` is extremely sensitive to momentary spikes and scrape jitter. In alerting rules, `irate()` produces massive false-positive noise, whereas `rate()` provides a stable, averaged trend line suitable for reliable alerting.
</details>

<details><summary><strong>Q2. Why is `sum(rate(metric_bucket[5m])) by (le)` mathematically correct for calculating latency quantiles, whereas summing rates after computing percentiles is invalid?</strong></summary>

Quantiles cannot be averaged linearly because they are non-linear statistical estimations. To compute an accurate global p99 latency across multiple instances or shards, you must aggregate the underlying cumulative observation counts (`sum by (le)`) to reconstruct a unified global histogram distribution _before_ passing it to `histogram_quantile()`. Summing pre-calculated percentiles from individual nodes results in mathematically meaningless numbers.
</details>

<details><summary><strong>Q3. Explain vector matching in PromQL. What is the difference between `on()` and `ignoring()`, and when do you need `group_left`?</strong></summary>

When performing binary operations between two instant vectors, Prometheus must match time series by their label sets.

- `ignoring(labels)` matches vectors while omitting specified labels from comparison.
- `on(labels)` restricts matching exclusively to the specified labels, ignoring all others.
- `group_right` or `group_left` is required during many-to-one or one-to-many matching (e.g., joining high-cardinality metric time series with a lower-cardinality metadata table), allowing labels from the "one" side to be included on the resulting vector.

</details>

<details><summary><strong>Q4. What is a PromQL subquery, and what problem does it solve compared to standard range queries?</strong></summary>

A standard range query evaluates a function over a range vector at a single evaluation point. A subquery allows you to evaluate a range query over a sliding time window with a specified resolution (e.g., `rate(http_requests_total[5m])[30m:1m]`). Subqueries are essential when you need to run a range function (like `rate()` or `deriv()`) as an input to another function or recording rule across a historical timeframe, enabling moving averages and rate-of-change calculations over aggregated trends.
</details>

<details><summary><strong>Q5. How does PromQL handle counter resets when evaluating `rate()` or `increase()`?</strong></summary>

When a service restarts, its monotonic counters reset to zero (e.g., dropping from 50,000 to 0). PromQL's `rate()` and `increase()` functions automatically scan the range vector for any point where a sample value is smaller than the preceding sample value. Upon detecting this drop, PromQL assumes the counter restarted at zero and adds only the post-reset sample value to the accumulated delta (for `100 → 150 → 20 → 70`, the corrected increase is `50 + 20 + 50 = 120`), then extrapolates the interval toward the window edges; this avoids artificial dips without double-counting the pre-reset value.
</details>

<details><summary><strong>Q6. Write a PromQL expression to detect memory usage exceeding 85% of total node memory, utilizing a metric join between memory usage and memory capacity.</strong></summary>

```promql
node_memory_Active_bytes
  /
node_memory_Total_bytes > 0.85
```

Assuming both metrics share matching instance labels, this divides active memory by total memory and filters for ratios exceeding 0.85.
</details>

## Proof Map

| Claim in Module | Verified in Test File | Test Case Description |
| --- | --- | --- |
| Short range guard returns no rate | `../examples/ts/06-promql-mastery-and-recording-rules.test.ts` | `"06 - PromQL rate calculation with counter reset correction and interval guard (Gotcha #7)"` — asserts a 20-second range at 15-second scrape returns null |
| Counter reset correction uses post-reset value | `../examples/ts/06-promql-mastery-and-recording-rules.test.ts` | `"06 - PromQL rate with counter reset and valid range"` — asserts 100→150→20→70 over 90 s returns exactly 120/90 within 1e-12 |
| Vector matching with on/group_left | `../examples/ts/06-promql-mastery-and-recording-rules.test.ts` | `"06 - Vector matching algebra (on, group_left)"` — asserts matching left/right rows yield value 20 and carry the right-hand tier label while unmatched rows drop |
| Histogram rate aggregation ordering | `../examples/ts/06-promql-mastery-and-recording-rules.test.ts` | `"06 - Histogram quantile aggregation ordering (Gotcha #9)"` — asserts summed rates per le are 0.1 and 0.5 and the 0.99 quantile is 0.5 |

Prometheus range-edge extrapolation is not executed by the hermetic model; edge extrapolation is a non-executable boundary in Study Case 1.

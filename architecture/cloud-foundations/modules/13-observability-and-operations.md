# Module 13: Observability and Operations

Operating enterprise cloud applications requires comprehensive visibility into internal system state based on external telemetry signals. Engineers must design telemetry pipelines that collect metrics, structured logs, and distributed traces without incurring runaway ingestion costs. Site Reliability Engineering (SRE) principles—specifically Service Level Objectives (SLOs), error budgets, and multi-burn-rate alerting—provide the operational discipline required to balance deployment velocity against system reliability.

## 1. The Three Telemetry Signals in Multi-Cloud

Cloud telemetry relies on three complementary signals:

| Telemetry Signal | Data Structure | Ingestion Volume | Primary Operational Use Case |
| :-- | :-- | :-- | :-- |
| **Metrics** | Numeric time series: `(timestamp, value, label_set)` | Low to Moderate (predictable cost) | Real-time alerting, dashboards, autoscaling triggers, SLI calculation |
| **Logs** | Structured JSON events: `(timestamp, level, message, metadata)` | High (linear with user traffic) | Forensic debugging, audit compliance, root-cause error analysis |
| **Distributed Traces** | Directed acyclic graphs of Spans: `(trace_id, span_id, duration, baggage)` | High (requires sampling) | Latency breakdown across microservices, identifying bottleneck RPC calls |

```mermaid
flowchart LR
    subgraph Instrumentation["Application Workloads (EKS / Cloud Run / Lambda)"]
        OTel["OpenTelemetry SDK (Traces, Metrics, Logs)"]
    end
    OTel -->|"OTLP over gRPC"| Collector["OpenTelemetry Collector (Sampling & Routing)"]
    Collector --> MetricsStore["Metrics TSDB (Prometheus / CloudWatch / Mimir)"]
    Collector --> LogsStore["Log Aggregator (Loki / CloudWatch / Cloud Logging)"]
    Collector --> TracesStore["Tracing Backend (Tempo / X-Ray / Cloud Trace)"]
```

## 2. Service Level Objectives (SLOs) and Error Budgets

SRE governance defines operational reliability mathematically:

1. **Service Level Indicator (SLI)**: A quantifiable metric representing user satisfaction (e.g., the proportion of successful HTTP requests).

$$\text{SLI} = \frac{\text{Good Requests (HTTP Status } < 500 \text{ and Latency } \le 200\text{ms})}{\text{Total Valid Requests}}$$

2. **Service Level Objective (SLO)**: The target reliability percentage committed over an evaluation window (e.g., $99.9\%$ over a 30-day rolling window).
3. **Error Budget**: The allowable room for unreliability:

$$\text{Error Budget} = 1.0 - \text{SLO} = 1.0 - 0.999 = 0.001\text{ (or } 0.1\%\text{)}$$

If an application handles $10,000,000$ requests over 30 days, an SLO of $99.9\%$ permits up to $10,000$ failed requests. The error budget is a shared currency between product and engineering: while the budget is positive, teams ship new features rapidly. When the error budget is exhausted, feature deployments are paused to focus exclusively on stability engineering.

## 3. Multi-Window Multi-Burn-Rate Alerting

Traditional threshold alerting (e.g., alert if CPU > 80% or error rate > 1% for 5 minutes) creates alert fatigue and fails to distinguish between catastrophic outages and minor transient spikes.

The Google SRE framework mandates **Multi-Window Multi-Burn-Rate Alerting**:

```mermaid
flowchart TD
    BurnRate["Error Budget Burn Rate Monitor"] --> P0{"Burn Rate = 14.4x (Consumes 2% in 1 hour)"}
    P0 -->|"YES"| PageP0["Page On-Call Engineer (P0 Immediate Incident)"]
    P0 -->|"NO"| P1{"Burn Rate = 6x (Consumes 5% in 6 hours)"}
    P1 -->|"YES"| PageP1["Page On-Call Engineer (P1 Investigation)"]
    P1 -->|"NO"| P2{"Burn Rate = 1x (Consumes 10% in 3 days)"}
    P2 -->|"YES"| Ticket["File JIRA Ticket (Work Hours Investigation)"]
    P2 -->|"NO"| Healthy["System Healthy"]
```

- **Burn Rate 1**: Consumes 100% of the error budget over exactly the 30-day window (steady-state).
- **Burn Rate 14.4**: Consumes 2% of the total monthly error budget in only 1 hour. This indicates a major production disruption requiring immediate engineer paging.
- **Burn Rate 6**: Consumes 5% of the budget in 6 hours, requiring daytime engineer investigation.
- **Dual Window Requirement**: An alert fires only if _both_ a short window (e.g., 5 minutes) and a long window (e.g., 1 hour) agree that the burn rate exceeds the threshold, eliminating false alarms from brief 30-second spikes.

## 4. Log Cost Control and Retention Traps

Logging is frequently the most expensive single line item on enterprise cloud observability invoices. Ingesting and storing uncompressed debug logs generates massive bills.

### The Default Retention Trap

By default, Amazon CloudWatch log groups are configured with a retention setting of **Never Expire**. An application ingesting 50 GB of logs daily accumulates 1.5 TB in month 1, 3.0 TB in month 2, and over 18 TB in year 1, resulting in continuously compounding monthly storage bills for historical debug data that is never read.

```mermaid
flowchart TD
    App["Application Fleet"] --> Stream["Raw Log Stream (100 GB/day)"]
    Stream --> Filter{"Log Level & Sampling"}
    Filter -->|"DEBUG / INFO"| Sample["Sample 1% or Route to Cold S3 Bucket"]
    Filter -->|"ERROR / WARN"| HotStore["Retain in CloudWatch (14-30 Days Limit)"]
    Sample --> ColdStore["S3 Glacier / Parquet (Low Cost Archive)"]
```

### Log Cost Optimization Strategy

1. **Enforce Finite Retention in IaC**: Set explicit retention (14 or 30 days) on all log groups in Terraform: `retention_in_days = 30`.
2. **Log Level Dynamic Filtering**: Run production workloads at `INFO` or `WARN` levels; enable `DEBUG` logging only dynamically via trace context headers for specific test requests.
3. **Log Routing & S3 Tiering**: Route high-volume access logs (ALB access logs, VPC Flow Logs) directly to an S3 bucket with lifecycle transition to Parquet / Athena, bypassing expensive interactive log ingestion platforms.

## 5. Executable Proofs

The SLO error budget consumption calculations and compounding log retention cost savings are verified in our test suite:

| Assertion / Invariant | Implementation Mechanism | Test File Reference |
| :-- | :-- | :-- |
| **SLO Error Budget Burn Math** | Calculates allowed errors and percentage of budget consumed | [`../examples/13-observability-slo-and-log-retention.test.ts`](../examples/13-observability-slo-and-log-retention.test.ts) |
| **Log Retention Compounding Cost** | Proves 30-day capped retention saves over 95% vs infinite default retention | [`../examples/13-observability-slo-and-log-retention.test.ts`](../examples/13-observability-slo-and-log-retention.test.ts) |

## 6. Then vs. Now: Operations Paradigm Shift

- **Then**: SSH into individual VMs to tail log files; raw CPU threshold alerts firing indiscriminately at 3 AM; infinite log retention on expensive SSDs.
- **Now**: Unified OpenTelemetry collector pipelines; SRE SLO-driven multi-burn-rate alerting; automated runbooks triggered via EventBridge; cost-optimized log lifecycle tiering.

## 7. Provider Mapping Matrix

| Concept | AWS | Google Cloud | Microsoft Azure | Cloudflare |
| :-- | :-- | :-- | :-- | :-- |
| **Metrics Backend** | Amazon CloudWatch Metrics | Cloud Monitoring | Azure Monitor Metrics | Workers Analytics Engine |
| **Log Management** | Amazon CloudWatch Logs | Cloud Logging | Azure Log Analytics | Cloudflare Logpush |
| **Distributed Tracing** | AWS X-Ray | Cloud Trace | Application Insights | Tail Workers |
| **SLO Management** | CloudWatch Application Signals | Cloud Monitoring SLOs | Azure Monitor Workbooks | Zero Trust Telemetry |
| **Automated Runbooks** | AWS Systems Manager Automation | Cloud Run Jobs / Workflows | Azure Automation Runbooks | Cloudflare Workflows |

## 8. Algorithm: SLO Error Budget and Log Retention Cost

<!-- algorithm: SLO_ERROR_BUDGET lib=../examples/lib/13-observability-slo.ts#allowedErrors -->

```text
SLO_ERROR_BUDGET(totalRequests, targetAvailability)
1  errorRatio := 1 - targetAvailability
2  // invariant: errorRatio is the complement of the target, so allowed errors are exactly the fraction of requests permitted to fail within the SLO window
3  allowed := round(totalRequests * errorRatio)
4  return allowed

LOG_RETENTION_STORAGE_COST(dailyIngestGb, monthlyRatePerGb, months, retentionMonths)
1  activeMonths := min(months, retentionMonths)
2  // invariant: activeMonths never exceeds retentionMonths, so stored volume is bounded by the retention window rather than growing with account age
3  storedGbMonths := dailyIngestGb * 30 * activeMonths
4  return storedGbMonths * monthlyRatePerGb
```

**Optimizations:** Closed-form arithmetic computes error budgets and retention cost in $O(1)$, and clamping stored months with `min` makes the finite-retention bound explicit instead of simulating each ingestion day; the trade-off is that tiered archive rates, compression, and sampling are not modeled. **Complexity:** $O(1)$ time and $O(1)$ space.

Implementation: [`examples/lib/13-observability-slo.ts`](../examples/lib/13-observability-slo.ts).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Error budget exhausted while feature releases continue**

- **Naive assumption / failure mode:** An exhausted error budget is treated as a dashboard color rather than an operational contract, so feature deployments keep shipping during a reliability burn.
- **Mechanism and observable signal:** Every new release adds reliability risk while the budget that justified risk-taking is already spent; the signal is burn-rate alerts firing alongside rising repository deployment events and continued customer-visible errors.
- **Production practice and trade-off:** Enforce a documented error-budget policy that pauses non-essential feature releases when the budget is exhausted and redirects capacity to stability work; the trade-off is temporary product-velocity loss in exchange for recovering reliability before an outage escalates.

**Case 2: Sampling all log levels drops the errors during an incident**

- **Naive assumption / failure mode:** Sending all logs through a uniform 1% sampler is assumed to control cost while still preserving visibility.
- **Mechanism and observable signal:** Rare error records are dropped at the same 99% rate as high-volume debug records, so incident responders see gaps exactly when failures occur; the signal is error-count metrics rising while matching error log entries are absent.
- **Production practice and trade-off:** Route by level and volume so error and warning logs are retained while verbose debug logs are sampled or archived to cheap cold storage; the trade-off is more routing rules and deliberate decisions about what forensic data remains hot.

**Case 3: Short-window-only burn alert flapping on transient spikes**

- **Naive assumption / failure mode:** Alerting on a single short-window error rate threshold is assumed to detect incidents promptly without noise.
- **Mechanism and observable signal:** A brief 30-second spike burns only a small fraction of the monthly budget yet triggers a page, while a slow sustained burn below the threshold can exhaust the budget without paging; the signal is alert fatigue from frequent self-resolving pages alongside undetected slow budget decline.
- **Production practice and trade-off:** Combine a short window that confirms the failure is active with a long window that confirms meaningful budget impact before paging, handling slower burn rates with tickets; the trade-off is slightly delayed detection of fast incidents in exchange for far fewer false pages and coverage of slow burns.

## Expert and Niche Boundary Cases

- **SLO error budget arithmetic — Trigger:** A 30-day service handles 10,000,000 valid requests with a 99.9% availability target and observes 3,500 failed requests. **Observable signal:** The allowed error budget is 10,000 requests, 6,500 remain, and 35% of the budget is consumed. **Blast radius:** Miscomputed budgets either freeze releases unnecessarily or allow unreliability to exceed commitments without warning. **Decision/containment rule:** Compute allowed errors, remaining budget, and consumption from a single SLI definition shared by dashboards and release policy. Proof: [`../examples/13-observability-slo-and-log-retention.test.ts`](../examples/13-observability-slo-and-log-retention.test.ts) › `"calculates SLO error budget consumption and burn rate"` — asserts 10,000 allowed errors, 6,500 remaining, and 35% consumed.
- **Finite retention cost bound — Trigger:** A log group ingests 50 GB per day at $0.03/GB-month and is evaluated at month 24 with infinite default retention versus monthly capped retention. **Observable signal:** Infinite retention costs $1,080 per month at month 24 while one-month retention costs $45, more than a 20x difference. **Blast radius:** Leaving defaults unbounded lets debug log storage compound indefinitely and dominate the observability bill. **Decision/containment rule:** Set explicit retention on every log group in infrastructure-as-code and export only long-lived data to architected cold storage. Proof: [`../examples/13-observability-slo-and-log-retention.test.ts`](../examples/13-observability-slo-and-log-retention.test.ts) › `"proves setting finite log retention saves compounding storage costs vs infinite defaults"` — asserts $1,080 versus $45 at month 24 and a greater-than-20x reduction.
- **Multi-window burn-rate agreement — Trigger:** A burn-rate alert evaluates paired short and long windows before paging on-call. **Observable signal:** Alerts fire only when both windows exceed the threshold, eliminating pages for a brief spike while still catching sustained burn. **Blast radius:** Relying on a single short window pages on transient blips and misses slow continuous burns that consume the budget over days. **Decision/containment rule:** Define fast and slow burn-rate alerts with paired short and long windows and separate paging from ticket severities. Proof: non-executable — multi-window time-series alert evaluation is not simulated by the deterministic suite in `../examples/`; see [Multi-Window Multi-Burn-Rate Alerting](#3-multi-window-multi-burn-rate-alerting).

## Continuity

- **Previous module:** [Module 12: Security Posture and Compliance](12-security-posture-and-compliance.md)
- **Next module:** [Module 14: Cost and FinOps](14-cost-and-finops.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 13 of 14 on the ordered route: covers telemetry, SLOs, and log retention economics before the FinOps capstone.
- **Cross-track ownership:** [system-design · Module 11 §1: SLIs, SLOs, SLAs, and Error Budgets](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md#1-slis-slos-slas-and-error-budgets) owns SLO math and error-budget governance; this track adds multi-cloud telemetry aggregation and log retention cost control.
- **Cross-track ownership:** [observability · Module 08 §1: Formal Foundations of SLOs and Error Budgets](../../../technologies/observability/modules/08-slos-error-budgets-and-burn-rates.md#1-formal-foundations-of-slos-and-error-budgets) owns observability-toolchain SLO realization and burn-rate evaluation; this track adds cloud telemetry cost and retention framing.
- **Cross-track ownership:** [observability · Module 13 §1: Cardinality Governance and Cost Control](../../../technologies/observability/modules/13-production-observability-cost-and-meta-monitoring.md#1-cardinality-governance-and-cost-control) owns telemetry cardinality and cost governance; this track adds log retention defaults and quota monitoring.

---

## Interview Drill

<details><summary>1. Explain the difference between an SLI, an SLO, and an SLA.</summary>

An SLI (Service Level Indicator) is a quantifiable metric measuring real-time performance (e.g., successful request percentage: $99.92\%$). An SLO (Service Level Objective) is the internal target reliability goal agreed upon by engineering and product teams over a specific window (e.g., $99.9\%$ over 30 days). An SLA (Service Level Agreement) is the formal legal/contractual commitment made to paying customers, which includes financial penalties or credits if unfulfilled (e.g., $99.5\%$ with a 10% credit payout). To preserve a safety buffer, the SLO is always set higher than the SLA.
</details>

<details><summary>2. Why does Multi-Window Multi-Burn-Rate alerting prevent alert fatigue compared to simple error rate thresholds?</summary>

Simple error rate thresholds (e.g., error rate > 1% for 5 minutes) suffer from two failure modes: they fire alerts on brief, transient spikes that resolve on their own before an engineer wakes up, and they fail to detect low-level, slow burns (e.g., 0.5% errors over 3 days) that steadily wipe out the monthly error budget. Multi-window multi-burn-rate alerting measures the rate of budget consumption and requires both a short-term window (verifying the failure is currently happening) and a long-term window (verifying significant budget impact) to agree before paging on-call personnel.
</details>

<details><summary>3. Why is leaving the default retention setting on Amazon CloudWatch log groups dangerous?</summary>

The default retention policy in CloudWatch is "Never Expire". In a high-traffic production application, logs continuously accumulate indefinitely on high-performance storage ($0.03/GB-month). Over 2–3 years, an organization accumulates tens of terabytes of obsolete debug logs, resulting in thousands of dollars in monthly storage charges for data that is never queried. Best practice mandates setting explicit retention policies (14 or 30 days) in IaC modules.
</details>

<details><summary>4. What is the role of the OpenTelemetry (OTel) Collector in a multi-cloud enterprise architecture?</summary>

The OpenTelemetry Collector serves as a vendor-neutral proxy that receives, processes, and exports telemetry data (metrics, traces, logs). It decouples application code from vendor-specific backends: application libraries emit telemetry using standardized OTLP protocols to the local collector. The collector performs tail-sampling, sensitive PII redaction, label enrichment, and then fans out telemetry to multiple destinations (e.g., CloudWatch, Prometheus, Datadog, and cold S3 archives) without requiring changes to application code.
</details>

<details><summary>5. What is the "Error Budget Policy", and what action is mandated when the budget is exhausted?</summary>

An Error Budget Policy is a formal organizational contract between product management and engineering. It establishes that the allowable room for unreliability ($100\% - \text{SLO}$) is an operational currency. When the error budget is exhausted before the end of the rolling 30-day window, the policy mandates that all new feature deployments and non-essential releases are frozen. Engineering capacity is redirected exclusively toward bug fixes, automated testing, infrastructure hardening, and reliability improvements until the budget recovers.
</details>

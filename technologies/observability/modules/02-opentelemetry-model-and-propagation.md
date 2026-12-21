# Module 02: The OpenTelemetry Model: API vs SDK, Semantic Conventions, W3C Trace Context, Spans, Metric Temporality, and OTLP

## Introduction

In heterogeneous cloud-native ecosystems, instrumenting applications historically required tying code to vendor-specific SDKs (e.g., Datadog, New Relic, AppDynamics). Switching vendors meant rewriting instrumentation across every codebase. The OpenTelemetry (OTel) project solved this fragmentation by establishing a vendor-neutral, CNCF-standard observability framework. This module examines the internal architecture of OpenTelemetry, covering the strict separation between the OpenTelemetry API and SDK, semantic conventions, W3C Trace Context propagation, span lifecycle mechanics, metric temporality models (cumulative vs. delta), and the OpenTelemetry Protocol (OTLP). Cross-references include [`../../nodejs/modules/08-building-services.md`](../../nodejs/modules/08-building-services.md), [`../../nodejs/modules/11-diagnostics-and-performance.md`](../../nodejs/modules/11-diagnostics-and-performance.md), and [`../../../architecture/distributed-systems/modules/03-time-clocks-and-ordering.md`](../../../architecture/distributed-systems/modules/03-time-clocks-and-ordering.md).

## API vs. SDK Separation

OpenTelemetry enforces a strict architectural boundary between the **API** and the **SDK**.

- **The API** is the set of interfaces, abstract classes, and no-op implementations used by library authors and application developers to instrument code. It contains zero network calls, zero exporter logic, and minimal dependencies. If an application has no OTel SDK configured, the API defaults to no-op implementations, ensuring that observability libraries never crash host applications.
- **The SDK** is the concrete implementation of the API. It manages span processors, metric export intervals, resource detection, sampling algorithms, and batching mechanisms. Libraries (such as Express, gRPC, or database drivers) depend exclusively on the OTel API, while binary entrypoint applications configure the concrete SDK.

```mermaid
flowchart TD
    subgraph Host["Host Application Code"]
        A["Application Logic & Frameworks"] -->|"Depends solely on"| B["OpenTelemetry API (Interfaces & No-op)"]
    end
    subgraph Concrete["Concrete Configuration (Entrypoint)"]
        C["Application Initialization"] -->|"Instantiates"| D["OpenTelemetry SDK (Processors, Samplers, Exporters)"]
    end
    B -.->|"Bound at runtime to"| D
    D --> E["OTLP Exporter (gRPC / HTTP)"]
    E --> F["OpenTelemetry Collector"]
```

## Semantic Conventions and Resource Models

Semantic conventions define standardized naming schemes and attribute keys for telemetry data across programming languages and cloud providers. Instead of one developer naming an HTTP status code `http.status_code` and another naming it `status`, OTel semantic conventions mandate exact keys (e.g., `http.request.method`, `url.full`, `server.address`). A **Resource** captures the immutable identifying attributes of the entity producing telemetry (e.g., service name, Kubernetes namespace, pod ID, cloud region, host IP). Resources are attached to every span, metric stream, and log record, allowing backends to partition and correlate telemetry by deployment unit without repeating metadata on every single event.

## W3C Trace Context and Baggage Propagation

Distributed tracing requires propagating context across process and network boundaries. OpenTelemetry adopts the W3C Trace Context specification as the default standard. The propagation format relies on two primary HTTP headers:

- `traceparent`: Encodes the tracing version, trace ID, parent span ID (or current span ID), and trace flags (e.g., sampled bit). Format: `version-trace_id-parent_id-trace_flags`. Example: `00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`.
- `tracestate`: A vendor-specific comma-separated list of key-value pairs allowing multiple APM vendors to pass custom diagnostic state alongside the trace without breaking interoperability.

**Baggage** is a separate mechanism for passing arbitrary key-value pairs across the entire distributed context graph. Unlike trace attributes (which are immutable and stored with specific spans), baggage items are propagated across network calls in the `baggage` HTTP header, enabling contextual metadata (e.g., `customer.tier=enterprise`) to be evaluated by downstream services.

## Span Lifecycle, Events, Status, and Links

A **Span** represents a contiguous unit of work within a trace. Its internal data structure comprises:

- **Trace ID & Span ID**: Unique cryptographic identifiers.
- **Parent Span ID**: Links child spans to their caller, forming a Directed Acyclic Graph (DAG).
- **Timestamps**: High-precision start and end times.
- **Attributes**: Key-value pairs describing the work (e.g., `db.system=postgresql`).
- **Events**: Structured log annotations attached to a specific timestamp within the span's lifecycle.
- **Status**: Terminal state of the span (`Unset`, `Ok`, `Error`).
- **Links**: References to other distinct spans (useful for batch processing, fan-out, and message queue consumer threads where a span has multiple parents).

## Metric Temporality and Instruments

OpenTelemetry metrics support four core instruments:

- **Counter**: Monotonically increasing value (e.g., request count).
- **Up-Down Counter**: Value that can increment and decrement (e.g., active connections).
- **Histogram**: Statistical distribution of measurements (e.g., latency buckets).
- **Observable Gauge**: Current absolute value sampled on demand (e.g., memory utilization).

### Temporality: Cumulative vs. Delta

Metric temporality defines how counters and histograms report values over time:

- **Cumulative Temporality**: The reported value is aggregated since the inception of the metric instrument. Prometheus natively expects cumulative counters.
- **Delta Temporality**: The reported value represents the change occurring strictly within the current reporting collection window.

## OTLP (OpenTelemetry Protocol)

The OpenTelemetry Protocol (OTLP) is the native wire protocol for transmitting telemetry data from SDKs to Collectors and backends. OTLP operates over gRPC (Protobuf, port 4317) and HTTP/JSON or HTTP/Protobuf (port 4318). By standardizing on OTLP, organizations eliminate the need for protocol translation proxies, achieving high-performance streaming of metrics, logs, and traces over a single unified transport.

## Then vs Now

| Protocol / Spec | Era | Transport / Encoding | Key Limitation / Why It Changed |
| --- | --- | --- | --- |
| Jaeger / Zipkin Formats | 2015–2019 | Custom JSON over HTTP (Thrift / Protobuf) | Vendor-specific schemas, lacking unified metrics and logs integration. |
| OpenCensus Stats/Trace | 2018–2019 | gRPC / Census wire format | Google-driven specification; merged with OpenTracing to form OpenTelemetry. |
| OTLP (v1.0+) | 2020–Present | gRPC & HTTP Protobuf | Universal standard across metrics, logs, and traces; highly optimized binary encoding. |

## Algorithmic Mechanics and CLRS Pseudocode

<!-- algorithm: PARSE_TRACEPARENT lib=../examples/ts/lib/observability-model.ts#W3CTraceContextParser -->

```text
PARSE_TRACEPARENT(header)
 1  parts = split(header, "-")
 2  // invariant: every field validated so far satisfies its fixed-width lowercase-hex grammar and non-zero rule
 3  if length(parts) != 4 then raise Error("invalid parts")
 4  if version != 2 lowercase hex digits or version == "ff" then raise Error("invalid version")
 5  if traceId != 32 lowercase hex digits or traceId == all-zero then raise Error("invalid traceId")
 6  if spanId != 16 lowercase hex digits or spanId == all-zero then raise Error("invalid spanId")
 7  if traceFlags != 2 lowercase hex digits then raise Error("invalid flags")
 8  return record(version, traceId, spanId, traceFlags)
```

**Optimizations:** Fixed-width fields make validation $O(1)$ time and $O(1)$ space; compiling the hex checks as tight character loops or a single pre-compiled pattern avoids per-field substring allocation, trading readability for lower per-request cost. Serialization is string concatenation of the four validated fields and preserves the original width.

### Loop Invariant and Formal Proof

**Initialization**: The header is split into four candidate fields; no field has been accepted yet, so the validated-prefix invariant holds vacuously.

**Maintenance**: Each check rejects a malformed field before it joins the record; after line $j$ the first $j$ accepted fields satisfy their exact hex widths, version `ff` is excluded, and trace and span IDs are non-zero.

**Termination**: All four checks succeed only for a well-formed W3C `traceparent`, and the returned record preserves every field verbatim for round-trip serialization.

**Complexity:** $O(1)$ time and $O(1)$ space because field widths are fixed (the general split is $O(|header|)$).

Canonical runnable implementation: [`examples/ts/lib/observability-model.ts`](../examples/ts/lib/observability-model.ts) (`W3CTraceContextParser.parseTraceParent` and `serializeTraceParent`).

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

## Exam Delta: OTCA Domain Mapping

For candidates preparing for the **OpenTelemetry Certified Associate (OTCA)** exam, mastery of the API vs. SDK separation, W3C `traceparent` byte structures, and OTLP export mechanics is mandatory. Exam questions frequently test scenarios where context propagation fails due to missing HTTP header extractors or misconfigured metric temporality.

> [!IMPORTANT]
> **Exam Delta Note**: Candidates must be able to decode a W3C `traceparent` header string into its version, trace ID, parent ID, and flags components, as well as explain the difference between cumulative and delta metric temporality when pushing metrics to Prometheus vs. OTLP backends.

## Production Failure Modes & Gotchas

1. **Broken Context Propagation in Async Queues**: Failing to manually propagate the active OTel context across Node.js `setTimeout`, Web Workers, or worker thread boundaries, resulting in disconnected trace graphs.
2. **Metric Temporality Mismatch**: Configuring a collector or backend expecting cumulative metrics to ingest delta metrics, resulting in flatlining or wildly oscillating graph spikes.
3. **High-Cardinality Span Attributes**: Attaching raw query strings or unparsed URLs as span attributes, causing tracing backends to reject payloads or exhaust index storage.
4. **Global Meter Provider Misconfiguration**: Initializing multiple competing SDK MeterProviders in a single process, leading to duplicate metric reporting and thread contention.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Malformed traceparent turns telemetry parsing into a request failure**

- **Naive assumption / failure mode:** Every inbound `traceparent` is assumed to be a well-formed header, so the parser is called inline without a guard in request middleware.
- **Mechanism and observable signal:** The parser raises on wrong part count, version `ff`, non-hex fields, or all-zero trace and span IDs; if middleware lets that exception escape, a corrupt or proxy-mangled header fails the business request, observable as HTTP 5xx correlated with a crafted `traceparent` in access logs.
- **Production practice and trade-off:** Extract context defensively at the boundary and compile the telemetry failure into a fresh root trace or a dropped parent instead of a request error, trading a broken trace link for request availability.

**Case 2: Baggage forwards internal tenant hints to third-party hops**

- **Naive assumption / failure mode:** Baggage is treated as harmless diagnostic metadata, so internal identifiers are placed into the `baggage` header at the edge and forwarded automatically.
- **Mechanism and observable signal:** Baggage propagates arbitrary key-value pairs across every network hop in the distributed context graph, including egress calls to third parties, and unbounded entries enlarge every request header; observable signals are internal baggage keys appearing in outbound proxy logs and growing request-header sizes.
- **Production practice and trade-off:** Cap baggage entry count and size, drop untrusted baggage at egress trust boundaries, and never treat baggage as an authentication source; the trade-off is losing convenience context and re-propagating it explicitly where it is truly needed.

**Case 3: A batch consumer keeps one parent and drops the rest of the causal fan-in**

- **Naive assumption / failure mode:** A span can have only one parent, so a consumer processing a batch of messages records one upstream trace as its parent and ignores the others.
- **Mechanism and observable signal:** Parent-child edges form a tree/DAG with one parent per span, and span links are the explicit mechanism for references to unrelated traces; picking one parent makes the other producer traces disappear from the consumer's provenance, observable as a fan-in span whose links are empty while the upstream queue depth shows many producers.
- **Production practice and trade-off:** Emit a span link for every producer context in a batch and keep a parent only when there is one causal predecessor, accepting extra link storage and denser trace graphs for complete provenance.

## Expert and Niche Boundary Cases

- **All-zero trace identifiers are rejected — Trigger:** an inbound header carries a 32-zero trace ID or 16-zero span ID, as generated by a broken placeholder or uninitialized ID generator. **Observable signal:** `parseTraceParent` throws instead of returning an all-zero record that would collide with every other placeholder. **Blast radius:** colliding trace IDs merge unrelated traces in the backend or break trace lookup entirely. **Decision/containment rule:** reject the header, start a new root trace, and fix the producer rather than storing the placeholder ID. Proof: [`../examples/ts/02-opentelemetry-model-and-propagation.test.ts`](../examples/ts/02-opentelemetry-model-and-propagation.test.ts) › "02 - Reject all-zero traceId" — asserts `parseTraceParent` throws for an all-zero trace ID; the symmetric all-zero span-ID check exists in the parser but is not separately asserted.
- **Header round-trip preserves every fixed-width field — Trigger:** a proxy parses an incoming `traceparent`, then re-serializes it for a downstream call. **Observable signal:** the serialized header is byte-identical to the input, so downstream trace and span IDs match the upstream record. **Blast radius:** numeric coercion or trimming of leading zeros corrupts IDs and severs trace correlation across the hop. **Decision/containment rule:** keep IDs as fixed-width lowercase hexadecimal strings through parsing and serialization and reject non-canonical inputs at extraction. Proof: [`../examples/ts/02-opentelemetry-model-and-propagation.test.ts`](../examples/ts/02-opentelemetry-model-and-propagation.test.ts) › "02 - OTel model and W3C propagation edge cases" — asserts parse followed by serialize returns the original traceparent string exactly.
- **Trace flags carry bits beyond the sampled flag — Trigger:** an incoming traceparent carries flags such as `03` or an unknown higher bit set by a newer producer. **Observable signal:** the parser accepts any two hex flags and preserves the byte verbatim, while a naive sampler that tests the whole byte `!== "00"` decides differently from one that masks the least-significant sampled bit. **Blast radius:** inconsistent sampling decisions across services produce broken traces or excess retention. **Decision/containment rule:** test only the sampled bit with `flags & 0x01` and forward unknown bits unchanged. Proof: non-executable — sampled-flag interpretation belongs to SDK samplers outside the parser, and the hermetic examples validate only flag syntax and round-trip preservation.

## Continuity

- **Previous module:** [Module 01: Observability Foundations](01-observability-foundations-and-signals.md) establishes the telemetry pillars, cardinality economics, and head versus tail sampling that this model formalizes.
- **Next module:** [Module 03: Instrumentation in Practice](03-instrumentation-nodejs-and-python.md) puts these API, SDK, and context-propagation contracts into Node.js and Python applications.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) places this module at ordered route stop 2 of 13 after the foundations shelf.
- **Cross-track ownership:** [distributed-systems · Module 03 §1: Physical Clocks: Skew, Drift, and Non-Monotonicity](../../../architecture/distributed-systems/modules/03-time-clocks-and-ordering.md#1-physical-clocks-skew-drift-and-non-monotonicity) owns clock skew, drift, and causal ordering theory; this track adds W3C trace context and span timestamps that surface skew across processes.

## Interview Drill

<details><summary><strong>Q1. Explain the architectural rationale behind separating the OpenTelemetry API from the SDK. What happens when a library uses the API but no SDK is present?</strong></summary>

The API contains only abstract interfaces and signatures, while the SDK contains concrete batchers, processors, and exporters. Separating them ensures that library authors (e.g., Express or Axios maintainers) can instrument their packages without forcing library consumers to adopt a specific vendor's tracing backend or SDK implementation. When an application runs with only the OTel API installed and no SDK configured, all API calls resolve to high-performance no-op (no-operation) stubs. This guarantees zero runtime exceptions, minimal CPU overhead, and complete safety for third-party library authors.
</details>

<details><summary><strong>Q2. Decode the following W3C `traceparent` header: `00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`. What does each segment represent?</strong></summary>

- `00`: Version identifier (specifies 8-bit version format).
- `4bf92f3577b34da6a3ce929d0e0e4736`: 16-byte (32 hex character) Trace ID uniquely identifying the entire distributed transaction.
- `00f067aa0ba902b7`: 8-byte (16 hex character) Parent Span ID (or current span ID when propagated as a client request).
- `01`: 8-bit Trace Flags field, where the least significant bit (`01`) indicates the `sampled` flag is set (the trace is recorded).

</details>

<details><summary><strong>Q3. Contrast cumulative and delta metric temporality. Why does Prometheus natively prefer cumulative counters?</strong></summary>

Cumulative temporality reports metrics aggregated continuously since the birth of the process (monotonically increasing values). Delta temporality reports only the values accumulated within the immediate reporting interval (e.g., the last 15 seconds). Prometheus natively prefers cumulative counters because its scrape model is pull-based and unreliable over lossy UDP/TCP networks. If a single scrape fails, a cumulative counter merely skips a point; when the next scrape succeeds, `rate()` computes the derivative correctly across the gap. With delta temporality, a missed scrape means the data for that interval is permanently lost.
</details>

<details><summary><strong>Q4. What is the role of OpenTelemetry Semantic Conventions, and how do they prevent schema fragmentation across microservices?</strong></summary>

Semantic conventions define standardized attribute keys (e.g., `http.request.method`, `db.system`) and metric names across programming languages and cloud providers. Without semantic conventions, Developer A might name a database client attribute `db` while Developer B names it `database_name`, rendering cross-service querying impossible in unified dashboards. Semantic conventions guarantee that telemetry generated by Python, Node.js, and Java microservices uses identical keys, enabling seamless aggregation in backends.
</details>

<details><summary><strong>Q5. How do OTel span links differ from parent-child span relationships, and when would you use a link?</strong></summary>

Parent-child relationships form a strict tree or DAG representing synchronous or direct causal execution (e.g., HTTP server span wrapping database queries). A span link explicitly connects a span to one or more unrelated or distantly related parent traces. You use span links in asynchronous message queue workers (Kafka/RabbitMQ), batch processing jobs, or fan-out scenarios where a single worker thread consumes messages from 1,000 different upstream producer traces. In this case, the worker span cannot have 1,000 parents, so it establishes span links to each upstream trace ID.
</details>

<details><summary><strong>Q6. How does OTLP optimize network transmission compared to legacy JSON-over-HTTP telemetry formats?</strong></summary>

OTLP serializes telemetry data using Protocol Buffers (Protobuf), providing a compact binary wire format that significantly reduces payload size and serialization CPU overhead compared to verbose JSON strings. Furthermore, OTLP supports gRPC streaming over HTTP/2, enabling persistent connection multiplexing, flow control, and efficient bi-directional communication between SDKs, collectors, and backends.
</details>

## Proof Map

| Claim in Module | Verified in Test File | Test Case Description |
| --- | --- | --- |
| W3C traceparent serialization round-trip | `../examples/ts/02-opentelemetry-model-and-propagation.test.ts` | `"02 - OTel model and W3C propagation edge cases"` — asserts parse then serialize reproduces the original header |
| All-zero identifiers rejected | `../examples/ts/02-opentelemetry-model-and-propagation.test.ts` | `"02 - Reject all-zero traceId"` — asserts all-zero traceId and spanId both throw |
| Span attributes and status preserved through builder | `../examples/ts/02-opentelemetry-model-and-propagation.test.ts` | `"02 - Span attribute preservation and status handling"` — asserts attributes, status code and 50 ms duration survive SpanBuilder.build |
| Clock skew produces negative duration | `../examples/ts/02-opentelemetry-model-and-propagation.test.ts` | `"02 - Clock skew and span duration verification"` — asserts end before start yields duration -50 |

API-vs-SDK no-op behavior and metric temporality are described as production semantics; the hermetic suite only exercises the W3C context parser and span builder.

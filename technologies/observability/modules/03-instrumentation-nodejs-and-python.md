# Module 03: Instrumentation in Practice: Node.js and Python SDKs, Zero-Code Agents, Async Context Propagation, and Log Correlation

## Introduction

Understanding theoretical telemetry models is insufficient without practical, production-grade implementation. Instrumenting real-world applications requires integrating SDKs into runtime environments where asynchronous execution, event loops, and thread pools complicate context tracking. This module covers hands-on OpenTelemetry instrumentation in Node.js/TypeScript and Python, examining auto-instrumentation versus manual instrumentation, zero-code agents, asynchronous context propagation across promises and greenlets, and log-to-trace correlation. Cross-references include [`../../nodejs/modules/08-building-services.md`](../../nodejs/modules/08-building-services.md), [`../../nodejs/modules/11-diagnostics-and-performance.md`](../../nodejs/modules/11-diagnostics-and-performance.md), and [`../../../architecture/distributed-systems/modules/03-time-clocks-and-ordering.md`](../../../architecture/distributed-systems/modules/03-time-clocks-and-ordering.md).

## Auto-Instrumentation vs. Manual Instrumentation

OpenTelemetry provides two primary paradigms for instrumenting applications:

- **Auto-Instrumentation (Zero-Code)**: Utilizes runtime monkey-patching or language-specific extension hooks (such as Node.js require-in-the-middle or Python bytecode/sys.setprofile hooks) to automatically intercept popular libraries (Express, Fastify, HTTP, pg, redis, flask, requests). Zero-code instrumentation requires zero code changes; it is enabled via environment variables or a preloaded wrapper script.
- **Manual Instrumentation**: Explicitly invokes the OTel API (`tracer.startSpan()`, `meter.createCounter()`) within application business logic. Manual instrumentation is required to capture domain-specific metrics, custom business transactions, and nuanced internal operations that generic HTTP interceptors cannot infer.

```mermaid
flowchart TD
    A["Application Entrypoint"] --> B{"Instrumentation Strategy"}
    B -->|"Zero-Code / Auto-Instrumentation"| C["Monkey-Patch Runtime (require-in-the-middle / sys hooks)"]
    B -->|"Manual SDK Calls"| D["Explicit API Usage (tracer.startSpan / meter.createCounter)"]
    C --> E["OTel SDK BatchSpanProcessor & PeriodicExportingMetricReader"]
    D --> E
    E --> F["OTLP Exporter -> Collector"]
```

## Asynchronous Context Propagation in Node.js and Python

Asynchronous runtimes present a major challenge for context propagation: a single HTTP request handler may yield execution across asynchronous operations, callbacks, promises, and awaiting threads. Without proper context storage, the active span reference is lost as soon as control returns to the event loop.

### Node.js (`AsyncLocalStorage`)

Node.js leverages `AsyncLocalStorage` from the `async_hooks` core module. OpenTelemetry binds the active trace context (`Context`) to an `AsyncLocalStorage` instance. Whenever an asynchronous operation is scheduled or a Promise chain continues, Node.js automatically propagates the storage context across asynchronous hops, allowing OTel to retrieve `trace.getActiveSpan()` anywhere within the call stack without explicit argument passing.

### Python (`contextvars`)

Python utilizes `contextvars` (introduced in PEP 567), which provides context variables managed across asynchronous tasks (`asyncio`), threads, and generator boundaries. OpenTelemetry Python SDK hooks into `contextvars` to ensure that `opentelemetry.trace.get_current_span()` remains correctly scoped to the active coroutine, even when multiple concurrent requests interleave on a single event loop.

## Log Correlation: Injecting Trace IDs into Logs

A powerful observability pattern is log correlation: injecting the active `trace_id` and `span_id` directly into application log lines. When an operator investigates an error log in Loki or Elasticsearch, they can extract the `trace_id` and instantly jump to the exact distributed trace in Tempo, viewing all preceding and succeeding spans across microservices. This is achieved by registering an OTel log record processor or formatting hook that reads the active context span and injects formatters (`%[trace_id]s` or JSON fields `traceId`, `spanId`) into every emitted log record.

## Then vs Now

| Approach / Tool | Era | Mechanism | Key Limitation / Why It Changed |
| --- | --- | --- | --- |
| Manual Context Passing | Pre-2018 | Passing `req`, `res`, or context objects through every function argument | Highly error-prone; developers frequently dropped context across callback boundaries. |
| Monkey-Patching APM Agents | 2015–2020 | Vendor-specific proprietary runtime patching | Fragile patches breaking on minor Node.js/Python version updates. |
| OTel Auto-Instrumentation | 2020–Present | Standardized hooks (`require-in-the-middle`, `contextvars`, `AsyncLocalStorage`) | Robust ecosystem-wide standardization with zero proprietary dependencies. |

## Algorithmic Mechanics and CLRS Pseudocode

<!-- algorithm: CORRELATE_LOG_RECORD lib=../examples/ts/lib/observability-model.ts#correlateLogRecord -->

```text
CORRELATE_LOG_RECORD(record, context)
 1  fields = copy(record.fields) or empty map
 2  // invariant: every caller-supplied field is preserved and only non-empty context ids are injected
 3  if context is present then
 4      if context.traceId is non-empty then fields["trace_id"] = context.traceId
 5      if context.spanId is non-empty then fields["span_id"] = context.spanId
 6  end if
 7  return log(message=record.message, fields=fields)
```

**Optimizations:** Copying `f` existing fields is $O(f)$ time and space and keeps the caller's record immutable; injecting only when IDs exist avoids blank correlation keys that break backend filters. In high-volume loggers, a reused field buffer trades immutability for lower allocation pressure.

### Loop Invariant and Formal Proof

**Initialization**: The fields map starts as a copy of caller fields, so the preservation invariant holds before any telemetry key is added.

**Maintenance**: Each conditional writes only `trace_id` or `span_id` when the corresponding context value is non-empty, so caller fields are never overwritten and absent context never inserts an empty identifier.

**Termination**: The returned record carries the original message, every original field, and exactly the correlation IDs available in the active context.

**Complexity:** $O(f)$ time and space for $f$ caller fields.

Canonical runnable implementation: [`examples/ts/lib/observability-model.ts`](../examples/ts/lib/observability-model.ts) (`correlateLogRecord`).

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

For the **OpenTelemetry Certified Associate (OTCA)** exam, candidates must demonstrate proficiency in:

- Configuring OTel SDK environment variables (`OTEL_SERVICE_NAME`, `OTEL_EXPORTER_OTLP_ENDPOINT`, `OTEL_RESOURCE_ATTRIBUTES`).
- Distinguishing between auto-instrumentation setup via CLI wrappers versus programmatic SDK bootstrapping.
- Diagnosing context loss in asynchronous Node.js promises or Python coroutines.

> [!IMPORTANT]
> **Exam Delta Note**: Exam questions frequently present a scenario where distributed trace context is severed across asynchronous queue boundaries or custom promise wrappers, requiring identification of missing context extraction/injection calls or misconfigured `AsyncLocalStorage` boundaries.

## Production Failure Modes & Gotchas

1. **Require-Order Race Conditions in Node.js**: Loading auto-instrumentation modules _after_ application modules (like `express` or `pg`) have already been required, resulting in uninstrumented database calls.
2. **Memory Leaks from Unbounded Context Attachments**: Storing large request payloads in OTel Baggage or custom span attributes, causing memory bloat across high-throughput async event loops.
3. **Log Formitter Mismatch**: Injecting trace IDs into structured JSON logs using non-standard key names (`tid` instead of `trace_id`), breaking correlation rules in log ingestion backends.
4. **Python GIL Contention on Heavy Metric Recording**: Locking or thread-blocking synchronization in custom metric recorders running across high-concurrency Python worker threads.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: An exception path skips span completion and leaks open spans**

- **Naive assumption / failure mode:** A span is assumed to end whenever its handler returns or throws, so `span.end()` is placed only on the success path.
- **Mechanism and observable signal:** A throw unwinds past `span.end()`, leaving the span active in the tracer and its processor queue; observable signals are a growing active-span count, exporter batches dominated by unterminated spans, and traces whose spans have no recorded end time.
- **Production practice and trade-off:** Wrap span lifecycles in `startActiveSpan` callbacks or `try/finally` so every exit ends the span and records the error status, accepting additional nesting in exchange for bounded span lifetime.

**Case 2: A long-lived worker thread never inherits the request context**

- **Naive assumption / failure mode:** A pooled worker thread or pre-created background coroutine is expected to see the submitting request's active span automatically.
- **Mechanism and observable signal:** `AsyncLocalStorage` and `contextvars` bind context to the asynchronous execution chain or task that created it, not to an already-running worker loop; work submitted to such a worker starts with no active context, observable as background spans that are new roots with no `trace_id` in their correlated logs.
- **Production practice and trade-off:** Capture the active context at submission time and run the task inside that captured context, accepting copy and lifecycle management overhead in exchange for connected background traces.

**Case 3: Resource detectors stamp volatile instance identities onto metric series**

- **Naive assumption / failure mode:** All resource attributes discovered by the SDK are assumed safe as stable metric identity because they identify the process.
- **Mechanism and observable signal:** Auto-instrumentation attaches resource attributes such as pod or container instance identity to emitted metrics; every restart produces a new resource identity and therefore a new series, observable as series count rising with each deployment while traffic stays flat.
- **Production practice and trade-off:** Keep volatile identity attributes on traces and correlated logs, and normalize or drop them from metric resource labels, trading per-instance metric slicing for bounded series churn.

## Expert and Niche Boundary Cases

- **Require-order race leaves libraries unpatched — Trigger:** application code imports `express` or a database driver before the OpenTelemetry SDK bootstrap runs. **Observable signal:** the framework module is cached before the instrumentation hook registers, so requests and queries emit no auto-instrumented spans while manual spans still appear. **Blast radius:** silent tracing gaps exactly on the auto-instrumented dependency path of that service. **Decision/containment rule:** load the SDK through a preload flag or as the first import and add a startup smoke check that asserts an instrumented span exists. Proof: non-executable — module-resolution order at process startup is runtime behaviour not exercised by the hermetic examples.
- **Async context survives an `await` hop — Trigger:** an instrumented handler reads the active trace context before and after awaiting an asynchronous operation. **Observable signal:** the trace ID observed after the await equals the trace ID observed before it, so child spans remain attached to the same request. **Blast radius:** if context is lost, every post-await child span becomes an orphaned root or attaches to an unrelated request. **Decision/containment rule:** initialize the request scope before any await and use the runtime's async context primitive rather than manual argument threading. Proof: [`../examples/ts/03-instrumentation-nodejs-and-python.test.ts`](../examples/ts/03-instrumentation-nodejs-and-python.test.ts) › "03 - AsyncLocalStorage context propagation across promises" — asserts the stored trace ID is unchanged across an awaited promise boundary.
- **Log correlation preserves business fields and skips absent IDs — Trigger:** a structured log record already contains fields such as `service` while the active context lacks a span ID or has no active span at all. **Observable signal:** the correlated record keeps `service` unchanged and adds only the non-empty correlation keys rather than writing empty or malformed identifiers. **Blast radius:** overwriting business fields or emitting empty IDs breaks existing log search schemas and downstream correlation queries. **Decision/containment rule:** inject correlation keys into a copy of the record and only when the context value is non-empty. Proof: [`../examples/ts/03-instrumentation-nodejs-and-python.test.ts`](../examples/ts/03-instrumentation-nodejs-and-python.test.ts) › "03 - Log correlation injects trace_id and span_id into structured fields" — asserts the existing `service` field is preserved while `trace_id` and `span_id` are injected from context.

## Continuity

- **Previous module:** [Module 02: The OpenTelemetry Model](02-opentelemetry-model-and-propagation.md) defines the API/SDK boundary and context propagation model that this module applies in Node.js and Python.
- **Next module:** [Module 04: OpenTelemetry Collector and Grafana Alloy](04-opentelemetry-collector-and-alloy.md) receives the telemetry these instrumented applications emit and applies collection, transformation, and sampling.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) places this module at ordered route stop 3 of 13, bridging instrumented services and collector pipelines.
- **Cross-track ownership:** [nodejs · Module 11 §5: AsyncLocalStorage and async context](../../nodejs/modules/11-diagnostics-and-performance.md#5-asynclocalstorage-and-async-context) owns Node.js async-context mechanics; this track adds the OpenTelemetry binding, context loss boundaries, and log correlation.
- **Cross-track ownership:** [nodejs · Module 08 §4.2: Logging with pino](../../nodejs/modules/08-building-services.md#42-logging-with-pino) owns Node.js service logging patterns; this track adds trace ID and span ID injection for log-to-trace correlation.

## Interview Drill

<details><summary><strong>Q1. How does Node.js `AsyncLocalStorage` enable OpenTelemetry to maintain active trace context across asynchronous Promise chains without explicit argument passing?</strong></summary>

`AsyncLocalStorage` creates an asynchronous execution context bound to the lifecycle of a particular asynchronous operation (such as an incoming HTTP request handler). When OpenTelemetry starts a span, it stores the span context inside the `AsyncLocalStorage` store. Because Node.js asynchronous resource hooks (`async_hooks`) track promise resolution, `async_await` continuations, and timer callbacks, the `AsyncLocalStorage` store is automatically preserved and restored across every asynchronous hop. This allows any deep downstream function to call `trace.get_current_span()` and retrieve the correct active span without developers having to pass context objects through every function parameter.
</details>

<details><summary><strong>Q2. Contrast zero-code auto-instrumentation with manual instrumentation. When is manual instrumentation strictly required?</strong></summary>

Zero-code auto-instrumentation uses runtime hooking (`require-in-the-middle`, `contextvars`) to automatically intercept standard framework calls (HTTP, DB drivers, RPC). It requires zero code changes. Manual instrumentation requires developers to explicitly write API calls (`tracer.startSpan()`, custom meters). Manual instrumentation is strictly required when capturing domain-specific business logic (e.g., measuring the duration of a complex pricing algorithm, recording a custom metric for inventory depletion, or adding specific business attributes like `order_amount` to a span).
</details>

<details><summary><strong>Q3. Explain how log correlation works in OpenTelemetry. Why is injecting `trace_id` into log streams critical for incident response?</strong></summary>

Log correlation injects the active `trace_id` and `span_id` (retrieved from the current OTel context) into every log record emitted by the application logging library (e.g., Winston, Pino, Python `logging`). This is critical for incident response because it bridges the gap between unstructured text logs and distributed traces. When an operator spots an ERROR log in Loki, they copy the `trace_id` and instantly query Grafana Tempo to view the entire request lifecycle across all microservices, cutting mean time to resolution (MTTR) from hours to minutes.
</details>

<details><summary><strong>Q4. What is a require-order race condition in Node.js auto-instrumentation, and how do you prevent it?</strong></summary>

A require-order race condition occurs when application modules (such as `express` or `pg`) are imported and executed _before_ the OpenTelemetry instrumentation SDK is initialized and required. Because modules are cached upon first require, libraries required prior to OTel initialization are never monkey-patched, resulting in silent tracing gaps. This is prevented by invoking the OTel SDK initialization module first (either via Node's `--import` flag or by placing the instrumentation bootstrap at the very top of the entrypoint file before any application imports).
</details>

<details><summary><strong>Q5. How do Python `contextvars` differ from thread-local storage when handling asynchronous coroutines in `asyncio`?</strong></summary>

Thread-local storage binds state strictly to operating system threads. In asynchronous Python (`asyncio`), multiple concurrent coroutines execute cooperatively on a single OS thread, interleaving execution whenever an `await` expression yields control. Thread-local storage would leak context state across unrelated coroutines sharing that thread. `contextvars` (PEP 567) are specifically designed for asynchronous programming: they automatically manage context isolation across task switches, ensuring that each `asyncio.Task` maintains its own distinct context variables.
</details>

<details><summary><strong>Q6. What are the performance overhead implications of enabling 100% auto-instrumentation in a high-throughput microservice?</strong></summary>

Auto-instrumentation intercepts numerous framework calls (HTTP request headers, database queries, cache hits), creating millions of span objects, allocating memory, and performing CPU serialization. In high-throughput services handling tens of thousands of requests per second, unconstrained span creation can introduce measurable CPU overhead and memory garbage collection pressure. Mitigation strategies include setting appropriate head-sampling rates, filtering out noisy health-check endpoints, and utilizing batch span processors.
</details>

## Proof Map

| Claim in Module | Verified in Test File | Test Case Description |
| --- | --- | --- |
| AsyncLocalStorage context propagation | `../examples/ts/03-instrumentation-nodejs-and-python.test.ts` | `"03 - AsyncLocalStorage context propagation across promises"` — asserts the active store survives an await boundary |
| Structured log formatter injects trace ID | `../examples/ts/03-instrumentation-nodejs-and-python.test.ts` | `"03 - Log formatter correlation with trace ID"` — asserts correlateLogRecord adds trace_id and preserves the message |
| Unended span exposes no completion time | `../examples/ts/03-instrumentation-nodejs-and-python.test.ts` | `"03 - Unended span keeps undefined endTime and zero duration"` — asserts a span without end() has undefined endTime and zero duration |
| Manual span attributes and status | `../examples/ts/03-instrumentation-nodejs-and-python.test.ts` | `"03 - Manual span creation and attribute setting"` — asserts user.id and ERROR status with message through SpanBuilder |
| Log correlation injects trace and span IDs | `../examples/ts/03-instrumentation-nodejs-and-python.test.ts` | `"03 - Log correlation injects trace_id and span_id into structured fields"` — asserts trace_id/span_id are merged without dropping business fields |

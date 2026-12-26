# Module 06: LLMOps — Serving, Observability & CI/CD

Moving an LLM prototype from a notebook to sustained production traffic shifts engineering effort from prompt tweaking to **inference throughput economics**, **privacy-safe distributed tracing**, and **regression-gated continuous delivery**.

> [!NOTE]
> **Cross-Track Ownership.** GPU memory sizing, KV-cache VRAM bounds, PagedAttention, and continuous batching mechanics are owned by [`system-design` Module 14](../../system-design/modules/14-canonical-designs-transactional-and-staff.md#6-llm-serving--chatgpt-architecture-modern-2026-staff-design) (and detailed further in the companion `algorithms/ml-foundations` track, M05–M06). General OpenTelemetry collector pipelines and W3C Trace Context belong to [`technologies/observability`](../../../technologies/observability/README.md), while atomic `RPM + TPM + USD` admission control and multi-provider bulkhead circuit breakers live in [`system-design` Module 25](../../system-design/modules/25-reliable-ai-systems.md#4-gated-ai-architecture-layers-admission-control-semantic-caching-resilience-and-bounded-agents). This module owns **LLMOps serving architectures**, **application deployment patterns**, **OTel GenAI instrumentation**, and **CI/CD eval gates**.

---

## 1. Serving Open-Source Models: vLLM, SGLang & Disaggregated Prefill/Decode

Self-hosting open-weight models (`Llama`, `Qwen`, `Mistral`, `DeepSeek`) becomes cost-effective when sustained GPU utilization exceeds `~40%–60%`, when strict data residency prohibits external APIs, or when fine-tuned LoRA adapters require custom serving.

### 1.1 Serving Engine Trade-Offs

| Serving Engine | Core KV / Scheduling Innovation | Key Strength |
| :-- | :-- | :-- |
| **vLLM** | **PagedAttention** (virtualized non-contiguous KV pages) + continuous iteration-level batching | Broadest model/LoRA ecosystem, mature multi-node tensor/pipeline parallelism, OpenAI-compatible wire API |
| **SGLang** | **RadixAttention** (radix-tree prefix KV cache across multi-turn chats & agents) + zero-overhead compressed FSM decoding | Highest throughput on multi-turn agents, shared RAG prefixes, and tight JSON-schema constrained decoding |
| **TensorRT-LLM** | Ahead-of-time fused CUDA kernels, FP8/INT4 Tensor Core optimization, inflight batching | Maximum single-node hardware efficiency on NVIDIA H100/B200 clusters with higher build complexity |

### 1.2 Disaggregated Prefill / Decode Architecture

Transformer inference splits into two hardware-conflicting phases (see [`system-design` M14](../../system-design/modules/14-canonical-designs-transactional-and-staff.md#6-llm-serving--chatgpt-architecture-modern-2026-staff-design)):

- **Prefill**: Parallel matrix multiplications over all prompt tokens — **compute-bound** (FLOPs-limited), governing **Time-to-First-Token (`TTFT`)**.
- **Decode**: Autoregressive generation of one token per step reading full KV-cache weights — **memory-bandwidth-bound** (HBM GB/s-limited), governing **Time-Per-Output-Token (`TPOT`)**.

In a unified pool, a single `32k`-token RAG prefill stalls decode iterations for every co-scheduled streaming user, spiking `TPOT` tail latency. **Disaggregated serving** separates GPUs into dedicated **Prefill Workers** and **Decode Workers** connected over high-speed RDMA / NVLink fabrics: prefill nodes compute the initial KV cache, transfer KV pages once to a decode worker, and stream tokens smoothly without cross-phase head-of-line blocking.

```mermaid
flowchart LR
  Req["Incoming Prompt (16k tokens)"] --> Router["KV-Aware Prefill Router"]
  Router -->|"Compute-Bound Prefill (TTFT)"| PF["Prefill Pool (High-FLOP GPUs)"]
  PF -->|"RDMA / NVLink KV-Page Transfer"| DEC["Decode Pool (High-HBM-Bandwidth GPUs)"]
  DEC -->|"Smooth Streaming Tokens (TPOT)"| Client["SSE Client Stream"]
```

---

## 2. Deploying LLM Applications: Gateways & Degradation Ladders

Production LLM applications sit behind an **AI Gateway** that decouples application business logic from model providers. The label matters because an LLM gateway is not a synonym for a classic API gateway: an API gateway routes HTTP requests, terminates TLS, authenticates callers, and enforces coarse quotas, while an LLM gateway understands prompts, tokens, model routing, provider fallbacks, semantic-cache predicates, and per-tenant inference spend. In a layered architecture the API gateway may forward authenticated requests to the LLM gateway, and the LLM gateway owns model-specific policy ([`system-design` M25 §4](../../system-design/modules/25-reliable-ai-systems.md) owns guarded semantic-cache predicates, atomic `RPM + TPM + USD` admission, and multi-provider circuit breakers).

| Capability | API Gateway | LLM Gateway |
| :-- | :-- | :-- |
| Primary unit | HTTP route, method, headers, status | Prompt, token budget, model candidate, tool/response contract |
| Identity boundary | Authenticate caller and route to service | Preserve tenant/principal context into model routing and spend accounting |
| Caching | Response cache keyed by route and headers | Routes to provider prefix cache; owns exact/semantic cache policy lookup (mechanisms and guarded predicates: `system-design` M25 §4.2, prefix-cache mechanics: `system-design` M14) |
| Resilience | Retries, timeouts, circuit breakers per upstream service | Degradation ladder across model providers, snapshots, and deterministic fallbacks |
| Cost control | Request rate per route or key | Token-rate, per-tenant USD, model-tier blend, retry/loop amplification caps |
| Policy surface | WAF, TLS, CORS, coarse rate limits | Guardrails, PII redaction, prompt/response eval hooks, model and schema pinning |

The gateway table is a **taxonomy-only** boundary: exact-cache key tuples and guarded semantic-cache accept predicates are owned by [`system-design` M25 §4.2](../../system-design/modules/25-reliable-ai-systems.md#42-exact-caching-provider-prefix-caching-and-the-semantic-cache-false-hit--poisoning-trap), provider prefix-cache mechanics by [`system-design` M14](../../system-design/modules/14-canonical-designs-transactional-and-staff.md#6-llm-serving--chatgpt-architecture-modern-2026-staff-design); the LLM gateway owns the routing/policy lookup, not a second mechanism.

Model-routing arithmetic is simple but easy to misstate: if a share $s$ of requests moves from a frontier model of cost $c_f$ to a cheaper model of cost $c_c$, the blended unit cost is $c_{\text{blend}} = s c_c + (1-s)c_f$, assuming **matched token mix and per-request average cost within each slice**; router/classifier cost and retry amplification are excluded. For example, routing $70\%$ of traffic to a model priced at $0.1\times$ the frontier unit cost yields $0.7 \times 0.1 + 0.3 \times 1 = 0.37$ times the original cost, a $63\%$ reduction, assuming the cheap model meets the quality gate on the routed slice. When the hard slice also pays the cheap attempt before escalating (cascading), the expected unit cost is $c_{\text{cascade}} = s_{\text{easy}} c_c + s_{\text{hard}}(c_c + c_f)$: $0.7(0.1) + 0.3(1.1) = 0.40\times$, a $60\%$ reduction, not $63\%$. Always label relative multipliers as assumptions: quality-gated routing is proven by the eval slice, not by the diagram. See [`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) for the arithmetic and input-validation proofs.

1. **Unified Routing & Provider Fallbacks**: Maintain a **Degradation Ladder** (`Primary Frontier Model → Secondary Region/Provider Snapshot → Mid-Tier Model → Deterministic Safe Fallback`) guarded by outcome-aware circuit breakers ([`system-design` M25](../../system-design/modules/25-reliable-ai-systems.md#43-multi-provider-bulkhead-circuit-breakers-and-degradation-ladders)).
2. **Atomic Quota & Guarded Semantic Cache**: Enforce single-script Redis/Valkey `RPM + TPM + Tenant USD` caps and tenant/slot-guarded semantic caching before paid inference.
3. **Immutable Artifact Pinning**: Deploy every release as a **versioned quadruple**: `(model_snapshot_id, prompt_template_sha, output_schema_hash, retriever_index_version)`. Never update prompts in a mutable admin UI without Git history and CI eval validation.

### 2.1 Model Routing (Cascading) & Asynchronous Batch APIs

- **Model Cascading (Cost-Aware Routing)**: Route incoming queries first to a fast, low-cost model (`1B–8B` or mini tier) or lightweight complexity classifier. If calibrated confidence, schema validation, or verifier checks pass threshold $\tau$, return immediately; escalate only the hard tail (`15%–25%` of traffic) to the frontier model. Even paying both calls on escalated traffic cuts total inference spend by **`60%–80%`** while lowering median `TTFT`, but the savings depend on the routed slice's token mix and the false-routing rate; measure them on an eval slice rather than assuming a fixed multiplier. See [`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) for the blended-cost and escalation arithmetic, and [`examples/04-finetuning-a2a-routing-and-sql.test.ts`](../examples/04-finetuning-a2a-routing-and-sql.test.ts) for a deterministic cascading cost proof.
- **Asynchronous Batch APIs**: For non-interactive workloads with `<= 24 h` completion SLAs (offline evaluation suites, corpus Contextual Retrieval preprocessing, nightly document extraction, synthetic data generation), submit JSONL jobs to provider **Batch APIs** to capture `~50%` token discounts and separate rate-limit pools that never starve live user traffic.

---

## 3. Observability & Tracing (OpenTelemetry GenAI)

Standard APM spans capture HTTP latency while remaining blind to token economics, finish reasons, silent model alias swaps, and multi-step tool cascades. **OpenTelemetry GenAI Semantic Conventions** (`open-telemetry/semantic-conventions-genai`, currently in **`Development`** status alongside core semconv `v1.45.0`) provide a vendor-neutral schema.

### 3.1 Trace Hierarchy, Spans, and Metrics

- **Span Naming & Tree**: Follow `{gen_ai.operation.name} {target}` (e.g., `invoke_agent {gen_ai.agent.name}` $\to$ `chat {gen_ai.request.model}` $\to$ `retrieval {source}` / `execute_tool {gen_ai.tool.name}`, plus `embeddings {model}`). Across MCP boundaries, propagate W3C `traceparent`, `tracestate`, and `baggage` inside the JSON-RPC `_meta` envelope.
- **Span Attributes**: Required (`gen_ai.operation.name`, `gen_ai.provider.name`), conditionally required (`gen_ai.request.model`, `gen_ai.tool.name`, `error.type`), and recommended (`gen_ai.response.model`, `gen_ai.response.finish_reasons`, `gen_ai.usage.input_tokens`, `gen_ai.usage.output_tokens`).
- **Core Metric Instruments**: `gen_ai.client.operation.duration` (seconds), `gen_ai.server.request.duration`, `gen_ai.server.time_to_first_token`, `gen_ai.server.time_per_output_token` (plus agent metrics `gen_ai.invoke_agent.duration`, `gen_ai.invoke_agent.inference_calls`, and `gen_ai.invoke_agent.tool_calls` where instrumented).

### 3.2 Privacy-Safe Content Capture Governance

Logging full prompts and completions into shared observability backends creates severe PII and secret exposure (`LLM02`). OTel GenAI enforces explicit opt-in via `OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT`:

| Setting | Behavior | Recommended Environment |
| :-- | :-- | :-- |
| **`NO_CONTENT` (Default)** | Captures structural spans, token counts, latencies, and model IDs only; zero prompt/completion bodies | Default **Production** posture |
| **`SPAN_ONLY` / `EVENT_ONLY` / `SPAN_AND_EVENT`** | Attaches prompt/completion payloads to spans or log events; prefer encrypted blob offloading via `gen_ai.*_ref` URIs | Staging, red-team sandboxes, or KMS-encrypted regulated audit buckets |

---

## 4. CI/CD for LLM Applications

In deterministic services, CI runs unit tests and integration suites against mocks. In AI engineering, **a prompt edit, chunker change, or model bump is a behavioral release** requiring automated statistical gating:

```mermaid
flowchart LR
  PR["PR: Prompt / Schema / Chunker / Model Bump"] --> Unit["Deterministic Unit & Contract Tests"]
  Unit --> Eval["Offline Golden Eval Gate (Ragas + Agent Trajectory)"]
  Eval -->|"Pass Thresholds & Latency/Cost Budget"| Shadow["Shadow Traffic Mirroring (0% User Impact)"]
  Eval -->|"Regression Detected"| Block["Block Merge"]
  Shadow -->|"Drift & Safety Clean"| Canary["Canary Rollout (1% → 10% → 50% → 100%)"]
```

1. **Golden Eval Regression Gates**: Execute deterministic unit proofs (Validator Sandwich, tool allow-lists, JSON schemas) on every commit, followed by an offline golden suite measuring Ragas metrics, 8 agent metrics, and adversarial injection tests.
2. **Shadow Mode**: Mirror live production queries asynchronously to the candidate quadruple `(model, prompt, schema, index_vN)`, comparing latency, cost per task, guardrail hit rate, and LLM-judge equivalence before exposing any user.
3. **Canary & Instant Rollback**: Roll out to `1% → 10% → 50% → 100%` traffic gated on automated error-budget burn alerts (`finish_reason: "length"` spikes, `guardrail_hit_rate` surge, `p95 TPOT` breaches), keeping the prior immutable quadruple warm for instant rollback.
4. **Closed-Loop Dataset Curation**: Feed every production HITL override and user thumbs-down bug back into the versioned golden dataset so resolved failures permanently become regression tests.

#### Online Comparison: Did the Change Help Users?

Shadow mode and canary do not answer this question. Each stage shows something different:

| Stage | What it can show | What it cannot show |
| :-- | :-- | :-- |
| **Shadow** | Latency, cost, and output differences on real queries | How users react, because they never see the output |
| **Canary** | Serious harm, early enough to roll back | A small improvement, because the group is small and the decision is quick |
| **A/B test** | The effect of the change on user outcomes | Why the effect exists |

An A/B test assigns units at random to the old and the new version during the same period. The [system-design vocabulary](../../system-design/modules/30-design-vocabulary-ii-product-interface-ux.md) defines guardrail metrics and the novelty effect, and [`system-design` M11 §7](../../system-design/modules/11-reliability-slos-observability-and-dr.md#7-progressive-delivery-canary-blue-green-shadowing-and-feature-flags) explains how to run a canary and calculate its size. For an LLM application, decide these points before the start:

1. **One decision metric.** Kohavi et al. ([2009](https://ai.stanford.edu/~ronnyk/2009controlledExperimentsOnTheWebSurvey.pdf)) call it the overall evaluation criterion and recommend one that reflects long-term value. For a support assistant, "resolved without a new contact within 7 days" is better than thumbs-up or messages per session, because a worse assistant can cause more messages. Cost per resolved task, latency and safety blocks are guardrails.
2. **Unit of assignment.** Assign by user. Assign by conversation only if users are anonymous, because one user can then meet both versions. Assignment by request mixes two prompts in one conversation, and the history from one version then influences the other. Analyse with the same unit, because several requests of one user are not independent.
3. **One change.** Pin the full quadruple in both arms. Keep semantic caches and agent memory separate for each arm; otherwise one arm can serve answers that the other arm produced.
4. **Size and duration.** Compute the sample size from the smallest effect that matters ([Module 05 §4.2](05-agent-metrics-evaluations-and-benchmarking.md#42-eval-detection-sensitivity-confidence-intervals-and-statistical-power)).

Two mistakes make the result invalid even when the dashboard looks clear:

- **Stopping at the first significant result.** A normal p-value is valid for one look at a planned sample size. Repeated looks raise the false-positive rate (Johari et al., `arXiv:1512.04922`). Wait for the planned size, or use a sequential test that is designed for continuous monitoring. Stopping early because a guardrail shows harm is still correct.
- **Sample ratio mismatch (SRM).** With a planned 50/50 split, the observed counts must agree with 50/50. [Fabijan et al. (2019)](https://www.exp-platform.com/Documents/2019_KDDFabijanGupchupFuptaOmhoverVermeerDmitriev.pdf) describe an experiment with 821,588 and 815,482 users. The shares look equal (50.2% and 49.8%), but a fair split gives such a difference in fewer than 1 of 500,000 experiments. Something removed users from one arm, for example timeouts of the slower version that were never logged. The users who remain are then no longer comparable between the arms.

Check the ratio before you read any metric. For counts $a$ and $b$ with an expected share $s$ for the first arm and $N = a + b$:

$$\chi^2 = \frac{(a - sN)^2}{sN} + \frac{(b - (1-s)N)^2}{(1-s)N}$$

With one degree of freedom, a value above 10.83 has a probability below 0.001. The example gives about 22.8. If the check fails, find the cause and repeat the experiment; do not correct the numbers afterwards. The test `"a 50.2/49.8 split of 1.6 million users is a sample ratio mismatch"` in [`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) computes it.

#### From a Pilot to Daily Use

A demo uses clean input, and its author operates it. Many projects stop there, because nobody agreed what success means. Seven decisions connect the pilot with the release stages above:

1. **Measure the work before you build.** Watch real cases and record one number, for example minutes per case or the share of returned cases. After the release, the old state cannot be measured any more.
2. **Agree on one page.** Who uses it, for which case, which number should change and by how much, what is out of scope, and **which result ends the project**. A stop rule that is written after the results is a negotiation.
3. **Collect real past cases with the correct result**, including the ones that people solve with a workaround. They become the first golden set ([Module 05 §5](05-agent-metrics-evaluations-and-benchmarking.md#what-a-golden-set-must-contain)).
4. **Let the system suggest first.** A person accepts, changes or rejects each suggestion. Give autonomy to one class of action at a time, starting with cheap and reversible ones.
5. **Test the switch-off.** One action returns the work to the old process within minutes, also when the model provider is down. A switch that nobody has used is an assumption.
6. **Measure use without a reminder.** Accounts and training sessions show the launch. The share of eligible cases that people handle with the tool in the fourth week, when nobody asks them to, shows adoption.
7. **Hand it over.** The operating team owns the runbook, the golden set, the budget for a busy day, and the right to change a prompt. The handover is finished when they release a change without the authors.

**What fifty cases can prove.** 45 correct results of 50 are 90%, but the 95% Wilson interval goes from about 79% to 96%. The set finds large problems and does not prove "90%". For rare harm it says even less: with **zero** dangerous results in 50 cases, the true rate can still be almost 6% ($1 - 0.05^{1/50}$, the "rule of three" gives $3/50$). So the size of the pilot limits the autonomy. A small set can justify suggestions, and only a much larger number of reviewed production cases can justify actions without review.

**A high approval rate is not a proof either.** People accept suggestions faster when the tool is usually right, and stop reading them. Look at the time per approval, let a second person check a random sample, and compare its error rate with the share of rejections. If the sample finds errors that the approvals did not, the review exists only on paper.

---

## 5. Illustrative Composite Case Study: Solving Decode Tail Latency & Invisible Alias Drift

_All figures and incident details in this scenario are synthetic teaching values, not benchmark results from a published deployment._

A coding-assistant platform self-hosted a `70B` model on a unified `8× H100` vLLM cluster alongside a multi-provider cloud fallback. During peak hours, users reported choppy `3-second` streaming pauses mid-sentence (`p99 TPOT > 450 ms`), while accuracy unexpectedly shifted on Monday mornings. OTel GenAI traces (`NO_CONTENT` mode) isolated both issues in one afternoon: (1) `64k`-token repository prefill jobs on the shared GPU pool stalled active decode streams, resolved by separating **Prefill** and **Decode** worker pools with RadixAttention prefix caching; and (2) `gen_ai.response.model` revealed the fallback provider had silently rolled a floating alias to a newer snapshot, fixed by pinning dated snapshots and adding an automated `gen_ai.response.model !== gen_ai.request.model` alert.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Shadow traffic triggering live side effects and starving shared rate limits**

- **Naive assumption / failure mode:** Release engineers mirror live production traffic asynchronously to a candidate agent version, assuming "0% user-facing impact" makes shadow mode automatically side-effect-free.
- **Mechanism and observable signal:** Without read-only tool stubs and isolated quota pools, shadow agents invoke real mutating APIs (creating duplicate tickets or emails) and drain the primary tenant's TPM/RPM buckets; production error logs record `429` spikes and unattributed mutations matching shadowed trace IDs.
- **Production practice and trade-off:** Gate shadow deployments behind a read-only sandbox adapter that records intended writes without committing them, and allocate separate shadow quota keys and USD budgets; trade stub maintenance and extra shadow inference cost for zero user blast radius.

**Case 2: Partial rollback causing prompt–schema–index skew**

- **Naive assumption / failure mode:** During a canary regression, on-call rolls back only `prompt_template_sha` via a feature flag while leaving `output_schema_hash` or `retriever_index_version` on the candidate release.
- **Mechanism and observable signal:** Old prompt instructions omit newly required schema fields or reference retired metadata labels; Bottom-Bun validator rejections surge, `finish_reason` handling diverges, and cached responses serve incompatible shapes.
- **Production practice and trade-off:** Deploy and roll back the entire versioned quadruple `(model_snapshot_id, prompt_template_sha, output_schema_hash, retriever_index_version)` atomically as one immutable release artifact; trade slightly larger warm standby footprint for deterministic instant rollbacks.

## Expert and Niche Boundary Cases

- **Cascading cost exceeding direct single-call blend under low easy-slice share — Trigger:** Routing traffic through a cheap screening model before escalating failures to a frontier model when the routed easy share drops below forecast. **Observable signal:** `cascadingBlendedCost` is strictly never lower than `blendedModelCost` for equal `easyShare` and non-negative costs, because every hard request pays both models; out-of-range shares (`< 0` or `> 1`) or negative costs throw `RangeError`. **Blast radius:** Budgets projected from the single-call blend underestimate spend once escalation rates climb on complex cohorts. **Decision/containment rule:** Model cascading spend using `s_easy * c_c + (1 - s_easy) * (c_c + c_f)` and validate the actual easy share on a held-out eval slice before enabling routing. Proof: [`../examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) › `"property: in-range routing never exceeds frontier cost and stays above the cheap slice cost"` — asserts over 200 randomized inputs that `blendedModelCost` stays within `[cheapCost, frontier]` and `cascadingBlendedCost >= blended - 1e-12`.
- **Dynamic tool-catalog bloat inflating prefill spend and selection errors — Trigger:** Injecting a registry of `60+` tool definitions into every prompt turn instead of selecting only task-relevant schemas via deferred search. **Observable signal:** Every turn pays repeated prefill overhead across dozens of unused tool schemas while tool-selection accuracy drops on overlapping descriptions. **Blast radius:** Inflated `CPT` and elevated wrong-tool rates across multi-step agent runs. **Decision/containment rule:** Keep core tools static and load specialized tools through bounded top-$K$ `dynamicToolSearch`, evaluating search recall independently of the agent loop. Proof: [`../examples/04-finetuning-a2a-routing-and-sql.test.ts`](../examples/04-finetuning-a2a-routing-and-sql.test.ts) › `"proves model cascading reduces expected cost and dynamic tool search bounds prompt tool count"` — asserts `cascadeTotal < frontierOnlyTotal * 0.3` across a 10-call mix and `dynamicToolSearch` caps output at `5` tools with `stripe_refund_invoice` ranked `#1` out of `60`.
- **Enabling `SPAN_AND_EVENT` content capture in production observability backends — Trigger:** Temporarily flipping `OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT` from `NO_CONTENT` to `SPAN_AND_EVENT` during an incident and leaving it active. **Observable signal:** Full prompt and completion bodies (including customer PII, tokens, and retrieved confidential documents) appear in shared trace stores and SIEM exports. **Blast radius:** Broad internal read access turns routine telemetry into a sensitive-data exposure incident (`LLM02`). **Decision/containment rule:** Default production collectors to `NO_CONTENT`, offload approved debug payloads to KMS-encrypted buckets referenced via `gen_ai.*_ref`, and expire debug overrides automatically; see [§3.2](#32-privacy-safe-content-capture-governance). Proof: non-executable — collector attribute scrubbing and storage RBAC are deployment infrastructure behaviors outside `../examples/`.

## Continuity

- **Previous module:** [Module 05: Agent Metrics, Evaluations & Benchmarking](05-agent-metrics-evaluations-and-benchmarking.md)
- **Next module:** [Module 07: AI Security Stack & Responsible AI](07-ai-security-stack-and-responsible-ai.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-seven-stages-nine-modules) — Stage 4 (Measurement & release).
- **Cross-track ownership:** [system-design · Module 14 §6: LLM Serving & ChatGPT Architecture](../../system-design/modules/14-canonical-designs-transactional-and-staff.md#6-llm-serving--chatgpt-architecture-modern-2026-staff-design) owns KV-cache VRAM sizing, PagedAttention, and continuous batching internals; this track adds serving-engine selection, disaggregated prefill/decode ops, and LLM-gateway routing taxonomy.
- **Cross-track ownership:** [observability · Module 02: OpenTelemetry Model and Propagation](../../../technologies/observability/modules/02-opentelemetry-model-and-propagation.md#semantic-conventions-and-resource-models) owns core OTel API/SDK, W3C trace propagation, and collector pipelines; this track adds GenAI semantic conventions and `NO_CONTENT` capture governance.
- **Cross-track ownership:** [system-design · Module 25 §4.2: Exact Caching, Provider Prefix Caching, and the Semantic Cache False-Hit / Poisoning Trap](../../system-design/modules/25-reliable-ai-systems.md#42-exact-caching-provider-prefix-caching-and-the-semantic-cache-false-hit--poisoning-trap) owns guarded semantic-cache predicates and atomic admission control; this track adds gateway capability taxonomy and blended routing arithmetic.

---

## Interview Drill

### Question 1: Why does disaggregated prefill/decode serving eliminate streaming `TPOT` jitter on long-context workloads?

<details><summary>Answer</summary>

Prefill is compute-bound (large parallel matrix multiplies over thousands of input tokens) whereas decode is memory-bandwidth-bound (streaming model weights and KV cache per single output token). Co-locating both on one GPU batch causes heavy prefill jobs to stall decode steps (`TPOT` spikes); separating dedicated prefill and decode pools connected via RDMA KV transfer isolates streaming smoothness from long-prompt arrivals.

</details>

### Question 2: What is the difference between vLLM PagedAttention and SGLang RadixAttention?

<details><summary>Answer</summary>

PagedAttention virtualizes the KV cache into fixed-size non-contiguous physical memory blocks to eliminate internal fragmentation and enable high batch concurrency. RadixAttention builds on paged KV memory by indexing shared prompt prefixes across requests in a radix tree, automatically reusing cached KV blocks across multi-turn agent loops and shared system prompts.

</details>

### Question 3: How does OpenTelemetry GenAI prevent telemetry pipelines from becoming a PII leakage vector?

<details><summary>Answer</summary>

`OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT` defaults to `NO_CONTENT`, emitting structural attributes (`gen_ai.provider.name`, token counts, finish reasons, latencies) without prompt or completion text. When content inspection is explicitly required, teams scrub PII pre-egress and store payloads in access-controlled encrypted object storage referenced via `gen_ai.*_ref` attributes.

</details>

### Question 4: Why must prompts, schemas, model snapshots, and vector index versions be deployed as one atomic versioned bundle?

<details><summary>Answer</summary>

Prompt instructions, output JSON schemas, model weights, and embedding spaces interact non-linearly: editing a system prompt outside CI or upgrading an embedding model asynchronously breaks structured parsers, shifts judge calibration, and invalidates cached responses. Bundling `(model_snapshot, prompt_sha, schema_hash, index_version)` makes canary rollbacks and incident reproduction deterministic.

</details>

### Question 5: What signals should trigger an automatic canary rollback during an LLM application rollout?

<details><summary>Answer</summary>

Roll back automatically on increases in `guardrail_hit_rate` or Bottom-Bun schema rejections, spikes in `finish_reason: "length"` or `"refusal"`, upward drift in `steps_per_task` or `cost_per_task`, `p95 TTFT/TPOT` SLO violations, or unexpected `gen_ai.response.model` mismatches.

</details>

### Question 6: Why is the gateway's cached-request savings formula $0.7 \times 0.1 + 0.3 \times 1 = 0.37$ not always valid when cascading escalates hard requests to the frontier model?

<details><summary>Answer</summary>

The $0.37\times$ blend assumes each request pays exactly one model call, with matched token mix and per-request costs $c_c$ and $c_f$; when the hard slice first tries the cheap model and then escalates, it pays $c_c + c_f$, so the expected cost becomes $s_{\text{easy}} c_c + s_{\text{hard}}(c_c + c_f)$ — for $s_{\text{easy}} = 0.7$ and $c_c = 0.1$, $0.7(0.1) + 0.3(1.1) = 0.40\times$, not $0.37\times$. Router/classifier calls and retry amplification also add cost; validate the slice's token mix and quality gate empirically.

- Ref: [modules/06-llmops-serving-observability-and-cicd.md](06-llmops-serving-observability-and-cicd.md#2-deploying-llm-applications-gateways--degradation-ladders), https://platform.openai.com/docs/guides/latency-optimization

</details>

### Question 7: A pilot processed 50 cases without a harmful action. May the agent now act without approval?

<details><summary>Answer</summary>

The data do not support it. Zero events in 50 cases are compatible with a true rate of almost 6% at 95% confidence. At 1,000 cases per day this can mean dozens of harmful actions. Keep the approval, collect reviewed production cases, and count the harmful suggestions that reviewers stopped. Then release one class of action, the cheapest to reverse, with a limit on amount and number, an audit sample, and a tested switch-off.

</details>

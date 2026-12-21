# Module 01: LLM Fundamentals, Prompt & Context Engineering

Production AI applications do not fail primarily because models lack intelligence; they fail because engineers treat stochastic token generators as deterministic RPC functions. Designing reliable LLM systems starts at the mechanics of subword tokenization and autoregressive logit sampling, moves through prompt and context-window engineering, and terminates in grammar-constrained structured outputs paired with runtime domain validation.

> [!NOTE]
> **Cross-Track Ownership.** This module owns LLM tokenization, sampling mechanics, prompt/context engineering, function calling, and framework selection. Deterministic ingress/egress boundary enforcement (**Validator Sandwich**) is owned by [`system-design` Module 25](../../system-design/modules/25-reliable-ai-systems.md#2-the-validator-sandwich-pattern-deterministic-brackets-around-probabilistic-inference), and transformer attention / KV-cache hardware math belongs to [`system-design` Module 14](../../system-design/modules/14-canonical-designs-transactional-and-staff.md#6-llm-serving--chatgpt-architecture-modern-2026-staff-design).

---

## 1. Tokenization (BPE) and Autoregressive Sampling

### 1.1 Byte-Pair Encoding (BPE) Mechanics

Modern foundation models do not process raw Unicode characters or whitespace-split words; they operate over integer token IDs produced by **Byte-Level Byte-Pair Encoding (BBPE)** (Sennrich et al. 2016; Gage 1994). Starting from a base alphabet of 256 raw UTF-8 bytes, offline tokenizer training iteratively merges the most frequent adjacent symbol pair $(u, v)$ into a new vocabulary entry $w$ until the vocabulary reaches target size $|V|$ (typically `100,000–256,000` tokens).

At inference time, encoding is greedy and deterministic given a fixed merge rank table, which produces three subtle engineering consequences:

1. **Non-Uniform Token Density Across Languages and Syntax**: English prose averages `~4` characters per token, whereas minified JSON, UUIDs, non-Latin scripts, or dense whitespace can expand by `2x–4x`, silently exhausting input budgets and inflating quadratic attention/prefill compute.
2. **Leading-Space Sensitivity**: `"hello"` and `" hello"` map to different token IDs (`"hello"` vs `"Ġhello"`), which is why trailing whitespace at the end of a prompt alters next-token probability distributions.
3. **Byte-Boundary Artifacts**: Arithmetic (`"12345"` split into `["123", "45"]`), character counting, and reversal tasks fail disproportionately because the model never observes individual characters directly unless spelled out or computed via tools.

### 1.2 Logits, Softmax, and Sampling Controls

Given prefix tokens $x_{1:t-1}$, a causal transformer emits a raw logit vector $z \in \mathbb{R}^{|V|}$. Before sampling the next token $y_t$, inference engines apply temperature scaling and support truncation:

$$P_T(w \mid x_{1:t-1}) = \frac{\exp(z_w / T)}{\sum_{v \in V} \exp(z_v / T)}$$

| Parameter | Mathematical Rule | Operational Effect & Production Setting |
| :-- | :-- | :-- |
| **Temperature ($T$)** | Scales logits $z_w / T$ prior to `softmax` ($T \to 0^+$ approaches `argmax`) | Use `0.0–0.2` for classification, extraction, and tool arguments; `0.6–0.9` for brainstorming. As proven in [`system-design` M25](../../system-design/modules/25-reliable-ai-systems.md#12-three-production-failure-classes-contract-silent-drift-and-economic-blowup), **`T = 0` is NOT bit-deterministic** under dynamic GPU batching (`BF16`/`FP16` non-associativity) or sparse MoE routing. |
| **Top-$p$ (Nucleus)** | Smallest set $V_p \subseteq V$ where $\sum_{w \in V_p} P_T(w) \ge p$ | Cuts the long tail dynamically by cumulative probability mass. Adjust `temperature` or `top_p`, rarely both simultaneously (`top_p = 0.9–1.0`). |
| **Top-$k$** | Retains only the top $k$ tokens by probability | Static cutoff; too rigid when distribution entropy varies sharply between deterministic syntax (`"{"`) and open prose. |
| **Min-$p$** | Retains tokens satisfying $P_T(w) \ge p_{\min} \cdot \max_v P_T(v)$ | Scales truncation relative to the top token's confidence; preserves creative breadth at high $T$ while suppressing incoherent tail tokens (`p_min = 0.05–0.10`). |

---

## 2. Working with LLM APIs & Prompt Engineering for Developers

### 2.1 Production API Contract Discipline

Treating an LLM provider SDK as a transparent wrapper hides four critical wire realities:

- **Snapshot Pinning**: Always pin immutable dated model snapshots (never floating aliases) in production configs and log `gen_ai.response.model` vs. `gen_ai.request.model` to catch silent backend upgrades.
- **Inspect `finish_reason` First**: Never pass `response.text` directly to `JSON.parse`. Handle `"stop"` (normal completion), `"length"` (truncated at `max_tokens`), `"tool_calls"`, and `"refusal"`/`"content_filter"` explicitly; retrying a safety `"refusal"` wastes budget.
- **Separate Cost Accounting from Model Output**: Input, cached-prefix, output, and hidden reasoning tokens live exclusively on the outer API `usage` envelope.
- **Streaming & Deadlines**: Stream tokens over SSE (`TTFT` vs. `TPOT`) for interactive UX, enforce per-request `AbortSignal` deadlines, and pair retries with jittered exponential backoff only on transient `429`/`5xx` statuses.

### 2.2 Prompt Engineering as Software Specification

For developers, prompts are versioned source artifacts — not ad-hoc prose:

1. **Role & Instruction Hierarchy**: Separate immutable developer/system rules from untrusted user data using structural delimiters (`<untrusted_user_data>...</untrusted_user_data>`) with closing-tag escaping.
2. **Explicit Uncertainty Escape Hatches**: Instruct the model to emit `"INSUFFICIENT_EVIDENCE"` or escalate rather than guessing when retrieved context lacks an answer; this directly reduces hallucination rate (`LLM09`).
3. **Few-Shot Exemplars Over Adjective Soup**: Two to four concrete input/output examples specifying boundary cases (`null` fields, empty arrays, refusals) outperform paragraphs of emphatic capitalization (`"CRITICAL: YOU MUST..."`).
4. **Reasoning Ordering**: When using structured outputs, place intermediate `reasoning` or `evidence_quotes` fields **before** final `decision` or `classification` fields so autoregressive conditioning reflects chain-of-thought evidence rather than post-hoc rationalization.

---

## 3. Context Engineering & Prefix-Cache Economics

**Context Engineering** treats the context window as scarce, ordered, attention-weighted working memory rather than an append-only string buffer.

```mermaid
flowchart LR
  Query["User Query"] --> Assemble["Context Assembly & Token Budgeting"]
  Sys["Static System Rules + Tool Schemas"] --> Assemble
  Mem["Episodic / Semantic Memory"] --> Assemble
  RAG["Retrieved Chunks + Citations"] --> Assemble
  Hist["Compacted Turn History"] --> Assemble
  Assemble -->|"Static Prefix First (KV Cache Hit)"| LLM["LLM Inference"]
  LLM -->|"Response + Usage Telemetry"| Out["Validated Egress"]
```

### 3.1 Static-to-Volatile Ordering Rule

Modern inference engines (vLLM RadixAttention, SGLang, hosted prompt-caching APIs) reuse precomputed KV-cache blocks for exact token prefixes, cutting input costs by `50%–90%` and improving `TTFT` by `2x–5x`. Putting a volatile timestamp (`"Current time: 2026-11-28T10:17:00Z"`), request UUID, or user profile at line 1 of the system prompt invalidates the entire prefix cache on every call. **Always order prompt segments strictly from most static to most volatile**:

1. Immutable system instructions and policy rules.
2. Deterministic, canonically sorted tool schemas (`tools/list` order must stay stable).
3. Shared static domain knowledge / few-shot examples.
4. Session-scoped retrieved RAG evidence and memory.
5. Per-turn user query and volatile runtime metadata (`current_date`, `request_id`).

**Dated vendor terms for hosted prompt caching.** Prefix-cache pricing and TTLs are commercial terms, not model invariants; every number below was verified against the Claude API prompt-caching documentation on `2026-12-20` and must be re-checked before quoting in production:

| Term | Documented behaviour (verified 2026-12-20) |
| :-- | :-- |
| **TTL** | Default `5 min`, refreshed at no extra cost each time the cached prefix is used; optional `1 h` TTL at higher write cost. TTL starts at the beginning of the request that writes or reads the entry, not at the end of the response. |
| **Write multiplier** | `5 min` cache writes cost `1.25x` the base input token price; `1 h` cache writes cost `2x` the base input price. |
| **Read/refresh multiplier** | Standard models charge `0.1x` base input for cache hits and refreshes; the current pricing table lists per-model exceptions (for example `0.05x` for some newer Opus/Sonnet models, and `0.025x` for Fable 5.1, Fable 5.2, Mythos 5.1, and Mythos 5.2, while Fable 5 and Mythos 5 cache hits are `0.1x`), so read the model row rather than assuming one multiplier. |
| **Breakpoints** | Up to `4` cache breakpoints total (`cache_control`); explicit breakpoints and a top-level automatic `cache_control` share the same four-slot budget, so combining four explicit breakpoints with automatic caching is rejected. Changing content at a breakpoint invalidates that segment and everything after it; earlier segments remain reusable. |
| **Usage accounting** | `total_input_tokens = cache_read_input_tokens + cache_creation_input_tokens + input_tokens`; `input_tokens` counts only content after the last cache breakpoint. |

Because these terms change with vendors and models, the durable engineering rule is the prefix invariant (static-to-volatile ordering) and the measurement habit (`cache_read_input_tokens / total_input_tokens`), not memorised discounts.

### 3.3 Multilingual BPE Fertility, Self-Consistency & Effective Context Benchmarks

- **Multilingual Token Fertility**: Because BPE vocabularies allocate more merges to high-frequency English corpora, morphologically rich or non-Latin scripts (`Czech`, `Hindi`, `Thai`, `Arabic`) exhibit `1.5×–4×` higher **fertility** (tokens per word), directly inflating input/output latency, cost, and context consumption. Always budget token limits per target locale rather than assuming English character ratios.
- **Self-Consistency Decoding** (Wang et al., `arXiv:2203.11171`): Instead of taking one greedy Chain-of-Thought completion, sample $k$ independent reasoning paths at $T > 0$ and select the majority-vote final answer. Self-consistency trades $k\times$ inference cost for substantial accuracy gains on arithmetic, classification, and verification tasks when an external verifier is unavailable.
- **Testing Effective Context Length (`NIAH` & `RULER`)**: Advertised context limits (`128k–2M` tokens) do not equal uniform recall. Benchmark your actual prompt layout across increasing fill ratios (`10%`, `25%`, `50%`, `75%`, `90%`) using **Needle-in-a-Haystack (`NIAH`)** and multi-hop/aggregation **RULER** (`arXiv:2404.06654`) probes to locate the empirical knee where retrieval accuracy and instruction adherence degrade.

---

## 4. Function Calling, Tool Use & Grammar-Constrained Structured Outputs

### 4.1 Function Calling Mechanics

Tool calling converts natural language intent into typed JSON arguments matching a tool's `inputSchema`. The model **never executes a tool**; it emits a `tool_call` stop state containing `{ id, name, arguments }`. The host application validates authorization, executes the tool deterministically, and appends a `tool_result` message keyed by `id` for the next model turn.

Key design rules for developer tool surfaces:

- Keep schemas minimal, flat where possible, and explicit about units (`amount_cents`, `iso8601_utc`).
- Return machine-readable, model-recoverable error payloads (`{ errorCode: "INVALID_DATE_RANGE", hint: "start_date must precede end_date" }`) instead of raw stack traces so the model can self-correct on the next step.

### 4.2 Structured Outputs: CFG/FSM vs. Runtime Validation (Zod / Pydantic)

Grammar-constrained decoding engines (**XGrammar**, **Outlines**, **llguidance**) compile a strict JSON Schema (`additionalProperties: false`, all fields `required`) into a Context-Free Grammar (`CFG`) and pushdown automaton / finite-state mask (`FSM`) over the tokenizer vocabulary trie. At each decode step, invalid next tokens have their logits masked to $-\infty$.

| Guarantee Layer | Enforced By | What It Prevents | What Still Slips Through |
| :-- | :-- | :-- | :-- |
| **Syntax & Key Closure** | Inference engine `CFG`/`FSM` token mask (`strict: true`) | Prose preambles, markdown fences, missing keys, invalid enum strings | Truncation (`finish_reason: "length"`), safety `"refusal"`, dynamic per-request schemas busting grammar compile cache (`10–100 ms` first-hit cost) |
| **Type Coercion & Cross-Field Rules** | Host runtime validator (**Zod**, **Pydantic**, TypeScript guards) | Negative amounts, `refund > orderTotal`, invalid regex/email formats, stale cached shapes | Semantic hallucinations (`citationId` pointing to a real-looking but unretrieved doc) |
| **Domain & Grounding Invariants** | **Validator Sandwich** Bottom Bun ([`system-design` M25](../../system-design/modules/25-reliable-ai-systems.md#23-bottom-bun-mandatory-output-guardrails-on-every-egress-path)) | Ungrounded citations, PII/secret leakage, RBAC/ACL violations | Upstream retrieval gaps (addressed via RAG evaluation in Module 05) |

**Python realisation — Pydantic validation with a bounded retry.** In Python services, `pydantic.BaseModel` is the runtime validator: decode the model's text with `Plan.model_validate_json(raw)` and retry only on `ValidationError`, with a hard attempt cap and a fail-closed error on the final failure that chains the last validation error for diagnostics. The schema enforces field bounds (`min_length`, `ge`/`le`) before the plan reaches a tool; the retry loop must never be unbounded. A pinned `pydantic 2.14.4` test in [`examples/python/test_mcp_python_realisations.py`](../examples/python/test_mcp_python_realisations.py) verifies that a malformed first response is rejected, a valid second response succeeds, and a persistent failure raises after the configured attempt count with the last `ValidationError` as its cause.

---

## 5. LLM Application Frameworks: Trade-Offs

| Stack Tier | Representative Tools | Best Fit | Hidden Production Pitfalls |
| :-- | :-- | :-- | :-- |
| **Direct Provider SDK + Thin Typed Wrapper** | Native REST/SDK + Zod/Pydantic + OTel | Single-turn extraction, classification, latency-critical endpoints | Teams re-invent retry, streaming, and state checkpointing if workflows grow multi-step |
| **Graph / Stateful Agent Runtimes** | **LangGraph** (`1.2.24` Py / `1.7.5` JS), Temporal + SDK | Long-running stateful agents, durable HITL `interrupt()`, fan-out/map-reduce | Learning curve around reducers/channels; over-abstracting simple 1-call chains |
| **RAG & Indexing Frameworks** | LlamaIndex, Haystack | Document ingestion connectors, prototyping chunkers and retrievers | Default chunking/reranking presets hide retrieval failures until evaluated against golden sets |

**Rule of thumb**: Start with a thin, typed SDK wrapper and explicit state transitions; adopt a stateful graph runtime (Module 04) only when durable checkpointing, parallel fan-out, or human-in-the-loop interrupts justify the control-plane complexity.

---

## 6. Illustrative Composite Case Study: Eliminating Silent JSON Drift in a Support Triage Service

_All figures and incident details in this scenario are synthetic teaching values, not benchmark results from a published deployment._

A SaaS billing triage pipeline migrated from `"Please reply ONLY in JSON"` prompting to grammar-constrained `json_schema` decoding, assuming parsing errors would drop to `0%`. Two weeks into production, downstream refund automation crashed on `1.8%` of traffic and mis-routed `4%` of escalations. Trace inspection uncovered three root causes:

1. **Unchecked `finish_reason`**: Verbose customer threads hit `max_tokens`, emitting `finish_reason: "length"` and truncated JSON; blindly calling `JSON.parse` threw unhandled exceptions.
2. **Schema-Order Bias**: The schema placed `"decision": "approve" | "deny"` _before_ `"reasoning"`; moving `"reasoning"` first raised triage accuracy from `86%` to `93%` on the golden eval set.
3. **Prefix-Cache Busting**: A per-request `current_timestamp` injected at the top of the system prompt caused `0%` prefix cache hits; moving it to the final user message yielded an `84%` prefix-cache hit rate and cut input spend by `68%`.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Per-request dynamic JSON schemas saturating grammar-compile latency**

- **Naive assumption / failure mode:** Teams inject tenant-specific allowed IDs or user names directly into `enum` arrays inside `response_format: json_schema` (`strict: true`), assuming compiled CFG/FSM masks are cached across requests.
- **Mechanism and observable signal:** Every distinct schema shape forces a cold grammar compilation (`10–100 ms` per first hit) and evicts prior automata from the inference engine's compile cache; `TTFT` p95 spikes alongside grammar-cache miss counters while GPU utilization looks flat.
- **Production practice and trade-off:** Keep the wire JSON Schema shape static across requests and validate tenant-specific ID sets post-hoc in host Zod/Pydantic code; trade strict token-time elimination of bad IDs for predictable `TTFT` and bounded retry cost.

**Case 2: Multilingual BPE fertility silently breaching token reservations**

- **Naive assumption / failure mode:** Input budgets and TPM admission reservations estimate tokens using an English `~4 characters/token` rule across Czech, Hindi, Thai, and minified-JSON payloads.
- **Mechanism and observable signal:** Higher subword fertility expands actual token counts by `1.5×–4×`, causing mid-stream `finish_reason: "length"` truncations, unexpected `429` TPM rejections, and `gen_ai.usage.input_tokens` exceeding pre-reserved budgets on non-English locales.
- **Production practice and trade-off:** Pre-count tokens with the target model's exact tokenizer (or conservative per-locale ceilings) before reserving quota and sizing `max_tokens`; trade small pre-flight CPU overhead for deterministic truncation avoidance and accurate spend accounting.

## Expert and Niche Boundary Cases

- **Automatic and explicit `cache_control` sharing a four-slot ceiling — Trigger:** Combining four explicit prompt-cache breakpoints with a top-level automatic `cache_control` flag in one request. **Observable signal:** API validation rejects the request outright before inference begins rather than dropping one breakpoint silently. **Blast radius:** Requests carrying the fifth implicit breakpoint fail deterministically across the affected template rollout. **Decision/containment rule:** Reserve at least one breakpoint slot when enabling automatic caching or manage all breakpoints explicitly, measuring `cache_read_input_tokens / total_input_tokens`; see [§3.1](#31-static-to-volatile-ordering-rule). Proof: non-executable — provider-side request validation depends on hosted API terms rather than a local fixture in `../examples/`.
- **Hidden reasoning tokens starving visible JSON output — Trigger:** Setting a tight `max_tokens` ceiling on a reasoning-enabled model whose output budget includes both internal reasoning tokens and visible response text. **Observable signal:** Provider envelope reports `finish_reason: "length"` with reasoning tokens populated and empty or truncated visible text. **Blast radius:** Downstream parsers fail closed or drop responses on hard queries while healthy simple queries stay green. **Decision/containment rule:** Budget `max_tokens` separately for reasoning effort and final payload, alert on `finish_reason: "length"` by route, and inspect `finish_reason` before parsing; see [§2.1](#21-production-api-contract-discipline). Proof: non-executable — hosted reasoning-token envelopes are provider runtime behavior not simulated in `../examples/`.
- **Trailing whitespace flipping BPE prefix merges — Trigger:** Prompt templates ending in a trailing space or newline immediately before generation begins (`"Label: "`). **Observable signal:** Next-token probabilities shift relative to whitespace-trimmed templates (`"Label:"`), degrading few-shot classification parity on identical inputs. **Blast radius:** Silent accuracy regression across prompt refactors that look semantically identical in code review. **Decision/containment rule:** Pin exact prompt byte hashes with trimmed suffixes and verify against a golden evaluation set before changing template formatting; see [§1.1](#11-byte-pair-encoding-bpe-mechanics). Proof: non-executable — merge-rank boundaries depend on the model's exact tokenizer vocabulary, which is not bundled in `../examples/`.

## Continuity

- **Next module:** [Module 02: RAG Pipeline & Vector Retrieval](02-rag-pipeline-and-vector-retrieval.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-seven-stages-nine-modules) — Stage 1 (Foundations & contracts).
- **Cross-track ownership:** [system-design · Module 25 §2: The Validator Sandwich Pattern](../../system-design/modules/25-reliable-ai-systems.md#2-the-validator-sandwich-pattern-deterministic-brackets-around-probabilistic-inference) owns deterministic ingress/egress boundary enforcement; this track adds BPE, sampling, prompt-prefix ordering, and structured-output contract discipline.
- **Cross-track ownership:** [system-design · Module 14 §6: LLM Serving & ChatGPT Architecture](../../system-design/modules/14-canonical-designs-transactional-and-staff.md#6-llm-serving--chatgpt-architecture-modern-2026-staff-design) owns KV-cache hardware math and serving mechanics; this track adds caller-side static-to-volatile prefix assembly and dated hosted cache terms.

---

## Interview Drill

### Question 1: Why does setting `temperature = 0` not guarantee deterministic outputs in hosted or batched LLM inference?

<details><summary>Answer</summary>

At `temperature = 0`, decoding selects `argmax` logits, but floating-point addition in `FP16`/`BF16` GPU kernels is non-associative. Continuous batching varies batch dimensions dynamically across concurrent requests, altering matrix-multiplication (`GEMM`) reduction order and sparse Mixture-of-Experts (`MoE`) capacity routing, which flips near-tied token logits and cascades into divergent completions.

</details>

### Question 2: Why should prompt templates place static system instructions and tool definitions before timestamps and user state?

<details><summary>Answer</summary>

GPU KV prefix caching (such as RadixAttention and hosted prompt caches) requires an exact token-for-token prefix match starting from token 0. Placing a volatile timestamp or request ID near the start invalidates the entire prefix cache on every request, forfeiting `50%–90%` input cost discounts and `2x–5x` TTFT improvements.

</details>

### Question 3: What is the exact guarantee boundary of grammar-constrained decoding (`CFG`/`FSM` `strict: true`), and what must host code still verify?

<details><summary>Answer</summary>

Constrained decoding guarantees syntactic adherence to the compiled JSON grammar **only** for completed, non-refusal outputs. Host code must still inspect `finish_reason` (handling `"length"` and `"refusal"`), validate numeric bounds and cross-field business invariants (e.g., via Zod/Pydantic), and verify grounding/authorization before mutating state.

</details>

### Question 4: Why does placing `"decision"` before `"reasoning"` in a structured JSON schema hurt accuracy on analytical tasks?

<details><summary>Answer</summary>

In autoregressive decoding, every generated token conditions only on preceding tokens. If the model commits to `"decision": "deny"` first, subsequent `"reasoning"` tokens merely rationalize that premature commitment; putting `"reasoning"` first allows intermediate computation tokens to inform the final classification token.

</details>

### Question 5: How does `min-p` sampling improve upon static `top-k` and `top-p` truncation?

<details><summary>Answer</summary>

`top-k` fixes an arbitrary token count regardless of entropy, while `top-p` can still admit incoherent long-tail tokens when probability mass is flat at high temperatures. `min-p` scales the inclusion floor dynamically as $p_{\min} \cdot P_{\max}$, keeping diverse candidates when the model is uncertain while sharply pruning tail noise when a strong mode exists.

</details>

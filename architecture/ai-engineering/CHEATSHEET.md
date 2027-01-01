# AI Engineering Cheatsheet

High-density reference for LLM sampling and contracts, the 17 RAG pipeline patterns, bounded agent harnesses, the 8 operational agent metrics, MCP 2026-07-28, OTel GenAI telemetry, and the 8-layer AI security stack.

## 1. LLM Sampling, Context & Structured Output Rules

| Parameter / Control | Mechanism | Production Guidance |
| :-- | :-- | :-- |
| **Temperature ($T$)** | Divides pre-softmax logits $z_i / T$ | Use `0.0–0.2` for extraction/tool calling; `T = 0` is NOT bit-deterministic under dynamic batching (`FP16`/`BF16`) or MoE routing. |
| **Top-$p$ (Nucleus)** | Smallest token set whose cumulative probability $\ge p$ | Tune `temperature` OR `top_p` (not both aggressively); default `top_p = 0.9–1.0`. |
| **Min-$p$** | Keeps tokens with $P(w) \ge p_{\min} \cdot P_{\max}$ | Scales threshold dynamically with model certainty; prevents low-probability tail garbage at high $T$. |
| **Context Engineering** | `Query → Assemble & Budget → LLM → Response` | Order prompt prefixes strictly **static → volatile** (system rules → tool defs → shared docs → memory → user input) to maximize GPU prefix-cache hits (`50%–90%` cost cut). |
| **Structured Outputs** | JSON Schema → CFG → Pushdown Automaton → Token Mask | Guarantees **syntax only** on completed, non-refusal outputs; always inspect `finish_reason` (`stop` vs `length` vs `refusal`) and validate numeric bounds + invariants in code. |

## 2. End-to-End RAG Pipeline & 17 Core Patterns

Pipeline stages: `Ingest → Chunk → Embed → Store → Retrieve → Generate → Evaluate`

| # | Pattern / Stage | Mechanism & Formula | Key Pitfall / Control |
| :-: | :-- | :-- | :-- |
| 1 | **Fixed / Recursive Chunking** | `200–800` tokens, `10%–20%` overlap along hierarchy (`\n\n` → `\n` → `.`) | Too small loses context; too large dilutes vector cosine signal. |
| 2 | **Structure-Aware Chunking** | Splits on Markdown headings, AST functions, HTML/PDF tables | Preserves code blocks and table row integrity without mid-row cuts. |
| 3 | **Semantic Chunking** | Breaks where adjacent sentence-embedding cosine similarity dips | Higher ingest cost; sensitive to topic-shift threshold tuning. |
| 4 | **Contextual Retrieval** | Prepends `50–100` LLM summary tokens to chunk before embed + BM25 | Cuts retrieval failure rate by `35%` (`49%` w/ BM25, `67%` w/ rerank). |
| 5 | **MRL Embeddings** | Nested prefix loss $\mathcal{L} = \sum_m c_m \mathcal{L}(f(x)_{1:m}; y)$ | Truncate to `768`/`1536` (`gemini-embedding-2` auto-normalizes; `-001` requires manual L2 norm). |
| 6 | **Metadata Pre-Filtering** | Partition by `tenantId`/`acl` before ANN graph traversal | Mandatory for multi-tenant ACL isolation; never filter security ACLs post-ANN. |
| 7 | **Post-Filter Selectivity Trap** | Fetch top-$K$ ANN globally, then apply relational filter | At `1%` selectivity, top-100 ANN yields `~1` surviving match → recall collapses. |
| 8 | **Filter Pushdown (HNSW)** | Evaluates bitset predicates inside HNSW traversal | Avoids post-filter starvation while preserving graph connectivity above `~1%` selectivity. |
| 9 | **Hybrid Search + RRF** | BM25 lexical + dense cosine fused via $\sum_r \frac{1}{k + \text{rank}_r(d)}$ ($k=60$) | Captures exact error codes/SKUs (BM25) + paraphrases (dense) without score calibration. |
| 10 | **Cross-Encoder Reranking** | Joint attention over `(query, doc)` on top-`150` → top-`20` | Too slow for corpus-wide search; ideal as Stage 2 precision filter. |
| 11 | **ColBERT MaxSim** | $S(q,d) = \sum_{i \in q} \max_{j \in d} E_{q_i} \cdot E_{d_j}^\top$ | Precomputes token vectors offline; faster than cross-encoder, heavier storage. |
| 12 | **Small-to-Big Retrieval** | Embed small child chunks (`128–256` tok); return parent span (`1024+` tok) | Decouples sharp embedding matching from rich LLM synthesis context. |
| 13 | **GraphRAG** | Entity graph → Leiden communities → community summaries → map-reduce | Excels on corpus-wide global sensemaking; costly index build (MS GraphRAG 3.3.0 in maintenance mode). |
| 14 | **Context Compression** | Extractive pruning / token compression (`Lost in the Middle` mitigation) | Place highest-relevance evidence at start and end of context window. |
| 15 | **Query Rewriting & Decomp.** | MultiQuery expansion, step-back prompting, least-to-most sub-questions | Resolves coreferences (`"it"`) and multi-hop queries before retrieval. |
| 16 | **HyDE & Agentic RAG** | HyDE embeds synthetic doc $z$; Agentic loops `retrieve → reflect → refine` | HyDE bridges vocabulary mismatch; Agentic RAG adds latency, requiring strict loop caps. |
| 17 | **Corrective RAG (CRAG)** | Three-way grade with upper/lower thresholds: `Correct` → knowledge-strip refinement; `Ambiguous` → refined internal + external source; `Incorrect` → discard and retrieve external; production adaptation abstains after budget | Zero generation calls when evidence fails; grader calls count in budget; every retry changes query or source to ensure progress. |

**Before chunking:** keep each table value with its row and column (Markdown with a repeated header, one sentence for each row, or a description that points to the full table).

**Index sync:** one hash for the embedded text and the pipeline versions, one for the reader groups. Remove missing documents and update access before you embed, limit the share of deletes, write the record last, and drop found chunks whose hash is not the current one. A new embedding model needs a new index.

**Adaptive retrieval, by time of decision:** Adaptive-RAG routes the query before retrieval (none, one step, several steps); Self-RAG decides during generation with trained tokens; CRAG grades documents after retrieval. A wrong no-retrieval route fails silently, so log and evaluate each route.

## 3. Agent Harness, Loop & 8 Operational Metrics

Harness flow: `User Goal → Harness (Sandbox, Budgets, Policy) → Agent Loop (Plan → Act → Observe → Learn) → Tools + Resources → Output`

| # | Metric | Exact Formula | Operational Target / Alert |
| :-: | :-- | :-- | :-- |
| 1 | **Task Success Rate** | $\text{successful tasks} / \text{total tasks}$ | Track by task tier against golden rubric (`>= 85%` prod gate). |
| 2 | **Tool Accuracy** | $\text{correct tool calls} / \text{total tool calls}$ | Measure both tool name and schema-valid argument accuracy (`>= 95%`). |
| 3 | **Steps Per Task** | $\frac{1}{N}\sum_{i=1}^{N} \text{steps}_i$ (track p50 / p95) | Cap $S_{\max}$ (`8–15`); alert on p95 upward drift or cycle hashes. |
| 4 | **Escalation Rate** | $\text{escalated to human} / \text{total tasks}$ | Must fit reviewer staffing capacity (`maxHitlQueueDepth`). |
| 5 | **Guardrail Hit Rate** | $\text{blocked or rewritten actions} / \text{total actions}$ | Slice by `policy_id` to detect active attacks vs. broken prompts. |
| 6 | **Override Rate** | $\text{human overrides} / \text{agent proposals}$ | Measures agent error + guardrail false-positive friction; feed back to golden evals. |
| 7 | **Cost Per Task** | $\frac{1}{N}\sum (T_{\text{in}} p_{\text{in}} + T_{\text{out}} p_{\text{out}} + N_{\text{tool}} p_{\text{tool}})$ | Enforce hard `maxCostUsd` per run and atomic tenant `RPM + TPM + USD` caps. |
| 8 | **Time to Resolve** | Wall-clock p50 / p90 from first turn to terminal state | Report autonomous execution latency separately from queued HITL wait time. |

- **Planning strategy**: ReAct chooses after every observation (about $n + 1$ calls, recovers well, injection can redirect tools); plan-then-execute chooses once (injection can change arguments, not the tool list); a replan that reads tool output reopens the plan to injection, so cap it and check the allow-list again.
- **Parallel tool calls**: one `tool_result` per `tool_use`, all in the next user message, before any text; answer skipped calls with `is_error: true`. Run writes to shared state one after another.
- **Delegation**: a worker brief states objective, reason, sources, boundaries, output format and stop rule. Compare with one agent at the same token budget before you add agents.
- **Slow tools**: MCP Tasks return a `taskId` to poll with `tasks/get`; cancellation is cooperative, so the write is unknown until a terminal status.
- **ROUGE and BLEU**: ROUGE-N is n-gram recall against a reference, BLEU is clipped n-gram precision with a brevity penalty. Both miss negation and punish a correct paraphrase, so do not gate RAG answers or agents on them.
- **Retriever gate**: recall at the $k$ that the model receives. MRR and Context Precision ignore missing evidence. nDCG lowers the score for it, but a document of a low grade can be missing and the score stays high. Label source spans, not chunk IDs.
- **Faithful but wrong**: the source is old or incomplete. Compare with a reference (Answer Correctness: 0.75 facts, 0.25 similarity).
- **Zero harmful results in $n$ cases**: the true rate can still be about $3/n$.
- **Golden set**: common, edge, unanswerable, adversarial and past-failure cases, each with its own minimum. A rising total can hide a stratum that failed.

## 4. MCP 2026-07-28 Protocol Quick Reference

- **Topology**: **Host** (policy, consent, $N$ clients) $\to$ **Client** (1:1 isolation) $\to$ **Server** (tools, resources, prompts). Servers never see full conversation or peer servers.
- **Wire Envelope**: Stateless JSON-RPC 2.0. Every request carries `_meta` with `io.modelcontextprotocol/protocolVersion` (required), `clientInfo`, `clientCapabilities` (required). Missing field $\to$ `-32602` + HTTP `400`.
- **Reserved Error Codes**: `-32020` `HeaderMismatch`, `-32021` `MissingRequiredClientCapability`, `-32022` `UnsupportedProtocolVersion`.
- **Multi-Round-Trip Requests (MRTR)**: Tool/request returns `resultType: "input_required"` + `requestState`; retry sends `inputResponses` + `requestState` with a **new** JSON-RPC `id`.
- **2026-07-28 Lifecycle**: Deprecated `sampling`, `roots`, `logging`; added `server/discover`, unified `subscriptions/listen`, caching (`ttlMs`, `cacheScope`). JSON Schema dialect defaults to `2020-12` (block remote `$ref` SSRF).
- **Structured results**: `outputSchema` declares the shape of `structuredContent`; the server MUST conform, the client SHOULD validate. Check `resultType`, then `isError`, then the schema. A schema error does not undo the side effect of the call.
- **Agent skills**: `SKILL.md` with `name` and `description` always in context (about 100 tokens each), body on activation, files on demand. `allowed-tools` is not host authorization; review third-party skills like software.

## 5. AI Security Stack (8 Layers)

| Layer | Control Surface | Primary Standards & Tools |
| :-: | :-- | :-- |
| **1. Red Teaming** | Automated adversarial probes across direct/indirect injection & tool abuse | Assert on **action traces**, maintain attack regression corpus |
| **2. Guardrails + Permissions** | Validator Sandwich (Top/Bottom Bun), least-privilege tool allow-lists, HITL | `OWASP LLM05` / `LLM06`, `OWASP ASI02` / `ASI03` |
| **3. Injection Detection** | Structural `<untrusted_context>` isolation + classifier screening | `OWASP LLM01`, `MITRE ATLAS AML.T0051.001` |
| **4. Model Scanning** | Static bytecode/opcode inspection before deserialization; prefer `safetensors` | `ModelScan 0.8.8` (exit `1` on findings), `torch.load(..., weights_only=True)` |
| **5. Secrets + ML-BOM** | Zero secrets in prompts/logs; signed model + dataset provenance | `CycloneDX 1.7` (`ECMA-424`), `modelCard` + `data` (`dataset`) components |
| **6. Policy + Access** | Session-bound `tenantId`, ABAC/ReBAC ACL pre-filters, OPA/Cedar gates | `OWASP LLM02` / `LLM08:2025` / `LLM09:2026`, `OWASP ASI03` |
| **7. Monitoring** | OTel GenAI spans (`invoke_agent {agent}` → `chat {model}` → `execute_tool {tool}`), `NO_CONTENT` default | `OTEL_INSTRUMENTATION_GENAI_CAPTURE_MESSAGE_CONTENT`, `AML.M0024` |
| **8. Governance Frameworks** | Risk mapping, continuous measurement, and compliance accountability | **OWASP LLM 2025/2026**, **OWASP Agentic 2026**, **NIST AI RMF 1.0 + 600-1**, **MITRE ATLAS v2026.11** |

- **Incident order**: contain (disable tool or agent, revoke credentials, stop running tasks) → preserve evidence → find all affected runs → remove the cause (rollback **and** poisoned documents, index, cache, memory) → recover in stages → add the case to the golden set.
- **Online comparison**: shadow shows no user reaction, canary detects harm, an A/B test measures the effect. Assign by user or conversation, fix one decision metric and the sample size, and check the sample ratio first ($\chi^2 > 10.83$ means $p < 0.001$).

## 6. Fine-Tuning, Alignment, A2A & Production Cost Quick Reference

| Topic | Key Formula / Contract | Operational Rule |
| :-- | :-- | :-- |
| **Chinchilla vs. Inference Scaling** | $C \approx 6ND$, Chinchilla $D \approx 20N$ | Over-train small open models (`100N–1,000N+`) to minimize lifetime inference cost; use `RLVR` reasoning models only for hard verifiable tasks. |
| **LoRA / QLoRA** | $h = W_0 x + \frac{\alpha}{r}BAx$; `NF4` `~0.55 B/param` | Fine-tune for **form, style, or distillation** (`0.1%–2%` params); use **RAG** for mutable facts & ACLs. Mix `10%–30%` replay data to prevent catastrophic forgetting. |
| **DPO vs. RLHF** | $-\log \sigma\!\left(\beta \log \frac{\pi_\theta(y_w\|x)}{\pi_{\text{ref}}(y_w\|x)} - \beta \log \frac{\pi_\theta(y_l\|x)}{\pi_{\text{ref}}(y_l\|x)}\right)$ | Eliminates 4-model PPO reward-model instability; filter synthetic data with external deterministic verifiers to avoid **Model Collapse**. |
| **MCP Remote Auth & A2A** | MCP `Streamable HTTP` + OAuth 2.1 + **RFC 9728** (`/.well-known/oauth-protected-resource`); A2A **`/.well-known/agent-card.json`** | **MCP** = agent ↔ tools/resources/prompts; **A2A** = opaque agent ↔ agent task delegation. Use dynamic `tool_search` past `~20–30` tools. |
| **Text-to-SQL & Cascading** | `SELECT`/`WITH` allow-list + `LIMIT <= 500` + RLS; `fast → frontier` router | Never execute raw LLM SQL without AST/read-only gating; cascade `75%–85%` of easy queries to small models and route offline jobs to `50%`-off Batch APIs. |

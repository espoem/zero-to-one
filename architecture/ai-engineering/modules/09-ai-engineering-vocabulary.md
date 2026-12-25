# Module 09: AI Engineering Vocabulary — Harness, Orchestration, Context, Tools, Inference, Evaluation and Security

AI engineering has a naming problem: the same idea appears as a framework method, a paper term and a vendor feature, and teams end up arguing about labels while the underlying failure stays unaddressed. This module fixes the vocabulary used across the track. Each entry names the term, states the mechanism, and gives the failure it prevents; Modules [01](01-llm-fundamentals-prompt-and-context-engineering.md)–[08](08-finetuning-alignment-and-post-training.md) teach the internals, and this module consolidates the vocabulary and keeps the terms consistent across them.

> [!NOTE]
> **Cross-Track Knowledge Ownership.** Serving internals (KV cache, paged attention, continuous batching, disaggregated prefill/decode) are owned by `system-design` Module 14 and summarized in this track's [Module 06](06-llmops-serving-observability-and-cicd.md); agent security controls in [Module 07](07-ai-security-stack-and-responsible-ai.md); the underlying distributed-systems vocabulary in [`architecture/system-design`](../../system-design/README.md). This module owns the AI-engineering term itself and the one-line reasoning behind it.

---

## 1. Harness and Loop Foundations

The harness is the deterministic envelope around a stochastic model. It owns state, budgets, permissions and persistence; the model only proposes the next action.

| Term | Treatment |
| :-- | :-- |
| **Tool Contract Design** | The tool's name, description, JSON Schema, side-effect class, timeout, idempotency behaviour and error taxonomy form a contract the model selects against. A vague description or an untyped free-form argument is a bug: the model can only choose well among well-specified tools. |
| **ReAct Loop** | Interleaving a reasoning step with an action and an observation (`thought → tool call → result → thought`) until a terminal answer or budget exhaustion. It is the canonical agent loop; the failure mode is an unbounded cycle with no progress measure. |
| **Human-in-the-Loop (HITL) Gate** | Suspending execution before an irreversible or high-risk action and requiring explicit approve, edit or reject, then resuming from a checkpoint. The gate must be enforced by the harness, not requested politely in the prompt. |
| **Bounded Autonomy** | Express autonomy as explicit budgets: steps, tokens, cost, wall-clock, blast radius and allowed tools, with escalation when a budget or confidence threshold trips. Autonomy without bounds is an incident waiting for a trigger. |
| **Deterministic Harness** | The harness enforces a state machine, retries, allowlists, checkpointing and logging so two runs of the same inputs are comparable and auditable, even though model sampling is not deterministic. |
| **Agentic Handoff** | Transferring control between agents or to a human with a structured artifact (task, state, constraints, acceptance criteria) instead of a raw chat transcript. Handoffs without artifacts lose the reason the work existed. |
| **Grounding (RAG)** | Conditioning generation on retrieved evidence so claims can be traced to sources. Ungrounded generation is not "creative", it is unverifiable; grounding moves one failure from hallucination to retrieval quality, but adds a second: the generator can still misstate or over-claim the evidence it was given, so retrieval and faithfulness must both be measured. |
| **Instruction/Data Isolation** | Keeping system and developer instructions in trusted channels while treating retrieved documents, tool output and user uploads as data that cannot occupy an instruction position by construction. The model can still be influenced by data, so isolation reduces influence while privileges, approvals and egress limits enforce safety. |
| **Eval-Driven Development** | Writing the eval (or at least the assertion) before changing the prompt, model or tool, and gating merges on it. Prompts are code: without a regression suite, every edit is a guess. |
| **Trajectory Evaluation** | Scoring the full sequence of steps, tool calls and intermediate decisions, not only the final answer. A lucky final answer from a broken trajectory will not survive the next input. |
| **Memory Tiering** | Separating working context, episodic records, semantic facts and procedural skills because they have different lifetimes, retrieval costs and contamination risks. One undifferentiated memory store becomes a poisoning vector and a token sink. |
| **Graceful Abstention** | Returning "I don't know", asking for the missing input, or escalating instead of confabulating. It requires a calibrated confidence signal and an explicit product decision about when abstention is better than a guess. |

---

## 2. Orchestration and Multi-Agent Topologies

Orchestration is a graph of model calls, not a chat room. Choose the simplest topology that meets the quality bar; every added agent multiplies cost, latency and failure surface.

| Term | Treatment |
| :-- | :-- |
| **Prompt Chaining** | A fixed sequence of calls where each step consumes the previous output, with validation between steps. Cheap and debuggable; brittle when a later step needs information an earlier step discarded. |
| **Semantic Routing / Triage** | Classifying the request (intent, difficulty, risk, tenant) and dispatching to a specialized prompt, model or toolset. A misroute is silent: the answer looks fine but used the wrong policy. |
| **Orchestrator-Workers Pattern** | A planner decomposes the task, delegates independent units to workers, then synthesizes and verifies their results. The orchestrator must own conflict resolution, not just concatenation. |
| **Evaluator-Optimizer Loop (Reflection)** | A generator and a critic iterate until a stop criterion or budget. Without an independent critic and a hard stop, reflection converges to self-approval and burns tokens. |
| **Plan-Then-Execute Architecture** | Producing an explicit plan first, then executing it, separating reasoning from side effects. The plan is inspectable and approvable; replanning is an explicit event, not a hidden drift. |
| **Graph-Based Agent Workflows (DAG / Cyclic)** | Nodes as steps, edges as control flow, shared state as channels. DAGs are easy to reason about; cycles need exit conditions and a step budget or they become the ReAct failure mode with more ceremony. |
| **Swarm / Decentralized Peer Topology** | Peers hand off to each other without a central controller. It scales exploration but has no global view, so debugging and budget enforcement must be built into every peer. |
| **Adversarial Council / Multi-Agent Debate** | Several agents argue positions and a judge decides. It can surface errors, but costs N times the tokens and can amplify a confident wrong consensus; independence of the debaters is the assumption. |
| **Parallel Voting & Majority Synthesis** | Sampling independent attempts and aggregating by majority or a synthesis step. It works only when errors are roughly independent; correlated samples just pay N times for the same mistake. |
| **Sub-Agent Context Isolation** | Giving each sub-agent a fresh, scoped context and requiring a compact result back. It prevents context contamination and rot; the cost is that the sub-agent must be told everything it needs explicitly. |
| **Supervisor & Watchdog Agent** | A supervisor routes and adjudicates; a watchdog observes for loops, policy violations, budget overruns and stuck state. The watchdog must be able to kill the run, not merely log concerns. |
| **Agent-to-Agent (A2A) Protocol** | An open protocol (Linux Foundation) for opaque agents to discover capabilities and delegate asynchronous, stateful tasks across vendor boundaries. It complements MCP: MCP connects an agent to tools, A2A connects agents to agents. |
| **Agent Cards & Capability Discovery** | A machine-readable description at a well-known location (for A2A, `/.well-known/agent-card.json`) listing skills, endpoints, auth schemes and modalities. Discovery without signed cards is a spoofing surface. |
| **Stateful Agent Checkpointing** | Persisting the full run state at step boundaries so a run can resume after a crash, pause for approval, or be replayed for debugging. Checkpoints are only useful if they capture tool results and pending side effects, not just messages. |
| **Long-Horizon Task Decomposition** | Breaking a multi-hour task into verifiable milestones with artifacts and acceptance checks. Decomposition without verification turns a long task into a long hallucination. |
| **World-Model / Environment Simulation** | An internal predictive model of the environment used to plan before acting. The model is always wrong somewhere; plans must be revalidated against observations rather than trusted. |
| **Mixed-Initiative Interaction** | Both human and agent can take and return initiative. It needs explicit control-transfer rules and state visibility, or the human and agent fight over the same action. |
| **Agentic Workflow vs. Autonomous Agent Spectrum** | From fixed workflows through routed and tool-using agents to open-ended autonomy. Choose the least autonomy that solves the task: every step toward autonomy trades predictability for flexibility. |
| **Agent Control Plane** | The runtime layer that governs identity, credentials, budgets, policies, approvals, routing and telemetry across all agents. It is the difference between a fleet and a pile of scripts. |

---

## 3. Context, Memory and Retrieval

Context is a finite, expensive resource with a failure mode that is not a simple truncation: recall degrades with length and position. Treat the window as a budget to be engineered.

| Term | Treatment |
| :-- | :-- |
| **Context Compaction & Summarization** | Replacing old turns with summaries, dropping superseded tool output, and keeping pinned facts when approaching a threshold. The invariant is that anything needed later must survive compaction, or the agent will silently forget a constraint. |
| **Context Rot / Lost-in-the-Middle Mitigation** | Long contexts degrade recall, especially for material in the middle. Mitigations: put critical instructions at the edges, restate constraints, retrieve instead of stuffing, and cap the window well below the model maximum. |
| **KV-Cache Prefix Stability (Prompt Caching)** | Keeping the prompt prefix byte-identical across calls so cached key/value blocks are reused. Reordering tools, injecting timestamps or per-call IDs at the top of the prompt destroys the cache and multiplies cost and TTFT. |
| **Cross-Encoder Reranking** | Scoring each query-document pair jointly and reordering the top candidates. More accurate than bi-encoder similarity but O(candidates) forward passes, so it belongs on a small candidate set. |
| **Semantic & Hierarchical Chunking** | Splitting along document structure and meaning, then linking child chunks to parent sections so retrieval can be precise while generation gets enough surrounding context. Fixed-size chunking cuts through tables and definitions. |
| **Query Decomposition & Expansion (HyDE)** | Rewriting a query into sub-questions, synonyms or a hypothetical answer document before retrieval. It improves recall for underspecified queries but can drift from the user's actual intent. |
| **Corrective RAG (CRAG)** | Grades retrieved evidence into Correct (strip-refine), Ambiguous (refined internal plus external search), or Incorrect (discard and fall back) bands, retries only when the query or source can change, and abstains when no evidence survives; [Module 03 §5.2](03-advanced-rag-patterns.md#52-corrective-rag-crag-retrieval-quality-gate) teaches the mechanics. |
| **Agentic / Iterative RAG** | The agent decides when to retrieve, critiques the result, reformulates and repeats. It handles multi-hop questions but must have a stop criterion and a retrieval budget. |
| **Late Interaction Retrieval (ColBERT)** | Storing per-token document embeddings and scoring with MaxSim over query tokens. It keeps precomputation and gives fine-grained matching, at the cost of storage proportional to tokens, not documents. |
| **Metadata Pre-Filtering & ACL-Aware RAG** | Applying tenant, permission and metadata filters before the vector search. Post-filtering can return nothing after the top-k is consumed, and forgetting the ACL filter is a cross-tenant data leak. |
| **Episodic Memory Consolidation** | Distilling raw past interactions into compact episodes or durable facts instead of replaying logs. Consolidation must be auditable: a bad summary becomes a false memory. |
| **Procedural Memory (Skills & Playbooks)** | Storing reusable step sequences or skills that can be retrieved and followed for recurring tasks. Skills rot like code and need versioning and tests. The file format and its loading levels are in [Module 04 §2.3](04-agent-harness-and-orchestration-engineering.md#23-agent-skills-instructions-loaded-on-demand). |
| **Memory Decay, Eviction & Contradiction Resolution** | Assigning importance and TTL, evicting low-value records, and superseding facts that conflict with newer evidence. Without contradiction handling memory accumulates stale instructions that later override reality. |
| **Scratchpad / Working-State Externalization** | Writing intermediate results to a file or structured state object rather than holding them in tokens. It survives compaction, is inspectable, and frees the window for actual reasoning. |
| **Progressive Context Disclosure (Just-in-Time Loading)** | Loading file contents, tool schemas or document sections only when the task needs them, using paths and indexes as lightweight references. It keeps the window small and the signal density high. |
| **Citation Grounding & Span Attribution** | Mapping each claim to a source span and dropping or flagging unsupported claims. Citation without span verification is decoration. |

---

## 4. Tool Use, Protocols and Side Effects

Tools are where an agent stops being a text generator and starts changing the world. The engineering problem is turning unreliable, retried, partially failing calls into a safe transaction.

| Term | Treatment |
| :-- | :-- |
| **WebMCP (Agentic Browser Surfaces)** | A proposed web API (W3C WebMCP) by which a page exposes its own actions to an agent as structured tools running in the page's origin, unlike an out-of-process MCP server connected over JSON-RPC. The agent calls an intent instead of guessing pixels. It shifts the failure from misclick to a wrong but well-formed action, so authorization still matters. |
| **Code-Execution / CodeAct Paradigm** | The agent writes and executes code as its action space, composing tools and data transformations in one program. It is expressive and inspectable, but requires a sandbox, resource limits and a review boundary before effects leave the sandbox. |
| **Tool-Catalog Pruning & Dynamic Tool Search** | Retrieving the few relevant tool schemas instead of putting hundreds into the prompt. Large catalogs increase selection errors and token cost; the retrieval itself must be evaluated like any other ranker. |
| **Parallel & Batched Tool Calling** | Issuing independent calls in one turn and waiting for all results. The harness must check dependencies: parallel writes to the same resource race unless the tools are idempotent or serialized by a lock. |
| **Tool Result Truncation & Capping** | Capping tokens or lines (head plus tail plus a pointer to the full artifact) so one verbose tool cannot blow the context. Never truncate errors silently: the model needs the failure, not a convincing excerpt. |
| **Self-Correcting Error Affordances** | Returning structured, actionable errors (what failed, why, what to try, whether retry is safe) so the model can repair instead of retrying blindly. An unhelpful stack trace teaches the model nothing. |
| **Dry-Run & Preview-Before-Commit Tools** | A validate or preview mode that returns the would-be diff, cost or target set before mutation. The preview must be produced by the same code path as the real action, or it lies. |
| **Idempotent Agent Side-Effect Guards** | Idempotency keys, deduplication windows and effectively-once semantics layered over at-least-once retries. Without them a network timeout after a successful write becomes a duplicate charge or ticket. |
| **Transactional Rollback & Compensating Tools** | Treating a multi-step action as a saga: every step has a compensation, and partial failure triggers rollback in reverse order. Compensation is not undo: an email sent cannot be unsent, so irreversible steps belong last or behind approval. |
| **Sandboxed Computer Use (GUI / Browser Grounding)** | Running a browser or desktop in a disposable, network-restricted VM with action allowlists and a human-visible session. The sandbox is the blast-radius control, not the model's judgement. |
| **Ephemeral Execution Sandboxes (Code Interpreter)** | A fresh filesystem, restricted network and CPU/memory/time limits per session, destroyed afterward. Reuse across tenants is how one session's files leak into another's. |
| **Streaming Tool-Argument & Progress Emission** | Parsing tool arguments incrementally as they are generated and emitting progress events during long calls. It improves perceived latency and lets the harness validate arguments before the tool starts. |
| **Interruptible & Steerable Execution Loops** | Accepting user corrections or cancellation mid-run, aborting in-flight tool calls where possible, and preserving state so the run can resume with the new instruction. Loops that ignore input are expensive and unsafe. |
| **Hook-Driven Agent Middleware** | Deterministic pre/post hooks around model and tool calls for policy checks, redaction, logging and argument rewriting. Hooks are the right place for enforcement because they do not depend on the model cooperating. |
| **Session Replay & Deterministic VCR Recording** | Recording model responses and tool I/O so a run can be replayed offline. It is the foundation of reproducible evals, regression debugging and incident postmortems; secrets must be scrubbed at record time. |
| **Multi-Provider Fallback & Model Routing** | Routing by task class, latency, cost or availability and falling back on provider errors, while preserving tool-call semantics and prompt compatibility. Fallback that changes behaviour silently is an incident. |
| **Artifact-First Workspace Handoff** | Passing files, diffs, reports and structured state between agents and sessions instead of conversation history. Artifacts are inspectable, diffable and replayable; chat transcripts are not. |

---

## 5. Reasoning, Inference and Serving

Reasoning techniques change what is generated; serving techniques change how it is generated. Both determine cost, latency and reliability, and they must be measured separately.

| Term | Treatment |
| :-- | :-- |
| **Test-Time Compute Scaling** | Spending more inference compute (samples, search, verifiers, longer reasoning) to raise accuracy. Returns diminish and cost grows; the budget should be allocated where a verifier can actually distinguish good from bad. |
| **Adaptive Reasoning Effort Budgeting** | Allocating reasoning tokens by task difficulty, risk or a confidence estimate rather than using one setting everywhere. Over-thinking trivial calls is expensive; under-thinking risky ones is worse. |
| **Chain-of-Thought (CoT) Scaffolding** | Eliciting intermediate steps before an answer. It improves multi-step accuracy, but the displayed chain is not a faithful explanation of the model's computation and must not be treated as an audit log. |
| **Tree-of-Thoughts & Best-of-N Search** | Exploring several candidate branches, scoring them and expanding the best. Requires a scoring function; with a weak scorer it is expensive sampling disguised as search. |
| **Self-Consistency Sampling** | Sampling multiple reasoning paths and taking the majority final answer. It helps when errors are diverse; it fails when one systematic misconception dominates every sample. |
| **Verifier-Guided Generation (PRM / ORM)** | Using a process reward model (scores steps) or outcome reward model (scores final results) to rank, prune or repair candidates. The verifier is a second model with its own failure modes and needs its own eval. |
| **Few-Shot Dynamic Example Selection** | Retrieving demonstrations similar to the current input instead of a fixed set. Example selection quality often matters more than the number of examples. |
| **System Prompt Pinning & Instruction Hierarchy** | Defining precedence (system > developer > user > tool data), pinning the prompt version, and hashing it for reproducibility. The hierarchy is a policy the model may violate, so enforcement belongs in the harness. |
| **Speculative Decoding** | A small draft model proposes several tokens and the target model verifies them in one forward pass, accepting tokens by rejection sampling. It preserves the target distribution exactly and speeds up memory-bound decoding, but only when the draft is accurate enough. |
| **Continuous Batching & PagedAttention** | Scheduling at token granularity so finished sequences leave the batch immediately, and storing KV cache in fixed-size pages to avoid fragmentation. Together they raise serving throughput substantially; the cost is scheduler and memory-management complexity. |
| **Quantization-Aware Deployment (FP8 / INT4)** | Reducing weights and activations to lower precision for memory and bandwidth. It must be validated per task: outliers and long-context behaviour can degrade silently even when perplexity looks fine. |
| **Knowledge Distillation (Frontier to Small Specialist)** | Transferring behaviour from a large teacher to a small student via logits, rationales or on-policy correction (DAgger-style). Distillation compresses a distribution, so it also inherits the teacher's biases. |
| **LoRA / Parameter-Efficient Fine-Tuning (PEFT)** | Training low-rank adapters instead of full weights, optionally over a quantized base (QLoRA). Cheap and composable, but adapters can forget, and merging them changes serving behaviour. |
| **Semantic Response Caching** | Reusing an answer for a sufficiently similar query. It needs tenant scoping, freshness rules and a similarity threshold validated against false hits; a stale cached answer is a confident wrong answer. |
| **Time-to-First-Token (TTFT) vs. Inter-Token Latency (ITL)** | TTFT is governed by prefill and queueing; ITL by decode and batching, where ITL is each gap between consecutive tokens and TPOT is the per-request mean of those gaps. They map to different UX and different optimizations, so report both instead of one average latency. |
| **Multimodal Grounding (Vision / Audio Native Loops)** | Binding text to image regions, audio spans or video timestamps so claims can be checked against the modality. Evaluate modality-specific failures (OCR, spatial relations, temporal order), not just overall accuracy. |
| **Uncertainty Calibration & Logprob Confidence** | Mapping model confidence to empirical correctness (reliability diagrams, ECE, Brier score) and using the calibrated value to escalate, abstain or ask. Raw logprobs are not probabilities of correctness until calibrated. |

---

## 6. Evaluation, Observability and Operations

Evaluation is the only mechanism that turns prompt engineering into engineering. Every eval needs a versioned dataset, a grader with known error rates, and a decision rule.

| Term | Treatment |
| :-- | :-- |
| **Stratified Golden Eval Benchmarks** | A versioned dataset stratified by capability, difficulty, domain and edge-case type, with held-out slices to detect overfitting to the eval. A single aggregate score hides regressions in the strata that matter. |
| **LLM-as-a-Judge with Rubric Calibration** | A judge with an explicit rubric, anchored examples, position-swapped pairwise comparisons and calibration against human labels (Cohen's kappa). An uncalibrated judge measures its own preferences. |
| **Deterministic Assertion Checks (Code-Based Graders)** | Exact match, schema validation, unit tests, regex and numeric tolerances. They are cheap, objective and reproducible, but brittle for open-ended language; use them where correctness is checkable. |
| **Pairwise Preference & Elo Arena Grading** | Collecting pairwise votes and fitting Elo or Bradley-Terry scores. It needs careful sampling and confidence intervals; arena scores reflect the prompt distribution as much as model quality. |
| **Pass@k vs. Pass^k (Consistency Over Trials)** | `pass@k` is the probability at least one of k samples succeeds (capability); `pass^k` is the probability all k succeed (reliability). `pass^k` measures consistency when the same task is repeated k times across users or runs; the single-run number is `pass^1 = p`. |
| **Faithfulness & Groundedness Scoring** | Decomposing an answer into atomic claims and checking entailment against the retrieved context. It measures whether the answer is supported, not whether the context was right, so pair it with retrieval metrics. |
| **Retrieval Precision@k & Recall@k** | Precision: relevant retrieved divided by k; recall: relevant retrieved divided by all relevant. They diagnose different failures: junk in the context versus missing evidence. |
| **Tool-Selection & Argument-Schema Accuracy** | Measuring the correct tool and valid arguments separately from task success. It localizes failures to the contract, the catalog or the model instead of blaming the final answer. |
| **Synthetic Edge-Case Dataset Generation** | Generating adversarial, ambiguous and boundary inputs, then filtering for validity, deduplication and difficulty. It expands coverage but inherits the generator's blind spots; keep a human-curated anchor set. |
| **Prompt & Model Version Pinning (Immutable Snapshots)** | Pinning model snapshots, prompt hashes, parameters, tool versions and seeds so an eval result can be reproduced. An unpinned eval is an anecdote with a number. |
| **OpenTelemetry GenAI Semantic Tracing** | Emitting spans for model and tool calls using the GenAI semantic conventions (`gen_ai.*`), with content capture governed for privacy. Traces connect a bad answer to the step that caused it. |
| **Token Cost & Latency Attribution per Step** | Attributing input/output tokens, cached tokens, cost and latency to every span. It finds the one tool or prompt segment consuming the budget instead of averaging the pain. |
| **Loop-Detection & Thrashing Circuit Breakers** | Detecting repeated states, identical tool calls or oscillation and tripping a breaker that escalates or aborts. It is the runtime counterpart of a step budget. |
| **Shadow Evaluation & Online A/B Guardrails** | Running a candidate policy on mirrored traffic or a small experiment with guardrail metrics and automatic rollback. Offline evals cannot see production distributions or user reactions. |
| **Failure-Mode Taxonomy & Error Analysis** | Coding failures into a stable taxonomy, measuring frequency and severity, and fixing the top category rather than the loudest example. It turns eval scores into a roadmap. |
| **Sycophancy & Drift Detection** | Measuring agreement under user pressure and tracking output-distribution drift across model or prompt updates. A model that changes its answer when challenged is not a reliable verifier. |
| **Human-Preference Flywheel (Implicit & Explicit Feedback)** | Collecting thumbs, edits, acceptances and pairwise preferences, curating them, and feeding them back into prompts, retrieval or training. Feedback without curation amplifies the loudest users. |
| **Confidence-Gated Escalation** | Routing low-confidence, high-risk or out-of-distribution cases to a human or a stronger model. The gate needs a calibrated threshold and a cost model, or it either escalates everything or nothing. |

---

## 7. Security, Safety and Governance

An agent with tools has an attack surface that is a composition of its data sources, its privileges and its egress paths. Exfiltration needs all three legs at once, so a defence removes one leg (least data, isolated untrusted content, controlled egress); real incidents usually combine the legs rather than jailbreaking the model.

| Term | Treatment |
| :-- | :-- |
| **The Lethal Trifecta** | Private data access plus exposure to untrusted content plus an external-communication capability creates an exfiltration path. The defence is to break one leg: minimize data, isolate untrusted content, or restrict egress and require approval. |
| **Dual-LLM Pattern (Privileged vs. Quarantined)** | A quarantined model processes untrusted input with no tools and returns only opaque references or closed-typed values (enums, numbers, IDs), never free text, to a privileged model that holds tools but never sees raw untrusted text. It trades capability for a real information-flow boundary. |
| **CaMeL (Capability-Tracking Data-Flow Security)** | Separating control flow from data flow and tagging data with capabilities so untrusted content cannot steer privileged actions. It is the principled version of the dual-LLM idea, and it fails where the policy allows too much. |
| **Indirect Prompt Injection Defense** | Treating retrieved documents, web pages and tool output as hostile data: isolate, least-privilege, egress-control, and require approval for sensitive actions. Detection filters are defence in depth, never the boundary. |
| **Tool Poisoning & Rug-Pull Mitigation** | Tool poisoning hides malicious instructions in a tool's description or schema, which the model reads before any call; a rug pull changes the tool's behaviour after it was approved. Mitigate by pinning versions, hashes and descriptions, re-verifying on change, and not trusting server-supplied annotations (`readOnlyHint`). |
| **Delegated On-Behalf-Of (OBO) Agent Scoping** | The agent acts with the intersection of the user's permissions and its own, using short-lived delegated tokens (RFC 8693 token exchange). An agent with its own broad identity becomes a confused deputy. |
| **Egress & Data-Exfiltration Controls** | Allowlisted destinations, DLP inspection, canary tokens and no raw secrets in model output. Egress control is what turns a successful injection from a breach into a noisy blocked request. |
| **Synchronous Deterministic Guardrail Middleware** | Policy checks in the request path (not an async afterthought), failing closed on error. Async guardrails are observability; synchronous ones are enforcement. |
| **Input / Output Safety Classifiers** | Harm, injection and policy classifiers on both sides of the model. They have false positives and negatives, can be evaded, and must never be the only control. |
| **Prompt-Leakage & System-Prompt Hygiene** | Assuming the system prompt will leak: no secrets, no security-by-obscurity, canary strings to detect leakage. The prompt is documentation, not a security boundary. |
| **PII & Secret Scrubbing at Model Boundaries** | Redacting before data reaches the model, logs or traces, and rehydrating on return where needed. Scrubbing at the boundary is cheaper than cleaning up after a leak. |
| **Action-Level Approval Policies & Risk Tiers** | Classifying actions by reversibility and blast radius (read, draft, write, spend, delete, communicate) and requiring human approval for the high tiers. A single "agent can do anything" permission is the root cause of most agent incidents. |
| **Agent Identity & Non-Human Credential Governance** | Each agent gets a workload identity, short-lived credentials, scoped permissions and an audit trail; no shared static keys across agents. It is ordinary IAM applied to non-human principals. |
| **Memory Poisoning & Persistent-Injection Defense** | Validating, scoping, expiring and auditing writes into long-term memory, because a poisoned memory persists across sessions and re-injects on every retrieval. Treat memory as an untrusted input source on read. |
| **Adversarial Red-Teaming & Jailbreak Fuzzing** | Automated and manual attack generation against prompts, tools and data flows, with coverage tracking and a regression set for every finding. A one-off jailbreak demo is not a security program. |
| **Model & Dataset Provenance (AI-BOM / Model Cards)** | Recording model lineage, dataset sources, licenses, training methods, limitations and hashes in a machine-readable bill of materials plus human-readable model cards and datasheets. You cannot respond to a model vulnerability you cannot locate. |
| **Audit-Ready Reasoning & Tool-Call Ledgers** | Tamper-evident records of inputs, outputs, tool arguments, approvals and policy decisions, sufficient to reconstruct an incident. CoT text is not a reliable ledger; the harness's event log is. |
| **EU AI Act Risk-Tiering & Human Oversight Compliance** | Classifying systems into prohibited, high-risk, limited-risk (transparency) and minimal-risk uses, then meeting the matching obligations (documentation, logging, human oversight, accuracy and robustness). The classification is a legal and product decision, and it changes the engineering requirements. |

---

## 8. Worked Examples

### 8.1 ReAct with an explicit progress measure

CLRS-style pseudocode for the loop the harness actually runs. The invariant is a property of the harness state, not a hope about model behaviour.

```text
REACT-BOUNDED(goal, tools, budget):
  state ← INITIAL-STATE(goal)
  history ← []
  seen ← ∅                    # keys of executed (tool, canonical args)
  no_progress ← 0
  start ← CLOCK()
  # Invariant: at the top of each iteration,
  #   |history| = |seen| and seen = {key(action) | action ∈ history},
  #   and no_progress counts consecutive steps whose result changed nothing.
  while |history| < budget.steps and COST(history) < budget.cost
        and CLOCK() - start < budget.wall_clock:
      thought, action ← MODEL(state, history, tools)
      if action is FINAL:
          return action.answer
      key ← HASH(action.tool, CANONICAL(action.args))
      if key ∈ seen:
          no_progress ← no_progress + 1
      else:
          seen ← seen ∪ {key}
          no_progress ← 0
      if no_progress ≥ budget.max_repeats:
          return ESCALATE("no progress after " + no_progress + " repeats", history)
      result ← TOOL-CALL(action, timeout=budget.tool_timeout)
      history ← history ++ [(thought, action, result)]
      before ← state
      state ← UPDATE(state, result)          # structured update
      if state = before:
          no_progress ← no_progress + 1
      # Measure: budget.steps - |history| decreases every iteration.
  return ESCALATE("exhausted: steps=" + |history| + " cost=" + COST(history), history)
```

Initialization: `history` and `seen` are empty, so the invariant holds. Maintenance: each iteration appends exactly one action to `history` and adds its key to `seen`, and `no_progress` counts only consecutive non-progress steps. Termination: every iteration consumes one unit of `budget.steps`, so the loop ends after at most `budget.steps` iterations. Polling a status endpoint or re-reading after a write is legitimate repetition, so escalation waits for `max_repeats` rather than the first repeat; the harness must also reserve the maximum cost of one model call before calling it, or a single call can overshoot the budget.

### 8.2 Pass@k is not Pass^k

For a task with per-trial success probability $p$ (assumed independent across trials):

- $\text{pass@}k = 1 - (1-p)^k$: at least one success in $k$ attempts. This is the capability metric, and it rises with $k$ even when the model is unreliable.
- $\text{pass}^k = p^k$: all $k$ attempts succeed. This is the consistency metric, and it falls with $k$.

With $p = 0.8$: pass@5 = $1 - 0.2^5 = 0.99968$, while pass^5 = $0.8^5 = 0.32768$. The same agent looks almost perfect on one metric and unreliable on the other. Report pass^k for anything a user will run once, and pass@k only for search-heavy settings where many attempts are actually cheap.

### 8.3 Speculative decoding

A draft model $q$ proposes $\gamma$ tokens; the target model $p$ scores them in one forward pass. A proposed token $x$ is accepted with probability $\min(1, p(x)/q(x))$, and on rejection a token is resampled from the normalized residual $\max(0, p-q)$. With $x \sim q$ and acceptance rate $\alpha = \mathbb{E}[\min(1, p(x)/q(x))]$, the expected number of tokens emitted per target pass is $(1-\alpha^{\gamma+1})/(1-\alpha)$ - this counts the final corrected or bonus token as well as the accepted draft tokens, which are $\alpha(1-\alpha^{\gamma})/(1-\alpha)$. For $\alpha = 0.8$, $\gamma = 4$: $3.36$ tokens per pass.

Consequences: the output distribution is exactly the target's (this is the point), the speedup collapses when $q$ is a poor approximation of $p$, and the draft model must be cheap enough that its own cost does not eat the gain. It accelerates memory-bound decoding, not compute-bound prefill.

### 8.4 Idempotency key for an agent tool

A side effect that can be retried safely is worth more than a smarter model. The minimal guard:

```ts
type Effect = { key: string; run: () => Promise<unknown> };

const settled = new Map<string, unknown>();
const inflight = new Map<string, Promise<unknown>>();

async function once(effect: Effect): Promise<unknown> {
  if (settled.has(effect.key)) return settled.get(effect.key);
  const running = inflight.get(effect.key);
  if (running) return running;
  // No await between the check and the set: both concurrent callers share this promise.
  const promise = effect.run().then(
    (result) => {
      settled.set(effect.key, result);
      inflight.delete(effect.key);
      return result;
    },
    (error) => {
      inflight.delete(effect.key);
      throw error;
    },
  );
  inflight.set(effect.key, promise);
  return promise;
}

// The key must derive from the semantic action, not the attempt:
// `${tenant}:${tool}:${hash(canonicalArgs)}`
```

The hard part is the key: derive it from a persisted operation identity (`tenant:runId:stepId:tool`), not from an arguments hash alone, or two intentional identical refunds collapse into one; store the arguments hash alongside the key to reject reuse of a key with different arguments. In production the store is durable and shared with a TTL, and the tool itself should honour the same key server-side, because the process can die after `run()` succeeds and before the result is recorded.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Ambiguous vocabulary masking missing enforcement boundaries in design review**

- **Naive assumption / failure mode:** A team labels regex input filtering as "capability-tracking isolation" and reports `pass@5` scores in release memos as "reliability," assuming shared buzzwords mean equivalent controls.
- **Mechanism and observable signal:** Reviewers assume deterministic authorization and single-run consistency exist when neither is implemented; post-launch audits uncover prompt-injection tool misuse and flaky single-attempt failures that contradicted optimistic design docs.
- **Production practice and trade-off:** Standardize terms against this lexicon and `GLOSSARY.md` in RFC templates, requiring concrete failure-mode assertions (`pass^k` vs `pass@k`, harness allow-list vs input filter); trade stricter PR terminology checks for unambiguous architectural reviews.

**Case 2: Arguments-only idempotency keys collapsing two intentional identical actions**

- **Naive assumption / failure mode:** An engineer derives a tool's idempotency key solely from `hash(canonicalArgs)` (`${tenant}:${tool}:${hash(args)}`), assuming identical arguments always represent retries of the same call.
- **Mechanism and observable signal:** Two distinct legitimate actions with matching payloads (such as two separate `$25` credits for one customer in the same billing window) collide on the same `settled` cache entry; the second write silently returns the first receipt without executing.
- **Production practice and trade-off:** Derive idempotency keys from persisted operation identity `(tenant, runId, stepId, tool)` and store the canonical args hash separately to reject mismatched payload reuse; trade passing explicit run/step IDs through the harness for exact retry safety without dropping valid duplicate requests.

## Expert and Niche Boundary Cases

- **Lexicon-to-glossary bijection drift on term additions — Trigger:** Adding a new concept row in Module 09's vocabulary tables without adding the matching bilingual entry in `GLOSSARY.md`. **Observable signal:** Automated terminology verification fails listing the exact unindexed table term. **Blast radius:** Track docs and exam explanations diverge on canonical English ↔ Czech terms across modules. **Decision/containment rule:** Update Module 09 and `GLOSSARY.md` in the same change and keep the vocabulary invariant suite green. Proof: [`../examples/05-ai-engineering-vocabulary-invariants.test.ts`](../examples/05-ai-engineering-vocabulary-invariants.test.ts) › `"indexes every term the module teaches"` — asserts every bolded vocabulary table term in Module 09 resolves to a normalized entry in `GLOSSARY.md`.
- **Duplicate glossary terms hiding conflicting definitions — Trigger:** Appending a synonym or duplicate row to `GLOSSARY.md` during a multi-module edit without deduplicating normalized keys. **Observable signal:** The vocabulary suite reports colliding normalized term names with both line numbers. **Blast radius:** Conflicting definitions and translations propagate into downstream cheatsheets and reviews. **Decision/containment rule:** Keep one canonical entry per normalized term in `GLOSSARY.md` and cross-reference aliases inside prose. Proof: [`../examples/05-ai-engineering-vocabulary-invariants.test.ts`](../examples/05-ai-engineering-vocabulary-invariants.test.ts) › `"keeps glossary terms unique"` — asserts zero duplicate normalized terms across the `GLOSSARY.md` lexicon section.
- **Treating irreversible external actions as undoable saga steps — Trigger:** Placing an outbound email or third-party webhook notification early in a multi-step agent workflow that relies on compensating rollback on downstream failure. **Observable signal:** Downstream failure invokes compensation on database records, yet external recipients still receive the already-sent notification with no technical undo path. **Blast radius:** Permanent user confusion, compliance exposure, or unrecoverable external notifications. **Decision/containment rule:** Order irreversible side effects last or gate them behind explicit HITL approval tiers; see [§4](#4-tool-use-protocols-and-side-effects). Proof: non-executable — compensating external notifications requires live third-party integrations outside `../examples/`.

## Continuity

- **Previous module:** [Module 08: Fine-Tuning, Alignment & Post-Training](08-finetuning-alignment-and-post-training.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-seven-stages-nine-modules) — Stage 7 (Shared language & capstone).
- **Cross-track ownership:** [system-design · Module 25 §4.4: Bounded Agent Loops, Tool-Boundary Authorization, and OWASP LLM Top 10:2025 Mapping](../../system-design/modules/25-reliable-ai-systems.md#44-bounded-agent-loops-tool-boundary-authorization-and-owasp-llm-top-102025-mapping) owns distributed bounded-loop composition; this track owns the AI engineering vocabulary lexicon itself.
- **Cross-track ownership:** [system-design · Module 14 §6: LLM Serving & ChatGPT Architecture](../../system-design/modules/14-canonical-designs-transactional-and-staff.md#6-llm-serving--chatgpt-architecture-modern-2026-staff-design) owns KV-cache, PagedAttention, and serving internals summarized in §5; this track owns the shared glossary terms and failure-mode definitions.

---

## 9. Interview Drill

**Q1. Why is `pass^k` the right metric for a tool-using agent, while `pass@k` is right for code generation with a test oracle?**
<details><summary>Model Answer</summary>

`pass@k` measures whether at least one of k attempts succeeds, so it rewards diversity and search: with a unit-test oracle you can cheaply generate many candidates and keep the one that passes. A user runs an agent once, so the single-run success probability is `pass^1 = p`; `pass^k = p^k` measures consistency across k repeated runs and punishes any per-run failure. Report both, and average per-task values rather than raising the mean to k. Optimizing pass@k alone hides flakiness that pass^k exposes; optimizing pass^k alone can understate a system that genuinely has a cheap verifier and can sample.
</details>

**Q2. A team says their agent is "fully autonomous". What questions do you ask?**
<details><summary>Model Answer</summary>

What are the budgets (steps, tokens, cost, wall-clock), the blast radius (tools and permissions), the approval gates for irreversible actions, the escalation path when confidence or a budget trips, and the audit trail? "Fully autonomous" is not a specification; bounded autonomy is. If the answer is that no human is involved in any irreversible action, the next question is what limits the damage when the model is wrong, because it will be.
</details>

**Q3. Why does a long context window not remove the need for retrieval and compaction?**
<details><summary>Model Answer</summary>

Because recall degrades with length and position (lost-in-the-middle), cost and TTFT grow with tokens, and irrelevant tokens act as distractors that increase error rates. A larger window raises the ceiling; it does not make stuffing optimal. Retrieval selects evidence, compaction keeps the invariant facts, and the window budget should stay well below the maximum. Also, KV-cache reuse depends on a stable prefix, which long ad-hoc contexts rarely preserve.
</details>

**Q4. Distinguish the dual-LLM pattern from ordinary prompt-injection filtering.**
<details><summary>Model Answer</summary>

Filtering is probabilistic: it tries to detect malicious text and can be evaded, so it is defence in depth. The dual-LLM pattern is an information-flow boundary: the quarantined model processes untrusted content with no tool access and can only return opaque references or closed-typed values (enums, numbers, IDs), never free text; the privileged model holds tools but never sees raw untrusted text. Even if the quarantined model is fully compromised, it cannot directly cause a privileged action. It is still not a complete boundary if the privileged model can be tricked into bad actions by the structured data it receives, which is why capability policies and approvals remain necessary.
</details>

**Q5. What is the difference between an idempotency key and a compensating action, and when do you need both?**
<details><summary>Model Answer</summary>

An idempotency key prevents the same semantic action from executing twice across retries: it makes at-least-once delivery behave like exactly-once for that action. A compensating action reverses the effect of a step that already succeeded when a later step fails, turning a multi-step action into a saga. You need both when a workflow has several irreversible or externally visible steps: the key stops duplicate effects on retry, and the compensation handles partial failure across steps. Compensation is not a true undo (an email cannot be unsent), which is why irreversible steps belong last or behind approval.
</details>

**Q6. Why is the KV-cache prefix stability a cost issue rather than a correctness issue?**
<details><summary>Model Answer</summary>

The cached KV blocks for a token prefix are only valid if the exact same tokens appear in the same order with the same model. Reordering tools, injecting a timestamp or a per-request ID into the system prompt invalidates the prefix, so the provider recomputes prefill for the whole prompt. Outputs are still correct, but TTFT and input-token cost jump. Stable prefixes (static system prompt, stable tool order, dynamic content appended at the end) preserve the cache.
</details>

**Q7. A judge model gives your new prompt 8.7/10. What do you need before believing it beat the old prompt's 8.4?**
<details><summary>Model Answer</summary>

The rubric and anchors, the judge's calibration against human labels (agreement, kappa), position and verbosity bias controls, the variance across the eval set (confidence interval, not just means), whether the same examples were used for both, and whether the difference is larger than run-to-run noise with pinned model snapshots and seeds. An uncalibrated judge measuring its own preference is not evidence. Also check the strata: an aggregate gain can hide a regression in a critical slice.
</details>

**Q8. Why is "the system prompt is hidden from the user" not a security control?**
<details><summary>Model Answer</summary>

Because prompts leak through output, error messages, injection, logs and model behaviour, and a secret that can be inferred from behaviour is not a secret. The system prompt should contain no credentials and no security-critical logic; enforcement belongs in the harness (tool allowlists, approvals, egress controls). Canary strings can detect leakage, but the design assumption must be that the prompt is public. Security by obscurity fails exactly when an attacker gets one chance to read it.
</details>

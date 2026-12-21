# AI Engineering Study Path

This page is the navigation layer for the AI Engineering track. It gives one ordered route, optional role-based routes, and concrete checkpoints so a reader can move from "I have heard these terms" to "I can design, evaluate, defend, and debug this system". The README lists the long-lived prerequisites. Stage 4 introduces the LLM-gateway taxonomy in M06 §2; the guarded-cache and bulkhead mechanisms live in [`system-design` M25 §4](../system-design/modules/25-reliable-ai-systems.md#4-gated-ai-architecture-layers-admission-control-semantic-caching-resilience-and-bounded-agents) and the prefix-cache/KV mechanics in [`M14 §6`](../system-design/modules/14-canonical-designs-transactional-and-staff.md#6-llm-serving--chatgpt-architecture-modern-2026-staff-design), best visited with Stage 5.

## 1. Ordered Route: Seven Stages, Nine Modules

```mermaid
flowchart LR
  S1["1<br/>Foundations & contracts<br/>M01"] --> S2["2<br/>Grounding & retrieval<br/>M02-M03"]
  S2 --> S3["3<br/>Agent runtime<br/>M04"]
  S3 --> S4["4<br/>Measurement & release<br/>M05-M06"]
  S4 --> S5["5<br/>Security & cost<br/>M07 + SD M25"]
  S5 --> S6["6<br/>Adaptation & selection<br/>M08"]
  S6 --> S7["7<br/>Shared language & capstone<br/>M09 + proofs"]
```

Use each module's Interview Drill as the self-check. Test suites are worked proofs and regression checks to read and re-run; they are not a diagnostic of what you personally know.

| Stage | Read | You should be able to explain | Checkpoint proof to read and run |
| :-: | :-- | :-- | :-- |
| 1. Foundations & contracts | [Module 01](modules/01-llm-fundamentals-prompt-and-context-engineering.md) | Tokens, sampling, context budgeting, structured outputs, function-calling contracts | Complete Module 01 Interview Drill; start [`examples/01-rag-hybrid-and-eval.test.ts`](examples/01-rag-hybrid-and-eval.test.ts) when you reach retrieval |
| 2. Grounding & retrieval | [Module 02](modules/02-rag-pipeline-and-vector-retrieval.md), [Module 03](modules/03-advanced-rag-patterns.md) | RAG lifecycle, hybrid search, reranking, GraphRAG, CRAG gate, when to abstain | Complete M02/M03 drills; read [`examples/01-rag-hybrid-and-eval.test.ts`](examples/01-rag-hybrid-and-eval.test.ts) and [`examples/06-production-patterns-and-invariants.test.ts`](examples/06-production-patterns-and-invariants.test.ts) |
| 3. Agent runtime & orchestration | [Module 04](modules/04-agent-harness-and-orchestration-engineering.md) | Harness invariants, tool contracts, MCP, memory tiers, evaluator-optimizer | Complete M04 drill; read [`examples/02-agent-harness-and-metrics.test.ts`](examples/02-agent-harness-and-metrics.test.ts) and [`examples/06-production-patterns-and-invariants.test.ts`](examples/06-production-patterns-and-invariants.test.ts) |
| 4. Measurement & release | [Module 05](modules/05-agent-metrics-evaluations-and-benchmarking.md), [Module 06](modules/06-llmops-serving-observability-and-cicd.md) | Metrics, judge calibration, detection sensitivity, gateways, OTel, eval gates | Complete M05/M06 drills; read [`examples/02-agent-harness-and-metrics.test.ts`](examples/02-agent-harness-and-metrics.test.ts) and [`examples/06-production-patterns-and-invariants.test.ts`](examples/06-production-patterns-and-invariants.test.ts) |
| 5. Security & cost composition | [Module 07](modules/07-ai-security-stack-and-responsible-ai.md), [`system-design` M25](../system-design/modules/25-reliable-ai-systems.md) | Threat boundaries, injection isolation, tool authorization, cost and cache invariants | Complete M07 drill; read [`examples/03-ai-security-guardrails.test.ts`](examples/03-ai-security-guardrails.test.ts) and [`examples/06-production-patterns-and-invariants.test.ts`](examples/06-production-patterns-and-invariants.test.ts) |
| 6. Adaptation & model selection | [Module 08](modules/08-finetuning-alignment-and-post-training.md) | Prompt vs RAG vs fine-tune, LoRA/QLoRA, alignment, forgetting, distillation | Complete M08 drill; read [`examples/04-finetuning-a2a-routing-and-sql.test.ts`](examples/04-finetuning-a2a-routing-and-sql.test.ts) |
| 7. Shared language & capstone | [Module 09](modules/09-ai-engineering-vocabulary.md) | Precise definitions, trade-offs, interview defence, system boundary communication | Complete Module 09 drill and [`exams/ai-engineering.md`](exams/ai-engineering.md) timed mock; all six suites in [`examples/`](examples/) pass with `mise exec -- npm test` from this track |

## 2. Routes by Job to Be Done

A single linear order serves first-pass study; real work is multi-dimensional. Pick the route that matches the task in front of you and follow its contextual cross-links.

| Route | Start here | Then read | Deliverable / defence |
| :-- | :-- | :-- | :-- |
| **Build a grounded assistant** | [M01](modules/01-llm-fundamentals-prompt-and-context-engineering.md) → [M02](modules/02-rag-pipeline-and-vector-retrieval.md) | [M03](modules/03-advanced-rag-patterns.md) retrieval gate → [M04](modules/04-agent-harness-and-orchestration-engineering.md) bounded loop → [M05](modules/05-agent-metrics-evaluations-and-benchmarking.md) evals | Architecture sketch with retrieval metrics, citation policy, and abstention path |
| **Build an agent that acts** | [M04](modules/04-agent-harness-and-orchestration-engineering.md) → [M09](modules/09-ai-engineering-vocabulary.md) tools/memory | [M07](modules/07-ai-security-stack-and-responsible-ai.md) permission boundaries → [`system-design` M25](../system-design/modules/25-reliable-ai-systems.md) loop caps | Tool contract table, approval gates, step/cost budgets, replay trace |
| **Run LLMOps / reduce cost** | [M06](modules/06-llmops-serving-observability-and-cicd.md) → [`system-design` M25](../system-design/modules/25-reliable-ai-systems.md) | [M05](modules/05-agent-metrics-evaluations-and-benchmarking.md) detection sensitivity → [`examples/06`](examples/06-production-patterns-and-invariants.test.ts) | Gateway policy, cache predicate, routing slice, cost-per-task model |
| **Review security** | [M07](modules/07-ai-security-stack-and-responsible-ai.md) → [M09](modules/09-ai-engineering-vocabulary.md) security vocabulary | [`security-identity` M11](../security-identity/modules/11-web-and-api-vulnerability-classes.md) / [M13](../security-identity/modules/13-security-operations-and-detection.md) → [`system-design` M25](../system-design/modules/25-reliable-ai-systems.md) | Threat model, egress-path Validator Sandwich, incident evidence |
| **Interview / defend decisions** | [M09](modules/09-ai-engineering-vocabulary.md) vocabulary → [M03](modules/03-advanced-rag-patterns.md)/[M04](modules/04-agent-harness-and-orchestration-engineering.md)/[M05](modules/05-agent-metrics-evaluations-and-benchmarking.md)/[M06](modules/06-llmops-serving-observability-and-cicd.md) deltas | [`exams/README.md`](exams/README.md) and [`exams/ai-engineering.md`](exams/ai-engineering.md) | 75-question bank, timed mock, and crash-course route below |

### 2.1 Crash-Course Route (One Evening)

1. Read [Module 09](modules/09-ai-engineering-vocabulary.md) §8 worked examples and the [cheatsheet](CHEATSHEET.md) to acquire the shared language and formulas.
2. Use each module's Interview Drill as a self-check; open only the stages whose questions you cannot answer without notes.
3. Run `mise exec -- npm test` from this track and read the assertions as worked proofs of the formulas, gates, and invariants in the modules.
4. Answer the [timed mock](exams/ai-engineering.md) without opening `<details>`; mark every missed question by module, then revisit that module's Interview Drill.

## 3. Transparent Boundaries and Capabilities

| This track owns | Delegates to | Why the split exists |
| :-- | :-- | :-- |
| LLM fundamentals, prompt/context contracts, RAG, agents, MCP, evals, LLMOps, AI security stack, post-training selection | GPU KV-cache mechanics and inference serving ([`system-design` M14](../system-design/modules/14-canonical-designs-transactional-and-staff.md), [`ml-foundations` M05](../../algorithms/ml-foundations/modules/05-kv-cache-compression-and-inference-math.md)-[M06](../../algorithms/ml-foundations/modules/06-quantization-and-ml-monitoring.md)) | Serving hardware and model internals are distinct optimisation surfaces |
| AI application architecture selection and cost/quality trade-offs | General API gateway, rate limiter, bulkhead theory ([`networking` M13](../networking/modules/13-load-balancing-cdn-nat.md), [`system-design` M08 §5.3 (circuit-breaker composition)](../system-design/modules/08-rate-limiting-load-shedding-and-resilience.md#53-circuit-breaker-state-machine-and-probe-invariant)) | Reuse the owning theory instead of cloning rate-limiting prose |
| AI threat taxonomy and guardrail stack | Browser/API vulnerability mechanics, OAuth/OIDC, PKI ([`security-identity`](../security-identity/README.md)) | Security primitives need one canonical definition site |
| Vocabulary and interview framing for AI engineering | Mathematical proofs for ranking/fraud metrics ([`ml-foundations`](../../algorithms/ml-foundations/README.md)), queue/consistency theory ([`distributed-systems`](../distributed-systems/README.md)) | Metrics and distributed correctness keep one owner each |

## 4. Navigation Hygiene

- Keep prerequisites explicit: every module opens with cross-track ownership and closes with an Interview Drill.
- Use the seven-stage map for first-pass order, the role table for task routing, the module index for reference lookup, and the glossary for shared terminology.
- When a term is owned by another track, follow the cross-link rather than duplicating its definition here; question lists and roadmap images belong in research notes, not in new teaching modules.

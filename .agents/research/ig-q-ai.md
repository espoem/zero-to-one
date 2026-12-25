# Instagram queue: Models and Agents (sources 68–114)

## Method and scope

- Captured 2026-12-25 from the public post pages without signing in. Only optional cookies were declined, in the built-in browser, for the first post. The pages of all posts were then fetched as plain HTML with `curl` and a browser user agent, not one by one in the browser pane. Slide images were read with LiteParse OCR; thin or unclear images were viewed directly. No login wall or block appeared.
- Reels: only the caption and the poster image were captured. The video content is not known and is not claimed below.
- Comparison: module bodies of `architecture/ai-engineering` and `algorithms/ml-foundations` were searched by term and synonym, with cross-checks in `architecture/system-design` M25. A zero search hit was followed by a read of the nearest section.
- OCR is an extraction aid, not a primary source. Primary sources named below are still to be verified; none was fetched in this lane.

## Sources

| No. | Format | Captured | Topics | Disposition |
| :-: | :-- | :-: | :-- | :-- |
| 68 `DhIpdqYkxhR` | carousel, 10 | yes | Evaluation loop, test-set buckets, metrics by task, ROUGE and BLEU limits, code/judge/human graders, confusion matrix, bootstrap intervals, judge validation | Covered by AIE M05 §3–§4; gaps G5 and G6 |
| 70 `DhUj0vbH2pa` | carousel, 20 | yes | MCP 2026-07-28. Slides: roles, JSON-RPC, lifecycle, transports, tools, resources, prompts, elicitation, notifications, caching. Caption only: Python server, OAuth, injection, production | Covered by AIE M04 §3 and M07; gap G7. The slides end at topic 10, so the caption-only topics were not compared |
| 71 `DgcXob_ksyq` | carousel, 16 | yes | ML interview questions: fundamentals, regression, classification, clustering, metrics, preprocessing, networks, NLP, generative AI, MLOps | Covered by ML M01–M04 and M06; TF-IDF and BM25 by data-systems M03 §2; gap G13 |
| 73 `DhU5QQcB40r` | reel | caption and poster | Semantic cache, prompt cache, KV cache | Covered: AIE M01 §3, M06 §2; ML M05; system-design M25 |
| 77 `DhVXFUYT6RN` | reel | caption and poster | Nine RAG kinds: naive, advanced, hybrid, corrective, self, adaptive, graph, agentic, multimodal | Mostly covered by AIE M02–M03; gap G3 |
| 80 `DhVbFeiSbLy` | reel | caption and poster | One small network with no fix, L2, dropout, early stopping, input noise, more data | Covered for L2, dropout, early stopping and more data (ML M02, M03); gap G8 |
| 83 `DhIG7zztNJ1` | reel | caption and poster | Interview question "design RAG for your documents", answered with two pipelines | Covered: AIE M02 §1; rest of the video unknown |
| 86 `DhJkLzNNuax` | reel | caption and poster | Linear and logistic regression, k-NN, trees and ensembles, k-means, small network | Covered: ML M02–M03 |
| 87 `DhVQyZlsGad` | reel | caption and poster | Eight ways to reduce invented answers | Covered: AIE M01, M03 §5.2, M04 §5, M05; a separate self-check pass is within the evaluator–optimizer pattern (M04 §4.1.1) |
| 88 `DgjWRv8obXb` | 1 image | yes | Harness, memory and state, skills, RAG, MCP, evals, orchestration, multi-agent, A2A | Covered except skills; gap G1 |
| 90 `DhRzGeMkqRW` | carousel, 16 | yes | Notes on agentic AI and multi-agent systems: architecture, planning, tools, memory, coordination, patterns, frameworks, reliability, security | Covered by AIE M04, M05, M07; planning strategies are gap G4. The source 59 proposals in `ig-next-lane-b-59-61.md` (blackboard topology, message-failure taxonomy) are not visible in the modules on this branch |
| 92 `DgfugR3CLqT` | 1 image | yes | Fifteen RAG concepts from chunking to context precision and recall | Covered: AIE M02, M03, M05 §3 |
| 93 `DhUJ-19OIMR` | reel | caption and poster | Agent parts: model, planning (ReAct, plan-and-execute, reflection), orchestration, memory, tools, RAG, evals, guardrails, deployment | Covered except planning strategies; gap G4 |
| 95 `Dg1dzapiCAw` | carousel, 6 | yes | Injection defence, personal-data redaction, output validation, grounding checks, rate and cost limits | Covered: AIE M07, system-design M25 (validator sandwich, atomic cost admission, budget alert) |
| 98 `DhTWF_rADrc` | reel | caption and poster | Eight AI incident patterns: triage, containment, human escalation, rollback, policy violation, degradation, abuse, post-incident learning | Parts are covered (AIE M06 §4, M07, M04 §5); gap G2 |
| 99 `DhNlnzrn-fz` | carousel, 4 | yes | RAG from scratch: documents, retrieval, context, generation, evaluation, production | Covered: AIE M02, M03, M05, M06 |
| 100 `DhNVd2KPGjJ` | reel | caption and poster | Networks, tokens, embeddings, attention, LLM, chain of thought, fine-tuning, RAG, agents | Covered: ML M03–M04, AIE M01, M08 |
| 101 `DhSbsJRkltt` | carousel, 20 | yes | LangGraph interview questions: state, reducers, routing, ToolNode, checkpoints, memory, human review, streaming, subgraphs, supervisor, retries, testing | Core runtime covered by AIE M04 §4.2 and §5; gap G9 |
| 104 `DhPmxUyEhQK` | carousel, 10 | yes | When to use several agents, patterns, task brief, shared state, failure modes, proving the extra cost | Covered: AIE M04 §4, M05 (cost per successful task); gap G10 |
| 106 `DhSzv0Tn3tU` | carousel, 12 | yes | RAG cheat sheet: flow, chunking, hybrid search, prompts, RAG versus fine-tuning, evaluation | Covered: AIE M02, M03, M05, M08 §5 |
| 108 `DhUnLmgSLwJ` | reel | caption and poster | Ten agent ideas: loop, tools, planning, memory, context, workflow patterns, multi-agent, guardrails, evals, observability | Covered except planning strategies; gap G4 |
| 114 `Dgz8yFljbXm` | carousel, 20 | yes | 216 AI-engineer interview questions in 18 topics (questions only) | Almost all topics covered by the bank and modules; gaps G4, G11, G12. Do not copy questions |

## Ranked gaps

| Rank | Gap | Owner and place | Suggestion | Primary source to check |
| :-: | :-- | :-- | :-- | :-- |
| G1 | Agent skills (instructions on disk, loaded only when needed) are not taught; M04 names skills only as an MCP extension and as reusable functions, and nothing describes the format or the loading levels | AIE M04 §3.3–§3.4 (next to tool search and code execution); extend the procedural-memory entries of M09 and the glossary | Describe name and description as the always-loaded part, the body and files as loaded on demand, and the supply-chain risk of third-party skills. Cross-link M07 Layer 4. | Agent Skills specification (agentskills.io) and Anthropic skill documentation |
| G2 | No incident procedure for AI features: containment (disable agent or tool, revoke access), rollback of prompt, model and index, and turning the incident into a golden case | AIE M07 (after Layer 7), rollback link to M06 §4 | Add one short runbook with severity, containment switches and exit criteria. Reuse the existing closed-loop dataset rule. | NIST SP 800-61 Rev. 3; NIST AI 600-1 |
| G3 | Adaptive RAG (route by question difficulty between no retrieval, one pass and multi-step) is not named; Self-RAG appears only in the glossary | AIE M03 §5 | Add two rows to the pattern table with the cost trade-off and the misrouting failure. | Jeong et al., Adaptive-RAG (arXiv 2403.14403); Asai et al., Self-RAG (arXiv 2310.11511) |
| G4 | Planning strategies are not compared: ReAct is only in the vocabulary module, plan-and-execute and replanning are absent | AIE M04 §1.2 | Compare ReAct, plan-then-execute and replan on failure by model calls, recoverability and injection surface. | Yao et al., ReAct (arXiv 2210.03629); Wang et al., Plan-and-Solve (arXiv 2305.04091) |
| G5 | Text-overlap metrics (ROUGE, BLEU) and their failure are absent | AIE M05 §3 or §4 | Add a short paragraph with one fluent but wrong example that scores high and one correct paraphrase that scores low. | Lin 2004 (ROUGE); Papineni et al. 2002 (BLEU) |
| G6 | Golden-set composition lacks unanswerable and adversarial strata as a stated rule | AIE M05 §5 | State the buckets (common, edge, unanswerable, adversarial, past failures) and report each separately. Give no fixed percentages. | OpenAI or Anthropic evaluation guide; Rajpurkar et al., SQuAD 2.0 (arXiv 1806.03822) |
| G7 | MCP tool results: `outputSchema`, `structuredContent` and result content types are not taught; `isError` is | AIE M04 §3.2 | Add the output contract and when the client should validate it. | MCP specification 2026-07-28, Tools |
| G8 | Input noise and data augmentation as a regulariser is absent; there is no side-by-side run of the regularisers | ML M03 (regularisation list) with a small example | Add the noise-equals-penalty result and a deterministic comparison on one toy set. Publish only our own measured numbers. | Bishop 1995, Neural Computation 7(1) |
| G9 | LangGraph subgraphs, per-node retry policy and streaming modes are not covered | AIE M04 §4.2 | Add three bullets with the failure each one prevents. Keep the section short. | LangGraph documentation for the pinned version |
| G10 | No guidance for the task brief given to a subagent, or for a single-agent baseline before adding agents | AIE M04 §4.1 | Add a brief template (goal, reason, allowed tools, output shape, stop rule) and the rule to compare with one agent on the same suite. | Anthropic, "How we built our multi-agent research system" |
| G11 | Online comparison of a prompt or model change (shadow, A/B, guard metrics) is thin next to the offline gate | AIE M06 §4 | Add a short offline versus online paragraph and link system-design canary material. | Kohavi et al., Trustworthy Online Controlled Experiments |
| G12 | Parallel tool calls and long-running tools are barely covered | AIE M04 §2.1 | State ordering and pairing of parallel results, idempotency, and the handle-and-poll shape for slow tools. | Provider tool-use documentation; MCP extension for tasks |
| G13 | Classic text preprocessing (tokenisation, stemming, named entities) is not taught. Low priority | ML M03 (short note) | Add only what an interview needs and link the data-systems text-retrieval section. | Manning et al., Introduction to Information Retrieval |

## Earlier decisions

The out-of-scope register and the earlier scoping notes hold no decision against G1–G13.

## Out of scope

- Framework rankings, product lists, gated PDFs, comment offers and engagement text.
- Mail-in PDF versions of 70 and 101: not requested.
- Behavioural and project questions of source 114: not technical curriculum.

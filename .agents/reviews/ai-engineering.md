# Review: architecture/ai-engineering · mastery revitalization lane (Antigravity Helium) · 2026-12-20

## Produced

- Antigravity Helium lane completed the mastery layers, `STUDY-PATH.md`, 7 pseudocode markers, anchored 75 exam `Ref:` lines with official URLs and a complete 75-row scoring key, extracted libraries in `examples/lib/`, and TLA-ts specs (5 positive, 5 negative, faithful mutants) on `track/mastery-revitalization-2026-12`.
- Integrator confirmed scoped `proof-check`, `pseudocode-check`, `tla-check`, and `check-questions` pass.

## TLA-ts triage

- `examples/tla/03-corrective-rag-gate.tla.ts`, `04-bounded-agent-harness.tla.ts`, `04-evaluator-optimizer.tla.ts`, `04-mcp-mrtr-approval.tla.ts`, `06-tool-pair-compaction.tla.ts`: modeled state machines/protocols with seeded-bug negative specs.
- `examples/lib/01-rag-retrieval.ts`: tla: not applicable — pure retrieval scoring, rank-fusion, pre/post-filter array helpers, Ragas metric formulas, and n-gram overlap formulas (`rougeNRecall`, `modifiedPrecision`) with no finite state machine.
- `examples/lib/02-agent-harness.ts`: tla: not applicable — Node crypto adapter wrapping modeled `02-agent-harness-core.ts` plus pure percentile/metric aggregation.
- `examples/lib/03-ai-security.ts`: tla: not applicable — stateless text sanitizer, URL/tool policy predicate, single-pass binary scanners, and CycloneDX 1.7 schema validator.
- `examples/lib/04-finetuning-routing.ts`: tla: not applicable — pure VRAM/DPO math estimators, stateless card/challenge/SQL validators, and single-shot router/search helpers.
- `examples/lib/06-production-patterns.ts` (arithmetic helpers only): tla: not applicable — pure arithmetic cost, token-growth, statistical power, sample-ratio and per-stratum pass-rate estimators, plus the single-pass result mapping `toolBatchResults` / `runSequentialToolBatch`; stateful functions in the same file are modeled in `03-corrective-rag-gate`, `04-evaluator-optimizer`, and `06-tool-pair-compaction`.
- `examples/05-ai-engineering-vocabulary-invariants.test.ts`: tla: not applicable — static Markdown lexicon-to-glossary bijection check.
- `examples/python/test_mcp_python_realisations.py`: tla: not applicable — Python SDK/FastMCP/Pydantic pytest realisations (no TS state machine).

## Instagram queue, sources 65 to 115

Gaps come from `.agents/research/ig-q-ai.md`. Each gap was checked against the repository first, and all ten were real. The posts were not used as a source of facts.

| Gap | Sources | Resolution |
| :-- | :-- | :-- |
| G1 Agent skills | 88 | M04 §2.3 (format, three loading levels, failures, supply chain), one line in M07 Layer 4, link from M09, `Q-AIE-078`. Facts: agentskills.io specification, Claude documentation, MCP Skills extension |
| G2 Incident procedure | 98 | M07 Layer 7 (switches, severity levels, six steps, example, closing criteria), `Q-AIE-085`. Facts: NIST SP 800-61r3, NIST AI 600-1. The severity levels, the step table and the example are this track's adaptation |
| G3 Adaptive-RAG and Self-RAG | 77 | M03 §5 (two table rows and a comparison by time of decision), `Q-AIE-081`. The index of 17 patterns keeps its count |
| G4 Planning strategies | 90, 93, 108, 114 | M04 §1.2 (ReAct, plan-then-execute, replan on failure), `Q-AIE-076` |
| G5 ROUGE and BLEU | 68 | M05 §3, `Q-AIE-082`; tests in `examples/01-rag-hybrid-and-eval.test.ts` |
| G6 Golden set composition | 68 | M05 §5 (five strata, report per stratum), `Q-AIE-083`; tests `Golden set strata` in `examples/06-production-patterns-and-invariants.test.ts` |
| G7 Structured MCP results | 70 | M04 §3.2, `Q-AIE-079`; two pytest functions against SDK `2.4.0`. The text on `tools/list` order now says SHOULD, as in the specification |
| G10 Subagent brief and baseline | 104 | M04 §4.1.2, `Q-AIE-080`. `reason` and `stop` are additions of this track to the four parts of the Anthropic report |
| G11 Online comparison | 114 | M06 §4 (shadow, canary, A/B, early stopping, sample ratio), `Q-AIE-084`; tests `Sample ratio mismatch` |
| G12 Parallel and slow tool calls | 114 | M04 §2.1, `Q-AIE-077`; tests `Parallel tool-call batch` |

Not done here, by the assignment: G8, G9 and G13.

Findings outside this change:

- `.agents/OWNERSHIP.md` assigns text to this track that its modules do not contain. For M04 it lists the blackboard topology, message-failure handling and the cross-agent data-leak case. For M04 to M05 it lists the clean-start fingerprint, the judge unknown rate, and the recovery and loop rates. M05 §5 now teaches balanced cases, a reference solution and a clean start for each trial, but not these items.
- `security-identity` M13 §5 still teaches NIST SP 800-61r2, which revision 3 replaced in April 2025.

## Instagram sources 117 and 124 · 2026-12-26

- M08 §1.3: names for kinds of models, with the property that each one describes. The names come from the source, the content from the papers linked in the table.
- M04 §4.1.3: an agent team as files. Only the caption and the poster of 124 are known, so the content comes from the Claude Code documentation. The comparison of centralised, hierarchical and blackboard structures stays reserved.

## Retrieval scores, answer correctness and pilots · 2026-12-26

- M05 §3: what recall, precision, MRR, nDCG and Context Precision hide when a model reads the result; labels by source span; answer correctness. Weights and formula from Ragas `v0.4.4` (`docs/concepts/metrics/available_metrics/answer_correctness.md` and `src/ragas/metrics/collections/answer_correctness/metric.py`).
- M06 §4: from a pilot to daily use, with the limits of 50 cases. M02 §5.1: key of an embedding cache. M03 §5: the name RAG-Fusion.
- `Q-AIE-086` to `Q-AIE-089`.
- tla: not applicable — `08-retrieval-evaluation.ts` has pure functions without state.

## Tables before chunking and index synchronization · 2027-01-01

- M02 §4.2 and §4.3, with `examples/lib/09-table-rows.ts` and `examples/lib/10-index-sync.ts`. The numbered index in M03 pointed to old section numbers of M02 and is corrected.
- tla: not applicable — `09-table-rows.ts` is a pure function; `planIndexSync` is a pure comparison, and a property test stops the worker after every step and checks that the next run finishes.

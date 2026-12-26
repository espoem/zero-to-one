# Module 03: Advanced RAG Patterns

First-stage hybrid retrieval optimizes **recall** over millions of chunks in `< 20 ms`, but bi-encoders compress an entire passage into a single vector and treat queries literally. Production accuracy stalls unless retrieval addresses three structural limits: (1) single-vector compression loses fine token-level interactions (**Reranking** & **Small-to-Big**), (2) queries are underspecified or multi-hop (**Query Rewriting**, **Decomposition**, **HyDE**, **Agentic RAG**), and (3) dumping noisy top-20 chunks degrades synthesis (**Lost-in-the-Middle** & **Context Compression**, or global synthesis via **GraphRAG**).

### Numbered Index of the 17 Core & Advanced RAG Patterns

Combined across [Module 02](02-rag-pipeline-and-vector-retrieval.md) and this module (matching [`CHEATSHEET.md`](../CHEATSHEET.md#2-end-to-end-rag-pipeline--17-core-patterns)):

1. **Fixed / Recursive Chunking** (Module 02 §3)
2. **Structure-Aware Chunking** (Module 02 §3)
3. **Semantic Chunking** (Module 02 §3)
4. **Contextual Retrieval** (Module 02 §3.1)
5. **MRL Embeddings** (Module 02 §2)
6. **Metadata Pre-Filtering** (Module 02 §4)
7. **Post-Filter Selectivity Trap** (Module 02 §4)
8. **Filter Pushdown (HNSW)** (Module 02 §4)
9. **Hybrid Search + RRF** (Module 02 §5)
10. **Cross-Encoder Reranking** (§1 below)
11. **ColBERT Late Interaction (MaxSim)** (§1 below)
12. **Small-to-Big Retrieval** (§2 below)
13. **GraphRAG** (§3 below)
14. **Lost-in-the-Middle Context Compression** (§4 below)
15. **Query Rewriting & Decomposition** (§5 below)
16. **HyDE & Agentic RAG** (§5 below)
17. **Corrective RAG (CRAG)** (§5.2 below)

---

## 1. Two-Stage Reranking: Cross-Encoders & ColBERT Late Interaction

Bi-encoders score $q$ and $d$ independently ($O(1)$ dot product at query time), preventing query tokens from attending directly to document tokens. Two-stage retrieval preserves speed by retrieving top-`150` candidates via hybrid search and rescoring only those `150` down to top-`8–20`:

1. **Cross-Encoder Reranking**: Concatenates `[CLS] query [SEP] doc [SEP]` through full self-attention layers, outputting a calibrated relevance logit. Because every pair requires a forward pass, latency scales linearly with candidate count ($O(K)$ passes, typically `50–250 ms` for `100` chunks).
2. **ColBERT Late Interaction (MaxSim)** (Khattab & Zaharia, `arXiv:2004.12832`; v2 `arXiv:2112.01488`): Computes contextualized per-token vectors offline for documents ($E_d \in \mathbb{R}^{|d| \times d_{\text{tok}}}$) and scores query-document relevance via summed maximum inner products:

$$S(q, d) = \sum_{i \in q} \max_{j \in d} \left( E_{q_i} \cdot E_{d_j}^\top \right)$$

| Architecture | Query–Doc Token Interaction | Query-Time Compute | Storage Footprint | Best Role |
| :-- | :-- | :-- | :-- | :-- |
| **Dense Bi-Encoder** | None (single pooled vector) | Very low (ANN dot product) | `1×` vector per chunk | Stage 1 broad candidate generation |
| **ColBERT v2 (MaxSim)** | Token-level max similarity | Low–Moderate (matrix multiply) | High (`N_tok × 128` compressed) | Fast Stage 2 reranker or mid-scale primary index |
| **Cross-Encoder** | Full deep cross-attention | High ($K$ joint passes) | `0` extra index bytes | Precision Stage 2 filter (`top-150 → top-10`) |

---

## 2. Small-to-Big Retrieval: Parent-Document & Sentence-Window

Dense embeddings degrade when a `1,200`-token chunk covers four subtopics (mean pooling dilutes signal). **Small-to-Big Retrieval** separates the **unit of indexing** from the **unit of generation**:

- **Parent-Document Retrieval**: Index fine-grained child chunks (`128–256` tokens) storing `parent_id`; at retrieval time, deduplicate and fetch the full `1,024`-token parent section (or sibling table) for the LLM.
- **Sentence-Window Expansion**: Embed single sentences for razor-sharp matching, then inject $\pm W$ surrounding sentences (`W = 2–3`) before generation so pronouns and caveats remain intact.

---

## 3. GraphRAG: Entity Graphs, Leiden Communities & Global Queries

Vector similarity fails on **global sensemaking** questions (`"What are the top 5 recurring compliance risks across all 4,000 incident postmortems?"`) because no single chunk contains the aggregate answer. **GraphRAG** (Edge et al., [`arXiv:2404.16130`](https://arxiv.org/abs/2404.16130); Microsoft [`graphrag`](https://github.com/microsoft/graphrag) `3.3.0`, maintenance status `(unverified)`) solves global queries through hierarchical community summarization:

```mermaid
flowchart LR
  Docs["Source Documents"] --> Extract["LLM Entity & Relation Extraction"]
  Extract --> KG["Knowledge Graph (Entities + Edges)"]
  KG --> Leiden["Hierarchical Leiden Community Detection"]
  Leiden --> Sum["Offline Community Summaries (C0..Ck)"]
  Sum --> Map["Online Map: Score & Partial Answers"]
  Map --> Reduce["Reduce: Synthesize Global Response"]
```

- **Local Search**: Starts from query-matched entities and traverses 1–2 graph hops plus linked text units for multi-hop entity questions.
- **Global Search**: Runs parallel map-reduce across pre-generated **Leiden community summaries** at a chosen hierarchy level, trading high indexing LLM token cost for comprehensive corpus-wide synthesis.
- **Operational Trade-Off**: Full LLM entity extraction across large corpora incurs steep indexing spend and re-index churn; reserve GraphRAG for corpora dominated by cross-document multi-hop reasoning or global thematic synthesis, or adopt lighter-weight incremental graph updates.

---

## 4. Lost-in-the-Middle & Context Compression

Liu et al. (`arXiv:2307.03172`) demonstrated a U-shaped attention recall curve in long-context models: evidence placed at the **beginning** (primacy) and **end** (recency) of the retrieved context is utilized reliably, whereas relevant passages buried in the **middle** suffer sharp accuracy drops even well inside nominal window limits.

Two architectural defenses follow directly:

1. **U-Shaped Reordering**: Place top-1 and top-2 reranked passages at the start and end of `<retrieved_context>`, pushing lower-confidence passages to the center — or prune aggressively to the minimal sufficient set (`5–8` passages).
2. **Context Compression**: Apply extractive sentence-level filtering (cross-encoder sentence scorer) or token-level perplexity pruning (**LLMLingua**-style) to strip boilerplate and off-topic filler before feeding context to an expensive frontier generator.

---

## 5. Query Rewriting, Decomposition, HyDE & Agentic RAG

User queries in conversational apps are often ambiguous, terse, or multi-part. Transforming the query before hitting the index unlocks recall without altering stored documents:

| Pattern | Mechanism | Target Failure Mode | Latency / Cost Delta |
| :-- | :-- | :-- | :-- |
| **Coreference Rewriting** | Condenses chat history + `"How do I cancel it?"` into standalone `"How do I cancel Acme Pro annual billing?"` | Conversational pronouns fail stateless retrieval | `+1` fast LLM call (`~100–200 ms`) |
| **MultiQuery Expansion** | Generates `3–5` paraphrased sub-queries, runs parallel hybrid searches, merges via RRF. The combination is also called **RAG-Fusion** | Single phrasing misses domain synonyms | `3–5×` retrieval queries (parallelized) |
| **Step-Back Prompting** | Abstracts a specific question (`"Why did Pod X fail with 137?"`) to a higher-level principle (`"Kubernetes OOMKilled exit 137 causes"`) and retrieves both | Specific queries miss foundational troubleshooting docs | `+1` LLM call + parallel search |
| **Least-to-Most Decomposition** | Breaks multi-hop queries (`arXiv:2205.10625`) into ordered sub-questions where answer $i$ informs query $i+1$ | Multi-hop comparison/dependency questions | Sequential retrieval hops (`2–4×` latency) |
| **HyDE (Hypothetical Doc Embeddings)** | (Gao et al., `arXiv:2212.10496`) Prompts LLM to draft a hypothetical answer $z$, embeds $z$, and searches real corpus ($p(y\|x) \approx \sum_z p(y\|z) p(z\|x)$) | Zero-shot vocabulary mismatch between terse questions and formal technical prose | `+1` generation + embed; risk of hallucinated terms steering retrieval off-domain |
| **Agentic RAG** | (`arXiv:2501.09136`) Iterative `retrieve → reflect → refine` loop with tool-routing across vector/SQL/graph/web tools and Corrective RAG fallback | Ambiguous or low-confidence first-pass results | Unbounded unless wrapped in step/cost caps (Module 04) |
| **Adaptive-RAG** | (Jeong et al., `arXiv:2403.14403`) A small classifier reads the query **before** retrieval and picks a route: no retrieval, one retrieval step, or several steps | One fixed pipeline is wasteful for simple queries and too weak for multi-hop queries | `+1` small classifier call; saves retrieval on easy queries |
| **Self-RAG** | (Asai et al., `arXiv:2310.11511`) A model trained with reflection tokens decides **during** generation when to retrieve, and grades the passages and its own text | Retrieval on every query, and answers that the passages do not support | Needs a fine-tuned model; extra decoding for several candidate passages |

#### Who Decides, and When: Adaptive-RAG, Self-RAG, and CRAG

Three methods adapt retrieval, but the decision is made by a different component at a different time. CRAG ([§5.2](#52-corrective-rag-crag-retrieval-quality-gate)) grades documents **after** retrieval.

- **Adaptive-RAG** labels each query A (answer without retrieval), B (one step) or C (multi-step). The authors create training labels automatically: a query gets the simplest strategy that answered it correctly, and the remaining queries take the label from their dataset type (single-hop or multi-hop).
- **Self-RAG** adds four kinds of tokens to the vocabulary of the model. `Retrieve` says if a passage is needed, `ISREL` if the passage is relevant, `ISSUP` if the passage supports the text, and `ISUSE` how useful the answer is. An application can change the retrieval threshold at inference. A prompt that asks a normal model to "reflect" is not Self-RAG, because that model has no trained tokens and no calibrated threshold.

**Failure:** a router error is silent. If a multi-hop query gets label A, the model answers from its weights, fluently and without sources, and no retrieval metric records the problem. In the paper's confusion matrix, the classifier labelled about 31% of the multi-step queries as one-step, so treat the route as a prediction. Example: "What is our refund window for orders from resellers?" looks like a simple question, but the answer exists only in a private document.

**Controls:** log the route with each answer. Do not allow the no-retrieval route for questions about private or changing facts. Evaluate each route separately, and compare the router with the plain baseline that always retrieves once. When the evidence is weak after a B route, let the CRAG gate escalate instead of answering.

### 5.1 RAG over Structured Data (`Text-to-SQL`)

Vector retrieval cannot compute exact aggregations (`SUM`, `GROUP BY`, `COUNT DISTINCT`, date-windowed joins) over relational tables. **Text-to-SQL** bridges structured analytics through a four-stage bounded pipeline:

1. **Schema Linking**: Retrieve only the relevant tables, column descriptions, foreign-key join paths, and verified few-shot SQL examples (via hybrid search over a semantic catalog) instead of dumping a `500`-table DDL into the prompt.
2. **Read-Only Safety Gate**: Parse and validate generated SQL before execution: permit only single-statement `SELECT`/`WITH` queries, strip comments to block comment-smuggled DML (`/* ... */ DELETE`), reject stacked `;` statements and DDL/admin keywords, enforce a strict table allow-list, and inject or cap `LIMIT` (`<= 500`).
3. **Least-Privilege Execution**: Run against a read-only replica role with Row-Level Security (`RLS`) bound to the caller's `tenant_id` and a strict `statement_timeout` (`3–5 s`).
4. **Execution-Feedback Repair**: On SQL syntax or column errors, feed the sanitized database error message back to the model for at most `1–2` bounded repair attempts before abstaining. See [`examples/04-finetuning-a2a-routing-and-sql.test.ts`](../examples/04-finetuning-a2a-routing-and-sql.test.ts) for a deterministic Text-to-SQL read-only gate proof.

<!-- algorithm: VALIDATE_READ_ONLY_SQL lib=../examples/lib/04-finetuning-routing.ts#validateReadOnlySql -->

```text
VALIDATE_READ_ONLY_SQL(sql, allowed_tables, max_limit)
1  stripped ← STRIP_SQL_COMMENTS(sql).trim()
2  if stripped is empty: return REJECT("empty")
3  body ← REMOVE_SINGLE_TRAILING_SEMICOLON(stripped)
4  if ";" in body: return REJECT("stacked statement")
5  if body does not start with SELECT or WITH: return REJECT("non-read")
6  if FORBIDDEN_SQL_KEYWORDS matches body: return REJECT("forbidden keyword")
7  tables ← EXTRACT_FROM_AND_JOIN_TABLES(body)
8  if tables is empty: return REJECT("no allowed table")
9  for each t in tables
10     // invariant: all tables inspected before t are members of allowed_tables
11     if lower(t) ∉ allowed_tables: return REJECT("disallowed table")
12 if LIMIT n found in body:
13     return (n ≤ max_limit) ? ACCEPT(body) : REJECT("limit exceeded")
14 return ACCEPT(body + " LIMIT " + max_limit)
```

The invariant holds over every extracted `FROM`/`JOIN` identifier: any table outside `allowed_tables` triggers immediate rejection before execution, and combining comment stripping, single-statement enforcement, keyword blocking, and `LIMIT` capping guarantees only bounded single-statement reads pass the gate. Time and space complexity are $O(|S|)$ in SQL length $|S|$.

**Optimizations:** Pre-compiling the forbidden-keyword and table-extraction regular expressions reduces per-query validation overhead to microseconds, while keeping allow-lists in a hash set gives $O(1)$ table lookups; the trade-off of regex-based lexical gating over a full SQL AST parser is that complex CTE aliases, quoted identifiers, or dialect-specific functions still require defense-in-depth enforcement via a read-only database role, RLS, and `statement_timeout`. Implemented in [`examples/lib/04-finetuning-routing.ts`](../examples/lib/04-finetuning-routing.ts) (`validateReadOnlySql`).

### 5.2 Corrective RAG (CRAG): Retrieval-Quality Gate

**Corrective RAG** (Yan et al., `arXiv:2401.15884`) separates evidence acquisition from answer generation with a retrieval evaluator that assigns each retrieved document a confidence score and maps it into three bands using upper and lower thresholds:

| Grade band | Grader signal | Action | Generation? |
| :-- | :-- | :-- | :-: |
| **Correct** | $\max_{d \in D} g(q,d) \ge \tau_{\text{high}}$ | **Knowledge-strip refinement**: decompose the high-confidence documents into knowledge strips, discard low-confidence strips, recompose the survivors, then generate from refined evidence and cite it | Yes, once |
| **Ambiguous** | $\tau_{\text{low}} \le \max_{d \in D} g(q,d) < \tau_{\text{high}}$ | Refine internal evidence at strip level and augment it with an external/fallback source (for example web search); deduplicate and grade the combined evidence, then generate from accepted combined evidence | Yes, once |
| **Incorrect** | $\max_{d \in D} g(q,d) < \tau_{\text{low}}$ (or the refined/combined set is empty) | Discard the internal retrieval, rewrite the query, and retrieve a fallback/external source within a bounded budget | No |

The three-way Correct/Ambiguous/Incorrect evaluation and the strip-refinement step are the paper's core moves; the threshold mapping is the paper's confidence-band mechanism, while abstaining with `INSUFFICIENT_EVIDENCE` after the retry budget is this track's production adaptation. Every grader call (document-level and strip-level) counts against the request's cost/latency budget. Successive retries must change the query or escalate the source so the candidate set can actually change; re-running the same query against the same index is a non-progress loop.

```mermaid
flowchart TD
  R["Retrieve candidates D"] --> Grade{"Evaluate g(q,d) into three bands"}
  Grade -->|"Correct: max >= tau_high"| RefC["Strip refinement: decompose, filter strips below threshold, recompose"]
  RefC --> RefCOK{"Refined evidence non-empty?"}
  RefCOK -->|"Yes"| Gen["Generate only from accepted/refined evidence + cite"]
  RefCOK -->|"No"| Budget{"Retry budget left and next query/source differs?"}
  Grade -->|"Ambiguous: tau_low <= max < tau_high"| RefA["Refine internal strips + retrieve external/fallback source"]
  RefA --> RefAOK{"Combined evidence non-empty?"}
  RefAOK -->|"Yes"| Gen
  RefAOK -->|"No"| Budget
  Grade -->|"Incorrect: max < tau_low"| Budget
  Budget -->|"Yes"| Retr["Rewrite query + retrieve next fallback source"] --> Grade
  Budget -->|"No"| Abs["Abstain: INSUFFICIENT_EVIDENCE (zero generation calls)"]
```

<!-- algorithm: CRAG lib=../examples/lib/06-production-patterns.ts#correctiveRagAnswer -->

```text
CRAG(q, primary, fallback_sources, grade, tau_high, tau_low, max_retries)
1  if tau_low > tau_high: error "tau_low must be <= tau_high"
2  for attempt ← 0 to max_retries
3      // invariant: attempt ≤ max_retries, zero generation calls have run, and every prior attempt yielded no surviving evidence >= tau_low
4      candidates ← (attempt == 0) ? primary : RETRIEVE(fallback_sources, q, attempt)
5      correct ← {d ∈ candidates : grade(q, d) ≥ tau_high}
6      if correct ≠ ∅:
7          refined ← REFINE_STRIPS(q, correct, grade, tau_high)
8          if refined ≠ ∅: return ANSWER(GENERATE(q, refined), cited=ids(refined))
9      ambiguous ← {d ∈ candidates : tau_low ≤ grade(q, d) < tau_high}
10     if ambiguous ≠ ∅:
11         refined_int ← REFINE_STRIPS(q, ambiguous, grade, tau_low)
12         ext ← {d ∈ RETRIEVE(fallback_sources, q, attempt) : grade(q, d) ≥ tau_low}
13         combined ← DEDUP(refined_int ∪ ext)
14         if combined ≠ ∅: return ANSWER(GENERATE(q, combined), cited=ids(combined))
15     if attempt == max_retries: break
16     q_next ← REWRITE(q, attempt)
17     if q_next.trim() == "" or q_next == q: break
18     q ← q_next
19 return ABSTAIN("INSUFFICIENT_EVIDENCE")
```

The loop invariant holds at the start of every attempt because returning an answer exits immediately after one generation call, while reaching the next iteration guarantees neither `correct` nor `ambiguous` produced surviving refined evidence; termination is bounded by `max_retries + 1` attempts and the no-progress rewrite check, ensuring zero generation calls on abstention. Time complexity is $O(R \cdot (|D| \cdot C_g + C_r))$ for $R = \mathit{maxRetries} + 1$, candidate count $|D|$, grader cost $C_g$, and rewrite/refine cost $C_r$; space complexity is $O(|D|)$.

**Optimizations:** Short-circuiting immediately on non-empty refined `Correct` evidence avoids fallback retrieval calls and saves external search latency/cost on high-confidence queries, while deduplicating `refined_internal ∪ external` prevents duplicate context tokens from inflating generation prefill; the trade-off is running an extra document-level grader pass on every attempt, so grader cost counts directly against the request latency and USD budget. Implemented in [`examples/lib/06-production-patterns.ts`](../examples/lib/06-production-patterns.ts) (`correctiveRagAnswer`).

The gate is cheap to test with fixed grader scores and fake retriever sequences: high-confidence primary evidence is strip-refined and generated once; an ambiguous band combines refined internal evidence with an external source; an incorrect primary falls back after a query rewrite; present-but-missing fallback evidence abstains with zero actual generation calls; `grade == tau_high` is accepted; and a multi-retry sequence changes the query on each hop. [`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) executes these branches plus the contract that citations are a subset of accepted evidence and abstention makes zero generation calls. CRAG belongs to the same family as **Agentic RAG** but is narrower: the evaluator decides whether evidence is good enough and may correct the retrieval path; it does not grant unrestricted tool autonomy.
---

## 6. Illustrative Composite Case Study: Diagnosing Silent RAG Failure Modes in a Technical Docs Copilot

_All figures and incident details in this scenario are synthetic teaching values, not benchmark results from a published deployment._

A developer-platform RAG copilot reported `0.89` synthetic answer fluency yet users downvoted `38%` of multi-step troubleshooting answers. Tracing failed queries revealed three compounding advanced-RAG failures:

1. **Middle-Context Dropoff**: Feeding `25` raw chunks (`~14k` tokens) pushed the critical Kubernetes RBAC snippet into chunk #13, which the generator ignored (**Lost-in-the-Middle**). Adding a Cross-Encoder reranker (`top-120 → top-6`) + U-shaped placement raised answer accuracy by `+19` points and cut input tokens by `72%`.
2. **Comparison Query Blindness**: Questions like `"Compare latency limits of Region A vs Region B"` retrieved only `Region A` chunks because top-$K$ saturated on one entity. Adding **Query Decomposition** split comparison queries into independent per-entity sub-searches fused prior to generation.
3. **HyDE Hallucination on Proprietary Flags**: Applying HyDE indiscriminately to internal CLI flags caused the synthetic document to invent plausible-sounding nonexistent flags (`--force-sync`), pulling wrong chunks; restricting HyDE exclusively to conceptual prose queries while routing CLI/error queries to BM25+RRF eliminated the regression.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Incremental GraphRAG edits leaving stale Leiden community summaries**

- **Naive assumption / failure mode:** Engineering updates or deletes source incident postmortems inside the document store and assumes GraphRAG global answers reflect the change immediately.
- **Mechanism and observable signal:** Global Search reads precomputed hierarchical Leiden community summaries (`C0..Ck`) rather than raw text units; until extraction and clustering re-run, map-reduce synthesis continues citing retracted findings while local vector search looks fresh.
- **Production practice and trade-off:** Stamp every community summary with its corpus snapshot version, expose freshness lag as a metric, and schedule batched community rebuilds (or fall back to local/hybrid search for time-sensitive queries); trade slightly stale global summaries between batch windows for tractable LLM indexing spend.

**Case 2: Unbounded query expansion saturating vector-store tail latency**

- **Naive assumption / failure mode:** Teams enable MultiQuery expansion (`5` LLM paraphrases per user prompt) plus parallel search across every endpoint to boost recall without capping fan-out concurrency.
- **Mechanism and observable signal:** Each incoming request multiplies vector-index and BM25 QPS by `5×` plus retry traffic; queue depths climb nonlinearly, p99 retrieval latency crosses request deadlines, and partial timeouts leave RRF fusing incomplete lists biased toward whichever retriever answered first.
- **Production practice and trade-off:** Apply fan-out budgets per query tier, propagate `AbortSignal` deadlines to every sub-query, and shed expansion gracefully back to a single hybrid query when index saturation trips; trade small recall headroom under load spikes for predictable tail latency and availability.

## Expert and Niche Boundary Cases

- **Ambiguous-band refinement returning zero surviving strips — Trigger:** Primary retrieval lands in the Ambiguous band (`tauLow <= score < tauHigh`), yet strip refinement filters out every internal strip and fallback retrieval scores below `tauLow`. **Observable signal:** `correctiveRagAnswer` yields `status: "abstained"`, `answerCalls === 0`, and zero cited IDs instead of passing ungraded external documents through. **Blast radius:** An unguarded fallback branch leaks irrelevant external text into the prompt and triggers groundedness regressions (bounded behavior is also modeled in `examples/tla/03-corrective-rag-gate.tla.ts`). **Decision/containment rule:** Filter external candidates against `tauLow` and require a non-empty surviving set before calling `generate`. Proof: [`../examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) › `"Ambiguous band refines internal strips and augments with external evidence"` — asserts both the surviving-strip combined citation list and that empty refinement with low fallback returns `status === 'abstained'` with `answerCalls === 0`.
- **Exact threshold boundary at `grade === tauHigh` — Trigger:** Top primary document scores exactly equal to `tauHigh` with `maxRetries = 0`. **Observable signal:** Strict `>` comparisons misclassify the document as Ambiguous and burn an unnecessary external fallback call; inclusive `>=` routes directly through strip refinement. **Blast radius:** Extra external retrieval cost and latency on boundary-calibrated corpora whenever scores quantize onto threshold boundaries. **Decision/containment rule:** Use inclusive `>= tauHigh` and `>= tauLow` thresholds and verify `tauLow <= tauHigh` eagerly. Proof: [`../examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) › `"boundary grade exactly equal to tauHigh is accepted through strip refinement"` — asserts a single primary doc scoring `0.8 === tauHigh` answers directly with `citedIds = ['p-0']` and no fallback.
- **Text-to-SQL comment smuggling and stacked DDL bypasses — Trigger:** Model-generated SQL hides `DELETE` behind `/* ... */` comments, appends `; DROP TABLE`, accesses unlisted tables, or requests `LIMIT 50000`. **Observable signal:** Naive prefix checks (`startsWith('SELECT')`) pass malicious payloads, whereas comment-stripping, semicolon rejection, allow-list verification, and `LIMIT` clamping block them before reaching the database. **Blast radius:** Data destruction, cross-table PII exposure, or full-table scan saturation on read replicas. **Decision/containment rule:** Pair the read-only validation gate with a least-privilege read-only DB role, tenant RLS, and `statement_timeout`. Proof: [`../examples/04-finetuning-a2a-routing-and-sql.test.ts`](../examples/04-finetuning-a2a-routing-and-sql.test.ts) › `"enforces Text-to-SQL read-only allow-lists and blocks DML, stacked queries, and comment smuggling"` — asserts `LIMIT 200` injection on valid reads and rejection of stacked `DROP`, comment-smuggled `DELETE`, unlisted `payroll_secrets`, and `LIMIT 50000`.
- **ColBERT per-token matrix memory blowup on long chunks — Trigger:** Indexing verbose documents (`1,000+` tokens per chunk) with ColBERT late interaction instead of compressed short child passages. **Observable signal:** Index RAM/disk footprint scales linearly with total tokens (`N_tok × 128`), exhausting node memory long before bi-encoder document limits. **Blast radius:** OOM crashes during index load and degraded MaxSim cache locality under high concurrency. **Decision/containment rule:** Restrict ColBERT to short child chunks or use it solely as a Stage 2 reranker over bounded hybrid candidates; see [§1](#1-two-stage-reranking-cross-encoders--colbert-late-interaction). Proof: non-executable — ColBERT token-matrix RAM benchmarking requires a late-interaction index engine outside `../examples/`.

## Continuity

- **Previous module:** [Module 02: RAG Pipeline & Vector Retrieval](02-rag-pipeline-and-vector-retrieval.md)
- **Next module:** [Module 04: Agent Harness & Orchestration Engineering](04-agent-harness-and-orchestration-engineering.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-seven-stages-nine-modules) — Stage 2 (Grounding & retrieval).
- **Cross-track ownership:** [data-systems · Module 03 §4: Vector Search and Approximate Nearest Neighbors (ANN)](../../data-systems/modules/03-indexing-theory-and-vector-search.md#4-vector-search-and-approximate-nearest-neighbors-ann) owns underlying ANN index structures; this track adds two-stage reranking, GraphRAG, Small-to-Big, HyDE, and CRAG retrieval gating.
- **Cross-track ownership:** [system-design · Module 25 §2: The Validator Sandwich Pattern](../../system-design/modules/25-reliable-ai-systems.md#2-the-validator-sandwich-pattern-deterministic-brackets-around-probabilistic-inference) owns deterministic egress validation; this track adds Corrective RAG evidence-band grading and Text-to-SQL read-only gates.

---

## Interview Drill

### Question 1: Compare Cross-Encoder reranking and ColBERT MaxSim late interaction on latency, memory, and accuracy.

<details><summary>Answer</summary>

Cross-Encoders run full joint self-attention across `[query; doc]`, achieving the highest interaction fidelity at the cost of $O(K)$ forward passes at query time (`50–250 ms` for `100` candidates) and zero extra index storage. ColBERT precomputes per-token document embeddings offline and computes $S(q,d) = \sum_{i \in q} \max_{j \in d} E_{q_i} \cdot E_{d_j}^\top$, delivering near-cross-encoder accuracy at much lower query latency in exchange for storing per-token vector matrices.

</details>

### Question 2: Why does Small-to-Big (Parent-Document) retrieval improve both recall and generation quality?

<details><summary>Answer</summary>

Embedding small child spans (`128–256` tokens) avoids semantic dilution across multiple subtopics, producing sharp similarity signals for retrieval. Expanding matched children back to their `1,024+`-token parent section at generation time restores surrounding definitions, tables, and caveats so the LLM does not hallucinate missing context.

</details>

### Question 3: When should an engineering team build GraphRAG instead of relying on hybrid vector + BM25 search?

<details><summary>Answer</summary>

Hybrid vector + BM25 excels at localized fact lookup, but fails at global sensemaking queries requiring aggregation across an entire corpus (e.g., dominant themes across thousands of reports) and dense multi-hop entity joins. GraphRAG extracts entities into a knowledge graph, clusters them into hierarchical Leiden communities, and answers global queries via map-reduce over precomputed community summaries, justifying its higher indexing cost on those workloads.

</details>

### Question 4: How does the "Lost-in-the-Middle" phenomenon influence RAG prompt layout and context compression?

<details><summary>Answer</summary>

Empirical studies (`arXiv:2307.03172`) show LLMs attend most strongly to the beginning and end of long context inputs while missing facts placed in the middle. Teams mitigate this by reranking aggressively to `5–8` high-signal passages, compressing out irrelevant sentences, and ordering the highest-scoring evidence at the start and end of the retrieved context block.

</details>

### Question 5: When does HyDE hurt retrieval quality instead of helping?

<details><summary>Answer</summary>

HyDE bridges vocabulary gaps on conceptual natural-language queries by embedding a synthetic answer, but on proprietary APIs, exact error codes, or recent internal releases missing from pretraining weights, the synthetic document fabricates non-existent identifiers and steers dense retrieval toward false-positive neighbors. In those domains, lexical BM25 + RRF without HyDE outperforms.

</details>

### Question 6: In Corrective RAG, what happens in the Ambiguous grade band and why is a binary threshold gate an incomplete description?

<details><summary>Answer</summary>

The paper's evaluator labels retrieval as **Correct**, **Ambiguous**, or **Incorrect**. Correct evidence is decomposed into knowledge strips, low-confidence strips are filtered out, and the survivors are recomposed before generation; Ambiguous evidence combines refined internal evidence with external search; Incorrect evidence is discarded and the query is rewritten toward an external/fallback source. A single-pass binary `grade >= tau` gate collapses the bands and loses strip refinement and ambiguous augmentation. Upper/lower thresholds map the evaluator confidence to the three bands; retries must change the query or source, and abstention after the budget is a production adaptation, not a free pass to loop forever.

- Ref: [modules/03-advanced-rag-patterns.md](03-advanced-rag-patterns.md#52-corrective-rag-crag-retrieval-quality-gate), https://arxiv.org/abs/2401.15884

</details>

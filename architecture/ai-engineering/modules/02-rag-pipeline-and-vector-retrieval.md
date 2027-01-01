# Module 02: RAG Pipeline & Vector Retrieval

Retrieval-Augmented Generation (RAG) decouples **reasoning** (parametric transformer weights) from **mutable factual knowledge** (external non-parametric indexes). Production RAG failures rarely stem from the generator LLM; they originate upstream in blind chunking, mismatched embedding spaces, post-filter recall collapse, or lexical blind spots on exact identifiers.

> [!NOTE]
> **Cross-Track Ownership.** Core inverted-index codecs, Okapi BM25 storage mechanics, HNSW graph construction, IVF centroids, and vector quantization math belong to [`data-systems` Module 03](../../data-systems/modules/03-indexing-theory-and-vector-search.md). This module owns the end-to-end RAG pipeline, embedding model geometry (including Matryoshka Representation Learning), chunking strategies, Contextual Retrieval, metadata filtering trade-offs, and Hybrid Search with Reciprocal Rank Fusion (RRF).

![End-to-End RAG Pipeline Architecture](../assets/rag-pipeline-animated.svg)

---

## 1. End-to-End RAG Pipeline Lifecycle

A production RAG architecture splits cleanly into an asynchronous **Offline Indexing Plane** and a latency-bounded **Online Query Plane**:

```
Ingest ─▶ Chunk (+Contextual Prefix) ─▶ Embed (MRL) & Tokenize ─▶ Store (Hybrid + ACLs)
                                                                          │
Evaluate (Ragas) ◀─ Generate (Validator Sandwich) ◀─ Retrieve (Pre-Filter + RRF)
```

1. **Ingest**: Parse raw formats (PDF layouts, HTML, Markdown, code ASTs), strip unsafe control/injection markup, compute content hashes (`SHA-256`) for idempotent incremental updates, and propagate deletions via tombstones so stale records never leak into answers.
2. **Chunk**: Partition documents into retrieval units (`200–800` tokens) while preserving structural boundaries and document-level context.
3. **Embed & Tokenize**: Encode chunks into dense normalized vectors alongside sparse lexical postings (`BM25`).
4. **Store**: Persist vectors, inverted postings, relational metadata/ACL bitsets, and full parent spans in an isolated, versioned index (`index_vN`).
5. **Retrieve**: Enforce tenant/ACL pre-filters, run hybrid lexical + dense search, fuse rankings via RRF, and pass candidates to Stage 2 reranking (Module 03).
6. **Generate**: Assemble retrieved evidence inside `<untrusted_context>` delimiters and enforce citation grounding via the Validator Sandwich ([`system-design` M25](../../system-design/modules/25-reliable-ai-systems.md#23-bottom-bun-mandatory-output-guardrails-on-every-egress-path)).
7. **Evaluate**: Continuously measure `faithfulness`, `context precision@K`, and `context recall` in CI (Module 05).

---

## 2. Embedding Models & Matryoshka Representation Learning (MRL)

### 2.1 Dense Semantic Geometry and Re-Embedding Rules

Dense bi-encoders map queries $q$ and passages $d$ independently into $\mathbb{R}^D$ so relevance approximates cosine similarity:

$$\cos(\mathbf{u}, \mathbf{v}) = \frac{\mathbf{u} \cdot \mathbf{v}}{\|\mathbf{u}\|_2 \, \|\mathbf{v}\|_2}$$

When embeddings are L2-normalized ($\|\mathbf{u}\|_2 = \|\mathbf{v}\|_2 = 1$), cosine similarity reduces to a single dot product $\mathbf{u} \cdot \mathbf{v}$, accelerating SIMD/AVX vector kernels. Crucially, **vector spaces across different model versions or providers are mathematically incompatible**: upgrading from `gemini-embedding-001` to `gemini-embedding-2` (or switching providers) requires building a shadow `index_v2`, dual-writing, and atomically swapping aliases — never mixing vectors in one index.

### 2.2 Matryoshka Representation Learning (MRL)

Traditional embeddings spread semantic variance uniformly across all $D$ dimensions, causing severe recall degradation if truncated. **Matryoshka Representation Learning** (Kusupati et al., `arXiv:2205.13147`) optimizes a weighted multi-scale loss across nested prefixes $m \in \mathcal{M}$ (e.g., $\{128, 256, 768, 1536, 3072\}$):

$$\mathcal{L}_{\text{MRL}} = \sum_{m \in \mathcal{M}} c_m \cdot \mathcal{L}\!\left(f(x)_{1:m};\, y\right)$$

This concentrates coarse semantic discrimination in earlier dimensions and fine nuance in later dimensions, letting teams trade RAM/disk footprint for recall dynamically without retraining or re-embedding — provided prefixes are **L2-renormalized** after truncation (`gemini-embedding-2` auto-normalizes MRL slices; `gemini-embedding-001` requires explicit client normalization).

| Embedding Model (Verified 2026) | Dimensions & MRL | Max Input & Modalities | Operational Notes |
| :-- | :-- | :-- | :-- |
| **`gemini-embedding-2`** (Apr 2026) | `3072` default; MRL `128–3072` (`768`/`1536` recommended) | `8,192` tokens; multimodal (text, image, audio, video, PDF) | Auto-renormalized MRL slices; uses task prompt prefix instead of `task_type` param; incompatible space with `-001` |
| **`gemini-embedding-001`** (Jun 2025) | `3072` | `2,048` tokens; text | Requires manual L2 normalization if truncated |
| **`embed-v5.0-pro` / `embed-v5.0-fast`** (Cohere) | `256–2048` (`2048` default); float / `int8` / binary | `128k` context; `100+` languages | Shared vector space between `pro` (asymmetric high-accuracy) and `fast` (low-latency queries); MRL-enabled |
| **OpenAI `text-embedding-3-large`** | `3072` (shortenable via `dimensions`) | `8,191` tokens; text | Mature GA baseline; supports `dimensions` truncation (`256`–`3072`) with automatic normalization |

---

## 3. Vector Database Selection & Memory Sizing

Detailed HNSW graph mechanics, IVF cluster probing, and product/scalar quantization live in [`data-systems` Module 03](../../data-systems/modules/03-indexing-theory-and-vector-search.md#4-vector-search-and-approximate-nearest-neighbors-ann). From an AI engineering systems perspective, memory sizing drives database selection:

For $N$ vectors of dimension $D$ stored in `float32` (`4 B`), plus HNSW graph links ($M$ bidirectional neighbors at `4–8 B` per edge across layers):

$$\text{RAM}_{\text{HNSW}} \approx N \cdot \left(4D + 8M \cdot 1.3\right) \text{ bytes}$$

At $N = 10\text{M}$ chunks, $D = 1536$, and $M = 16$, raw `float32` HNSW consumes `~63 GB` of RAM; MRL truncation to $D = 768$ plus `int8` scalar quantization (`1 B/dim`) shrinks vector payload by `8x` (`~9 GB`), keeping the working set hot in memory inside PostgreSQL (`pgvector` `halfvec`/HNSW), Qdrant, Weaviate, or OpenSearch/Elasticsearch. Prefer an **integrated transactional + vector store** (`pgvector` or hybrid search engine) until query QPS, index size (`> 50M–100M` vectors), or multi-region isolation justifies a dedicated distributed vector database.

---

## 4. Document Processing, Chunking & Anthropic Contextual Retrieval

Chunk size balances **embedding specificity** (smaller chunks represent one crisp proposition) against **synthesis completeness** (larger chunks keep definitions, tables, and caveats intact).

| Chunking Strategy | Mechanics & Typical Window | Strengths | Failure Mode |
| :-- | :-- | :-- | :-- |
| **Fixed-Size Sliding Window** | `200–800` tokens, `10%–20%` overlap | Predictable latency and index cardinality | Splits sentences, code blocks, and Markdown table rows mid-thought |
| **Recursive Character / Token** | Splits along ordered separators (`\n\n` → `\n` → `. ` → ` `) | Respects paragraphs before falling back to hard cuts | Still breaks multi-paragraph logical arguments or long tables |
| **Structure-Aware Chunking** | Splits on Markdown headings (`H1–H3`), AST functions/classes, PDF/HTML tables | Preserves atomic code units and table headers per row | Requires format-specific parsers (Mistral OCR / Docling / Tree-sitter) |
| **Semantic Chunking** | Groups sentences until cosine similarity between adjacent sliding windows drops below $\tau$ | Adapts boundaries to actual topic transitions | Extra embedding pass at ingest; unstable chunk sizes under noisy prose |

### 4.1 Anthropic Contextual Retrieval

Even well-bounded chunks fail when detached from document headers. A chunk reading `"Revenue grew 14% YoY in Q3"` omits **which company**, **which fiscal year**, and **which filing** it came from. **Contextual Retrieval** (Anthropic, 2024) passes the full document and each chunk to a fast LLM (amortizing document tokens via **prompt caching**) to prepend a `50–100`-token situating summary to the chunk **before** both dense embedding and BM25 indexing.

Reported benchmark impact across diverse corpora:

- Contextual Embeddings alone reduced top-20 retrieval failure rate by **`35%`**.
- Contextual Embeddings + Contextual BM25 reduced failure rate by **`49%`**.
- Adding Stage 2 Cross-Encoder Reranking pushed failure reduction to **`67%`**.

### 4.2 Parsing Before Chunking: Keep the Row With Its Value

The index sees only the text that the parser returns. If the parser loses a relation, no chunk size, embedding model or prompt brings it back. Tables lose the most, because their meaning is in the position of a cell.

| Plan    | Requests per minute | Above the limit |
| :------ | ------------------: | :-------------- |
| Starter |                  60 | rejected        |
| Team    |                 600 | billed          |
| Scale   |                6000 | billed          |

A parser that reads only characters returns `Plan Requests per minute Above the limit Starter 60 rejected Team 600 billed Scale 6000 billed`. If the chunk ends after `Team`, the next chunk starts with `600 billed Scale 6000 billed`. A model that reads this chunk can give the limit of Team to Scale.

![A table, its flat text cut into two chunks, and one sentence for each row](../assets/02-table-row-keeps-its-value.svg)

Three ways to store a table keep the relation:

| Stored form | Good for | Limit |
| :-- | :-- | :-- |
| Markdown or HTML, with the header repeated in each part of a long table | The model reads the table itself | A question in full sentences matches a grid of numbers badly |
| One sentence for each row | A question about one row | Many short chunks; a merged cell must be resolved first |
| A short description in the index, the full table in the prompt | A question that compares rows | The description must name what the table contains |

For a sum or an average over many rows, use none of them. Load the table into a database and query it ([Module 03 §5.1](03-advanced-rag-patterns.md#51-rag-over-structured-data-text-to-sql)).

[`tableToRowSentences`](../examples/lib/09-table-rows.ts) builds the second form and rejects a row with a missing cell, because a shifted value is worse than an error. Docling repeats the table header in each chunk by default (`repeat_table_header`, [chunking documentation](https://docling-project.github.io/docling/concepts/chunking/)).

Other damage has its own signal. Read some parsed pages before you tune anything else:

| Signal in the parsed text | Cause | Fix |
| :-- | :-- | :-- |
| Sentences change their topic in the middle | Two columns were read as one line | A parser that detects the layout |
| The same line is in every chunk | Page headers and footers | Remove lines that repeat on most pages |
| A page has no text | The page is a scan | OCR, and keep a link to the page image |

### 4.3 Keeping the Index Equal to the Sources

An index is a copy, and a copy gets old. A search for a deleted policy still returns its chunks, and the answer looks correct. The synchronization compares two lists: what the index remembers about each document, and what the sources contain now.

One hash of the text is not enough. Two values for each document separate expensive work from urgent work:

| Value | Contains | If it changes |
| :-- | :-- | :-- |
| `content` | The embedded text, with a title or a context prefix, and the versions of the parser, chunker and embedding model | Build the chunks and vectors again |
| `access` | The groups that may read the document, sorted | Write only the filter fields of the chunks |

Without the versions in `content`, a better parser changes nothing, because every document looks unchanged. Without `access`, a document that only the legal team may read now stays visible to everyone, because its text did not change.

```mermaid
flowchart TD
  D["Document ID from the index or the sources"] --> S{"In the sources?"}
  S -->|"no"| Del["delete its chunks"]
  S -->|"yes"| I{"In the index?"}
  I -->|"no"| E["embed"]
  I -->|"yes"| A{"access changed?"}
  A -->|"yes"| U["write the filter fields"] --> C{"content changed?"}
  A -->|"no"| C
  C -->|"yes"| E
  C -->|"no"| K["nothing more to do"]
  classDef stop fill:#fef2f2,stroke:#dc2626,color:#991b1b
  classDef work fill:#f0fdf9,stroke:#0f766e,color:#065f46
  class Del,U stop
  class E work
```

<!-- algorithm: PLAN_INDEX_SYNC lib=../examples/lib/10-index-sync.ts#planIndexSync -->

```text
PLAN_INDEX_SYNC(stored, sources, max_delete_share)
1  deletes ← [id in stored if id ∉ sources]
2  if |deletes| > max_delete_share · |stored|: error "too many deletes"
3  access_updates ← []; embeds ← []
4  for each (id, record) in sources
5      // invariant: every source seen so far is unchanged in stored, or has a step that makes it equal
6      old ← stored.get(id)
7      if old exists and old.access ≠ record.access: append (id, record.access) to access_updates
8      if old is missing or old.content ≠ record.content: append (id, record) to embeds
9  return deletes + access_updates + embeds
```

The plan takes $O(|stored| + |sources|)$ time and space. The function only compares; a worker carries out the steps and, after each one, stores only what that step changed. An access update stores the new `access` and keeps the old `content`, or a stop before the embedding would hide the changed text from the next run.

**Optimizations:** The comparison of two hashes saves the embedding calls for unchanged documents. The price is that every source must be read on each full run, so large sources use change events between the full runs. Deletes and access updates come first, because they close a leak and cost little. The order costs nothing, but a new document waits until they are done. Implemented in [`examples/lib/10-index-sync.ts`](../examples/lib/10-index-sync.ts) (`planIndexSync`).

Five rules make this safe in production:

- **Write the record last.** If the worker stops after any step, the next run plans exactly the remaining steps. If it stops inside a step, that step runs again, so build each chunk ID from the document ID, the `content` hash and the position. A repeated step then overwrites its own partial work and never the chunks that are in use. A version number of the document is not enough: a new chunker changes the chunks while that number stays the same.
- **Do not trust an empty list.** A failed login or an expired token can return zero documents, and a plan from that list deletes the index. `max_delete_share` stops the run. LangChain warns about the same trap: with `cleanup="full"`, the loader must return the entire data set ([indexing API](https://reference.langchain.com/python/langchain-core/indexing/api/index)).
- **Check that deletion works.** Azure AI Search does not notice a deleted blob by itself. It needs a soft-delete policy that exists before the first indexer run ([documentation](https://learn.microsoft.com/en-us/azure/search/search-how-to-index-azure-blob-changed-deleted)). Delete one test document and search for it.
- **Hide the change between old and new chunks.** If you add the new chunks before you delete the old ones, a search can return both versions. If you delete first, a search can return nothing. Replace them in one transaction where the store has one. Otherwise, store the `content` hash with each chunk and keep one record for each document with its current hash. Write all new chunks, change that one record, then delete the old chunks. A search asks for more results than it needs and drops those whose hash is not the current one. A mark on every chunk would not help, because many marks cannot change in one step.
- **Build a new index for a new embedding model.** It changes the `content` of every document, and vectors of two models cannot be compared ([§2.1](#21-dense-semantic-geometry-and-re-embedding-rules)). Start a second index with an empty list of stored records, fill it, then switch the searches to it. Never run the plan for the new model against the live index.

A cached answer is another copy of the document. Delete the cached answers that used it in the same step.

---

## 5. Metadata Filtering: Pre-Filter vs. Post-Filter Selectivity Trap

Multi-tenant AI applications must enforce security ACLs (`tenant_id`, `clearance_level`) and business predicates (`region = 'eu'`, `effective_year >= 2025`). Filtering strategy determines both **security** and **recall**:

```mermaid
flowchart TD
  Q["Query + Filter (1% Selectivity)"] --> Pre["Pre-Filter / Partition"]
  Q --> Post["Naive Post-Filter (Top-100 ANN Global)"]
  Q --> Push["HNSW Filter Pushdown"]
  Pre -->|"Exact tenant/ACL partition"| Safe1["100% Recall within Partition"]
  Post -->|"99 of 100 hits fail filter"| Trap["Recall Collapse (~1 surviving hit!)"]
  Push -->|"Evaluates bitset inside HNSW hops"| Safe2["Preserves Top-K up to ~1% selectivity"]
```

1. **Security Pre-Filtering (Non-Negotiable for ACLs)**: Partition physically (shard/collection per large tenant) or filter by tenant bitset before returning candidates; post-filtering ACLs leaks existence/timing side channels and returns empty pages to restricted users.
2. **The Post-Filter Selectivity Trap**: If a query fetches `top_k = 100` global ANN neighbors and then applies a `1%`-selective SQL `WHERE` clause, `~99` candidates are discarded, returning `~1` result instead of `10` and collapsing recall.
3. **Single-Stage Filter Pushdown**: Modern engines (Qdrant payload indexes, pgvector `iterative_scan`, Weaviate bitmap filters) evaluate metadata bitsets _during_ HNSW graph traversal, expanding hop exploration when candidate neighbors fail the predicate, and automatically falling back to an exact brute-force scan when selectivity drops below `~0.5%–1%` (where HNSW graph connectivity fragments).

### 5.1 Embedding Lifecycle, Domain Fine-Tuning, `pgvector` Trade-Offs & HNSW Tombstones

- **L2 Normalization & `MTEB` Selection**: Normalizing embeddings to unit length ($\|v\|_2 = 1$) makes cosine similarity identical to fast dot-product (`inner product`) SIMD instructions. Use **MTEB** (`Massive Text Embedding Benchmark`) strictly as a shortlist filter for language and retrieval subtasks, then benchmark top candidates on your own domain golden queries.
- **Domain Fine-Tuning (`InfoNCE`) & Zero-Downtime Re-Indexing**: When domain jargon (medical codes, internal APIs) causes dense misses, fine-tune an embedding model with contrastive **InfoNCE** loss over `(query, positive, hard_negative)` triples. Because two embedding models occupy **incompatible vector spaces**, changing models after indexing requires a **blue–green dual-write index migration** (backfill new collection/column in parallel, shadow-eval recall, then atomically swap read pointer).
- **Incremental Sync & HNSW Tombstones**: HNSW graphs do not cleanly rewire links on in-place deletes; engines mark deleted nodes as **tombstones** that remain traversed during search, gradually increasing latency and degrading recall until periodic compaction or graph rebuilds run. Track chunk content hashes (`SHA-256`) so incremental ingestion re-embeds only modified sections.
- **Embedding Cache**: The same text and the same model give the same usable vector, so a cache is safe if its key contains everything that changes the vector: the hash of the exact text, the pinned model version, the number of dimensions, and the input type (many models embed a query and a document differently). A key without the model version mixes two vector spaces after an upgrade, and nothing reports an error. Unlike a semantic answer cache, it cannot return the answer to another question. It helps most when a corpus is indexed again after a small change. A cached query can be personal data, so give it a time limit.
- **`pgvector` vs. Dedicated Vector Databases**: Prefer **`pgvector`** (with `HNSW` + `halfvec` + `iterative_scan`) when corpora stay under `~10M–50M` vectors and strong transactional joins/ACLs with existing PostgreSQL tables outweigh raw QPS. Adopt a dedicated vector engine (Qdrant, Milvus, Vespa, Elasticsearch) when scaling past `100M+` vectors requiring distributed sharding, disk-backed PQ/BQ quantization, or high-concurrency hybrid search.

---

## 6. Hybrid Search: BM25 + Dense + Reciprocal Rank Fusion (RRF)

Dense embeddings excel at synonymy (`"terminate contract"` $\leftrightarrow$ `"cancel agreement"`) but routinely miss exact lexical identifiers: error codes (`ERR_OOM_KILLED`), part numbers (`SKU-9482-X`), legal citations, and proper nouns. **Okapi BM25** (Robertson & Zaragoza 2009) captures exact lexical match with saturating term frequency and length normalization:

$$\text{BM25}(D, Q) = \sum_{q \in Q} \text{IDF}(q) \cdot \frac{f(q, D) \cdot (k_1 + 1)}{f(q, D) + k_1 \cdot \left(1 - b + b \cdot \frac{|D|}{\text{avgdl}}\right)}, \qquad \text{IDF}(q) = \ln\!\left(1 + \frac{N - n(q) + 0.5}{n(q) + 0.5}\right)$$

Typical defaults are $k_1 \in [1.2, 2.0]$ and $b = 0.75$.

### 6.1 Reciprocal Rank Fusion (RRF)

Because BM25 scores (`[0, ∞)`) and cosine similarities (`[-1, 1]`) are on incomparable scales, naive linear score addition fails unless calibrated per query. **Reciprocal Rank Fusion** (Cormack, Clarke & Buettcher, SIGIR 2009) fuses any number of ranked retrieval lists $r \in R$ purely from 1-based ordinal rank $\text{rank}_r(d)$:

$$\text{RRF}(d) = \sum_{r \in R} \frac{1}{k + \text{rank}_r(d)}, \qquad k = 60$$

With $k = 60$, top-ranked outliers cannot monopolize fusion while documents appearing consistently high in **both** BM25 and dense lists rise cleanly to the top. See [`examples/01-rag-hybrid-and-eval.test.ts`](../examples/01-rag-hybrid-and-eval.test.ts) for a deterministic TypeScript proof of BM25 + Cosine + RRF and the post-filter selectivity collapse.

<!-- algorithm: RECIPROCAL_RANK_FUSION lib=../examples/lib/01-rag-retrieval.ts#reciprocalRankFusion -->

```text
RECIPROCAL_RANK_FUSION(ranked_lists, k)
1  fused ← empty map from doc_id to score
2  for each list in ranked_lists
3      // invariant: after processing r lists, fused[d] = Σ_{j=1..r} 1/(k + rank_j(d)) for every d seen so far
4      for idx ← 0 to |list| - 1
5          d ← list[idx].id
6          fused[d] ← fused.get(d, 0) + 1 / (k + idx + 1)
7  return SORT_DESC(fused entries by score, tie-break asc by id)
```

The loop invariant holds by induction on the number of processed ranked lists: initially `fused` is empty, and each inner step adds `1 / (k + rank)` for the 1-based ordinal position `idx + 1` in the current list, yielding the exact sum over all lists after termination. Time complexity is $O(M \log M)$ where $M$ is the total number of entries across all lists (with $O(U)$ unique documents in the map and $O(U \log U)$ sorting); space complexity is $O(U)$.

**Optimizations:** Pre-filtering each retriever list to a bounded top-$K$ candidate cap before fusion bounds $M = |R| \cdot K$ and reduces sort latency and map memory, at the trade-off of dropping tail documents ranked just outside $K$ in both lists; storing a fixed `k = 60` removes per-query score-calibration overhead while slightly flattening sharp score differences among top-3 exact matches. Implemented in [`examples/lib/01-rag-retrieval.ts`](../examples/lib/01-rag-retrieval.ts) (`reciprocalRankFusion`).

---

## 7. Illustrative Composite Case Study: Fixing Multi-Tenant Recall Collapse in Enterprise Policy Search

_All figures and incident details in this scenario are synthetic teaching values, not benchmark results from a published deployment._

An internal HR/legal assistant indexed `2.4M` policy chunks across `180` subsidiaries using `1536`-d embeddings and a naive post-filtered `top_k = 50` vector query (`WHERE subsidiary_id = $1 AND status = 'active'`). Queries for small subsidiaries (`0.4%` of corpus) returned `0` or `1` relevant chunks `62%` of the time, triggering `"I don't know"` refusals even though the documents existed. Switching to (1) **HNSW filter pushdown with exact-scan fallback below `1%` selectivity**, (2) **Contextual Retrieval** prepending `[Subsidiary | Policy Title | Effective Date]`, and (3) **BM25 + Dense RRF (`k = 60`)** raised `Context Recall@10` from `0.41` to `0.94` while shrinking index RAM by `50%` via `768`-d MRL truncation.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Uncompacted HNSW tombstones eroding recall and latency after bulk deletions**

- **Naive assumption / failure mode:** Teams satisfy tenant offboarding and GDPR deletion requests by issuing row deletes against a vector index, assuming graph size and search latency immediately shrink.
- **Mechanism and observable signal:** HNSW indexes mark deleted nodes as tombstones without rewiring neighbor edges, so query traversals waste hop budget stepping over dead vertices; p95 query latency creeps upward and filtered recall drops as tombstone share climbs between compactions.
- **Production practice and trade-off:** Track tombstone ratios per segment, trigger scheduled graph compaction or blue–green rebuilds once dead nodes cross an agreed threshold, and filter deleted IDs atomically against the metadata store; trade periodic rebuild compute/memory spikes for stable recall and bounded tail latency.

**Case 2: Asymmetric MRL normalization corrupting dot-product rankings**

- **Naive assumption / failure mode:** A pipeline stores full `3072`-d unit-normalized document vectors, later truncates query vectors to `768` dimensions to save bandwidth, and queries with inner-product similarity without L2-renormalizing the truncated slice.
- **Mechanism and observable signal:** Truncated prefixes lose unit norm ($\|\mathbf{v}_{1:m}\|_2 < 1$), biasing dot-product scores toward whichever vectors retain higher residual norm in early coordinates; cosine equivalence breaks and `Context Precision@K` drops sharply with zero runtime errors.
- **Production practice and trade-off:** Treat `(embedding_model, dimension, normalization_mode)` as one immutable index contract, enforce L2 renormalization on truncated slices in both ingest and query paths when the provider does not auto-normalize, and migrate via shadow `index_v2` swaps; trade extra CPU normalization and shadow storage for exact cosine-order parity.

**Case 3: A permission change that the index never sees**

- **Naive assumption / failure mode:** The ingestion job compares a hash of the text and skips every document with the same hash, which looks like a pure saving.
- **Mechanism and observable signal:** A document is restricted to one team, but its text is the same, so the chunks keep the old reader groups; a user without access still gets its content, and the job reports "0 changed".
- **Production practice and trade-off:** Keep a second hash for the access fields and write only those fields when it changes, as [`../examples/10-index-sync.test.ts`](../examples/10-index-sync.test.ts) › `"a change of the readers is written without a new embedding"` shows; the trade-off is that the job must also read the permissions of every source.

## Expert and Niche Boundary Cases

- **RRF smoothing-constant ceiling and raw-score invariance — Trigger:** Combining ranked lists whose raw lexical and dense scores differ by orders of magnitude or invert relative scale. **Observable signal:** Each list contributes strictly at most `1 / (k + 1)` per document and higher ordinal ranks strictly dominate lower ranks regardless of raw score magnitude. **Blast radius:** Misconfigured `k` values (too small) over-weight rank-1 outliers and starve consensus hits appearing at ranks 2–4 across both retrievers. **Decision/containment rule:** Keep `k = 60` as the uncalibrated default and validate any alternate `k` on golden `Context Recall@K` and `Context Precision@K` rather than raw score curves. Proof: [`../examples/01-rag-hybrid-and-eval.test.ts`](../examples/01-rag-hybrid-and-eval.test.ts) › `"proves RRF scores are strictly bounded and monotone with rank"` — asserts across randomized prefixes, gaps, and `k` that a better-ranked item always scores strictly higher than a worse-ranked item and stays at or below `1 / (k + 1) + 1e-12`.
- **HNSW graph disconnection under ultra-low filter selectivity — Trigger:** Evaluating metadata bitset pushdown inside an HNSW graph when the caller's tenant/ACL filter matches well under `~0.5%–1%` of indexed vectors. **Observable signal:** Graph traversal exhausts `ef_search` hops before collecting $K$ matching neighbors, returning short result pages despite existing matching chunks. **Blast radius:** Rare tenants silently lose recall and receive spurious `"I don't know"` responses even with pushdown enabled. **Decision/containment rule:** Configure automatic exact-scan fallback (or dedicated tenant partitions for large/isolated tenants) when estimated selectivity falls below the engine's connectivity knee; see [§5](#5-metadata-filtering-pre-filter-vs-post-filter-selectivity-trap). Proof: non-executable — HNSW graph fragmentation requires a vector-index engine benchmark beyond the exact brute-force array fixture in `../examples/`.
- **Plan from a partial source list — Trigger:** The listing of the sources ends early or returns nothing, without an error. **Observable signal:** The number of planned deletes jumps, and answers change to "no evidence" soon after the run. **Blast radius:** The whole index, until all documents are embedded again. **Decision/containment rule:** Limit the share of deletes in one run and let a person approve more; see [§4.3](#43-keeping-the-index-equal-to-the-sources). Proof: [`../examples/10-index-sync.test.ts`](../examples/10-index-sync.test.ts) › `"an empty source list does not empty the index"` — asserts that a plan with 2 of 2 deletes is refused and that 1 of 2 passes at a limit of 0.5.
- **Tokenizer analyzer mismatch splitting identifiers across ingest and query — Trigger:** Indexing `SKU-9482-X` or `ERR_OOM_KILLED` with one lexical tokenizer (splitting on hyphens/underscores) while preprocessing queries with a different normalizer. **Observable signal:** Dense recall stays normal while BM25 emits zero hits for exact code/SKU tokens that exist verbatim in stored documents. **Blast radius:** Hybrid search degenerates silently into dense-only retrieval for exact-match queries. **Decision/containment rule:** Share one canonical analyzer definition between index and query time and include exact-identifier regression queries in CI evals; see [§6](#6-hybrid-search-bm25--dense--reciprocal-rank-fusion-rrf). Proof: non-executable — multi-engine analyzer configuration lives in the search-store runtime outside `../examples/`.

## Continuity

- **Previous module:** [Module 01: LLM Fundamentals, Prompt & Context Engineering](01-llm-fundamentals-prompt-and-context-engineering.md)
- **Next module:** [Module 03: Advanced RAG Patterns](03-advanced-rag-patterns.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-seven-stages-nine-modules) — Stage 2 (Grounding & retrieval).
- **Cross-track ownership:** [data-systems · Module 03 §4: Vector Search and Approximate Nearest Neighbors (ANN)](../../data-systems/modules/03-indexing-theory-and-vector-search.md#4-vector-search-and-approximate-nearest-neighbors-ann) owns HNSW/IVF/quantization storage internals; this track adds MRL truncation contracts, memory sizing, and multi-tenant RAG filtering choices.
- **Cross-track ownership:** [data-systems · Module 03 §2: Inverted Indexes and Text Retrieval: TF-IDF and BM25](../../data-systems/modules/03-indexing-theory-and-vector-search.md#2-inverted-indexes-and-text-retrieval-tf-idf-and-bm25) owns inverted-index codecs and BM25 mechanics; this track adds hybrid BM25 + dense RRF composition and Contextual Retrieval preprocessing.

---

## Interview Drill

### Question 1: Explain the post-filter selectivity trap in vector databases and how HNSW filter pushdown resolves it.

<details><summary>Answer</summary>

Post-filtering retrieves the global top-$K$ ANN vectors first and applies metadata predicates afterward; at `1%` selectivity, `99%` of candidates are discarded, collapsing returned results and recall. HNSW filter pushdown evaluates metadata bitsets during graph traversal so exploration continues until $K$ compliant neighbors are collected, falling back to an exact filtered scan when extreme selectivity fragments graph reachability.

</details>

### Question 2: Why is Reciprocal Rank Fusion (RRF) preferred over raw score addition when combining BM25 and dense cosine retrieval?

<details><summary>Answer</summary>

BM25 outputs unbounded lexical scores dependent on corpus IDF and query length, whereas dense cosine similarity sits in `[-1, 1]` with narrow dynamic range (`0.65–0.85`). RRF (`1 / (60 + rank)`) operates strictly on 1-based ordinal positions, eliminating fragile min-max calibration across heterogeneous retrievers while rewarding documents ranked well by both signals.

</details>

### Question 3: How does Matryoshka Representation Learning (MRL) allow dimension reduction without re-embedding a corpus, and what normalization rule applies?

<details><summary>Answer</summary>

MRL trains the embedding network with nested prefix losses $\sum_m c_m \mathcal{L}(f(x)_{1:m}; y)$, packing coarse semantic signal into early coordinates so any prefix slice remains a valid representation. Truncated slices must be L2-renormalized before dot-product indexing (automatic in `gemini-embedding-2`, manual in `gemini-embedding-001`), and vectors from different model versions must never share an index.

</details>

### Question 4: What problem does Anthropic Contextual Retrieval solve that standard overlapping chunking misses?

<details><summary>Answer</summary>

Fixed or recursive chunks frequently lose identifying pronouns, entity names, dates, and section titles located pages earlier, causing both dense embeddings and BM25 to miss relevant queries. Contextual Retrieval uses prompt-cached LLM preprocessing to prepend a `50–100`-token document-situating prefix to every chunk prior to embedding and BM25 indexing.

</details>

### Question 5: Why must a vector index version (`index_vN`) be treated as immutable across embedding model upgrades?

<details><summary>Answer</summary>

Different embedding models (or even major versions like `gemini-embedding-001` vs. `gemini-embedding-2`) learn distinct latent coordinate rotations and metric spaces. Querying `v1` document vectors with `v2` query vectors produces meaningless cosine distances; migrations require dual-writing to a parallel `index_v2` and atomically swapping read aliases once backfilled.

</details>

### Question 6: A document was updated, but the assistant still gives the old answer. Where do you look?

<details><summary>Answer</summary>

Search the index by document ID and look at the stored `content` hash. If only old chunks are there, the sync missed the change: a lost event, or a fingerprint that does not contain what changed. If old and new chunks are there, the replacement did not delete the old ones or the search does not filter by the current hash. If only new chunks are there, the old answer comes from a cache. See [§4.3](#43-keeping-the-index-equal-to-the-sources).

</details>

### Question 7: How do you prepare a table for retrieval?

<details><summary>Answer</summary>

Keep the relation of row, column and value. Store the table as Markdown or HTML with a repeated header, or as one sentence for each row, or search a description and send the full table to the model. Choose by the question: one row, or a comparison of rows. For totals, query a database instead. See [§4.2](#42-parsing-before-chunking-keep-the-row-with-its-value).

</details>

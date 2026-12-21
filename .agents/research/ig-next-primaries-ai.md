# IG-Next Primaries (AI/ML Lanes) — Live Primary Verification for Sources 57–64

Scope: this file verifies, against live primary sources only, the teaching claims proposed by `.agents/research/ig-next-lane-a-57-58.md` (Source 57), `.agents/research/ig-next-lane-b-59-61.md` (Sources 59 and 61), and `.agents/research/ig-next-lane-d-62-64.md` (Sources 62 and 64), before the integrator writes them into track modules. No track module was edited by this lane; this file is the only file written.

Method: every URL below was fetched on 2026-12-20 with `webfetch` or `curl`, restricted to vendor documentation, arXiv paper pages (abstract and HTML full text), standards bodies (W3C), official repositories (Microsoft, OpenTelemetry), and publisher or DOI infrastructure. No search-engine, blog, tutorial, or slide content was used as evidence. Each claim is labelled **confirmed** (exact wording or formula read on the fetched page, quoted or transcribed below), **inference** (a reasonable derivation, mapping, or design consequence that the fetched page does not itself state), or **unknown** (not read on any fetched primary page, blocked, rate-limited, or contradicted). `unknown` and blocked claims must not be promoted into teaching text as facts; the integrator checklist at the end maps each lane delta to its status.

## 1. HumanEval `pass@k` and τ-bench `pass^k` (Source 57, deltas D57-3)

### HumanEval — confirmed

- Source: Chen et al., _Evaluating Large Language Models Trained on Code_, arXiv abstract page https://arxiv.org/abs/2107.03374 and HTML full text https://arxiv.org/html/2107.03374v2, accessed 2026-12-20.
- Exact fetched wording: "we generate $n\geq k$ samples per task (in this paper, we use $n=200$ and $k\leq 100$), count the number of correct samples $c\leq n$ which pass unit tests, and calculate the unbiased estimator".
- Exact fetched formula (equation 1 in the HTML full text):

```text
pass@k := E_Problems [ 1 - binom(n-c, k) / binom(n, k) ]
```

- Any-try semantics are stated in the same paper's framing of generating many samples and selecting one that passes all unit tests, and are restated precisely by τ-bench (next bullet); the estimator above is the unbiased form of "at least one of $k$ samples is correct", estimated without replacement from $n$ samples with $c$ correct.

### τ-bench — confirmed

- Source: Yao et al., _τ-bench: A Benchmark for Tool-Agent-User Interaction in Real-World Domains_, arXiv abstract page https://arxiv.org/abs/2406.12045 and HTML full text https://arxiv.org/html/2406.12045v1, accessed 2026-12-20.
- Exact fetched wording on `pass@k`: "the community has defined the pass@k (pass at k) metric as the chance that at least one out of $k$ i.i.d. task trials is successful".
- Exact fetched wording on `pass^k`: "we propose a new metric – pass^k (pass hat k), defined as the chance that all $k$ i.i.d. task trials are successful, averaged across tasks."
- Exact fetched wording introducing the estimators: "if a task is run for $n$ trials and $c$ of those trials end up successful ($r=1$), unbiased estimates for pass^k and pass@k would be:" followed by the fetched formula:

```text
pass^k = E_task [ binom(c, k) / binom(n, k) ],   pass@k = 1 - E_task [ binom(n-c, k) / binom(n, k) ]
```

- Outcome-on-state evaluation is also primary-grounded in the same paper: the abstract states the evaluation "compares the database state at the end of a conversation with the annotated goal state", which supports Source 57 Concept 07 (grade the real outcome, not the agent's say-so) at the definition level.
- Derived arithmetic check (inference, not paper wording): with $c=2$ successes in $n=3$ trials and $k=3$, `pass@k = 1 - 0 = 1` and `pass^k = 0`, while at $k=1$ both metrics equal $2/3$; this is the worked 2-of-3 illustration D57-3 needs, computed from the confirmed formulas above.

Disposition: D57-3 is safe to write exactly as the two formulas and definitions above, with the i.i.d. caveat stated in τ-bench's own wording ("$k$ i.i.d. task trials"); correlated trials (no clean start, shared judge) fall outside that stated assumption, which is an inference the integrator should label as such.

## 2. Selective classification, abstention, and the three-valued verdict (Source 57, delta D57-2)

### Geifman and El-Yaniv — confirmed for abstention, not for an eval verdict

- Source: Geifman and El-Yaniv, _Selective Classification for Deep Neural Networks_, arXiv abstract page https://arxiv.org/abs/1705.08500 and HTML full text https://arxiv.org/html/1705.08500v2, accessed 2026-12-20.
- Exact fetched abstract wording: "Selective classification techniques (also known as reject option) have not yet been considered in the context of deep neural networks (DNNs)." and "At test time, the classifier rejects instances as needed, to grant the desired risk (with high probability)."
- Exact fetched introduction wording: "The main motivation for selective prediction is to reduce the error rate by abstaining from prediction when in doubt, while keeping coverage as high as possible."
- Exact fetched formal definition (math alt-text in the HTML full text): the selective classifier $(f,g)$ outputs $f(x)$ if $g(x)=1$, and "don't know" if $g(x)=0$, where $f$ is the standard classifier and $g$ is the rejection function; coverage is $\phi(f,g) = E_P[g(x)]$ and selective risk is $R(f,g) = E_P[\ell(f(x),y)g(x)] / \phi(f,g)$.

### Supported concept versus integrator inference — read carefully

- **Confirmed (supported concept):** a predictor may abstain ("don't know" / reject option) instead of emitting a prediction, abstentions are counted separately as coverage, and risk is then measured only over the covered (non-abstained) fraction. That is the primary grounding for "the judge may answer unknown instead of guessing" as an abstention mechanism.
- **Inference (not in the paper):** the paper's rejection is a classifier refusing to predict on an input; it is not an evaluator returning a third verdict because evidence is missing from a transcript or state. A pass/fail/unknown judge verdict, its denominator handling, and its precision/recall against human labels are the integrator's extrapolation from the reject-option concept to evaluation, and must be labelled as an analogy or design decision in M05, never attributed to Geifman and El-Yaniv.
- Corroborating boundary from a second fetched primary: the OpenTelemetry GenAI evaluation event (Section 7 below) gives `pass` and `fail` only as example score-label values and states that possible values depend on the evaluator, with no standard `unknown` label; so no fetched primary standardises a three-valued eval verdict.

## 3. Smith 1980 Contract Net and FIPA ACL (Source 59, delta D59-B) — both unknown in this pass

### Smith Contract Net — unknown (DOI not found, publisher API 404, Crossref rate-limited)

- Attempted URLs, all accessed 2026-12-20: https://doi.org/10.1016/0004-3702(80)90021-2 , https://www.sciencedirect.com/science/article/pii/0004370280900212 , https://api.elsevier.com/content/article/pii/0004370280900212 , https://api.crossref.org/works/10.1016%2F0004-3702%2880%2990021-2 .
- Exact fetched wording from the DOI resolver page: heading "DOI Not Found", the DOI string `10.1016/0004-3702(80)90021-2`, and "This DOI cannot be found in the DOI System."
- Exact fetched wording from the Elsevier API response: `RESOURCE_NOT_FOUND` with status text "The resource specified cannot be found." (HTTP 404); the ScienceDirect article page returned static HTML with no article title or abstract extracted; the Crossref API returned HTTP 429.
- Status: **unknown**. The announcement–bid–award cycle, manager/contractor roles, and any message types from Smith (1980) were not read on any fetched primary page in this pass and must not be presented as Smith-verified. D59-B may at most say, labelled historical and unverified, that auction-style task allocation has a classical Contract Net exemplar, or the integrator should re-verify from a retrieved library copy before writing protocol steps.

### FIPA ACL — unknown (official host blocked by Cloudflare)

- Attempted URLs, all accessed 2026-12-20: http://www.fipa.org/specs/fipa00037/ , https://www.fipa.org/specs/fipa00037/ , https://www.fipa.org/specs/fipa00037/index.html , http://www.fipa.org/specs/fipa00037/fipa00037.pdf .
- Exact fetched wording (identical on every attempt): page title "Attention Required!", heading "Sorry, you have been blocked", and "You are unable to access fipa.org".
- Status: **unknown**. The FIPA-ACL performatives named on the Source 59 slides (`request`, `inform`, `agree`, `refuse`) and the message fields (performative, sender, receiver, content) were not read on the fetched specification page because the host blocked the fetch; the slide's "most widely used" superlative is likewise unverified. D59-B must not import the performative list or field list as specification facts from this pass; either re-verify from a retrieved specification copy or present the whole FIPA-ACL row as unverified historical vocabulary.

## 4. GraphRAG, RDF, and Cypher safety (Source 64, deltas D-64-1, D-64-4, D-64-5)

### Edge et al. paper — confirmed (Leiden used; Louvain only mentioned; no DRIFT, no local search)

- Source: Edge et al., _From Local to Global: A Graph RAG Approach to Query-Focused Summarization_, arXiv abstract page https://arxiv.org/abs/2404.16130 and HTML full text https://arxiv.org/html/2404.16130v2, accessed 2026-12-20.
- Exact fetched abstract wording: "first, to derive an entity knowledge graph from the source documents, then to pregenerate community summaries for all groups of closely related entities" and "each community summary is used to generate a partial response, before all partial responses are again summarized in a final response to the user".
- Exact fetched wording (Section 3.1.4 heading "Knowledge Graph → Graph Communities"): "In our pipeline, we use Leiden community detection (Traag et al., 2019) in a hierarchical manner, recursively detecting sub-communities within each detected community until reaching leaf communities that can no longer be partitioned."
- Louvain status: the only Louvain occurrence in the fetched paper text is a related-work mention of partitioning into communities "(e.g., Louvain, Blondel et al., 2008; Leiden, Traag et al., 2019)"; the paper does not use Louvain, does not rank Louvain as faster or Leiden as higher quality, and the fetched text contains no occurrence of "DRIFT" or "local search" (search observation over the fetched HTML text, accessed 2026-12-20). Any Louvain-versus-Leiden speed/quality ranking and any label-propagation alternative for GraphRAG are therefore **unknown** from the paper.

### Microsoft GraphRAG documentation and repository — confirmed (DRIFT expansion corrected)

- Sources accessed 2026-12-20: https://microsoft.github.io/graphrag/ , https://microsoft.github.io/graphrag/query/global_search/ , https://microsoft.github.io/graphrag/query/local_search/ , https://microsoft.github.io/graphrag/query/drift_search/ , https://microsoft.github.io/graphrag/index/methods/ , https://github.com/microsoft/graphrag .
- Exact fetched wording on indexing (welcome page): "Perform a hierarchical clustering of the graph using the Leiden technique." — so the Leiden choice is source-supported in both the paper and the current official docs.
- Exact fetched wording on query modes (welcome page): Global Search is "for reasoning about holistic questions about the corpus by leveraging the community summaries"; Local Search is "for reasoning about specific entities by fanning-out to their neighbors and associated concepts"; DRIFT Search is for specific entities "but with the added context of community information".
- Exact fetched wording on global search mechanics: the method uses community reports "to generate response in a map-reduce manner", with intermediate responses at the map step aggregated at the reduce step.
- Exact fetched wording on local search mechanics: it "identifies a set of entities from the knowledge graph that are semantically-related to the user input. These entities serve as access points into the knowledge graph".
- **DRIFT expansion — the slide is wrong, confirmed:** exact fetched wording on the DRIFT page is "DRIFT search (Dynamic Reasoning and Inference with Flexible Traversal) builds upon Microsoft's GraphRAG technique, combining characteristics of both global and local search". The Source 64 slide expansion "Diverse Retrieval with Focused Traversal" is contradicted by the primary page and must not be taught; the same page describes DRIFT comparing the query with "the top K most semantically relevant community reports" and then generating follow-up questions refined by local search.
- Louvain and label propagation status in the fetched Microsoft pages: **unknown**; neither algorithm nor any speed/quality ranking appears on the fetched welcome, global-search, local-search, DRIFT, or indexing-methods pages. D-64-4 may teach Leiden as the used default (confirmed) and may name Louvain only as a related-work alternative mentioned by the paper, explicitly without a ranking claim.
- Current-status caution, confirmed on the fetched repository README (accessed 2026-12-20): "This project is largely in maintenance mode, and won't be accepting new PRs or implementing new features." The integrator should not present Microsoft GraphRAG as an actively feature-developed offering without that dated caveat.

### W3C RDF 1.1 Primer — confirmed (triple model; note is informative, not normative)

- Source: _RDF 1.1 Primer_, W3C Working Group Note 24 June 2014, https://www.w3.org/TR/rdf11-primer/ , accessed 2026-12-20.
- Exact fetched wording (Section 3.1): "A statement always has the following structure: `<subject> <predicate> <object>`" and "Because RDF statements consist of three elements they are called **triples**."; the subject and object represent the two resources being related, the predicate represents "the nature of their relationship", phrased directionally from subject to object.
- Exact fetched status wording: "This document is part of the RDF 1.1 document suite. It is an informative note on the key concepts of RDF. For a normative specification of RDF 1.1 the reader is referred to the RDF 1.1. Concepts and Abstract Syntax document" — so D-64-1 should cite the Primer for the introductory triple model and the Concepts document for normative claims (inference about citation practice, labelled as such).

### Neo4j Cypher manual — confirmed (parameter binding); read-only primitive unknown

- Sources accessed 2026-12-20: https://neo4j.com/docs/cypher-manual/current/syntax/parameters/ and https://neo4j.com/docs/cypher-manual/current/appendix/cypher-injection/ .
- Exact fetched wording (parameters page): "A parameterized query is a query in which placeholders are used for parameters and the parameter values are supplied at execution time. This means developers do not have to resort to string building to create a query."
- Exact fetched wording (injection appendix): "Cypher® injection is a vulnerability in which a value supplied by a user or an external source is executed as part of a query." and "The standard protection is to pass values as parameters, which Neo4j treats strictly as data and which cannot alter the query."; injection "typically occurs when an application builds a query by concatenating or interpolating strings".
- Exact fetched limitation (parameters page): parameters cannot be used as plain placeholders for property keys, relationship types, or node labels — "`MATCH (n:$param)` is invalid" — while the injection appendix shows labels and relationship types referenced dynamically as parameters so "the value is looked up as a name and is never parsed as part of the query".
- Status of read-only enforcement: **unknown** in this pass — no read-only transaction access mode, read-only role primitive, statement timeout, or `LIMIT` requirement was read on the two fetched pages. The D-64-5 gate (allow-listed `MATCH`/`RETURN` patterns, rejected write keywords, bound parameters, `LIMIT`, depth cap, least-privilege read-only role, timeout) is therefore a sound design that builds on the confirmed parameter primitive, but every element beyond parameter binding is **inference** (integrator design), not a Neo4j-prescribed gate, and must be labelled that way.
- Inference on the parameters-can-not-hold-identifiers point: generated-Cypher safety needs two distinct controls the manual supports separately — values bound as parameters, and identifiers (labels, types, property keys) either allow-listed by the gate or referenced through the dynamic-parameter form; the manual confirms the mechanism, the gate policy remains the integrator's.

## 5. Source 62 quantitative claims (RouteLLM, LLMLingua, vendor batch and caching terms, distillation)

### RouteLLM — confirmed benchmarks and "over 2x"; slide percentages unknown

- Source: Ong et al., _RouteLLM: Learning to Route LLMs with Preference Data_, arXiv abstract page https://arxiv.org/abs/2406.18665 and HTML full text https://arxiv.org/html/2406.18665v4, accessed 2026-12-20.
- Exact fetched abstract wording: "our approach significantly reduces costs-by over 2 times in certain cases-without compromising the quality of responses".
- Exact fetched benchmark wording: "MMLU (Hendrycks et al., 2020) consisting of 14,042 questions across 57 subjects, MT Bench (Zheng et al., 2023) with 160 open-ended questions using LLM-as-a-judge, and GSM8K (Cobbe et al., 2021) with over 1,000 grade school math problems".
- Exact fetched metric definition: "Given a desired router performance, i.e., achieving a PGR of $x\%$, the CPT($x\%$) represents the minimum percentage of calls to the strong model needed to reach the desired PGR."
- Exact fetched cost table (Table 6, best routers, GPT-4 against Mixtral 8x7B in the main evaluation): MT Bench 3.66 cost saving ratio with "(95% GPT-4 quality)" at CPT(50%), MMLU 1.41 with "(92% GPT-4 quality)", GSM8K 1.49 with "(87% GPT-4 quality)", and the accompanying sentence that routers "achieve cost savings of up to 3.66x".
- Slide claim status: **unknown — do not promote.** The Source 62 slide percentages ("over 85% on MT Bench, 45% on MMLU and 35% on GSM8K, while keeping about 95% of GPT-4 quality") do not appear in the fetched v4 text; the fetched quality figures differ per benchmark (95%, 92%, 87% at CPT(50%)), and converting the fetched ratios to percentage reductions (72.7%, 29.1%, 32.9%) is derived arithmetic (inference) that still does not reproduce the slide numbers. The safe teachable claim is the paper's own: a preference-trained router between a strong and a weak model achieved over-2x cost reduction in that evaluation setup, with per-benchmark quality trade-offs defined through CPT and PGR. The paper's internal cost estimates for GPT-4 and Mixtral 8x7B are evaluation assumptions, not current prices, and must not be quoted as current vendor pricing.

### LLMLingua — confirmed, with the dataset and metric context the slide strips

- Source: Jiang et al., _LLMLingua: Compressing Prompts for Accelerated Inference of Large Language Models_, arXiv abstract page https://arxiv.org/abs/2310.05736 and HTML full text https://arxiv.org/html/2310.05736v2, accessed 2026-12-20.
- Exact fetched abstract wording: experiments over "GSM8K, BBH, ShareGPT, and Arxiv-March23" show the approach "allows for up to 20x compression with little performance loss".
- Exact fetched results wording: "on GSM8K, the EM scores will decrease by 1.44 and 1.52, respectively, despite compression ratios as high as 14x and 20x" under the half-shot and quarter-shot constraints; and on BBH the approach "achieves compression ratios of 5x and 7x with the EM score decreasing by 8.5 and 13.2 points, respectively".
- Exact fetched conclusion wording: "up to 20x compression with only a 1.5 point performance drop".
- Disposition: the slide's "20x with a 1.5 point drop" is **confirmed only as the GSM8K EM result at 20x under the quarter-shot constraint**; quoting it without dataset, metric (EM), and constraint, or as a general prompt-trimming guarantee, misrepresents the primary. The BBH figures above are the required counterweight for D-62-3's lossy-trimming warning.

### Anthropic prompt caching — confirmed, and matches the repo's dated table exactly

- Source: Anthropic prompt-caching documentation, requested at https://docs.anthropic.com/en/docs/build-with-claude/prompt-caching and served from https://platform.claude.com/docs/en/build-with-claude/prompt-caching , accessed 2026-12-20.
- Exact fetched wording: footnote "All other models use the standard 0.1x multiplier." with per-model footnote exceptions "Cache hits and refreshes on Claude Fable 5.2, Claude Mythos 5.2, Claude Fable 5.1, and Claude Mythos 5.1 are priced at 0.025x the base input price." and "Cache hits and refreshes on Claude Opus 5.5 and Claude Sonnet 5.5 are priced at 0.05x the base input price."
- Exact fetched wording: "Cache write tokens with a 5-minute TTL are 1.25 times the base input tokens price." and "Cache write tokens with a 1-hour TTL are 2 times the base input tokens price."; "By default, the cache has a 5-minute lifetime. The cache is refreshed for no additional cost each time the cached content is used."; "The lifetime is measured from the start of the request that writes or reads the cache entry, not from the end of its response."
- Exact fetched wording on prefix identity: "Prompt caching covers the full prefix: `tools`, `system`, and `messages` (in that order), up to and including the block designated with `cache_control`." and "only requests with identical prompts can access a specific cache" (cache keys generated from a cryptographic hash of the prompt up to the cache-control point).
- Cross-check: these figures match the dated vendor table already in `architecture/ai-engineering/modules/01-llm-fundamentals-prompt-and-context-engineering.md` Section 3.1 (verified 2026-12-20 there as well), including the Fable 5 / Mythos 5 `0.1x` row; no edit is needed and no new number should be promoted beyond that table.

### Anthropic Message Batches — confirmed (50 percent; 24 hours is an expiry, not a promise)

- Source: Anthropic batch-processing documentation, requested at https://docs.anthropic.com/en/docs/build-with-claude/message-batches and served from https://platform.claude.com/docs/en/build-with-claude/batch-processing , accessed 2026-12-20.
- Exact fetched wording: "All usage is charged at 50 percent of the standard API prices." and "most batches completing within 1 hour".
- Exact fetched wording on the window: "You can access batch results when all messages have completed or after 24 hours, whichever comes first. Batches expire if processing does not complete within 24 hours."
- Disposition: D-62-4 may state the 50 percent discount and the 24-hour window for Anthropic, but must state the window as an expiry ("expire if processing does not complete within 24 hours"), not as a guaranteed completion time; the slide's "results within 24 hours" is imprecise against this wording.

### OpenAI Batch API — confirmed (50 percent discount, 24-hour completion window)

- Source: OpenAI Batch API guide, https://platform.openai.com/docs/guides/batch , accessed 2026-12-20.
- Exact fetched wording: "send asynchronous groups of requests with 50% lower costs, a queued-token limit separate from per-minute limits, and a 24-hour completion window" and "**Better cost efficiency:** 50% cost discount compared to synchronous APIs" and "the completion window can only be set to `24h`"; batches that do not finish within the window expire.
- Disposition: together with the Anthropic wording above, the both-vendor "50 percent, 24-hour window" claim is **confirmed as current documentation wording on 2026-12-20**; D-62-4 may promote it only as a dated vendor-terms clause (vendor, date checked, discount basis, window, expiry behaviour), mirroring M01 Section 3.1, and never as a timeless price.

### OpenAI distillation — confirmed as retired; present-tense slide claim contradicted

- Source: OpenAI distillation guide URL https://platform.openai.com/docs/guides/distillation , accessed 2026-12-20; the fetched page is titled "Supervised fine-tuning" and describes the retired self-serve workflow.
- Exact fetched wording: "The self-serve fine-tuning API and dashboard shut down on December 15, 2026." and, under "Distilling from a larger model": "The retired workflow used responses from a larger model as training examples for a smaller model."
- Disposition: the Source 62 slide claim in the present tense (a hosted workflow that stores a frontier model's outputs and fine-tunes a smaller model such as GPT-4o mini) is **not confirmed as a current offering and is contradicted as a current self-serve workflow** by the fetched page five days after the stated shutdown date. D-62-5 must not name an OpenAI hosted-distillation product or student model as current; the hosted-versus-self-hosted distinction may be taught generically (inference, labelled as design framing), with the OpenAI workflow described, if at all, as retired on the fetched page's own date.

### Unnamed Redis semantic-cache study — unknown

- The Source 62 slide's "2024 study" hit-rate range (61.6% to 68.8%) has no citation in the capture and no primary page was fetched for it in this pass; status remains **unknown** and the range must stay excluded, per D-62-1 and the lane disposition.

## 6. Conditional vendor framework rows (Source 59, delta D59-D) — all five safe to omit

None of the five conditional framework rows was primary-verified in this pass: no CrewAI, AutoGen, Microsoft Agent Framework, Semantic Kernel, or OpenAI Agents SDK vendor documentation page was fetched here (the OpenAI Agents SDK is mentioned only as an example inside the fetched OpenTelemetry tool-execution page, which is not OpenAI primary documentation).

| Framework row | Primary-verified in this pass | Recommendation |
| :-- | :-- | :-- |
| CrewAI | No | Safe to omit; add only after a separate primary fetch with pinned version and checked-on date |
| AutoGen | No | Safe to omit; same gate |
| Microsoft Agent Framework | No | Safe to omit; same gate |
| Semantic Kernel | No | Safe to omit; same gate |
| OpenAI Agents SDK | No (only named inside OpenTelemetry docs) | Safe to omit; same gate |

Omitting all five rows loses no mechanism teaching, because the underlying vocabulary (role-based crews, conversational multi-agent chat, handoffs, planners) is already covered by the mechanisms in M04 and M09 that the lane analysis cites; the omission is the safe default the lane's own D59-D acceptance rule already prescribes ("if any offering cannot be verified against primary docs at integration time, omit its row").

## 7. Source 61 metric definitions (OTel GenAI, Prometheus, Google SRE)

### OpenTelemetry GenAI semantic conventions — confirmed (moved; Development status; evaluator-defined labels)

- Sources accessed 2026-12-20: https://opentelemetry.io/docs/specs/semconv/gen-ai/ , https://github.com/open-telemetry/semantic-conventions-genai , and the repository documents `docs/gen-ai/execute-tool.md`, `docs/gen-ai/registry/spans/gen_ai.execute_tool.md`, `docs/gen-ai/registry/spans/gen_ai.client.inference.md`, `docs/gen-ai/registry/metrics/gen_ai.client.inference.usage.input_tokens.md`, `docs/gen-ai/registry/metrics/gen_ai.execute_tool.duration.md`, and `docs/gen-ai/registry/events/gen_ai.evaluation.result.md` under that repository.
- Exact fetched wording on the canonical location: "GenAI semantic conventions have moved to the OpenTelemetry GenAI semantic conventions repository" — the integrator should update the M06 citation URL from the old `opentelemetry.io/docs/specs/semconv/gen-ai/` pages to the new repository.
- Exact fetched attributes on the tool-execution span: `gen_ai.tool.name` is Required, described as "Name of the tool utilized by the agent."; `gen_ai.tool.call.id` is Conditionally Required ("The tool call identifier supplied by the model or provider."); `error.type` is Conditionally Required, described as "Describes a class of error the operation ended with." with examples `timeout`, `java.net.UnknownHostException`, `server_certificate_invalid`, `500`.
- Exact fetched usage attributes on the client-inference span: `gen_ai.usage.input_tokens` and `gen_ai.usage.output_tokens` are Recommended, described as the number of input (or output) tokens "reported by the provider for this inference operation"; the usage metric page adds that the input-token counter covers tokens "including cached tokens".
- Exact fetched tool metric: `gen_ai.execute_tool.duration` is a Histogram in seconds described as "The duration of a single tool execution", with `gen_ai.tool.name` Required and `error.type` Conditionally Required.
- Status caveat (confirmed from the fetched tables): the GenAI-specific attributes and metrics above carry Development stability badges, while `error.type` carries a Stable badge; D61-B must present the GenAI attribute names as development-status conventions, not as stable API guarantees.
- Exact fetched evaluation wording: the `gen_ai.evaluation.result` event's `gen_ai.evaluation.score.label` example values are `relevant`, `not_relevant`, `correct`, `incorrect`, `pass`, `fail`, and the fetched note states "Possible values depend on the evaluation metric and evaluator used" — so `pass`/`fail` labels are exemplified, no standard label vocabulary (and no `unknown`) is prescribed.
- Not defined by any fetched OTel page: task success rate, output-quality rubric, tool failure rate as a derived ratio, recovery rate, loop rate, planned-versus-unplanned escalation, guardrail hit rate, tokens per task as a panel metric, and cost per successful task. Those D61-A definitions remain **inference** (integrator definitions composing the confirmed span attributes), and must be labelled as derived panel definitions, not OTel standard metrics.

### Prometheus `histogram_quantile` — confirmed (windowed, interpolated estimate)

- Source: Prometheus querying-functions documentation, https://prometheus.io/docs/prometheus/latest/querying/functions/#histogram_quantile , accessed 2026-12-20.
- Exact fetched wording: "`histogram_quantile(φ scalar, b instant-vector)` calculates the φ-quantile (0 ≤ φ ≤ 1) from a classic histogram or from a native histogram." and "Use the rate() function to specify the time window for the quantile calculation.", with the worked example of the 90th percentile "over the last 10m".
- Exact fetched interpolation wording: "In the (common) case that a quantile value does not coincide with a bucket boundary, the histogram_quantile() function interpolates the quantile value within the bucket the quantile value falls into." under a uniform-distribution assumption for classic histograms; and "If b has 0 observations, NaN is returned."
- Disposition for D61-A's p95 note: a histogram p95 is a windowed estimate whose value depends on the chosen `rate()` window and on bucket resolution and interpolation (the dependence on resolution is inference from the fetched interpolation wording) — it is not an exact order statistic of the underlying runs, and the fetched function definition prescribes no minimum sample size, so the integrator must pin window and sample rules as its own definition-level decision.

### Google SRE SLO chapter — confirmed (window and measurement discipline, no agent thresholds)

- Source: Google SRE Book, Chapter 4 "Service Level Objectives", https://sre.google/sre-book/service-level-objectives/ , accessed 2026-12-20.
- Exact fetched wording: "raw data is collected over a measurement window and then turned into a rate, average, or percentile" and "For maximum clarity, SLOs should specify how they're measured and the conditions under which they're valid."
- Exact fetched wording on tails: "A simple average can obscure these tail latencies, as well as changes in them." and percentiles are preferred because a high-order percentile "shows you a plausible worst-case value" while the median "emphasizes the typical case".
- Disposition: the chapter grounds the generic discipline D61-A needs (state the window, the population, and the percentile convention for every metric; do not report a successes-only p95 without also reporting the all-runs cut) at the definition level; it contains no agent-metric thresholds, targets, or denominators, and none should be attributed to it.

## 8. Integrator checklist — promote, condition, or exclude

| Lane delta | Status after this verification |
| :-- | :-- |
| D57-3 (`pass@k` / `pass^k` estimators in M05 Section 5.3) | Promote: both formulas and both definitions confirmed on arXiv HTML full texts (Section 1); keep the i.i.d. caveat |
| D57-2 (unknown verdict in M05 Section 4) | Condition: abstention/reject grounded by Geifman and El-Yaniv; three-valued eval verdict and denominator handling are labelled inference (Section 2) |
| D57-1 (eval-protocol subsection) | Unaffected except through D57-2 and D57-3 above; protocol items remain integrator design, not primary claims |
| D59-B (Contract Net and FIPA-ACL primer in M04) | Exclude protocol detail as verified fact: Smith DOI not found and Elsevier API 404, FIPA host Cloudflare-blocked (Section 3); historical-and-unverified labelling or a fresh library-copy verification is required |
| D59-D (five vendor framework rows in M01 Section 5) | Omit all five rows in this integration round; none primary-verified here (Section 6) |
| D59-A, D59-C, D59-E (topologies, studio case, attribution table) | Not primary-dependent in this pass; unaffected, except D59-E metric names reuse Section 7 status |
| D61-A and D61-B (derived metric panel and M06 attribute list) | Condition: tool, usage, error, and duration attribute names confirmed on OpenTelemetry GenAI pages (Development status); the panel ratios, denominators, and percentile rules are labelled integrator definitions grounded generically by Prometheus and SRE wording (Section 7) |
| D62-1 (learned-router sentences in M06) | Promote without percentages: preference-trained router and over-2x claim confirmed; slide 85/45/35 percentages unknown, per-benchmark quality 95/92/87 at CPT(50%) confirmed (Section 5) |
| D62-3 (lossy-trimming sentences in M03) | Promote with context: 20x and 1.5-point drop confirmed only for GSM8K EM under quarter-shot; BBH counter-evidence confirmed (Section 5) |
| D62-4 (dated batch terms in M06) | Promote as dated vendor clause: 50 percent and 24-hour window confirmed for both Anthropic and OpenAI on 2026-12-20, with expiry wording (Section 5) |
| D62-5 (hosted distillation distinction in M08) | Condition: generic hosted-versus-self-hosted framing is inference; the OpenAI workflow is fetched as retired (shutdown 2026-12-15) and must not be taught as current (Section 5) |
| D64-1 (graph-model table in M03) | Promote the RDF triple model from the W3C Primer (informative-note caveat noted); product capability claims remain unverified (Section 4) |
| D64-4 (Leiden default, DRIFT paragraph) | Promote Leiden and local/global mechanics; use the corrected DRIFT expansion "Dynamic Reasoning and Inference with Flexible Traversal"; no Louvain-versus-Leiden ranking (Section 4) |
| D64-5 (text-to-Cypher safety gate) | Condition: parameter binding and dynamic-identifier handling confirmed on the Neo4j manual; the allow-list, `LIMIT`, depth, role, and timeout elements are labelled integrator design (Section 4) |

Explicit exclusions carried forward unchanged: the RouteLLM slide percentages, the unnamed Redis semantic-cache hit-rate range, the Smith protocol steps, the FIPA performative and field lists, the Louvain/Leiden quality ranking, label propagation as a GraphRAG alternative, the slide's DRIFT expansion, any Neo4j read-only primitive claim, any current OpenAI distillation product claim, all five conditional vendor framework rows, and every Source 61 threshold, window, and sample-size number (none exists on a fetched primary).

# Module 05: Agent Metrics, Evaluations & Benchmarking

Traditional backend telemetry (`HTTP 200`, CPU, memory) stays green while a RAG pipeline hallucinates citations or an agent calls the wrong tool five times before succeeding. Production AI engineering replaces intuition ("vibes") with three quantitative evaluation layers: **8 operational Agent Metrics**, **component-level RAG evaluation (Ragas 0.4.4)**, and **bias-controlled LLM-as-a-Judge & benchmark governance**.

---

## 1. The 8 Operational AI Agent Metrics & SLOs

Every production agent harness must emit deterministic measurements for all eight operational dimensions, segmented by task tier and model snapshot:

| # | Metric | Exact Mathematical Formula | Target / SLO & Alert Signal |
| :-: | :-- | :-- | :-- |
| **1** | **Task Success Rate** | $\text{TSR} = \dfrac{\text{successful tasks}}{\text{total tasks}}$ | Graded against deterministic end-state assertions or calibrated rubric (`>= 85%` gate) |
| **2** | **Tool Accuracy** | $\text{TA} = \dfrac{\text{correct tool calls}}{\text{total tool calls}}$ | Evaluates exact tool name **plus** schema-valid arguments (`>= 95%`) |
| **3** | **Steps Per Task** | $\mu_S = \dfrac{1}{N}\sum_{i=1}^{N} \text{steps}_i$ (track `p50` / `p95`) | Rising `p95` steps without TSR gain signals prompt drift, broken error hints, or loops |
| **4** | **Escalation Rate** | $\text{ER} = \dfrac{\text{escalated to human}}{\text{total tasks}}$ | Must remain within human staffing capacity (`maxHitlQueueDepth`) |
| **5** | **Guardrail Hit Rate** | $\text{GHR} = \dfrac{\text{blocked or rewritten actions}}{\text{total actions}}$ | Partition by `policy_id`; sudden spikes flag active attacks or miscalibrated prompts |
| **6** | **Override Rate** | $\text{OR} = \dfrac{\text{human overrides}}{\text{agent proposals}}$ | Captures silent agent errors **and** guardrail false-positive friction; feeds golden dataset |
| **7** | **Cost Per Task** | $\text{CPT} = \dfrac{1}{N}\sum_{i=1}^{N}\left(T_{\text{in},i} p_{\text{in}} + T_{\text{out},i} p_{\text{out}} + K_i p_{\text{tool}}\right)$ | Track `p50` / `p99` USD per completed task; alert on trajectory token blowups |
| **8** | **Time to Resolve (TTR)** | Wall-clock `p50` / `p90` from initial user turn to terminal state | Report **autonomous execution TTR** separately from **queued HITL wait time** |

---

## 2. Evals for Agents: Trajectory vs. Outcome

Grading only an agent's final prose answer misses dangerous intermediate behavior (e.g., querying `prod_users` unnecessarily or looping `12` times before stumbling on the right answer). Production agent evals pair **Outcome Evals** with **Trajectory Evals**:

1. **Outcome Evaluation**: Inspects deterministic side effects in sandboxed state (database rows mutated, PR diff tests passing, exact JSON contract) rather than comparing surface wording.
2. **Trajectory Evaluation**: Compares the ordered sequence of `(tool_name, args)` calls against a reference trajectory under three strictness levels:
   - **Exact Match**: Identical ordered sequence (too brittle when parallel reads can validly swap order).
   - **In-Order / Unordered Subset Match**: Required checkpoint tools executed with valid arguments without prohibited tools or policy violations.
   - **Convergence & Efficiency**: Penalizes redundant calls beyond optimal step count $S_{\text{opt}}$ via efficiency ratio $S_{\text{opt}} / S_{\text{actual}}$.

---

## 3. RAG Evaluation (Ragas 0.4.4)

Evaluating RAG end-to-end conflates retrieval failures with generator hallucinations. **Ragas** (`0.4.4` collections API — note the legacy metric API is removed in `1.0`) isolates retrieval vs. generation into five core metrics:

```mermaid
flowchart LR
  Q["Query + Reference"] --> Ret["Retriever"]
  Ret -->|"Context Precision@K & Context Recall"| Ctx["Retrieved Chunks"]
  Ctx --> Gen["Generator LLM"]
  Gen -->|"Faithfulness & Answer Relevancy"| Ans["Generated Answer"]
```

1. **Faithfulness (Generator Groundedness)**: Decomposes the generated answer into atomic factual claims $C_{\text{ans}}$ and checks whether each claim is entailed by the retrieved contexts alone:

$$\text{Faithfulness} = \frac{|\{c \in C_{\text{ans}} : \text{entailed}(c, \text{Context})\}|}{|C_{\text{ans}}|}$$

2. **Context Precision@K (Rank-Aware Retrieval Quality)**: Measures whether truly relevant chunks appear _above_ noisy chunks in the top-$K$ returned list (using binary relevance $v_k \in \{0, 1\}$ at rank $k$):

$$\text{ContextPrecision@K} = \frac{\sum_{k=1}^{K} \left(\text{Precision@}k \cdot v_k\right)}{\text{total relevant items in top } K}, \qquad \text{Precision@}k = \frac{\sum_{j=1}^{k} v_j}{k}$$

3. **Context Recall (Retrieval Completeness)**: Decomposes the ground-truth reference answer into claims $C_{\text{ref}}$ and measures the fraction supported by the retrieved context:

$$\text{ContextRecall} = \frac{|\{c \in C_{\text{ref}} : \text{attributable}(c, \text{Context})\}|}{|C_{\text{ref}}|}$$

4. **Answer / Response Relevancy**: Reverse-generates $N$ synthetic questions $q_1', \dots, q_N'$ from the generated answer alone and computes mean cosine similarity against the original question $q$:

$$\text{AnswerRelevancy} = \frac{1}{N} \sum_{i=1}^{N} \cos\!\left(E(q),\, E(q_i')\right)$$

5. **Noise Sensitivity**: Evaluates the fraction of claims in the generated response that are factually **incorrect** relative to the reference and attributable to retrieved context chunks (`relevant` or `irrelevant` context mode), exposing generators misled by distractor chunks (`0` optimal; lower is better):

$$\text{NoiseSensitivity} = \frac{\lvert\{c \in C_{\text{ans}} : \text{incorrect}(c) \land \text{entailed}(c, \text{Context})\}\rvert}{\lvert C_{\text{ans}}\rvert}$$

See [`examples/01-rag-hybrid-and-eval.test.ts`](../examples/01-rag-hybrid-and-eval.test.ts) for deterministic implementations of `faithfulness`, `contextPrecisionAtK`, and `contextRecall`.

---

## 4. LLM-as-a-Judge: Cognitive Biases & Statistical Calibration

Using an LLM judge scales rubric grading across thousands of test cases, but raw LLM judges exhibit systematic biases — **Position**, **Verbosity**, and **Self-Enhancement** biases documented by Zheng et al. (`arXiv:2306.05685`), alongside **Authority**, **Format**, and **Leniency** biases documented in evaluation literature:

| Judge Bias | Failure Symptom | Mandatory Engineering Control |
| :-- | :-- | :-- |
| **Position Bias** | Prefers Candidate A (or B) purely by prompt slot order | Run pairwise comparisons **twice with swapped order** `(A, B)` and `(B, A)`; average or mark ties |
| **Verbosity Bias** | Rewards longer, padded prose over concise accurate answers | Enforce length-controlled pairwise comparisons or discrete rubric checklists |
| **Self-Enhancement Bias** | Model $M$ scores outputs from family $M$ higher than peer families | **Never judge a generator with its own model family**; use an independent cross-family judge |
| **Authority / Sycophancy Bias** | Swayed by confident tone, fake citations, or `"As a domain authority..."` | Strip credentials/citations from unverified prose and blind model identity |
| **Format Bias** | Penalizes valid answers lacking Markdown headers or bullet lists | Normalize output formatting before passing candidates to the judge |
| **Leniency / Central Tendency** | Clusters `1–5` ratings around `4` with poor discrimination | Use **integer discrete rubrics** (`0/1/2` or binary criteria) with concrete anchor exemplars |

### 4.1 Validating Judge Alignment with Cohen's $\kappa$

Never trust an uncalibrated LLM judge. Score a stratified `100–300` sample with domain experts and measure chance-corrected inter-annotator agreement using **Cohen's kappa** ($\kappa$):

$$\kappa = \frac{p_o - p_e}{1 - p_e}$$

where $p_o$ is observed agreement and $p_e$ is expected agreement by chance. Require $\kappa \ge 0.75$ (Fleiss's "excellent" agreement, 1981; exceeding Landis & Koch's 1977 `0.61` "substantial" threshold) before gating deployments on an automated judge.

### 4.2 Eval Detection Sensitivity: Confidence Intervals and Statistical Power

A golden suite that cannot detect the regression it is meant to gate is security theatre. Treat the observed pass rate $p$ on $n$ independent cases as a binomial estimate with normal-approximation half-width $w = z_{1-\alpha/2}\sqrt{p(1-p)/n}$. At $p = 0.90$ and $n = 200$, $w \approx 4.16$ percentage points, so a real 2-point quality drop is indistinguishable from sampling noise; at $n = 3{,}600$, $w \approx 0.98$ percentage points for a single proportion, which is why small smoke suites need confidence intervals in their reports and critical release gates need larger golden sets.

**Independent samples vs paired golden-suite upgrades.** The formula below is explicitly for **two independent equal-size samples** of cases from each version. Before/after runs on the _same_ golden cases are paired observations, so power is driven by the **discordant-pair rate** $\psi = p_{10} + p_{01}$ (cases that change pass/fail status), not by two independent binomial proportions:

$$n_{\text{pairs}} \approx \left\lceil \frac{\left(z_{1-\alpha/2}\sqrt{\psi} + z_{1-\beta}\sqrt{\psi - \delta^2}\right)^2}{\delta^2} \right\rceil$$

The independent two-proportion normal approximation is a conservative design bound when cases are not paired; for independent arms:

$$n_{\text{per arm}} = \left\lceil \frac{(z_{1-\alpha/2} + z_{1-\beta})^2 \left[p_1(1-p_1) + p_2(1-p_2)\right]}{\delta^2} \right\rceil$$

For $p_1 = 0.90$, $p_2 = 0.88$, $\delta = 0.02$, and $\alpha = 0.05$, the independent-arm 95% confidence-interval boundary is roughly $1{,}879$ cases per arm ($\approx 3{,}758$ total, about 50% power); 80% power at the same effect size requires about $3{,}839$ cases per arm ($\approx 7{,}678$ total). By contrast, a paired golden-suite upgrade with an observed discordant rate $\psi = 0.08$ needs about $1{,}568$ pairs at 80% power — often far smaller because the same cases are replayed. The frequently quoted "about 3,600 cases" figure is neither a paired power calculation nor a general guarantee. **Stochastic caveat:** these binomial formulas assume independent Bernoulli case outcomes; stochastic decoding, changing judges, and repeated runs add variance beyond the binomial term, so the effective sample size is lower than the raw case count. Estimate $\psi$ from a pilot, use Wilson/normal intervals for reported deltas, compute sample size from the minimum effect the business cares about, and do not reuse an underpowered 200-case suite as proof that a model upgrade is safe. The independent-arm and paired formulas and their boundary assertions are executable in [`examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts).

---

## 5. Benchmarking Models: Contamination & Pareto Frontiers

Public leaderboards overstate production performance because benchmark test questions leak into web-scale pretraining corpora (**benchmark contamination**). Reliable internal model selection enforces three disciplines:

1. **Private, Time-Sliced Golden Datasets**: Construct evaluation suites from real anonymized production queries and HITL overrides dated **after** candidate model training cutoffs, rotating held-out slices quarterly.
2. **Pareto Cost–Latency–Quality Frontier**: Never compare models on accuracy alone. Plot **Task Success Rate** against **Cost per Task (`USD`)** and **`p95` Time to Resolve (`s`)**; eliminate strictly dominated models and route simple intents to fast, cheap models on the Pareto frontier while reserving frontier models for high-complexity escalations.
3. **Variance-Aware Comparisons**: Run multi-seed evaluations (`N >= 3` trials for stochastic tasks) and report confidence intervals (`pass@k` vs. `pass^k` consistency across all $k$ trials) rather than cherry-picking a single lucky pass.

---

## 6.. Illustrative Composite Case Study: Uncovering a Broken RAG Upgrade Before Production

_All figures and incident details in this scenario are synthetic teaching values, not benchmark results from a published deployment._

A legal-research team swapped their retriever embedding model and upgraded their generator, seeing `Answer Relevancy` rise from `0.81` to `0.86` in an informal LLM-judge check. Running the full **Ragas 0.4.4** + **8-metric** gate blocked the release after revealing two hidden regressions: (1) `Context Precision@5` dropped from `0.88` to `0.59` because an un-renormalized embedding slice pushed relevant clauses to ranks 4–5; and (2) `Faithfulness` fell from `0.94` to `0.78` because the new generator extrapolated statutory deadlines not present in the retrieved chunks (`Answer Relevancy` stayed high only because the hallucinated answers sounded directly responsive to the prompt!). Pinning `Faithfulness >= 0.92` and `Context Precision@5 >= 0.85` as hard CI gates caught the silent accuracy drop prior to customer exposure.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Floating judge-model alias silently shifting CI gate strictness**

- **Naive assumption / failure mode:** Evaluation CI invokes a floating model alias (e.g., `judge-latest`) to grade pull requests, assuming unchanged rubric prompts produce stationary scores over time.
- **Mechanism and observable signal:** When the provider rotates weights behind the alias, baseline pass rates jump or fall across every open PR simultaneously even though candidate code did not change; Cohen's $\kappa$ against the fixed human-labeled canary set drops below `0.75`.
- **Production practice and trade-off:** Pin immutable dated judge snapshots, run a fixed calibration canary slice alongside PR evals, and block automated merges whenever canary agreement drifts until re-calibrated; trade periodic manual re-labeling effort for trustworthy CI regression gates.

**Case 2: Shipping a `pass@5`-winning model to a single-attempt customer workflow**

- **Naive assumption / failure mode:** Model selection picks the candidate with the highest `pass@5` score on a coding/agent benchmark for a live customer-support agent that runs once per ticket without a test oracle.
- **Mechanism and observable signal:** High-temperature sampling yields strong best-of-5 capability while per-attempt reliability collapses (`pass^5 = p^5` drops steeply below `pass@5`), driving rising production `override_rate` and `escalation_rate` despite impressive offline benchmark charts.
- **Production practice and trade-off:** Gate single-shot user-facing workflows on `pass^k` across multi-seed trials (`N >= 3`) and reserve `pass@k` strictly for verifiable search/synthesis loops; trade extra offline eval compute (`k×` runs) for accurate production reliability estimates.

## Expert and Niche Boundary Cases

- **McNemar paired sample-size singularity when $\psi \le \delta^2$ — Trigger:** Computing `pairedProportionSampleSizePairs` with a discordant-pair rate $\psi$ at or below $\delta^2$ (e.g., `0.0004` at `delta = 0.02`). **Observable signal:** $\sqrt{\psi - \delta^2}$ becomes zero or imaginary, so an unguarded formula returns `NaN` or silently under-sizes the golden suite instead of failing loudly. **Blast radius:** Teams treat an uninformative zero-discordance pilot as sufficient proof to promote a model change. **Decision/containment rule:** Guard `discordantRate > delta ** 2` explicitly, estimate $\psi$ from a pilot run, and fall back to a larger pilot when too few cases flip. Proof: [`../examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) › `"paired golden-suite upgrade uses discordant pairs; 8% discordance needs ~1568 pairs"` — asserts `pairedProportionSampleSizePairs(0.08, 0.02) === 1568` and that `pairedProportionSampleSizePairs(0.0004, 0.02)` throws `RangeError`.
- **Two-arm CI non-overlap mistake halving statistical power — Trigger:** Sizing an independent A/B evaluation strictly for a 95% confidence-interval half-width equal to the target delta (`powerZ = 0`) instead of `80%` power (`Z_80`). **Observable signal:** Total sample count lands near `~3,758` (`~50%` power) instead of `~7,678` (`80%` power) for a `0.90 → 0.88` regression. **Blast radius:** Half of real 2-point regressions pass CI unnoticed due to Type II error. **Decision/containment rule:** Include explicit `z_{1-\beta}` in unpaired sample-size planning, or replay identical cases in a paired suite driven by discordant rate $\psi$. Proof: [`../examples/06-production-patterns-and-invariants.test.ts`](../examples/06-production-patterns-and-invariants.test.ts) › `"independent two-sample 2-point drop needs ~3758 cases for CI and ~7678 for 80% power"` — asserts total CI-boundary samples lie in `3600..3800` and 80%-power samples lie in `7600..7800`.
- **Pretraining benchmark contamination inflating public leaderboard ranks — Trigger:** Selecting a model using public static benchmarks whose prompts overlap web-scale pretraining corpora. **Observable signal:** Strong leaderboard scores fail to translate onto private post-cutoff production tickets, with sharp drops in `TSR` and `Faithfulness` immediately after launch. **Blast radius:** Costly model migration and user-facing accuracy regressions hidden until live exposure. **Decision/containment rule:** Maintain private, time-sliced golden datasets built from anonymized post-cutoff production traffic and rotate held-out slices quarterly; see [§5](#5-benchmarking-models-contamination--pareto-frontiers). Proof: non-executable — detecting memorization requires private post-cutoff traffic logs unavailable in `../examples/`.

## Continuity

- **Previous module:** [Module 04: Agent Harness & Orchestration Engineering](04-agent-harness-and-orchestration-engineering.md)
- **Next module:** [Module 06: LLMOps — Serving, Observability & CI/CD](06-llmops-serving-observability-and-cicd.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-seven-stages-nine-modules) — Stage 4 (Measurement & release).
- **Cross-track ownership:** [ml-foundations · Module 02 §3: Classification, Calibration, and Regression Metrics](../../../algorithms/ml-foundations/modules/02-ml-fundamentals-and-metrics.md#3-classification-calibration-and-regression-metrics) owns general precision/recall/Brier classification theory; this track adds the 8 operational agent metrics, Ragas 0.4.4, LLM-as-a-judge bias controls, and paired eval power sizing.
- **Cross-track ownership:** [system-design · Module 25 §3.2: Why Verbalized LLM Confidence Fails](../../system-design/modules/25-reliable-ai-systems.md#32-why-verbalized-llm-confidence-fails-calibration-ece-brier-score-and-drift) owns ECE/Brier uncertainty calibration; this track adds trajectory evals, Cohen's $\kappa$ judge gating, and benchmark contamination controls.

---

## Interview Drill

### Question 1: Why can a RAG system score high on Answer Relevancy while failing Faithfulness?

<details><summary>Answer</summary>

Answer Relevancy checks whether the generated answer addresses the user's question (measured via similarity to reverse-generated questions), regardless of where the facts came from. A model relying on memorized pretraining weights or confident hallucinations can produce a highly relevant yet completely ungrounded answer that fails Faithfulness against the retrieved context.

</details>

### Question 2: Explain why Context Precision@K is rank-aware whereas naive Precision@K is not.

<details><summary>Answer</summary>

Naive Precision@K equals `relevant / K` regardless of whether relevant chunks sit at rank 1 or rank $K$. Ragas `Context Precision@K` sums `Precision@k` weighted by binary relevance $v_k$ at each position $1 \dots K$, strictly penalizing retrievers that bury relevant chunks beneath early irrelevant distractors (which worsens Lost-in-the-Middle errors).

</details>

### Question 3: What distinguishes `pass@k` from `pass^k` when benchmarking autonomous agents?

<details><summary>Answer</summary>

`pass@k` measures the probability that _at least one_ of $k$ independent runs succeeds (useful for code synthesis with an external verifier). `pass^k` measures the probability that _all_ $k$ runs succeed consistently, which reflects production reliability for customer-facing agents where users expect success on their single live attempt.

</details>

### Question 4: Why should autonomous execution Time to Resolve (TTR) be reported separately from HITL queue wait time?

<details><summary>Answer</summary>

Combining agent compute latency (`2–15 s`) with human approval queue wait times (`minutes–hours`) conflates model/tool performance regressions with human staffing bottlenecks. Tracking both separately isolates infrastructure latency from operational HITL capacity.

</details>

### Question 5: How do you prove an LLM-as-a-Judge rubric is reliable enough to gate CI deployments?

<details><summary>Answer</summary>

Calibrate the judge against human domain experts on a stratified golden sample (`100–300` examples), control for position (A/B swap), verbosity, and self-enhancement (cross-family judge) biases, and verify chance-corrected agreement via Cohen's $\kappa \ge 0.75$ (Fleiss's "excellent" threshold) before enabling automated CI gates.

</details>

### Question 6: A team compares before and after pass rates on the same 200-case golden suite. Why is the two-independent-samples formula the wrong default, and what replaces it?

<details><summary>Answer</summary>

Because both versions run on the same cases, the outcomes are paired; power depends on the discordant pairs (cases that flip pass/fail), approximated by the McNemar/paired-proportion sample size from the discordant rate $\psi$. The independent two-proportion formula is a conservative bound if cases are unpaired, and it overestimates required $n$ when outcomes are strongly correlated. It also ignores extra variance from stochastic decoding or an LLM judge, which lowers effective sample size; pilot the discordant rate and report intervals with multi-seed variation.

- Ref: [modules/05-agent-metrics-evaluations-and-benchmarking.md](05-agent-metrics-evaluations-and-benchmarking.md#42-eval-detection-sensitivity-confidence-intervals-and-statistical-power), https://arxiv.org/abs/2211.09110

</details>

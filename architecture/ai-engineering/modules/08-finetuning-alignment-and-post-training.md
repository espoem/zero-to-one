# Module 08: Fine-Tuning, Alignment & Post-Training

Pre-trained language models predict the next token over web-scale text; they do not inherently follow instructions, respect safety boundaries, format outputs reliably, or reason through multi-step verifiable tasks. Post-training — spanning Supervised Fine-Tuning (`SFT`), Parameter-Efficient Fine-Tuning (`LoRA` / `QLoRA`), Preference Alignment (`RLHF` / `DPO`), and Reinforcement Learning with Verifiable Rewards (`RLVR`) — transforms a raw base distribution into a production model. This module establishes the scaling laws, sparse Mixture-of-Experts (`MoE`) routing mechanics, memory math, alignment objectives, and failure modes (catastrophic forgetting, synthetic model collapse) that govern when to prompt, when to retrieve (RAG), and when to train weights.

> [!NOTE]
> Low-level weight and activation quantization (`PTQ`, `QAT`, `GPTQ`, `AWQ`, `FP8`/`INT4`) and KV-cache compression (`MQA`, `GQA`, `MLA`) are owned by [`algorithms/ml-foundations` M05–M06](../../../algorithms/ml-foundations/modules/06-quantization-and-ml-monitoring.md). This module focuses on post-training adaptation, alignment, scaling trade-offs, and model-selection decisions for AI engineering.

---

## 1. Scaling Laws, Mixture-of-Experts (MoE) & Reasoning Models

### 1.1 Pre-Training vs. Inference-Optimal vs. Test-Time Compute Scaling

Compute budgets follow empirical power laws relating parameter count $N$, training tokens $D$, and compute $C \approx 6ND$ FLOPs (dense transformer forward + backward pass):

1. **Kaplan et al. (2020) vs. Chinchilla (Hoffmann et al., 2022)**: Kaplan et al. (`arXiv:2001.08361`) favored scaling $N$ faster than $D$, leaving early frontier models under-trained. Hoffmann et al. (`arXiv:2203.15556`) proved that **training-compute-optimal** scaling grows $N$ and $D$ in equal proportion: $N_{\text{opt}} \propto C^{0.5}$ and $D_{\text{opt}} \propto C^{0.5}$, at roughly **$D \approx 20N$ tokens per parameter** (e.g., Chinchilla `70B` trained on `1.4T` tokens matched or beat `280B` Gopher).
2. **Inference-Optimal Over-Training**: Chinchilla minimizes _training_ FLOPs, ignoring lifetime serving cost. Modern open-weight models (`Llama`, `Qwen`, `Gemma`) intentionally **over-train** smaller parameter counts to $100N\text{–}1{,}000N+$ tokens (`8B` trained on `15T+` tokens) because serving a smaller model billions of times amortizes extra pre-training compute within weeks.
3. **Test-Time Compute Scaling (Reasoning / "Thinking" Models)**: Rather than fixing compute per output token, reasoning models spend variable hidden chain-of-thought tokens trained via **Reinforcement Learning with Verifiable Rewards (`RLVR`)** (e.g., unit-test pass/fail, formal math verifiers, `GRPO` group-relative policy optimization). Use reasoning models for multi-step coding, math, formal verification, and planning where accuracy justifies higher `TTFT` and output token spend; use non-reasoning fast models for classification, extraction, and latency-critical chat.

### 1.2 Sparse Mixture-of-Experts (MoE) Mechanics

Dense transformers activate every parameter on every token ($2N$ FLOPs/token during decode). A **Mixture-of-Experts (`MoE`)** layer replaces the dense FFN with $E$ parallel expert FFNs and a lightweight learned gating network $G(x) = \text{TopK}(\text{softmax}(x W_g), k)$ that routes each token to only $k \ll E$ experts (typically $k \in \{2, 8\}$ out of $E \in \{8, 64, 256\}$):

$$y(x) = \sum_{i \in \text{TopK}(G(x))} G(x)_i \cdot \text{FFN}_i(x)$$

- **Total vs. Active Parameters**: An MoE model with `235B` total parameters and `22B` active parameters matches the per-token FLOPs of a `22B` dense model while retaining far larger parametric capacity, **but still requires VRAM for all `235B` weights** across the serving cluster.
- **Load-Balancing Collapse**: Without regularization, routers collapse onto 1–2 "popular" experts, starving the rest. Training adds an auxiliary load-balancing loss (or auxiliary-loss-free dynamic router bias updates) to keep token dispatch uniform across experts.
- **Determinism Caveat**: Expert capacity limits drop or overflow tokens depending on co-batched requests, which is one reason `temperature = 0` is non-deterministic under continuous batching (Module 01).

### 1.3 Names for Kinds of Models

Lists of "types of LLMs" mix different properties. One model can have several of these names at once, for example a small vision-language model that is a mixture of experts:

| Name | Property that it describes | What it changes for an agent |
| :-- | :-- | :-- |
| **Mixture of experts (MoE)** | Architecture: only some experts work on each token (§1.2) | Speed and memory of the server, not the way you call the model |
| **Reasoning model** | Training: it writes a long chain of thought first (§1.1) | Better plans and code, more output tokens and a later first answer |
| **Vision-language model (VLM)** | Input: a vision encoder feeds the language model, for example [LLaVA](https://arxiv.org/abs/2304.08485) | The agent can read screenshots and scans. Text inside an image is untrusted input too |
| **Small language model (SLM)** | Size, without an agreed limit | Cheap and local. A [position paper](https://arxiv.org/abs/2506.02153) argues that it is enough for many narrow, repeated steps of an agent; test this on your steps |
| **Large action model (LAM)** | Purpose: trained to produce actions such as clicks and calls, not only text ([Wang et al.](https://arxiv.org/abs/2412.10047)) | An ordinary model with tool calling fills the same role in most agents |
| **Large concept model (LCM)** | Research: it predicts the embedding of the next sentence instead of the next token ([LCM team](https://arxiv.org/abs/2412.08821)) | Nothing yet; know the idea |
| **Hierarchical model (HLLM)** | Research: one model describes items, a second one predicts what a user wants next ([Chen et al.](https://arxiv.org/abs/2409.12740)) | A recommender system, not a part of a usual agent |

Choose for each step, not for the whole agent: take the smallest model that passes the evaluation of that step, and send the rest to a larger one ([Module 06 §2.1](06-llmops-serving-observability-and-cicd.md#21-model-routing-cascading--asynchronous-batch-apis)).

---

## 2. The Post-Training Pipeline: SFT, RLHF, DPO & RLVR

```mermaid
flowchart LR
  Base["Base Pre-Trained LLM (Next-Token Distribution)"] --> SFT["Stage 1: SFT / Instruction Tuning (Curated Input → Output Pairs)"]
  SFT --> Pref["Stage 2: Preference Alignment (RLHF / PPO or DPO)"]
  Pref --> Ver["Stage 3: RLVR / GRPO (Verifiable Math, Code & Tool Rewards)"]
  Ver --> Prod["Production Instruct / Reasoning Model"]
```

| Stage | Training Signal | Objective & Mechanics | Production Role & Pitfalls |
| :-- | :-- | :-- | :-- |
| **Supervised Fine-Tuning (`SFT`)** | Curated `(prompt, ideal_response)` pairs (`1k–100k` high-signal examples) | Cross-entropy loss masked to assistant response tokens only | Teaches instruction following, tone, JSON/tool format; **data quality dominates volume** — noisy labels degrade reasoning quickly |
| **RLHF (`PPO`)** | Human preference pairs `(x, y_w, y_l)` → Reward Model $r_\phi(x, y)$ → PPO policy update | Maximizes $\mathbb{E}[r_\phi(x, y)] - \beta \, D_{\text{KL}}(\pi_\theta \| \pi_{\text{ref}})$ | Strong online exploration, but requires `4` models in memory (policy, ref, reward, critic) and suffers from **reward hacking** (verbosity, sycophancy) |
| **Direct Preference Optimization (`DPO`)** | Offline preference pairs `(x, y_w, y_l)` directly (no separate reward model) | Closed-form Bradley–Terry logistic loss over policy-to-reference log-odds (Rafailov et al., `arXiv:2305.18290`) | Eliminates reward-model instability and PPO hyperparameter fragility; sensitive to off-policy distribution shift if preference data is stale |
| **RLVR (`GRPO` / Verifier RL)** | Programmatic binary/graded verifiers (compilers, unit tests, symbolic solvers) | Samples $G$ completions per prompt, normalizes rewards within group (no critic network), reinforces verified reasoning traces | Eliminates learned reward hacking for verifiable domains; does not directly apply to subjective creative writing |

### 2.1 Formal DPO Objective

Rafailov et al. (`arXiv:2305.18290`) showed that the optimal KL-constrained RLHF policy implies an exact closed-form reward reparameterization $r(x, y) = \beta \log \frac{\pi_\theta(y \mid x)}{\pi_{\text{ref}}(y \mid x)} + \beta \log Z(x)$, collapsing alignment into a single supervised-style binary cross-entropy loss:

$$\mathcal{L}_{\text{DPO}}(\pi_\theta; \pi_{\text{ref}}) = -\mathbb{E}_{(x, y_w, y_l)} \left[ \log \sigma\!\left( \beta \log \frac{\pi_\theta(y_w \mid x)}{\pi_{\text{ref}}(y_w \mid x)} - \beta \log \frac{\pi_\theta(y_l \mid x)}{\pi_{\text{ref}}(y_l \mid x)} \right) \right]$$

where $\sigma(z) = 1 / (1 + e^{-z})$ is the logistic sigmoid, $y_w$ is the preferred completion, $y_l$ is the dispreferred completion, and $\beta \in [0.05, 0.5]$ controls KL divergence strength from the frozen reference policy $\pi_{\text{ref}}$. Increasing $\beta$ penalizes drift from $\pi_{\text{ref}}$ more aggressively. See [`examples/04-finetuning-a2a-routing-and-sql.test.ts`](../examples/04-finetuning-a2a-routing-and-sql.test.ts) for an executable proof of DPO preference monotonicity.

---

## 3. Parameter-Efficient Fine-Tuning: Full Fine-Tuning vs. LoRA vs. QLoRA

Full fine-tuning of a $P$-parameter model in `BF16` with mixed-precision AdamW requires storing weights (`2P` bytes), gradients (`2P` bytes), and `FP32` master weights + first/second optimizer moments (`12P` bytes) — roughly **`16 bytes per parameter`** before activations (`~1.12 TB` VRAM for a `70B` model).

### 3.1 LoRA (Low-Rank Adaptation)

Hu et al. (`arXiv:2106.09685`) froze the pre-trained weight matrix $W_0 \in \mathbb{R}^{d_{\text{out}} \times d_{\text{in}}}$ and constrained the weight update $\Delta W$ to a low-rank decomposition $\Delta W = B A$ with $B \in \mathbb{R}^{d_{\text{out}} \times r}$, $A \in \mathbb{R}^{r \times d_{\text{in}}}$, and rank $r \ll \min(d_{\text{in}}, d_{\text{out}})$:

$$h = W_0 x + \frac{\alpha}{r} B A x$$

- **Initialization**: $A \sim \mathcal{N}(0, \sigma^2)$ and $B = 0$ so $\Delta W = 0$ at step 0 (preserving base behavior).
- **Zero Inference Latency**: At deployment, $W_{\text{merged}} = W_0 + \frac{\alpha}{r}BA$ merges directly into base weights with **zero** extra inference FLOPs, or multiple tenant adapters can be hot-swapped dynamically on a single shared vLLM base model (Module 06).
- **Trainable Parameter Reduction**: A square $d \times d$ projection drops from $d^2$ trainable parameters to $2rd$ (e.g., for $d = 4{,}096$ and $r = 16$, trainable weights drop from `16.78M` to `131,072` — a **`99.22%`** reduction).

### 3.2 QLoRA (Quantized LoRA)

Dettmers et al. (`arXiv:2305.14314`) pushed single-GPU fine-tuning further by combining three innovations:

1. **4-bit NormalFloat (`NF4`)**: Information-theoretically optimal 4-bit quantization bins for normally distributed pre-trained weights, cutting frozen base weight storage from `2 bytes/param` to `~0.5 bytes/param`.
2. **Double Quantization**: Quantizes the per-block quantization constants themselves (`FP32` → `FP8`), saving another `~0.37 bits/param`.
3. **Paged Optimizers**: Uses NVIDIA unified memory to page optimizer states to host RAM during gradient-checkpointing spikes, preventing OOM crashes on long sequences.

| Method | Frozen Base Storage | Optimizer State Scope | Trainable Params | Serving Flexibility | Best Fit |
| :-- | :-- | :-- | :-: | :-- | :-- |
| **Full Fine-Tuning** | N/A (all `BF16` + `FP32` master) | `100%` of weights (`~16 B/param`) | `100%` | Dedicated full checkpoint per model | Continued pre-training, heavy domain/language shifts |
| **LoRA (`BF16` base)** | `2 B/param` | Adapters only (`0.1%–2%` of weights) | `0.1%–2%` | Merge into weights or hot-swap multi-tenant adapters | Task specialization, format adherence, style alignment |
| **QLoRA (`NF4` base)** | `~0.55 B/param` | Adapters only (paged) | `0.1%–2%` | Dequantize/merge or serve adapter over quantized base | Memory-constrained training (`70B` on 1× `48–80 GB` GPU); `~20%–35%` slower step time from on-the-fly dequantization |

---

## 4. Production Failure Modes: Forgetting, Distillation & Synthetic Data

### 4.1 Catastrophic Forgetting & Overfitting

Updating weights heavily on a narrow dataset erodes general reasoning, coding, and safety refusals (**catastrophic forgetting**). Defenses:

- **Data Replay Mixture**: Mix `10%–30%` general high-quality instruction data alongside domain examples during SFT.
- **Regularized Capacity**: Prefer lower LoRA rank (`r = 8–32`), low learning rates (`1e-5` to `2e-4`), `1–3` epochs max, early stopping on a held-out validation loss, and KL penalty $\beta$ during DPO/RLHF.
- **Regression Eval Suite**: Evaluate **both** target-task metrics _and_ general capability + safety refusal benchmarks before promoting any checkpoint.

### 4.2 Knowledge Distillation

**Knowledge Distillation** (Hinton et al., `arXiv:1503.02531`) transfers capabilities from a large **teacher** model (`70B–600B+`) into a small, fast **student** model (`1B–8B`) by training the student on teacher logit distributions (KL divergence at temperature $T > 1$) or filtered teacher reasoning traces (sequence-level distillation). Distillation routinely delivers `5×–20×` lower serving cost and `3×–8×` lower latency on narrow production tasks (routing, structured extraction, reranking), subject to the teacher provider's Terms of Service.

### 4.3 Synthetic Data & Model Collapse

Generating training pairs with a frontier teacher unlocks domains lacking human labels, but recursive self-training carries a proven mathematical hazard. Shumailov et al. (_Nature_, 2024, _"The Curse of Recursion"_) proved that iteratively training generation $n+1$ primarily on uncurated outputs of generation $n$ induces **model collapse**: rare probability-distribution tails vanish irreversibly, variance shrinks, and later generations converge to repetitive, degraded text. Mitigations:

1. **Accumulate, Never Replace**: Always retain original human-authored data in the training mix rather than replacing real corpora with synthetic outputs.
2. **External Verification Filtering**: Filter synthetic outputs through deterministic verifiers (compilers, unit tests, SQL execution, schema validators) rather than unverified LLM self-judging.
3. **Deduplication & Diversity Audits**: Measure semantic embedding diversity and exact/near-duplicate rates (MinHash) before training.

---

## 5. Decision Matrix: Prompting vs. RAG vs. Fine-Tuning & Open vs. Closed Models

A core engineering principle: **fine-tuning reliably changes _form_ (style, tone, schema adherence, domain jargon, latency via distillation), whereas RAG reliably supplies _mutable facts_**. Attempting to inject rapidly changing product catalogs or customer policies via fine-tuning fails because parametric weights cannot enforce per-user ACLs, cannot cite exact sources, and require retraining on every update.

| Dimension | Prompt / Context Engineering | RAG (Retrieval-Augmented) | Fine-Tuning (`SFT` / `LoRA` / `DPO`) |
| :-- | :-- | :-- | :-- |
| **Primary Strength** | Fast iteration, zero training infra | Mutable facts, citations, per-tenant ACLs | Consistent output style/format, domain reasoning, small-model distillation |
| **Freshness Latency** | Immediate (edit prompt) | Seconds to minutes (re-index) | Hours to days (train + eval + deploy) |
| **Hallucination / Grounding** | Moderate | High (verifiable citations + abstention) | Does **not** prevent factual hallucination on unseen facts |
| **Unit Economics** | High per-call prompt tokens | Retrieval + moderate prompt tokens | Shorter prompts + smaller student model → lowest marginal cost at high QPS |

**Open-Weight vs. Closed API Selection**: Default to closed frontier APIs during product discovery to maximize capability and avoid GPU fleet ops. Migrate specific high-volume workloads to self-hosted open-weight models (`vLLM`/`SGLang`, Module 06) only when sustained GPU utilization exceeds `~40%–60%`, strict data residency/air-gapped compliance forbids external egress, or custom LoRA/distilled student models yield verified cost/latency wins on your golden eval set.

---

## 6. Illustrative Composite Case Study: Replacing a $14k/mo Frontier Extractor with a Distilled QLoRA 8B Model

_All figures and incident details in this scenario are synthetic teaching values, not benchmark results from a published deployment._

A legal-ops team spent `\$14,200/month` calling a frontier API with a `6,500`-token few-shot prompt to extract `22` structured contract clauses. They first tried naive fine-tuning on `200` unverified synthetic examples and saw general JSON compliance drop and clause hallucinations rise (`catastrophic forgetting` + noisy synthetic labels). Switching to a disciplined post-training loop — (1) curating `4,200` human-verified + schema-checked teacher traces mixed with `15%` general instruction replay data, (2) training a rank-`16` `QLoRA` adapter on an `8B` open-weight model (`~9 GB` VRAM on a single GPU), (3) running `DPO` on `600` hard-negative preference pairs where the SFT model missed subtle negation clauses, and (4) gating deployment on both the `22`-clause golden F1 set and general safety regressions — matched frontier accuracy (`96.4%` vs `96.1%`) while cutting monthly serving spend by `79%` and p95 latency from `4.8 s` to `0.65 s`.

---

## 7. Practitioner Version History & Then vs. Now

| Era | Dominant Practice | Current Standard (2026) | Why It Changed |
| :-- | :-- | :-- | :-- |
| **2020–2022** | Full fine-tuning (`FP32`/`FP16`), Kaplan parameter-heavy scaling, manual PPO RLHF | **Chinchilla + inference-optimal over-training**, **LoRA/QLoRA (`NF4`)**, **DPO**, and **RLVR (`GRPO`)** | Full FT VRAM (`16 B/param`) and PPO 4-model instability made post-training inaccessible; inference-optimal scaling and verifiable RL unlocked smaller, sharper models |
| **2023–2024** | Fine-tuning LLMs to memorize company wikis | **RAG for mutable knowledge + Fine-tuning for behavior/distillation** | Parametric weights cannot enforce document ACLs, drift stale immediately, and hallucinate citations |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Off-policy DPO distribution shift degrading negation and format fidelity**

- **Naive assumption / failure mode:** Teams run DPO using a static archive of preference pairs sampled months earlier from a different base checkpoint, assuming offline Bradley–Terry optimization transfers cleanly after SFT updates.
- **Mechanism and observable signal:** Because vanilla DPO never draws fresh on-policy completions, it assigns gradient mass to stale dispreferred mistakes while leaving the new SFT model's real negation/formatting errors unpenalized; validation DPO loss falls even as held-out task F1 regresses and output verbosity climbs.
- **Production practice and trade-off:** Generate fresh candidate pairs from the current SFT policy (iterative/on-policy DPO) and evaluate on a frozen hard-negative negation slice plus general capability benchmarks; trade extra rollout and labeling compute for aligned policy-matched updates.

**Case 2: OOM crashes from sizing MoE serving nodes on active parameters**

- **Naive assumption / failure mode:** Capacity planners reserve GPU HBM for a `235B`-total / `22B`-active MoE model using `22B` dense memory calculators because per-token latency resembles a `22B` model.
- **Mechanism and observable signal:** Every token in a batch routes to different subsets of experts, so serving engines must load all `235B` expert weights into GPU HBM; containers crash immediately at model load with CUDA OOM despite low predicted FLOP utilization.
- **Production practice and trade-off:** Size VRAM strictly on _total_ parameters (plus KV cache and activations) across tensor/expert-parallel GPUs, and reserve _active_ parameters strictly for per-token FLOP/latency estimates; trade larger multi-GPU VRAM pools for lower decode compute per token.

## Expert and Niche Boundary Cases

- **Degenerate LoRA rank boundary `rank <= 0` or `rank >= hiddenDim` — Trigger:** Passing `rank: 0` or a rank equal to/exceeding `hiddenDim` into adapter configuration or VRAM estimation. **Observable signal:** `estimateLoraAndVram` throws `Error('LoRA rank r must satisfy 0 < r < hiddenDim')`; full-rank adapters eliminate parameter savings (`2 * r * d >= d^2`). **Blast radius:** Misconfigured training jobs either crash at initialization or allocate more trainable parameters than full fine-tuning while keeping adapter indirection. **Decision/containment rule:** Enforce `0 < r < hiddenDim` before allocating training memory and verify `qloraVramGb < loraVramGb < fullFtVramGb` alongside trainable ratio targets. Proof: [`../examples/04-finetuning-a2a-routing-and-sql.test.ts`](../examples/04-finetuning-a2a-routing-and-sql.test.ts) › `"proves LoRA parameter reduction and QLoRA NF4 VRAM savings vs full fine-tuning"` — asserts `trainableRatio < 0.002`, `fullFtVramGb > 1000`, `qloraVramGb < 45`, monotonic VRAM ordering, and throws `/LoRA rank/` on `rank: 0`.
- **DPO logistic-loss overflow at large negative reward margins — Trigger:** Evaluating $-\log \sigma(z)$ naively via `Math.log(1 + Math.exp(-z))` when an inverted policy produces a strongly negative implicit reward margin $z \ll 0$. **Observable signal:** `Math.exp(-z)` overflows to `Infinity` and corrupts gradients, whereas the piecewise stable branch `-z + Math.log1p(Math.exp(z))` remains finite and strictly exceeds $\ln 2$ for inverted policies. **Blast radius:** NaN loss spikes abort alignment runs mid-epoch during off-policy or high-$\beta$ updates. **Decision/containment rule:** Always implement log-sigmoid stably in piecewise form, verify `beta > 0`, and check margin direction on unit fixtures before launching training. Proof: [`../examples/04-finetuning-a2a-routing-and-sql.test.ts`](../examples/04-finetuning-a2a-routing-and-sql.test.ts) › `"proves DPO loss strictly decreases as preferred log-ratio rises above rejected"` — asserts `inverted.implicitRewardMargin < 0`, `aligned.implicitRewardMargin > 0`, `aligned.loss < inverted.loss`, and `aligned.loss < Math.log(2)`.
- **QLoRA activation-memory spikes exceeding weight-only VRAM estimates — Trigger:** Training long sequences (`8k–32k` tokens) on a `48–80 GB` GPU sized solely from frozen `NF4` base weight + adapter state formulas. **Observable signal:** GPU OOM hits during the forward/backward pass on long batches even though static weight memory sits comfortably below capacity. **Blast radius:** Unstable mid-epoch crashes and lost checkpoint compute hours. **Decision/containment rule:** Add activation, gradient-checkpointing, and on-the-fly dequantization buffer headroom on top of static VRAM estimates and enable paged optimizers; see [§3.2](#32-qlora-quantized-lora). Proof: non-executable — transient training activation footprints depend on CUDA allocator and batch sequence length profiles outside `../examples/`.

## Continuity

- **Previous module:** [Module 07: AI Security Stack & Responsible AI](07-ai-security-stack-and-responsible-ai.md)
- **Next module:** [Module 09: AI Engineering Vocabulary](09-ai-engineering-vocabulary.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-seven-stages-nine-modules) — Stage 6 (Adaptation & model selection).
- **Cross-track ownership:** [ml-foundations · Module 06 §1: Weight & Activation Quantization](../../../algorithms/ml-foundations/modules/06-quantization-and-ml-monitoring.md#1-weight--activation-quantization) owns PTQ/QAT/GPTQ/AWQ quantization math; this track adds QLoRA `NF4` fine-tuning economics and RAG-vs-FT selection criteria.
- **Cross-track ownership:** [ml-foundations · Module 06 §1.5: Compression Siblings: Pruning and Distillation](../../../algorithms/ml-foundations/modules/06-quantization-and-ml-monitoring.md#15-compression-siblings-pruning-and-distillation) owns temperature-scaled distillation compression math; this track adds LLM post-training distillation workflows and Model Collapse mitigations.
- **Cross-track ownership:** [ml-foundations · Module 05 §2: The 8 KV-Cache Compression Methods](../../../algorithms/ml-foundations/modules/05-kv-cache-compression-and-inference-math.md#2-the-8-kv-cache-compression-methods) owns KV-cache compression math; this track adds MoE total-vs-active VRAM planning for post-trained models.

---

## Interview Drill

### Question 1: Why does Chinchilla scaling (`D ≈ 20N`) differ from how modern open-weight models (`8B` trained on `15T+` tokens) are actually trained?

<details><summary>Answer</summary>

Chinchilla minimizes **pre-training compute** for a fixed training FLOP budget by scaling parameters $N$ and training tokens $D$ equally ($D \approx 20N$). However, production deployments incur far more total compute during **inference** than training. Over-training smaller models (`100N–1,000N+` tokens) spends more upfront training FLOPs so the resulting smaller model achieves near-larger-model quality at drastically lower serving latency, VRAM, and per-token cost.

</details>

### Question 2: Compare Full Fine-Tuning, LoRA, and QLoRA in terms of VRAM footprint, trainable parameters, and serving latency.

<details><summary>Answer</summary>

Full fine-tuning updates 100% of weights and needs `~16 bytes/param` in mixed-precision AdamW (`BF16` weights + gradients + `FP32` master/moments). LoRA freezes `BF16` base weights (`2 B/param`) and trains low-rank matrices $B \in \mathbb{R}^{d_{\text{out}} \times r}, A \in \mathbb{R}^{r \times d_{\text{in}}}$ (`0.1%–2%` of params), merging cleanly via $W_0 + \frac{\alpha}{r}BA$ for **zero** inference latency overhead. QLoRA quantizes frozen base weights to 4-bit `NF4` (`~0.55 B/param`) with double quantization and paged optimizers, fitting `70B` fine-tuning on a single `48–80 GB` GPU at the cost of `~20%–35%` slower training steps from dequantization.

</details>

### Question 3: How does Direct Preference Optimization (DPO) simplify RLHF, and what trade-off does it introduce?

<details><summary>Answer</summary>

RLHF trains a separate reward model and runs online PPO with 4 models in memory, which is sensitive to reward hacking and hyperparameter instability. DPO analytically eliminates the reward model by expressing the implicit reward as $\beta \log(\pi_\theta / \pi_{\text{ref}})$ and optimizing a single binary cross-entropy loss directly over offline `(preferred, dispreferred)` pairs. The trade-off is that vanilla offline DPO does not sample fresh on-policy completions, making it more vulnerable to distribution shift if the preference dataset diverges from the current policy.

</details>

### Question 4: Why can fine-tuning NOT reliably replace RAG for mutable enterprise knowledge?

<details><summary>Answer</summary>

Fine-tuning alters statistical weights rather than indexing discrete records: (1) new or updated facts require retraining and redeployment; (2) parametric weights cannot enforce per-user/per-tenant document ACLs at query time; (3) models cannot reliably cite exact source URLs or abstain when a fact is missing; and (4) aggressive fine-tuning on narrow facts triggers catastrophic forgetting of general reasoning.

</details>

### Question 5: What is Model Collapse (Shumailov et al., 2024), and how do you safely use synthetic training data?

<details><summary>Answer</summary>

Model collapse is the progressive degeneration that occurs when generative models are recursively trained on uncurated outputs of earlier model generations: low-probability distribution tails vanish and variance shrinks until outputs become repetitive and erroneous. Safe synthetic pipelines always retain real human data in the mixture, filter synthetic samples through external deterministic verifiers (compilers, unit tests, schema/SQL checks), and audit semantic diversity and deduplication.

</details>

### Question 6: In a Mixture-of-Experts (MoE) model, why does VRAM scale with _total_ parameters while per-token latency scales closer to _active_ parameters?

<details><summary>Answer</summary>

For each token, the MoE router activates only the top-$k$ experts (e.g., `2` of `64`), so per-token matrix-multiplication FLOPs depend only on the active parameter count. However, because different tokens in a sequence or batch route to different experts, **all** expert weights must remain resident in GPU HBM across the serving cluster, so total VRAM scales with total parameters.

</details>

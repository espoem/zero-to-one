# Module 06: Quantization & Production ML Monitoring

Deploying models at scale requires compressing weights and activations to fit tight GPU VRAM and latency budgets—and then continuously verifying that compressed or full-precision models do not silently decay as live traffic evolves. This module formalizes uniform affine quantization, **PTQ**, **QAT**, **GPTQ**, and **AWQ**, evaluates FP8/INT4 perplexity vs. memory trade-offs, and builds a production statistical drift framework combining **PSI**, **two-sample KS testing**, shadow deployment, and automated retraining gates.

---

## 1. Weight & Activation Quantization

### 1.1 Affine Uniform Quantization

Mapping a floating-point tensor $w \in [w_{\min}, w_{\max}]$ to a $b$-bit integer grid $[q_{\min}, q_{\max}]$ uses scale $s > 0$ and integer zero-point $z$:

$$q = \mathrm{clamp}\!\left(\left\lfloor \frac{w}{s} \right\rceil + z,\; q_{\min},\; q_{\max}\right), \qquad \hat{w} = s\,(q - z)$$

- **Asymmetric** ($q \in [0, 2^b - 1]$): $s = \frac{w_{\max} - w_{\min}}{2^b - 1}$, $z = \lfloor -w_{\min}/s \rceil$. Tightest dynamic range utilization for non-symmetric activations (e.g., post-ReLU), at the cost of extra zero-point cross-terms inside integer GEMM.
- **Symmetric** ($q \in [-(2^{b-1}-1), 2^{b-1}-1]$): $s = \frac{\lVert w\rVert_\infty}{2^{b-1}-1}$, $z = 0$. Zero-point vanishes, simplifying GEMM inner loops for centered weights.

<!-- algorithm: QUANTIZE_SYMMETRIC_INT4 lib=../examples/ts/lib/02-nn-and-quantization.ts#quantizeSymmetricInt4 -->

```text
QUANTIZE_SYMMETRIC_INT4(weights)
1  maxAbs <- 0
2  for each w in weights
3      // invariant: maxAbs equals max(|w_k|) over all visited weights
4      if |w| > maxAbs then maxAbs <- |w|
5  qMax <- 7
6  scale <- if maxAbs == 0 then 1 else maxAbs / qMax
7  return [clamp(round(w / scale), -qMax, qMax) * scale for w in weights]
```

Time complexity: $\mathcal{O}(n)$ for $n$ weights; space complexity: $\mathcal{O}(n)$ for the quantized/dequantized vector. Reference implementation: [`../examples/ts/lib/02-nn-and-quantization.ts`](../examples/ts/lib/02-nn-and-quantization.ts) (`quantizeSymmetricInt4`).

**Optimizations:** Splitting tensors into blocks of `g = 128` weights bounds single-outlier `maxAbs` expansion to 128 elements instead of the entire row or tensor; trade-off is `~0.0156 B/elem` extra storage for per-group FP16 scale metadata.

- **Group-wise quantization**: Splitting rows into blocks of `g = 128` elements with independent $(s, z)$ bounds outlier blast radius to 128 weights for `~0.016–0.031` extra bytes per element (FP16 scale alone costs `0.0156 B/elem` at `g = 128` and `0.125 B/elem` at `g = 16`; scale + zero-point costs `~0.031 B/elem` at `g = 128` and `0.25 B/elem` at `g = 16`).

### 1.2 PTQ vs. QAT (Straight-Through Estimator)

- **Post-Training Quantization (PTQ)**: Calibrates scales and minimizes layer-wise reconstruction error $\lVert W X - \hat{W} X \rVert_F^2$ over a small unlabeled calibration sample (`128–512` sequences) without gradient updates. Cheap (minutes to hours), near-lossless at **FP8 / INT8**, but naive round-to-nearest (RTN) degrades steeply at `<= 4` bits on LLMs.
- **Quantization-Aware Training (QAT)**: Inserts fake-quantize nodes ($\text{dequant}(\text{quant}(w))$) in the forward pass during training or fine-tuning. Because $\lfloor \cdot \rceil$ has zero derivative almost everywhere, backward passes use the **Straight-Through Estimator (STE)**:

$$\frac{\partial \mathcal{L}}{\partial w} \approx \frac{\partial \mathcal{L}}{\partial \hat{w}} \cdot \mathbb{I}\!\left(w \in [(q_{\min} - z)s,\; (q_{\max} - z)s]\right)$$

QAT recovers accuracy down to 2–3 bits (and FP4) but demands full training infrastructure, optimizer states, and training corpus access.

### 1.3 Second-Order & Activation-Aware PTQ: GPTQ & AWQ

| Method | Primary Paper | Core Mathematical Mechanism | Trade-Offs |
| --- | --- | --- | --- |
| **GPTQ** | Frantar et al. 2022, [arXiv:2210.17323](https://arxiv.org/abs/2210.17323) | Uses approximate layer Hessian $\mathbf{H} = 2XX^{\top}$ (Cholesky inverse). Quantizes weight column $j$, then compensates remaining unquantized columns $j+1:$ via optimal residual update $\boldsymbol{\delta} = -\frac{w_j - \hat{w}_j}{[\mathbf{H}^{-1}]_{jj}}\mathbf{H}^{-1}_{:,j}$ | Quantizes 175B model to 3–4 bits in ~4 GPU-h; `3.25x` (A100) / `4.5x` (A6000) speedup; can slightly overfit narrow calibration sets |
| **AWQ** | Lin et al. 2023, [arXiv:2306.00978](https://arxiv.org/abs/2306.00978) | Observes `~1%` **activation-salient** weight channels dominate quantization error. Leaves weights uncompensated and instead multiplies salient input weight columns by $s_j = (\mathrm{mean}\lvert X_{:,j}\rvert)^\alpha$ while dividing activations by $s_j$: $y = (W\,\mathrm{diag}(\mathbf{s}))(\mathrm{diag}(\mathbf{s})^{-1}\mathbf{x})$ | Grid-searches $\alpha \in [0, 1]$ without backprop or Hessian inversion; generalizes cleanly out-of-distribution; `> 3x` speedup over FP16 in TinyChat |

_(Numeric proof comparing naive RTN vs. AWQ salient-channel scaling quantization error lives in [`examples/ts/02-nn-and-quantization.test.ts`](../examples/ts/02-nn-and-quantization.test.ts).)_

### 1.4 Precision Case Study: FP16 vs. FP8 vs. INT4-AWQ (70B Model)

| Format | Weight Memory (70B) | Decode Arithmetic / Bottleneck | Typical Quality Impact |
| --- | --- | --- | --- |
| **BF16 / FP16** | `~140 GB` (needs `>= 2x 80GB H100`) | HBM-bandwidth bound at low batch | Reference baseline |
| **FP8 (E4M3)** | `~70 GB` (fits `1x 80GB` tightly; `2x` w/ KV) | Native Hopper/Blackwell FP8 Tensor Cores (`2x` FLOPs + `2x` bandwidth) | Near-zero perplexity delta (`< 0.1` PPL) |
| **INT4 (AWQ/GPTQ `g=128`)** | `~39–42 GB` (fits single `80GB` GPU w/ `~35 GB` KV!) | Weight-only dequantize to FP16 on the fly (`W4A16`); cuts HBM reads `~3.5x` | Slight perplexity rise (`~0.1–0.3` PPL); huge single-GPU latency win at small $B$ |

### 1.5 Compression Siblings: Pruning and Distillation

Quantization is one of three common model-compression siblings; pruning removes weights and distillation transfers a teacher's function into a smaller student. They compose, but each has a different invariant.

**Magnitude pruning.** Given weight matrix $W$ and target keep fraction $p \in (0,1]$, rank entries by descending absolute magnitude $|w_{ij}|$, with ascending index as the tie-break, keep the top $k = \lceil p\,d \rceil$ entries ($d$ parameters), and produce a binary rank mask $m_{ij} = \mathbb{1}[\text{rank}_{ij} \le k]$ so the mask has exactly $k$ non-zeros even when weights tie, and sparse weights $\tilde{W} = W \odot m$. The sparsity is $1 - \|\tilde{W}\|_0 / d$. Unstructured pruning removes individual weights, while structured pruning removes whole channels, heads, or filters and therefore yields dense speedups on ordinary hardware; unstructured sparsity only translates into latency when the runtime uses sparse kernels or specialized accelerators. The canonical three-step recipe from Han et al. (NIPS 2015, [`arXiv:1506.02626`](https://arxiv.org/abs/1506.02626)) is train, prune the smallest-magnitude connections, then retrain the surviving weights; the paper reported `9x` parameter reduction on AlexNet (`61M -> 6.7M`) and `13x` on VGG-16 (`138M -> 10.3M`) without accuracy loss on ImageNet. Pruning by magnitude is a heuristic, not a guarantee: a small weight can matter under a high-curvature input direction, so accuracy must be re-measured after each prune-and-retrain round.

**Knowledge distillation.** A teacher with logits $z^{T}$ (an ensemble or larger model) supervises a student with logits $z^{S}$. Define the soft temperature-scaled probabilities $p_i^{(T,\tau)} = \frac{\exp(z_i^{T}/\tau)}{\sum_j \exp(z_j^{T}/\tau)}$ and $p_i^{(S,\tau)} = \frac{\exp(z_i^{S}/\tau)}{\sum_j \exp(z_j^{S}/\tau)}$, and the hard student distribution at temperature 1, $p_i^{(S,1)} = \frac{\exp(z_i^{S})}{\sum_j \exp(z_j^{S})}$. Hinton, Vinyals and Dean (2015, [`arXiv:1503.02531`](https://arxiv.org/abs/1503.02531)) train the student with a convex combination of the hard-label cross-entropy (evaluated at $\tau=1$) and the soft-target cross-entropy, scaled by $\tau^2$:

$$\mathcal{L}_{\text{KD}} = \alpha\,\mathrm{CE}(y, p^{(S,1)}) + (1-\alpha)\,\tau^2\,\mathrm{CE}(p^{(T,\tau)}, p^{(S,\tau)})$$

<!-- algorithm: MAGNITUDE_PRUNE lib=../examples/ts/lib/02-nn-and-quantization.ts#magnitudePrune -->

```text
MAGNITUDE_PRUNE(values, keepCount)
1  if keepCount is not integer or keepCount < 0 or keepCount > len(values) then error "invalid keepCount"
2  ranked <- sort pairs (|values[i]|, i) by |values[i]| descending, then i ascending
3  keep <- set of indices from ranked[0 .. keepCount - 1]
4  // invariant: |keep| == keepCount, preserving exact target sparsity even under tied magnitudes
5  return [values[i] if i in keep else 0 for i in 0 .. len(values) - 1]
```

Time complexity: $\mathcal{O}(n \log n)$ via full sort ($\mathcal{O}(n)$ expected via quickselect partitioning); space complexity: $\mathcal{O}(n)$. Reference implementation: [`../examples/ts/lib/02-nn-and-quantization.ts`](../examples/ts/lib/02-nn-and-quantization.ts) (`magnitudePrune`).

**Optimizations:** Using `nth_element` / quickselect to find the $k$-th magnitude threshold drops sorting cost from $\mathcal{O}(n \log n)$ to $\mathcal{O}(n)$ when tie ordering is broken separately; trade-off is slightly trickier handling of equal-magnitude ties so kept count stays exactly `keepCount`.

<!-- algorithm: DISTILLATION_LOSS lib=../examples/ts/lib/02-nn-and-quantization.ts#distillationLoss -->

```text
DISTILLATION_LOSS(studentLogits, teacherLogits, hardLabel, alpha, temperature)
1  if alpha < 0 or alpha > 1 or temperature <= 0 then error "invalid hyperparameters"
2  // invariant: softmax shifts logits by max before exp to prevent float overflow while preserving ratios
3  studentSoft <- SOFTMAX(studentLogits / temperature)
4  teacherSoft <- SOFTMAX(teacherLogits / temperature)
5  studentHard <- SOFTMAX(studentLogits / 1)
6  hardLoss <- CROSS_ENTROPY(oneHot(hardLabel), studentHard)
7  softLoss <- CROSS_ENTROPY(teacherSoft, studentSoft)
8  return alpha * hardLoss + (1 - alpha) * temperature^2 * softLoss
```

Time complexity: $\mathcal{O}(K)$ for $K$ output classes; space complexity: $\mathcal{O}(K)$. Reference implementation: [`../examples/ts/lib/02-nn-and-quantization.ts`](../examples/ts/lib/02-nn-and-quantization.ts) (`distillationLoss`).

**Optimizations:** Subtracting `max(scaled)` inside softmax stabilizes exponentiation against `Inf/NaN` overflow, and caching `teacherSoft` offline eliminates teacher forward passes across repeated student epochs; trade-off is extra storage proportional to `dataset_size * top_k_logits`.

The $\tau^2$ factor compensates for the $1/\tau^2$ shrinkage of gradients through the softmax when $\tau > 1$; higher temperatures expose the teacher's similarity structure across incorrect classes (the "dark knowledge") instead of only the argmax label. Note that the soft cross-entropy differs from the Kullback–Leibler divergence $\mathrm{KL}(p^{(T,\tau)} \Vert p^{(S,\tau)})$ by the teacher entropy $H(p^{(T,\tau)})$, which is constant with respect to the student logits; the two losses have identical gradients, the KL term is zero for an identical student while the cross-entropy term at identity equals $\tau^2 H(p^{(T,\tau)})$. Distillation changes the loss, not the architecture; it can compress an ensemble into one deployable model.

### 1.6 Interpretability Siblings: SHAP, LIME, and Grad-CAM

Explainability methods answer different questions and must not be promoted beyond their scope: attribution explains the model's input-output relation locally, not the causal effect of changing a real-world feature.

| Method | Scope | Core mechanism | Guarantee / limitation | Primary source |
| :-- | :-- | :-- | :-- | :-- |
| **SHAP** | Local additive feature attribution; can aggregate to global importance | Shapley value over feature subsets with characteristic function $v(S)$ | Satisfies local accuracy, missingness, and consistency under its additive class; exact enumeration is exponential in the number of features in general, so KernelSHAP approximates it, while TreeSHAP computes exact values for tree ensembles in polynomial time under its defined value function | Lundberg & Lee, NIPS 2017, [`arXiv:1705.07874`](https://arxiv.org/abs/1705.07874) |
| **LIME** | Local explanation of any classifier | Fit a sparse interpretable surrogate on perturbed samples weighted by proximity to the query point | Model-agnostic and fast, but the explanation is faithful only to the local surrogate sample; can be unstable under resampling | Ribeiro, Singh & Guestrin, KDD 2016, [`arXiv:1602.04938`](https://arxiv.org/abs/1602.04938) |
| **Grad-CAM** | Class-discriminative coarse spatial map for CNN-like models | Gradient-weighted sum of convolutional feature maps passed through ReLU | Requires access to gradients and spatial feature maps; coarse localization, not a pixel-level or causal attribution | Selvaraju et al., ICCV 2017 / IJCV 2019, [`arXiv:1610.02391`](https://arxiv.org/abs/1610.02391) |

For SHAP, the Shapley value of feature $i$ is

$$\phi_i = \sum_{S \subseteq F \setminus \{i\}} \frac{|S|!(|F|-|S|-1)!}{|F|!}\bigl[v(S \cup \{i\}) - v(S)\bigr], \qquad f(x) = \phi_0 + \sum_{i=1}^{|F|} \phi_i,$$

where $v(S)$ is the model's expected output when the features in $S$ are fixed to the query values $x_S$ and the remaining features $F \setminus S$ are marginalised over a stated background distribution (usually the training set); $\phi_0 = v(\varnothing)$ is the baseline prediction and $v(F) = f(x)$. **Missingness** (Lundberg & Lee's absent-feature property) says a feature absent from the simplified input — its simplified-input component is zero, so it is marginalised out under the stated $v(S)$ definition rather than observed — receives $\phi_i = 0$; the separate **dummy** (null-player) property says a feature with zero marginal contribution to every subset, $v(S \cup \{i\}) = v(S)$, has $\phi_i = 0$. **Consistency** says increasing a feature's marginal contribution cannot decrease its attribution. The display identity $f(x) = \phi_0 + \sum_i \phi_i$ is the **local accuracy** property; it does not say that $\phi_i$ is a causal effect. **LIME** samples perturbed inputs near $x$, weights them by a proximity kernel, and fits an interpretable linear model; because the surrogate is local, two nearby points can receive different explanations and the explanation must be checked for stability before use in high-stakes decisions. **Grad-CAM** computes channel weights $\alpha_k^c = \frac{1}{uv}\sum_{i,j} \frac{\partial y^c}{\partial A^k_{ij}}$ for feature map $A^k \in \mathbb{R}^{u \times v}$ and returns $L^c = \mathrm{ReLU}\bigl(\sum_k \alpha_k^c A^k\bigr)$, highlighting the spatial regions that most influenced class $c$ in the final convolutional layer.

The executable proofs for magnitude pruning, temperature-scaled distillation, Shapley local accuracy, and Grad-CAM weighting live in [`examples/ts/02-nn-and-quantization.test.ts`](../examples/ts/02-nn-and-quantization.test.ts).

<!-- algorithm: SHAPLEY_VALUES lib=../examples/ts/lib/02-nn-and-quantization.ts#shapleyValues -->

```text
SHAPLEY_VALUES(featureCount, value)
1  phis <- array of length featureCount
2  for i <- 0 to featureCount - 1
3      phi <- 0
4      for mask <- 0 to 2^featureCount - 1
5          // invariant: phi accumulates weighted marginal contributions across all subsets S not containing feature i
6          if bit i is set in mask then continue
7          S <- {j : bit j is set in mask}
8          w <- (|S|! * (featureCount - |S| - 1)!) / featureCount!
9          phi <- phi + w * (value(S U {i}) - value(S))
10     phis[i] <- phi
11 return phis
```

Time complexity: $\mathcal{O}(F \cdot 2^F)$ for $F$ features; space complexity: $\mathcal{O}(F)$. Reference implementation: [`../examples/ts/lib/02-nn-and-quantization.ts`](../examples/ts/lib/02-nn-and-quantization.ts) (`shapleyValues`).

**Optimizations:** Precomputing factorials eliminates redundant multiplication, while production systems replace exact $2^F$ subset enumeration with KernelSHAP weighted regression or polynomial-time TreeSHAP on decision trees; trade-off is sampling variance (KernelSHAP) or model-class specialization (TreeSHAP).

<!-- algorithm: GRAD_CAM lib=../examples/ts/lib/02-nn-and-quantization.ts#gradCam -->

```text
GRAD_CAM(featureMap, gradients)
1  heatmap <- zero matrix(height, width)
2  for k <- 0 to channels - 1
3      alpha <- (sum_{i,j} gradients[k][i][j]) / (height * width)
4      for i <- 0 to height - 1
5          for j <- 0 to width - 1
6              // invariant: heatmap[i][j] holds linear sum over channels 0..k before final ReLU
7              heatmap[i][j] <- heatmap[i][j] + alpha * featureMap[k][i][j]
8  return elementwise max(0, heatmap)
```

Time complexity: $\mathcal{O}(C H W)$ for $C$ channels and spatial grid $H \times W$; space complexity: $\mathcal{O}(H W)$. Reference implementation: [`../examples/ts/lib/02-nn-and-quantization.ts`](../examples/ts/lib/02-nn-and-quantization.ts) (`gradCam`).

**Optimizations:** Computing `alpha` in a single global-average-pooling reduction reuses the final conv feature map already cached during the forward pass with zero extra parameters; trade-off is coarse spatial resolution bounded by the final conv grid `(H, W)` before upsampling.

---

## 2. Monitoring ML in Production & Statistical Drift

Model accuracy degrades silently in production without raising HTTP `5xx` errors. Monitoring separates **data distribution shifts**, **statistical detectors**, and **safe rollout/retraining governance**.

### 2.1 Drift Taxonomy

1. **Covariate drift** ($P_t(X) \neq P_{\text{ref}}(X)$, $P(Y\mid X)$ fixed): Input feature demographics, sensor ranges, or user cohorts shift (e.g., mobile traffic surges over desktop).
2. **Label / prior drift** ($P_t(Y) \neq P_{\text{ref}}(Y)$, $P(X\mid Y)$ fixed): Base prevalence changes (e.g., holiday fraud spike doubles $P(Y=1)$), miscalibrating unadjusted posterior probabilities.
3. **Concept drift** ($P_t(Y\mid X) \neq P_{\text{ref}}(Y\mid X)$): The underlying real-world mapping changes (adversarial fraudsters adapt around rules, macroeconomic regime shifts). Covariate detectors alone **cannot** detect pure concept drift—delayed ground-truth labels or human audits are mandatory.

```mermaid
flowchart LR
    REF["Reference Window (Fixed Decile Edges)"] --> MONITOR["Drift Engine (Hourly / Daily Batch)"]
    LIVE["Live Production Stream"] --> MONITOR
    MONITOR -->|"PSI &lt; 0.10 and KS D small"| OK["Healthy: Log Telemetry"]
    MONITOR -->|"PSI 0.10-0.25"| WARN["Investigate Feature Pipeline &amp; Slices"]
    MONITOR -->|"PSI &gt; 0.25 or Label Accuracy Drop"| RETRAIN["Trigger Retrain -&gt; Shadow Eval -&gt; Canary Gate"]
```

### 2.2 Population Stability Index (PSI)

Fixed $B$ quantile bins (typically $B = 10$ deciles) are computed **once** on the reference window and reused on every production window (substituting $\varepsilon \approx 10^{-6}$ for zero-count bins):

$$\mathrm{PSI} = \sum_{i=1}^{B} \left(p_i^{\text{act}} - p_i^{\text{ref}}\right) \ln\frac{p_i^{\text{act}}}{p_i^{\text{ref}}} = D_{\mathrm{KL}}\!\left(P_{\text{act}} \Vert P_{\text{ref}}\right) + D_{\mathrm{KL}}\!\left(P_{\text{ref}} \Vert P_{\text{act}}\right)$$

PSI is symmetric KL divergence ($\mathrm{PSI} \ge 0$, zero iff bin proportions match identically):

| PSI Range | Credit-Risk / Industry Convention (Siddiqi 2006) | Operational Action |
| --- | --- | --- |
| `< 0.10` | No meaningful distribution shift | Keep current model |
| `0.10 – 0.25` | Moderate shift | Investigate top contributing bins/features & upstream schema changes |
| `> 0.25` | Major shift | Trigger offline validation, recalibration, or retraining pipeline |

> [!WARNING]
> **PSI Caveat**: The `0.10` / `0.25` thresholds are empirical credit-risk conventions—not statistical theorems. They carry no $p$-value, and PSI increases mechanically with bin count $B$ and small sample noise. Always pair PSI with per-feature distribution plots.

### 2.3 Two-Sample Kolmogorov-Smirnov (KS) Test & Sample-Size Trap

For continuous 1D features with empirical CDFs $F_{1,n}(x)$ and $F_{2,m}(x)$, the two-sample KS statistic measures maximum vertical discrepancy:

$$D_{n,m} = \sup_{x \in \mathbb{R}} \left\lvert F_{1,n}(x) - F_{2,m}(x) \right\rvert$$

Under $H_0$ (identical continuous distributions), reject at level $\alpha$ when $D_{n,m} > c(\alpha)\sqrt{\frac{n+m}{nm}}$ ($c(0.05) = 1.358$). In SciPy (`1.18.1`), use `scipy.stats.ks_2samp(ref, act, method="asymp")` for large production windows (and `"exact"` below `~10^4` samples).

- **The Big-$N$ $p$-value trap**: At `n = m = 1,000,000`, $\sqrt{\frac{n+m}{nm}} \approx 0.0014$, so a trivial `0.4%` shift ($D = 0.004$) triggers $p < 10^{-6}$ (and even $D = 0.002$ gives $p \approx 0.04 < 0.05$)! Never page on-call or auto-retrain on KS $p$-value alone—gate alerts on **effect size** $D_{n,m}$ (e.g., $D > 0.05$) alongside **PSI** and **downstream business loss**. _(Verified in [`examples/py/test_ml_pipeline_and_drift.py`](../examples/py/test_ml_pipeline_and_drift.py).)_

### 2.4 Shadow Deployment & Automated Retraining Gates

1. **Shadow (dark launch) deployment**: Mirror live ingress traffic asynchronously to the candidate model, logging predictions, latency, and schema compliance without returning shadow outputs to users—eliminating live customer blast radius while validating real-world feature parity.
2. **Safe automated retraining**: Require (a) drift/performance breach across sustained windows (not single-hour spikes), (b) automated leakage & schema contract checks (`Pydantic`), (c) non-regression against golden invariant slices + holdout PR-AUC/Brier bounds, and (d) progressive canary rollout (`5% -> 25% -> 100%`).

---

## 3. Practitioner Version History & Then vs. Now

| Component / Practice | Earlier Practice (Then, 2020–2022) | Current Practice (Now, 2026) | Migration Pitfall |
| :-- | :-- | :-- | :-- |
| **Python ML & Data Stack** | `numpy 1.x` (`< 2.0`), `scikit-learn 1.0–1.2` without Polars/Arrow dataframe output, `pydantic v1` | **`numpy 2.5.5`**, **`scipy 1.18.1`**, **`scikit-learn 1.9.1`** (`set_output` / `Pipeline` + `ColumnTransformer`), **`pydantic 2.14.4`**, **`dvc 3.67.1`** (`Python >= 3.12`) | Mixing `numpy 1.x` C-ABI extensions with `2.x`, or fitting scalers before `train_test_split` |
| **Attention & KV-Cache Serving** | Dense MHA (`n_kv = n_h`), static contiguous `max_seq_len` buffers, FP16 KV | **GQA** (`Llama-3`) / **MLA** (`DeepSeek-V2`), **PagedAttention** + **RadixAttention** + **FP8 / KIVI** KV quantization + **StreamingLLM** sinks | Recomputing full prompts on multi-turn prefixes or evicting $t=0..3$ sink tokens |
| **Weight Quantization** | Naive Round-to-Nearest (RTN) INT8 or expensive QAT for every checkpoint | **GPTQ** (`arXiv:2210.17323`) Hessian compensation, **AWQ** (`arXiv:2306.00978`) activation-salient scaling, and native Hopper/Blackwell **FP8** | Quantizing INT4 with RTN or picking salient weights by weight magnitude instead of activations |
| **Drift & Rollout Governance** | Manual offline notebook checks and paging on raw KS $p$-values | Fixed-decile **PSI** + KS **effect size** $D_{n,m}$ + **shadow** evaluation + canary promotion | Recomputing quantile bin edges on live traffic (hiding mean shifts) or trusting $p < 10^{-3}$ at $N = 10^6$ |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Narrow calibration corpus overfitting GPTQ Hessian compensation**

- **Naive assumption / failure mode:** Calibrating a general-purpose 70B checkpoint on `128` short English news snippets assumes second-order error compensation generalizes uniformly across all prompt modalities.
- **Mechanism and observable signal:** GPTQ's `H^-1` updates cancel rounding error along the calibration covariance subspace while amplifying drift on unseen token distributions; benchmark WikiText perplexity stays near baseline while structured JSON/tool-call errors and multilingual perplexity spike in production.
- **Production practice and trade-off:** Build a stratified calibration sample spanning code, structured schemas, languages, and long prompts, and gate rollout on slice-level evals; trade-off is higher calibration curation cost and retaining higher-bit FP8 fallback where sensitive slices regress.

**Case 2: Recomputing PSI quantile bin edges on every live production batch**

- **Naive assumption / failure mode:** Calling `np.quantile(live, ...)` independently on each hourly or daily window expects PSI to detect uniform location shifts automatically.
- **Mechanism and observable signal:** Re-fitting deciles on shifted data forces every bin proportion back toward `0.10` even during a `+3` standard-deviation shift; PSI remains deceptively near `0.00` while raw feature means, clipping rates, and prediction residuals jump sharply.
- **Production practice and trade-off:** Freeze and version reference decile bin edges with the model artifact, pin outer sentinels to `(-inf, +inf)`, and deduplicate tied edges; trade-off is rebuilding edges explicitly whenever a new reference baseline ships.

**Case 3: Treating local SHAP attributions as causal intervention levers**

- **Naive assumption / failure mode:** Product or risk teams modify or suppress the top-ranked SHAP feature expecting real-world outcomes to change in proportion to its attribution value.
- **Mechanism and observable signal:** SHAP conditions on correlated proxy features under a chosen background distribution, so attribution signs flip across cohorts while live A/B changes produce zero lift or unintended regressions.
- **Production practice and trade-off:** Label attribution dashboards strictly as predictive explanations rather than causal effects, group collinear features during audits, and test policy interventions via randomized holdout trials; trade-off is slower decision iteration requiring controlled experimentation.

## Expert and Niche Boundary Cases

- **Activation outlier channel crushing naive symmetric RTN INT4 scale — Trigger:** One moderate weight channel aligns with a calibration activation spike roughly `40x` larger than peer channels under naive round-to-nearest INT4. **Observable signal:** Group scale expands to `maxAbs / 7`, rounding the salient smaller weight coarsely and pushing output MSE more than `10x` above AWQ scaling. **Blast radius:** Steep perplexity collapse at `<= 4` bits on LLM projections containing persistent activation outliers. **Decision/containment rule:** Replace naive RTN at `<= 4` bits with AWQ activation-salient scaling or GPTQ Hessian compensation and assert output MSE against unquantized calibration activations. Proof: [`../examples/ts/02-nn-and-quantization.test.ts`](../examples/ts/02-nn-and-quantization.test.ts) › `"proves AWQ salient-channel scaling lowers INT4 output error vs naive RTN"` — asserts AWQ grid search picks `alpha > 0` and lowers MSE below `0.1 * mseRtn`.
- **Per-channel ReLU in Grad-CAM masking opposing-channel cancellation — Trigger:** Applying `ReLU` inside the channel accumulation loop instead of once after summing all weighted channels `alpha_k * A_k`. **Observable signal:** A positive channel `+2` remains highlighted even when a peer channel contributes `-3` (net `-1` must clamp to `0`). **Blast radius:** Spurious visual heatmaps misdirecting CNN error audits onto regions net-opposing the target class. **Decision/containment rule:** Sum all signed channel contributions first and apply `ReLU` strictly once at the end. Proof: [`../examples/ts/02-nn-and-quantization.test.ts`](../examples/ts/02-nn-and-quantization.test.ts) › `"Grad-CAM weights feature channels by mean gradient and applies ReLU"` — asserts mixed-sign channels `+2` and `-3` cancel to `[[0]]` after final ReLU.
- **Non-zero distillation soft cross-entropy at student-teacher identity — Trigger:** Automated convergence checks assume soft loss equals `0` when student and teacher logits are identical (confusing cross-entropy with KL divergence). **Observable signal:** Soft term equals `tau^2 * H(p^(T,tau)) > 0` at exact identity, and out-of-range `alpha` fails parameter validation. **Blast radius:** False regression alerts in distillation CI or inverted loss gradients if `alpha` escapes `[0, 1]`. **Decision/containment rule:** Compare soft CE against the teacher-entropy floor (or subtract `H(p^(T,tau))` to track pure KL) and validate `0 <= alpha <= 1` and `tau > 0`. Proof: [`../examples/ts/02-nn-and-quantization.test.ts`](../examples/ts/02-nn-and-quantization.test.ts) › `"temperature-scaled distillation exposes soft targets and blends hard CE with teacher-entropy soft CE for an identical student"` — asserts identical-logit soft loss equals `tau^2 * entropy` (`alpha=0`) and throws `RangeError` for `alpha=1.5`.

## Continuity

- **Previous module:** [Module 05: KV-Cache Compression & Inference Math](05-kv-cache-compression-and-inference-math.md) — covers KV-cache quantization and dynamic memory compression during autoregressive decode.
- **Next module:** [Module 07: Classical Model Families](07-classical-model-families.md) — leaves neural networks and explains trees, distances, margins and clustering for tabular data.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-learning-route) — Stop 6 of 7 on the ordered core route.
- **Cross-track ownership:** [architecture/ai-engineering · Module 08 §3.2: QLoRA (Quantized LoRA)](../../../architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md#32-qlora-quantized-lora) owns LLM post-training NF4/QLoRA fine-tuning VRAM math; this track owns foundational PTQ/QAT/GPTQ/AWQ quantization theory.
- **Cross-track ownership:** [architecture/ai-engineering · Module 08 §4.2: Knowledge Distillation](../../../architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md#42-knowledge-distillation) owns LLM post-training distillation applications; this track owns temperature-scaled distillation loss math.
- **Cross-track ownership:** [architecture/system-design · Module 25 §3.2: Why Verbalized LLM Confidence Fails: Calibration, ECE, Brier Score, and Drift](../../../architecture/system-design/modules/25-reliable-ai-systems.md#32-why-verbalized-llm-confidence-fails-calibration-ece-brier-score-and-drift) owns application-layer LLM drift and HITL calibration routing; this track owns PSI, KS effect-size drift detection, and shadow/canary ML monitoring gates.

## 4. Interview Drill

### 1. Why does GPTQ outperform naive Round-to-Nearest (RTN) quantization at 4 bits, and what is the role of the Hessian $\mathbf{H} = 2XX^\top$?

<details><summary>Answer</summary>

RTN rounds every weight independently, accumulating correlated output error $\Delta y = (W - \hat{W})X$. GPTQ computes the quadratic layer-reconstruction Hessian $\mathbf{H} = 2XX^\top$ from calibration inputs and, after quantizing weight column $j$, updates all remaining unquantized columns $j+1:$ by $\boldsymbol{\delta} = -\frac{w_j - \hat{w}_j}{[\mathbf{H}^{-1}]_{jj}}\mathbf{H}^{-1}_{:,j}$ to cancel the induced output error along high-curvature input directions.

</details>

### 2. How does AWQ protect salient weights from 4-bit quantization loss without storing mixed-precision weights or running backpropagation?

<details><summary>Answer</summary>

Mixed-precision `FP16 + INT4` storage breaks regular GPU memory coalescing. AWQ keeps every weight in `INT4` by scaling salient input channels up by $s_j > 1$ (selected from per-channel average activation magnitudes $\mathrm{mean}\lvert X_{:,j}\rvert$) and scaling the corresponding runtime activation channels down by $1/s_j$, leaving $y = (W\,\mathrm{diag}(\mathbf{s}))(\mathrm{diag}(\mathbf{s})^{-1}\mathbf{x})$ mathematically unchanged while reducing relative rounding error on salient weights.

</details>

### 3. Why is the KS test $p$-value insufficient for triggering production retraining when monitoring 500k daily events?

<details><summary>Answer</summary>

The KS critical threshold scales as $O(1/\sqrt{n})$. At $n = m = 500{,}000$, minor shifts of $D = 0.0045$ produce tiny $p$-values ($< 10^{-4}$), and even $D = 0.003$ trips $p \approx 0.02 < 0.05$, causing continuous false alarms. Production monitors must inspect the KS statistic $D_{n,m}$ directly as a bounded effect size alongside PSI and delayed ground-truth metrics.

</details>

### 4. You deploy a fraud classifier in production; PSI on all 40 input features stays below `0.04`, yet fraud chargebacks double. What happened?

<details><summary>Answer</summary>

This is **pure concept drift** ($P(Y\mid X)$ changed while $P(X)$ stayed stable)—for example, fraudsters discovered how to mimic normal checkout feature ranges while executing a new abuse pattern. Because covariate monitors (PSI, KS on $X$) only inspect $P(X)$, detecting concept drift requires delayed ground-truth label joins, precision/recall tracking on audit samples, and residual calibration checks.

</details>

### 5. What is the difference between shadow deployment and canary deployment, and when do you run shadow first?

<details><summary>Answer</summary>

Shadow deployment duplicates live production requests asynchronously to the new model without affecting user responses, measuring latency, feature-pipeline parity, and score distribution drift with zero user impact. Canary deployment routes a small live slice (e.g., `5%`) of real decisions to the new model. Always run shadow first on high-stakes models or major pipeline refactors to catch feature-skew bugs before exposing live users.

</details>

### 6. When should you choose magnitude pruning versus knowledge distillation, and what must you re-measure after pruning?

<details><summary>Answer</summary>

Choose magnitude pruning when the goal is to remove redundant weights from an existing trained model and the deployment runtime can exploit sparsity or you can accept a structured-pruning retraining cycle; the recipe is train, prune the smallest-magnitude connections, and retrain the surviving weights. Choose distillation when you want a smaller or denser student model to inherit the function of a larger teacher or ensemble, using temperature-scaled soft targets. After pruning, re-measure accuracy on held-out and slice data because small weights are not guaranteed to be unimportant, and measure real latency because unstructured sparsity only speeds up hardware with sparse kernels.

</details>

### 7. Why are SHAP and LIME not interchangeable, and what does the SHAP local-accuracy identity actually guarantee?

<details><summary>Answer</summary>

SHAP assigns Shapley values from a cooperative-game characteristic function $v(S)$ and, under its additive feature-attribution class, satisfies local accuracy, missingness, and consistency; exact enumeration is exponential in the feature count in general, KernelSHAP approximates it, and TreeSHAP computes exact values for tree ensembles in polynomial time under its defined value function. LIME fits a sparse surrogate only in a local neighborhood of the query point, which is fast and model-agnostic but depends on the perturbation sample and can be unstable. The SHAP identity $f(x)=\phi_0+\sum_i\phi_i$ guarantees that the attributions sum to the model's prediction relative to baseline; it does not prove that a feature is causally responsible for changing the real-world outcome.

</details>

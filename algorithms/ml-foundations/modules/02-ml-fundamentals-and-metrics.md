# Module 02: ML Fundamentals & Evaluation Metrics

Choosing a model family or tuning hyperparameters without formalizing generalization bounds and decision-threshold economics leads to brittle classifiers that optimize the wrong proxy. This module formalizes supervised and unsupervised learning, derives the bias-variance decomposition and $L_1/L_2$ regularization geometry, constructs leakage-free `scikit-learn 1.9.1` pipelines (`Pipeline` + `ColumnTransformer`), and proves why ROC-AUC misleads under class skew through an imbalanced fraud-detection case study.

---

## 1. Formal Learning Setup & Generalization

### 1.1 Supervised vs. Unsupervised Formulation

- **Supervised learning**: Given i.i.d. samples $\mathcal{D} = \{(\mathbf{x}_i, y_i)\}_{i=1}^n \sim P(X, Y)^n$ with $\mathbf{x}_i \in \mathbb{R}^d$, Empirical Risk Minimization (ERM) chooses $h \in \mathcal{H}$ minimizing empirical risk $\hat{R}(h) = \frac{1}{n}\sum_{i=1}^n \ell(h(\mathbf{x}_i), y_i)$ as a proxy for true population risk $R(h) = \mathbb{E}_{(X,Y)\sim P}[\ell(h(X), Y)]$.
- **Unsupervised learning**: Given unlabeled samples $\{\mathbf{x}_i\}_{i=1}^n \sim P(X)^n$, recover latent structure—density estimation $p_\theta(\mathbf{x})$, low-rank subspaces (PCA), or cluster partitions ($k$-means, GMM, HDBSCAN).

### 1.2 Bias-Variance Decomposition

For regression under squared loss $\ell(\hat{y}, y) = (\hat{y} - y)^2$ where $y = f(\mathbf{x}) + \epsilon$ with $\mathbb{E}[\epsilon] = 0$ and $\mathrm{Var}(\epsilon) = \sigma^2$, the expected prediction error of estimator $\hat{f}_{\mathcal{D}}(\mathbf{x})$ across random training sets $\mathcal{D}$ decomposes exactly as:

$$\mathbb{E}_{\mathcal{D},\epsilon}\!\left[\left(y - \hat{f}_{\mathcal{D}}(\mathbf{x})\right)^2\right] = \underbrace{\left(\mathbb{E}_{\mathcal{D}}\!\left[\hat{f}_{\mathcal{D}}(\mathbf{x})\right] - f(\mathbf{x})\right)^2}_{\text{Bias}^2} + \underbrace{\mathbb{E}_{\mathcal{D}}\!\left[\left(\hat{f}_{\mathcal{D}}(\mathbf{x}) - \mathbb{E}_{\mathcal{D}}\!\left[\hat{f}_{\mathcal{D}}(\mathbf{x})\right]\right)^2\right]}_{\text{Variance}} + \underbrace{\sigma^2}_{\text{Irreducible Noise}}$$

- **High bias (underfitting)**: $\mathcal{H}$ is too constrained (e.g., linear model on XOR); training and validation errors both plateau high. Adding data alone does not fix bias—increase feature expressiveness or model capacity.
- **High variance (overfitting)**: $\mathcal{H}$ memorizes sample noise (e.g., unpruned deep decision tree); training error approaches zero while validation error rises. Fix via more data, stronger regularization, or ensembling (bagging reduces variance directly).

### 1.3 Regularization: $L_1$ (Lasso) vs. $L_2$ (Ridge)

Penalized ERM minimizes $\hat{R}(\mathbf{w}) + \lambda \Omega(\mathbf{w})$:

| Regularizer | Penalty $\Omega(\mathbf{w})$ | Closed Form (OLS) / Subgradient | Geometric & Optimization Effect |
| --- | --- | --- | --- |
| **$L_2$ (Ridge / Weight Decay)** | $\frac{1}{2}\lVert\mathbf{w}\rVert_2^2$ | $\hat{\mathbf{w}} = (X^\top X + \lambda I)^{-1}X^\top \mathbf{y}$ | Spherical constraint ball; shrinks correlated features proportionally; improves Hessian condition number $\kappa$ |
| **$L_1$ (Lasso)** | $\lVert\mathbf{w}\rVert_1 = \sum_j \lvert w_j\rvert$ | Soft-thresholding proximal step | Diamond constraint polytope with corners on axes; induces exact **sparse zeros** ($w_j = 0$) for feature selection |
| **Elastic Net** | $\alpha\lVert\mathbf{w}\rVert_1 + \frac{1-\alpha}{2}\lVert\mathbf{w}\rVert_2^2$ | Proximal gradient / coordinate descent | Preserves $L_1$ sparsity while grouping correlated predictors via $L_2$ convexity |

### 1.4 Reinforcement Learning: Learning from Rewards

In supervised learning, each example carries the right answer. In **reinforcement learning** an agent acts, and the environment returns only a reward, often many steps later. The agent also decides which data it sees, because its own actions lead to the next state.

A **Markov decision process** describes the task: states $s$, actions $a$, a reward $r$ and a next state $s'$ whose joint distribution depends only on $s$ and $a$, and a discount $\gamma \in [0, 1)$. The value $Q^*(s, a)$ is the largest expected discounted sum of rewards after action $a$ in state $s$. It satisfies the **Bellman optimality equation**:

$$Q^*(s, a) = \mathbb{E}\!\left[r + \gamma \max_{a'} Q^*(s', a') \,\middle|\, s, a\right]$$

If the process is known, repeated use of this equation finds $Q^*$ (value iteration). **Q-learning** ([Watkins & Dayan, 1992](https://doi.org/10.1007/BF00992698)) needs no model. It moves the estimate towards one observed step at a time, with step size $\alpha$:

$$Q(s, a) \leftarrow Q(s, a) + \alpha\left[r + \gamma \max_{a'} Q(s', a') - Q(s, a)\right]$$

<!-- algorithm: Q_LEARNING lib=../examples/ts/lib/02-tabular-q-learning.ts#qLearning -->

```text
Q_LEARNING(process, start, episodes, maxSteps, alpha, gamma, epsilon)
1  Q[s, a] <- 0 for every state s and action a
2  for episode <- 1 to episodes
3      s <- start
4      for step <- 1 to maxSteps
5          // invariant: |Q[s, a]| <= max|r| / (1 - gamma) for every pair
6          a <- random action with probability epsilon, otherwise argmax of Q[s, .]
7          (next, r, terminal) <- result of action a in state s
8          target <- r if terminal, otherwise r + gamma * max(Q[next, .])
9          Q[s, a] <- Q[s, a] + alpha * (target - Q[s, a])
10         if terminal then break
11         s <- next
12 return Q
```

Each step costs $\mathcal{O}(\lvert A \rvert)$ time, and the table takes $\mathcal{O}(\lvert S \rvert \cdot \lvert A \rvert)$ space. Reference implementation: [TypeScript](../examples/ts/lib/02-tabular-q-learning.ts) (`qLearning`) and [Python](../examples/py/tabular_q_learning.py). The [tests](../examples/ts/06-tabular-q-learning.test.ts) compare the result with value iteration, which knows the process.

**Optimizations:** The update needs only the last step, so no episode has to be stored; the trade-off is that a late reward moves back by only one state per visit. Storing past steps and using them again (experience replay) spreads a rare reward faster and costs memory. A table is exact but impossible for large state spaces; a neural network in its place generalizes between states and loses the convergence guarantee.

- **Exploration:** in the example corridor, a reward of 1 is one step away and a reward of 10 is four steps away. With $\epsilon = 0$ the agent takes the first reward and never learns about the second.
- **Off-policy:** the update uses the best next action, not the action that the agent takes. An agent that acts at random therefore still learns the values of the best policy. In use, it then takes the greedy action.
- **Convergence:** the proof requires that every pair of state and action is tried without end and that the step sizes shrink at a suitable rate. A constant $\alpha$ is enough only if rewards and next states are not random.

**Policy gradient** methods change the policy $\pi_\theta$ directly and need no maximum over the actions, so they also work for text or for continuous control ([Williams, 1992](https://doi.org/10.1007/BF00992696)):

$$\nabla_\theta J(\theta) = \mathbb{E}_{\pi_\theta}\!\left[\sum_t \gamma^t\, \nabla_\theta \log \pi_\theta(a_t \mid s_t)\,(G_t - b(s_t))\right]$$

$G_t$ is the discounted sum of rewards from step $t$ on. Many implementations leave out the factor $\gamma^t$; their estimate is then no longer the exact gradient of the discounted objective. The baseline $b$ does not change the expectation, but a good one makes the estimate less noisy. The tests check both statements for a task with one step. How PPO and GRPO use this idea for language models is optional reading in [`architecture/ai-engineering` M08 §2](../../../architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md#2-the-post-training-pipeline-sft-rlhf-dpo--rlvr).

---

## 2. Leakage-Free `scikit-learn 1.9.1` Pipelines

In `scikit-learn 1.9.1`, composing `ColumnTransformer` inside a `Pipeline` enforces strict fold isolation during `cross_validate` or `GridSearchCV`: every transformer's `.fit()` runs solely on `X_train_fold`, while `.transform()` applies those frozen training parameters to `X_val_fold`.

```python
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

numeric_cols = ["amount_log", "tx_velocity_24h"]
categorical_cols = ["merchant_category", "country"]

preprocess = ColumnTransformer(
    transformers=[
        (
            "num",
            Pipeline([("impute", SimpleImputer(strategy="median")), ("scale", StandardScaler())]),
            numeric_cols,
        ),
        (
            "cat",
            OneHotEncoder(handle_unknown="ignore", sparse_output=False),
            categorical_cols,
        ),
    ],
    remainder="drop",
)

clf = Pipeline([
    ("prep", preprocess),
    ("model", LogisticRegression(C=1.0, max_iter=1000)),
])
```

- **Why `handle_unknown="ignore"` matters**: Production inference routinely encounters unseen categories (`merchant_category = "NEW_CODE"`); failing to configure `ignore` raises a `ValueError` crash at serving time.
- **Why `remainder="drop"` matters**: Dropping unlisted columns prevents accidental pass-through of raw IDs or future target metadata appended upstream.

---

## 3. Classification, Calibration, and Regression Metrics

### 3.1 Confusion Matrix & Threshold Metrics

For binary labels $y \in \{0, 1\}$ and thresholded predictions $\hat{y} = \mathbb{I}(\hat{p} \ge \tau)$:

$$\text{Precision} = \frac{TP}{TP + FP}, \qquad \text{Recall (TPR)} = \frac{TP}{TP + FN}, \qquad \text{FPR} = \frac{FP}{FP + TN}$$

$$F_\beta = (1 + \beta^2)\,\frac{\text{Precision}\cdot\text{Recall}}{\beta^2\,\text{Precision} + \text{Recall}} \qquad (F_1:\ \beta = 1)$$

### 3.2 ROC-AUC vs. PR-AUC Under Class Skew

- **ROC-AUC** plots $\text{TPR}$ vs. $\text{FPR} = \frac{FP}{FP + TN}$ across all $\tau \in [0, 1]$. Notice that $\text{FPR}$ divides false positives by the **total negative count** $N_- = FP + TN$. When positives are `1%` ($N_- = 99{,}000$, $N_+ = 1{,}000$), `1,000` false alarms raise $\text{FPR}$ by only `0.01`, keeping ROC-AUC artificially high (`> 0.96`), even though **Precision collapses to 50%**.
- **PR-AUC (Average Precision)** plots $\text{Precision} = \frac{TP}{TP + FP}$ vs. $\text{Recall}$, directly penalizing every false positive against true positives regardless of $N_-$. Under severe class imbalance (fraud, anomaly detection, rare disease), **PR-AUC is the primary ranking metric**; ROC-AUC masks false-positive floods.

<!-- algorithm: AVERAGE_PRECISION lib=../examples/ts/lib/02-metrics-and-thresholding.ts#averagePrecision -->

```text
AVERAGE_PRECISION(labels, scores)
1  if len(labels) != len(scores) or len(labels) == 0 then error "invalid input lengths"
2  totalPos <- sum(labels)
3  if totalPos == 0 then error "requires at least one positive label"
4  order <- sort pairs (labels[i], scores[i]) by score descending
5  tp <- 0; fp <- 0; prevRecall <- 0; ap <- 0; i <- 0
6  while i < len(order)
7      // invariant: tp, fp count all rows with score strictly greater than order[i].score; ap equals partial PR sum through prevRecall
8      currentScore <- order[i].score
9      while i < len(order) and order[i].score == currentScore
10         // invariant: all rows processed in this inner loop share currentScore
11         if order[i].label == 1 then tp <- tp + 1 else fp <- fp + 1
12         i <- i + 1
13     recall <- tp / totalPos
14     precision <- tp / (tp + fp)
15     ap <- ap + (recall - prevRecall) * precision
16     prevRecall <- recall
17 return ap
```

Time complexity: $\mathcal{O}(n \log n)$ dominated by sorting scores; space complexity: $\mathcal{O}(n)$ for the sorted index pairs. Reference implementation: [`../examples/ts/lib/02-metrics-and-thresholding.ts`](../examples/ts/lib/02-metrics-and-thresholding.ts) (`averagePrecision`).

**Optimizations:** Batching tied scores in the inner loop guarantees permutation-invariant AP in a single linear pass after sorting, avoiding quadratic threshold sweeps ($\mathcal{O}(n^2)$) and tie-ordering bias; trade-off is allocating the $\mathcal{O}(n)$ sorted pair array instead of streaming quantiles.

### 3.3 Calibration & Proper Scoring Rules

Ranking metrics (ROC-AUC, PR-AUC) are invariant to monotonic score transformations and do **not** verify whether $\hat{p} = 0.20$ means a `20%` empirical event rate. Use proper scoring rules whenever probabilities feed expected-value cost matrices ($\mathbb{E}[\text{Loss}] = \hat{p} \cdot C_{\text{fraud}}$):

- **Log-Loss (Binary Cross-Entropy)**: $-\frac{1}{n}\sum_{i=1}^n \left[y_i \ln \hat{p}_i + (1 - y_i)\ln(1 - \hat{p}_i)\right]$ — heavily penalizes confident wrong predictions.
- **Categorical Cross-Entropy**: for more than two classes, $-\frac{1}{n}\sum_{i=1}^n \ln \hat{p}_{i, y_i}$, the negative log probability of the correct class. For a true distribution $p$ and a model $q$, the expected loss is $H(p) + D_{\mathrm{KL}}(p \,\Vert\, q)$ with $D_{\mathrm{KL}}(p \,\Vert\, q) = \sum_k p_k \ln(p_k / q_k) \ge 0$. A smaller loss therefore means a smaller divergence from $p$, but the loss does not reach zero if the labels themselves are random.
- **Perplexity**: $\exp\!\left(-\frac{1}{N}\sum_{t=1}^N \ln p(x_t \mid x_{<t})\right)$, the exponential of the cross-entropy per token of a language model. A value of 50 means that the model is as uncertain as a uniform guess among 50 tokens. Compare it only between models with the same tokenizer and the same test text: longer tokens mean fewer and harder guesses. It does not measure whether an answer is true or useful.
- **Contrastive loss (InfoNCE)**: $-\ln \frac{\exp(\mathrm{sim}(x, x^+)/\tau)}{\sum_j \exp(\mathrm{sim}(x, x_j)/\tau)}$, with a similarity $\mathrm{sim}$ (often the cosine) and a temperature $\tau > 0$. It is a cross-entropy whose "classes" are the candidates $x_j$: one matching example $x^+$ and the others as negatives (the idea: [van den Oord et al., 2018](https://arxiv.org/abs/1807.03748); this form with a temperature: [Chen et al., 2020](https://arxiv.org/abs/2002.05709)). It trains embeddings. A false negative, that is a matching example listed among the negatives, pushes two similar items apart.
- **Brier Score**: $\frac{1}{n}\sum_{i=1}^n (\hat{p}_i - y_i)^2$ — decomposes into calibration error + refinement.
- **Post-hoc calibration**: Apply Platt scaling (`CalibratedClassifierCV(method="sigmoid")`) or isotonic regression (`method="isotonic"`) on a held-out calibration split—never on the training fold.

### 3.4 Regression Metrics

| Metric | Formula | Sensitivity & Use Case |
| --- | --- | --- |
| **RMSE** | $\sqrt{\frac{1}{n}\sum_{i=1}^n (y_i - \hat{y}_i)^2}$ | Same units as $y$; quadratically penalizes large outliers |
| **MAE** | $\frac{1}{n}\sum_{i=1}^n \lvert y_i - \hat{y}_i\rvert$ | Robust to heavy-tailed outliers; optimizes conditional median |
| **$R^2$** | $1 - \frac{\sum (y_i - \hat{y}_i)^2}{\sum (y_i - \bar{y})^2}$ | Fraction of variance explained vs. constant mean baseline; can be negative on OOD test sets |

---

## 4. Case Study: 1% Fraud Detection Decision Pipeline

Consider a payment gateway processing `100,000` transactions/day with a `1%` fraud base rate (`1,000` fraud cases, `99,000` legitimate), where each missed fraud costs `\$200` and each false-positive manual review or friction challenge costs `\$5`.

1. **Wrong objective (`accuracy` / default `tau = 0.5`)**: Predicting all-legitimate achieves `99.0%` accuracy while missing `100%` of fraud (`\$200,000/day` loss).
2. **Threshold optimization via expected cost**: Flagging a transaction is cost-optimal when $\hat{p}(\text{fraud} \mid \mathbf{x}) \cdot C_{FN} > (1 - \hat{p}(\text{fraud} \mid \mathbf{x})) \cdot C_{FP}$, yielding optimal Bayes threshold:

$$\tau^* = \frac{C_{FP}}{C_{FP} + C_{FN}} = \frac{5}{5 + 200} \approx 0.0244$$

<!-- algorithm: BAYES_THRESHOLD lib=../examples/ts/lib/02-metrics-and-thresholding.ts#bayesOptimalThreshold -->

```text
BAYES_THRESHOLD(costFp, costFn)
1  if costFp < 0 or costFn < 0 or costFp + costFn == 0 then error "invalid cost matrix"
2  // invariant: break-even p satisfies p * costFn == (1 - p) * costFp
3  return costFp / (costFp + costFn)
```

Time complexity: $\mathcal{O}(1)$; space complexity: $\mathcal{O}(1)$. Reference implementation: [`../examples/ts/lib/02-metrics-and-thresholding.ts`](../examples/ts/lib/02-metrics-and-thresholding.ts) (`bayesOptimalThreshold`).

**Optimizations:** Solving the linear indifference equation analytically eliminates grid search over candidate thresholds once probabilities are calibrated; trade-off is sensitivity to miscalibration and non-stationary misclassification costs, which require periodic post-hoc recalibration.

3. **Metric stack**: Select model hyperparameters on `average_precision` (PR-AUC), verify probability calibration via Brier score + reliability diagram on a fresh time-ordered calibration window, and set $\tau$ to maximize net dollar savings rather than defaulting to `0.5`. (See [`examples/py/test_ml_pipeline_and_drift.py`](../examples/py/test_ml_pipeline_and_drift.py) for the executable proof.)

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Global target encoding before K-fold partitioning**

- **Naive assumption / failure mode:** Computing smoothed category target means (such as per-merchant fraud rates) once across the training table prior to `cross_validate` treats the encoder as a stateless mapping.
- **Mechanism and observable signal:** Each row's own label `y_i` and validation-fold labels leak into its encoded feature value; cross-validation PR-AUC climbs sharply on high-cardinality categories with count `1–3` while live holdout PR-AUC drops back toward the base rate.
- **Production practice and trade-off:** Place `TargetEncoder(cv=5)` inside the `Pipeline` so encodings use inner out-of-fold means with empirical-Bayes shrinkage toward the global prior; trade-off is higher fitting latency and slightly noisier estimates on rare categories.

**Case 2: Threshold overfitting on the reported evaluation slice**

- **Naive assumption / failure mode:** Sweeping hundreds of probability thresholds `tau` directly on the final test split and reporting the peak $F_1$ or dollar savings as expected production performance.
- **Mechanism and observable signal:** Optimizing a discontinuous step function over finite positive counts latches onto local ranking noise; realized production precision and recall diverge asymmetrically around the selected `tau` despite unchanged ranking AUC.
- **Production practice and trade-off:** Separate training, calibration/threshold selection, and final chronological evaluation into three disjoint windows; trade-off is slightly fewer rows available to each stage.

**Case 3: Optimizing unweighted log-loss while paying dollar-weighted fraud losses**

- **Naive assumption / failure mode:** Relying on unweighted binary cross-entropy alone to gate a payment classifier treats a `$5` micro-transaction miss identically to a `$5,000` wire-fraud loss.
- **Mechanism and observable signal:** Aggregate log-loss and Brier score stay healthy while slice-level false-negative dollar loss spikes on the top 1% transaction-amount decile.
- **Production practice and trade-off:** Keep unweighted proper scoring rules to preserve calibrated probabilities `p_hat`, then apply transaction-specific Bayes costs `p_hat * C_FN(amount) > (1 - p_hat) * C_FP` at decision time rather than distorting training weights; trade-off is maintaining an accurate per-event cost function alongside the model.

## Expert and Niche Boundary Cases

- **Tied-score ordering distortion in PR-AUC — Trigger:** Quantized risk scores or shallow decision trees emit identical predicted probabilities for mixed positive and negative examples. **Observable signal:** Row-by-row integration shifts reported AP depending on input array permutation, whereas batched tie-group evaluation yields a single invariant value. **Blast radius:** Non-deterministic CI eval gates or inflated AP whenever positives accidentally sort before tied negatives. **Decision/containment rule:** Group every row sharing the exact same score into one recall-precision update step before summing `(recall - prevRecall) * precision`. Proof: [`../examples/ts/04-strided-and-metrics.test.ts`](../examples/ts/04-strided-and-metrics.test.ts) › `"batches tied scores into one precision-recall step independent of input ordering"` — asserts identical AP `0.5` across three permutations of tied `[1, 0, 1, 0]` labels.
- **Zero-positive-prediction threshold collapse (`TP + FP = 0`) — Trigger:** An overly strict threshold `tau` or downward-drifted probabilities predict zero positives across an entire evaluation slice. **Observable signal:** Unprotected `TP / (TP + FP)` returns `NaN`, causing silent comparison bypass (`NaN < alert_floor` is `false`) in automated monitoring. **Blast radius:** Masked 0% recall outage or crashed nightly F-beta reports. **Decision/containment rule:** Define explicit zero-denominator behavior (`precision = 0`, `fBeta = 0`) and track predicted-positive rate alongside precision so silent zero-flagging triggers an alert. Proof: [`../examples/ts/04-strided-and-metrics.test.ts`](../examples/ts/04-strided-and-metrics.test.ts) › `"returns zero precision and F1 when threshold suppresses all positive predictions"` — asserts `tp=0`, `fp=0`, `precision=0`, `fBeta=0`, and `fpr=0` (no `NaN`) at threshold `0.9`.
- **All-negative slice passed to Average Precision — Trigger:** Low-volume canary windows or narrow regional slices contain zero positive ground-truth labels (`totalPos === 0`). **Observable signal:** `RangeError` (or undefined `0 / 0` recall denominator) inside AP evaluation. **Blast radius:** Crashed slice-monitoring jobs or false severity-1 alerts if undefined AP is coerced to `0.0`. **Decision/containment rule:** Guard AP computation on `totalPos > 0`, emit an explicit insufficient-positives status instead of `0.0`, and evaluate ranking metrics only over windows meeting a minimum positive count. Proof: [`../examples/ts/04-strided-and-metrics.test.ts`](../examples/ts/04-strided-and-metrics.test.ts) › `"rejects datasets containing zero positive labels"` — asserts `RangeError` for all-negative labels, empty arrays, and mismatched lengths.
- **A step limit treated as the end of the task — Trigger:** training code stops an episode after `maxSteps` and marks the last transition as terminal. **Observable signal:** values near the limit are too low, and the agent prefers short episodes although the task would go on. **Blast radius:** every state from which the limit can be reached, because the error moves back through the updates. **Decision/containment rule:** store "terminated" and "truncated" separately, and drop the future value only for a real end ([Pardo et al., 2018](https://arxiv.org/abs/1712.00378)). Proof: [`../examples/ts/06-tabular-q-learning.test.ts`](../examples/ts/06-tabular-q-learning.test.ts) › `"separates the end of the task from a step limit in the target"` — asserts target `1` for a terminal step and `4` for the same step cut by a limit.

## Continuity

- **Previous module:** [Module 01: Python for AI & Data Engineering](01-python-for-ai-and-data-engineering.md) — supplies the leakage-free splits and strided numerical buffers consumed by `scikit-learn` pipelines.
- **Next module:** [Module 03: Neural Networks — MLP, CNN, and LSTM](03-neural-networks-mlp-cnn-lstm.md) — extends parameterized ERM from linear/tabular basis functions into learned deep representations.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-learning-route) — Stop 2 of 7 on the ordered core route.
- **Cross-track ownership:** [architecture/system-design · Module 25 §3.2: Why Verbalized LLM Confidence Fails: Calibration, ECE, Brier Score, and Drift](../../../architecture/system-design/modules/25-reliable-ai-systems.md#32-why-verbalized-llm-confidence-fails-calibration-ece-brier-score-and-drift) owns application-layer LLM confidence calibration and HITL routing architecture; this track owns the foundational statistical ERM, proper scoring rules, and cost-optimal Bayes thresholding theory.
- **Cross-track ownership:** [architecture/system-design · Module 25 §3.3: Cost-Matrix Uncertainty Routing and Capacity-Bounded HITL Architecture](../../../architecture/system-design/modules/25-reliable-ai-systems.md#33-cost-matrix-uncertainty-routing-and-capacity-bounded-hitl-architecture) owns capacity-bounded review queues fed by calibrated probabilities; this track owns the base confusion-matrix and threshold derivations.

## 5. Interview Drill

### 1. Why does $L_1$ regularization produce exact zero weights while $L_2$ only shrinks weights toward zero?

<details><summary>Answer</summary>

Geometrically, the constrained optimization $\min \hat{R}(\mathbf{w})$ subject to $\lVert\mathbf{w}\rVert_1 \le t$ places loss level-set contours against a diamond polytope whose sharp vertices lie directly on the coordinate axes; tangency frequently occurs at those vertices where $w_j = 0$. Analytically, the subgradient of $\lambda\lvert w_j\rvert$ at $w_j = 0$ is $[-\lambda, +\lambda]$, trapping small gradient updates at exact zero via soft thresholding, whereas the gradient of $\frac{\lambda}{2}w_j^2$ vanishes as $w_j \to 0$.

</details>

### 2. A model achieves 0.97 ROC-AUC on a 0.2% positive-rate dataset, yet operations rejects it on day one. What likely happened?

<details><summary>Answer</summary>

At `0.2%` prevalence (`500:1` negative-to-positive ratio), even a `1%` false-positive rate generates `5` false positives per positive instance, capping Precision at `~16.7%` (or lower at moderate recall). ROC-AUC divides $FP$ by the huge negative population $N_-$, hiding the false-alarm flood that PR-AUC immediately exposes.

</details>

### 3. If your training error is 18% and your validation error is 19%, will collecting 10x more training data fix the model?

<details><summary>Answer</summary>

No. A tiny train-validation gap (`1%`) paired with high absolute error (`18%`) diagnoses **high bias (underfitting)**: the hypothesis class lacks capacity or informative features. Collecting more rows will keep both errors near `18–19%`. You need richer features, nonlinear interactions, reduced regularization $\lambda$, or a higher-capacity model family.

</details>

### 4. Why must `CalibratedClassifierCV` never be fitted on the same dataset used to train a tree ensemble like `RandomForest` or `GradientBoosting`?

<details><summary>Answer</summary>

In-sample predictions from high-capacity ensembles are overconfident (pushed toward `0` and `1`) relative to unseen data. Fitting Platt sigmoid or isotonic regression on those training predictions calibrates the overconfident training distribution rather than true out-of-sample generalization probabilities, worsening test Brier score and log-loss. Always calibrate on held-out folds or a dedicated time-split validation window.

</details>

### 5. Why is `R^2` negative on a test set even though it is bounded in `[0, 1]` on linear-regression training data?

<details><summary>Answer</summary>

On OLS training data with an intercept, residual sum of squares cannot exceed total variance around $\bar{y}_{\text{train}}$, guaranteeing $R^2 \in [0, 1]$. On a test set—especially under covariate shift or overfitting—model predictions can have higher MSE than simply predicting the test sample mean $\bar{y}_{\text{test}}$, making $\text{SS}_{\text{res}} / \text{SS}_{\text{tot}} > 1$ and therefore $R^2 < 0$.

</details>

### 6. Why does Q-learning learn the best policy even when the agent acts at random, and what can still go wrong?

<details><summary>Answer</summary>

The target uses $\max_{a'} Q(s', a')$, the value of the best next action, whatever action the agent really takes. The behaviour only decides which pairs of state and action are seen. The result is still wrong if some pairs are never tried ($\epsilon = 0$), if a step limit is stored as the end of the task, or if rewards are random and the step size stays constant, because the estimate then keeps moving around the true value. See §1.4.

</details>

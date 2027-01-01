# Module 04: Modern Architectures — Transformers, VAE, GAN, Diffusion, and GNN

Modern deep learning extends beyond feed-forward grids and sequential recurrences into all-to-all attention graphs, variational generative manifolds, adversarial minimax games, iterative denoising Markov chains, and irregular relational topologies. This module formalizes the mathematical foundations and failure modes of **Transformers**, **Autoencoders / VAEs**, **GANs**, **Denoising Diffusion (DDPM)**, and **Graph Neural Networks (GCN & GAT)**, accompanied by five animated schematics and a comparative architecture selection matrix.

---

## 1. Transformer & Rotary Position Embedding (RoPE)

![Transformer Multi-Head Attention with RoPE](../assets/nn-transformer-animated.svg)

### 1.1 Scaled Dot-Product & Multi-Head Attention (Vaswani et al. 2017, arXiv:1706.03762)

Self-attention replaces $\mathcal{O}(n)$ sequential recurrence with $\mathcal{O}(1)$ path length across all token pairs at $\mathcal{O}(n^2 d)$ prefill cost per layer:

$$\mathrm{Attn}(Q, K, V) = \mathrm{softmax}\!\left(\frac{QK^{\top}}{\sqrt{d_k}}\right)V$$

$$\mathrm{head}_i = \mathrm{Attn}(QW_i^{Q},\, KW_i^{K},\, VW_i^{V}), \qquad \mathrm{MHA}(X) = \big[\,\mathrm{head}_1;\dots;\mathrm{head}_h\,\big]W^{O}$$

Scaling by $\frac{1}{\sqrt{d_k}}$ keeps dot-product variance at `1` when entries of $Q, K$ have zero mean and unit variance, preventing softmax from saturating into vanishing gradients as $d_k$ grows. Original sinusoidal encodings use $PE_{(pos, 2i)} = \sin(pos / 10000^{2i/d_{\text{model}}})$ and $PE_{(pos, 2i+1)} = \cos(\cdot)$.

#### One Attention Step With Numbers

Each token has three vectors, made by three learned matrices. The **query** says what the token looks for, the **key** says what it offers, and the **value** is what it passes on. The example has three tokens, $d_k = 4$ and values of size 2. The numbers are chosen for easy arithmetic; they do not come from a trained model.

| Token      | Query          | Key            | Value    |
| :--------- | :------------- | :------------- | :------- |
| 1 `The`    | `(2, 0, 0, 0)` | `(1, 1, 0, 0)` | `(1, 0)` |
| 2 `cat`    | `(2, 0, 2, 0)` | `(0, 1, 1, 1)` | `(0, 1)` |
| 3 `sleeps` | `(0, 2, 2, 0)` | `(1, 0, 0, 1)` | `(1, 1)` |

The new vector of `sleeps` needs four steps:

1. Dot products of its query with all keys: $2, 4, 0$.
2. Division by $\sqrt{4} = 2$: $1, 2, 0$.
3. Softmax: $0.245, 0.665, 0.090$. The weights sum to 1.
4. Weighted sum of the values: $0.245\,(1, 0) + 0.665\,(0, 1) + 0.090\,(1, 1) = (0.335, 0.755)$.

#### The Causal Mask

A model that generates text is trained to predict token $i+1$ from tokens $1 \dots i$. The whole sentence is in the training batch, so without a limit token $i$ could read the token that it must predict. The decoder therefore sets the scores of all later keys to $-\infty$ before the softmax (Vaswani et al. §3.2.3):

$$\mathrm{Attn}(Q, K, V) = \mathrm{softmax}\!\left(\frac{QK^{\top}}{\sqrt{d_k}} + M\right)V, \qquad M_{ij} = \begin{cases} 0 & j \le i \\ -\infty & j > i \end{cases}$$

![Attention weights of the same three tokens without and with the causal mask](../assets/04-attention-weights-and-causal-mask.svg)

Setting a **weight** to 0 after the softmax is not the same. The remaining weights would no longer sum to 1, and the score of the hidden token would already have changed them.

<!-- algorithm: SCALED_DOT_PRODUCT_ATTENTION lib=../examples/ts/lib/04-attention.ts#scaledDotProductAttention -->

```text
SCALED_DOT_PRODUCT_ATTENTION(Q, K, V, causal)
1  if causal and rows(Q) != rows(K) then error "query i and key i must be the same token"
2  for i <- 1 to rows(Q)
3      // invariant: output[1..i-1] is final, and with causal = true it depends only on rows 1..i-1 of K and V
4      for j <- 1 to rows(K)
5          if causal and j > i then score[j] <- -infinity
6          else score[j] <- dot(Q[i], K[j]) / sqrt(d_k)
7      weight[i] <- SOFTMAX(score)
8      output[i] <- sum over j of weight[i][j] * V[j]
9  return weight, output
```

For $n$ tokens the scores cost $\mathcal{O}(n^2 d_k)$ time and $\mathcal{O}(n^2)$ space for each head. The function is implemented in [`examples/ts/lib/04-attention.ts`](../examples/ts/lib/04-attention.ts) and, with matrix operations, in [`examples/py/attention.py`](../examples/py/attention.py). With `causal`, query $i$ and key $i$ must belong to the same token. One new query with stored keys needs no mask, because all stored keys are earlier tokens or the token itself.

**Optimizations:** With the mask, a new token does not change the output of an earlier token, and the newest output needs only the newest query. So a server stores the keys and values of old tokens and computes one row for each new token: $\mathcal{O}(n d_k)$ instead of $\mathcal{O}(n^2 d_k)$. The price is the memory of this KV cache, which [Module 05](05-kv-cache-compression-and-inference-math.md#1-exact-kv-cache-vram-equation--baseline-calibration) calculates. Without the mask the cache would be wrong, because each new token would change all earlier outputs.

**Two limits of the picture.** A model has many layers and heads, so one large weight does not explain an answer. Jain and Wallace ([arXiv:1902.10186](https://arxiv.org/abs/1902.10186)) found different weights that gave the same predictions. And not every attention is causal: an encoder reads in both directions, and in cross-attention the queries come from one sequence and the keys and values from another.

### 1.2 Rotary Position Embedding (Su et al. 2021, arXiv:2104.09864)

Rather than adding absolute position vectors to token embeddings, **RoPE** rotates adjacent coordinate pairs in $Q$ and $K$ by position-proportional angles $\theta_i = 10000^{-2(i-1)/d}$:

$$R(\theta) = \begin{pmatrix}\cos\theta & -\sin\theta\\ \sin\theta & \cos\theta\end{pmatrix}, \qquad R^{d}_{\Theta,m} = \mathrm{diag}\!\left(R(m\theta_1),\dots,R(m\theta_{d/2})\right)$$

$$\mathbf{q}_m = R^{d}_{\Theta,m} W_q \mathbf{x}_m, \qquad \mathbf{k}_n = R^{d}_{\Theta,n} W_k \mathbf{x}_n$$

Because rotation matrices are orthogonal ($(R_{\Theta,m}^d)^\top = R_{\Theta,-m}^d$) and compose additively ($R_{\Theta,-m}^d R_{\Theta,n}^d = R_{\Theta,n-m}^d$), the inner product depends **strictly on relative token distance $n - m$**:

$$\langle \mathbf{q}_m, \mathbf{k}_n \rangle = \langle W_q \mathbf{x}_m,\; R^{d}_{\Theta,n-m} W_k \mathbf{x}_n \rangle$$

In practice, RoPE evaluates cleanly as complex elementwise multiplication $(W_q\mathbf{x}_m) e^{im\theta}$ without materializing dense $d\times d$ matrices. (Proven numerically in [`examples/ts/02-nn-and-quantization.test.ts`](../examples/ts/02-nn-and-quantization.test.ts).)

<!-- algorithm: APPLY_ROPE lib=../examples/ts/lib/02-nn-and-quantization.ts#applyRope -->

```text
APPLY_ROPE(vec, pos, base)
1  d <- len(vec)
2  if d mod 2 != 0 then error "RoPE requires even embedding dimension"
3  out <- new array of length d
4  for i <- 0 to (d / 2) - 1
5      // invariant: pairs 0..i-1 are rotated by pos * base^(-2k/d), preserving Euclidean norm per 2D pair
6      theta <- base ^ ((-2 * i) / d)
7      angle <- pos * theta
8      c <- cos(angle); s <- sin(angle)
9      out[2*i] <- vec[2*i] * c - vec[2*i + 1] * s
10     out[2*i + 1] <- vec[2*i] * s + vec[2*i + 1] * c
11 return out
```

Time complexity: $\mathcal{O}(d)$ per token vector; space complexity: $\mathcal{O}(d)$ for the rotated output vector. Reference implementation: [`../examples/ts/lib/02-nn-and-quantization.ts`](../examples/ts/lib/02-nn-and-quantization.ts) (`applyRope`).

**Optimizations:** Precomputing $\cos(m\theta_i)$ and $\sin(m\theta_i)$ lookup tables across the context window avoids repeating transcendental `cos`/`sin` calls for every layer and head, cutting decode kernel latency substantially; trade-off is an $\mathcal{O}(T \cdot d)$ cached table in SRAM/HBM and regenerating entries when dynamic context-scaling extends $T$.

---

## 2. Autoencoders & Variational Autoencoders (VAE)

![Variational Autoencoder ELBO and Reparameterization Trick](../assets/nn-autoencoder-animated.svg)

A deterministic **Autoencoder** compresses $\mathbf{x} \in \mathbb{R}^D$ through a bottleneck $\mathbf{z} \in \mathbb{R}^{d_z}$ ($d_z \ll D$) minimizing reconstruction error $\lVert \mathbf{x} - \hat{\mathbf{x}}\rVert_2^2$. Its latent space has holes: arbitrary samples $\mathbf{z}$ rarely decode cleanly.

### 2.1 ELBO & Reparameterization (Kingma & Welling 2013, arXiv:1312.6114)

A **VAE** turns $\mathbf{z}$ into a probabilistic latent variable with prior $p(\mathbf{z}) = \mathcal{N}(\mathbf{0}, I)$ and variational encoder $q_\phi(\mathbf{z}\mid\mathbf{x}) = \mathcal{N}(\boldsymbol{\mu}, \mathrm{diag}(\boldsymbol{\sigma}^2))$. Maximizing the **Evidence Lower Bound (ELBO)** lower-bounds marginal log-likelihood $\log p_\theta(\mathbf{x})$:

$$\log p_\theta(\mathbf{x}) \ge \mathcal{L}(\theta, \phi; \mathbf{x}) = \mathbb{E}_{q_\phi(\mathbf{z}\mid\mathbf{x})}\!\left[\log p_\theta(\mathbf{x}\mid\mathbf{z})\right] - D_{\mathrm{KL}}\!\left(q_\phi(\mathbf{z}\mid\mathbf{x}) \,\Vert\, p(\mathbf{z})\right)$$

For diagonal Gaussians, the KL penalty evaluates in closed form, and the **reparameterization trick** pushes stochasticity into an auxiliary noise draw $\boldsymbol{\varepsilon} \sim \mathcal{N}(\mathbf{0}, I)$ so gradients $\nabla_\phi$ stay low-variance:

$$D_{\mathrm{KL}} = -\tfrac{1}{2}\sum_{j=1}^{d_z}\left(1 + \log\sigma_j^2 - \mu_j^2 - \sigma_j^2\right), \qquad \mathbf{z} = \boldsymbol{\mu} + \boldsymbol{\sigma} \odot \boldsymbol{\varepsilon}$$

- **Degenerate limits**: As $\boldsymbol{\sigma} \to 0$, the KL term diverges unless omitted—recovering a plain autoencoder. Conversely, an overly strong decoder (e.g., autoregressive pixel CNN) causes **posterior collapse** where $q_\phi(\mathbf{z}\mid\mathbf{x}) \to p(\mathbf{z})$ ($D_{\mathrm{KL}} \to 0$) and the decoder ignores $\mathbf{z}$.

---

## 3. Generative Adversarial Networks (GAN)

![Generative Adversarial Network Minimax Game](../assets/nn-gan-animated.svg)

### 3.1 Minimax Objective & JSD Equilibrium (Goodfellow et al. 2014, arXiv:1406.2661)

A **GAN** avoids explicit likelihood evaluation by pitting generator $G(\mathbf{z})$ ($\mathbf{z} \sim p_z$) against discriminator $D(\mathbf{x}) \in (0, 1)$ in a two-player zero-sum game:

$$\min_G \max_D V(D, G) = \mathbb{E}_{\mathbf{x}\sim p_{\text{data}}}\!\left[\log D(\mathbf{x})\right] + \mathbb{E}_{\mathbf{z}\sim p_z}\!\left[\log\!\left(1 - D(G(\mathbf{z}))\right)\right]$$

For fixed $G$, the optimal discriminator is $D^{\star}(\mathbf{x}) = \frac{p_{\text{data}}(\mathbf{x})}{p_{\text{data}}(\mathbf{x}) + p_g(\mathbf{x})}$. Substituting $D^{\star}$ back yields the Jensen-Shannon divergence (JSD):

$$V(D^{*}, G) = -\log 4 + 2\,\mathrm{JSD}\!\left(p_{\text{data}} \,\Vert\, p_g\right)$$

The global optimum $p_g = p_{\text{data}}$ achieves $V = -\log 4$ and $D^{*}(\mathbf{x}) = \frac{1}{2}$.

- **Training pathologies**: Early in training, when $p_g$ and $p_{\text{data}}$ have disjoint supports, $D(G(\mathbf{z})) \approx 0$ saturates $\log(1 - D(G(\mathbf{z})))$ with near-zero gradients. Replacing $G$'s loss with the **non-saturating objective** $-\mathbb{E}[\log D(G(\mathbf{z}))]$ restores strong early gradients. Still, GANs suffer **mode collapse** (mapping diverse $\mathbf{z}$ onto one high-scoring mode) and oscillatory saddle dynamics, motivating Wasserstein/spectral normalization or diffusion alternatives.

---

## 4. Denoising Diffusion Probabilistic Models (DDPM)

![Denoising Diffusion Probabilistic Model Forward and Reverse Chains](../assets/nn-diffusion-animated.svg)

### 4.1 Forward Closed-Form & Reverse Objective (Ho et al. 2020, arXiv:2006.11239)

A **DDPM** defines a fixed forward Markov chain with variance schedule $\beta_t$, $\alpha_t = 1 - \beta_t$, and $\bar\alpha_t = \prod_{s=1}^t \alpha_s$:

$$q(\mathbf{x}_t \mid \mathbf{x}_{t-1}) = \mathcal{N}\!\left(\mathbf{x}_t;\, \sqrt{\alpha_t}\,\mathbf{x}_{t-1},\, \beta_t I\right) \;\Longrightarrow\; q(\mathbf{x}_t \mid \mathbf{x}_0) = \mathcal{N}\!\left(\mathbf{x}_t;\, \sqrt{\bar\alpha_t}\,\mathbf{x}_0,\, (1 - \bar\alpha_t) I\right)$$

Closed-form noising enables $O(1)$ sampling of any step $t$ directly from $\mathbf{x}_0$:

$$\mathbf{x}_t = \sqrt{\bar\alpha_t}\,\mathbf{x}_0 + \sqrt{1 - \bar\alpha_t}\,\boldsymbol{\varepsilon}, \qquad \boldsymbol{\varepsilon} \sim \mathcal{N}(\mathbf{0}, I)$$

The learned reverse chain predicts the injected noise $\varepsilon_\theta(x_t, t)$:

$$p_\theta(\mathbf{x}_{t-1} \mid \mathbf{x}_t) = \mathcal{N}\!\left(\mathbf{x}_{t-1};\, \boldsymbol{\mu}_\theta(\mathbf{x}_t, t),\, \sigma_t^2 I\right), \qquad \boldsymbol{\mu}_\theta(\mathbf{x}_t, t) = \frac{1}{\sqrt{\alpha_t}}\left(\mathbf{x}_t - \frac{\beta_t}{\sqrt{1 - \bar\alpha_t}}\,\boldsymbol{\varepsilon}_\theta(\mathbf{x}_t, t)\right)$$

$$\mathcal{L}_{\text{simple}} = \mathbb{E}_{t, \mathbf{x}_0, \boldsymbol{\varepsilon}}\!\left[\left\lVert \boldsymbol{\varepsilon} - \boldsymbol{\varepsilon}_\theta\!\left(\sqrt{\bar\alpha_t}\,\mathbf{x}_0 + \sqrt{1 - \bar\alpha_t}\,\boldsymbol{\varepsilon},\; t\right) \right\rVert_2^2\right]$$

Here $\mathcal{L}_{\text{simple}}$ is a $\lambda_t$-reweighted simplification of the true variational bound $\mathcal{L}_{\text{vlb}}$ over posteriors with variance $\tilde\beta_t = (1-\bar\alpha_{t-1})\beta_t / (1-\bar\alpha_t)$:

$$q(\mathbf{x}_{t-1}\mid\mathbf{x}_t,\mathbf{x}_0) = \mathcal{N}\!\left(\tilde{\boldsymbol{\mu}}_t,\, \tilde\beta_t I\right), \qquad \mathbf{x}_{t-1} = \frac{1}{\sqrt{\alpha_t}}\left(\mathbf{x}_t - \frac{1-\alpha_t}{\sqrt{1-\bar\alpha_t}}\boldsymbol{\varepsilon}_\theta(\mathbf{x}_t, t)\right) + \sigma_t\mathbf{z}$$

Ancestral sampling iterates from $t=T$ down to $1$ (or faster via deterministic DDIM/flow-matching ODE solvers).

---

## 5. Graph Neural Networks: GCN & GAT

![Graph Neural Network Message Passing](../assets/nn-gnn-animated.svg)

Graphs lack canonical node ordering or fixed grid neighborhoods. GNNs enforce **permutation equivariance** via iterative neighborhood message passing.

### 5.1 Graph Convolutional Network (Kipf & Welling 2017, arXiv:1609.02907)

Starting from a first-order Chebyshev spectral truncation $g_\theta \star \mathbf{x} \approx \theta(I + D^{-1/2}AD^{-1/2})\mathbf{x}$, Kipf & Welling apply the **renormalization trick** $\tilde A = A + I$ (adding self-loops) and $\tilde D_{ii} = \sum_j \tilde A_{ij}$ to prevent exploding norms across stacked layers:

$$H^{(l+1)} = \sigma\!\left(\tilde D^{-1/2} \tilde A\, \tilde D^{-1/2} H^{(l)} W^{(l)}\right)$$

- **Over-smoothing limit**: Repeated normalized adjacency multiplication acts like a low-pass random-walk diffusion operator. Beyond `4–6` layers, node representations converge toward a degree-proportional stationary subspace, erasing local discrimination unless mitigated with residual/JK connections.

### 5.2 Graph Attention Network (Veličković et al. 2018, arXiv:1710.10903)

**GAT** replaces fixed degree normalization with learned anisotropic edge attention over neighbors $j \in \mathcal{N}_i$:

$$e_{ij} = \mathrm{LeakyReLU}\!\left(\mathbf{a}^{\top}\left[W\mathbf{h}_i \,\Vert\, W\mathbf{h}_j\right]\right), \qquad \alpha_{ij} = \frac{\exp(e_{ij})}{\sum_{k\in\mathcal{N}_i}\exp(e_{ik})}, \qquad \mathbf{h}_i' = \sigma\!\left(\sum_{j\in\mathcal{N}_i}\alpha_{ij} W\mathbf{h}_j\right)$$

Hidden layers concatenate $K$ attention heads while the output head averages them. Because $\alpha_{ij}$ depends solely on node feature pairs rather than a fixed Laplacian eigenbasis, GAT operates **inductively** on unseen graphs at test time.

---

## 6. Comparative Architecture Selection Matrix

| Architecture | Primary Domain | Inductive Bias | Scaling Cost | Dominant Production Bottleneck |
| --- | --- | --- | --- | --- |
| **MLP** | Tabular embeddings, FFN sub-blocks | None (dense all-to-all) | $\mathcal{O}(L d^2)$ | Overfitting raw high-dim grids |
| **CNN** | Vision, audio spectrograms, 1D signals | Translation equivariance + locality | $\mathcal{O}(k^2 C^2 H W)$ | Fixed local kernel without dilation/depth |
| **LSTM** | Low-resource edge streaming time series | Sequential Markov gate state | $\mathcal{O}(T d_h^2)$ sequential | Unparallelizable across $T$; finite state capacity |
| **Transformer** | Language, multimodal, tabular attention | Permutation equivariance + RoPE offset | $\mathcal{O}(n^2 d)$ prefill | KV-cache VRAM $M_{\text{KV}}$ during long decode |
| **VAE** | Latent compression (SD latent space), anomaly scores | Smooth Gaussian latent manifold | 1 forward pass | Blurry high-frequency samples; KL balance |
| **GAN** | Ultra-fast single-step synthesis / super-res | Implicit adversarial divergence | 1 forward pass | Mode collapse & unstable minimax training |
| **Diffusion** | High-fidelity image/video/protein generation | Multi-scale iterative score denoising | $\mathcal{O}(S_{\text{steps}} \cdot \text{UNet/DiT})$ | High sampling latency (needs DDIM/distillation) |
| **ResNet** | Deep vision backbones, residual feature extractors | Identity skip path $y=F(x)+x$ preserves a gradient highway $\partial y/\partial x = I + \partial F/\partial x$ | $\mathcal{O}(L d^2)$ plus skip additions | Degradation addressed, but depth still increases memory and latency (He et al., `arXiv:1512.03385`) |
| **GNN (GCN/GAT)** | Fraud rings, molecules, recommender graphs | Graph permutation equivariance | $\mathcal{O}(L \lvert E\rvert d)$ | Over-smoothing & hub neighbor explosion |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Mismatched `rope_theta` base between checkpoint training and serving config**

- **Naive assumption / failure mode:** Upgrading a long-context checkpoint behind an existing serving template that hardcodes `rope_theta = 10000` assumes positional encoding frequencies remain fixed across model families.
- **Mechanism and observable signal:** Rotation angles drift at the wrong angular velocity beyond short offsets, so short-prompt perplexity looks normal (`< 2k` tokens) while long-context retrieval and coherence collapse abruptly.
- **Production practice and trade-off:** Bind `rope_theta` and any scaling metadata directly to the immutable checkpoint config and verify it alongside tokenizer hash at server startup; trade-off is rejecting ad-hoc runtime overrides during quick experiments.

**Case 2: Missing KL annealing in VAE training with a strong decoder**

- **Naive assumption / failure mode:** Enabling full `beta = 1.0` KL weight at step `0` when pairing a VAE encoder with an autoregressive or high-capacity decoder assumes both loss terms balance automatically.
- **Mechanism and observable signal:** The encoder collapses immediately to the standard-normal prior (`D_KL -> 0`) before the decoder learns to consume latent codes, leaving reconstruction loss stuck at the unconditional marginal average (posterior collapse).
- **Production practice and trade-off:** Apply monotonic or cyclical KL warmup (or a per-dimension free-bits floor) so latent codes encode signal early; trade-off is a temporarily under-regularized latent manifold during initial epochs.

**Case 3: Hub-node neighbor explosion causing batch-dependent OOM in GCN training**

- **Naive assumption / failure mode:** Computing exact $k$-hop neighborhoods for every mini-batch on real social or fraud graphs assumes node degree stays near the graph mean.
- **Mechanism and observable signal:** A single super-hub node (`degree > 10^5`) expands the $L$-hop frontier as $d_{\text{hub}}^L$, spiking GPU HBM allocation discontinuously and triggering CUDA OOM on specific shuffled mini-batches.
- **Production practice and trade-off:** Enforce bounded per-layer fan-out sampling or `Cluster-GCN` subgraph partitioning on shallow `2–3` layer backbones; trade-off is higher mini-batch gradient variance and mild degree-sampling bias.

**Case 4: A missing causal mask that makes training look excellent**

- **Naive assumption / failure mode:** A new attention layer runs, the shapes are correct and the training loss falls faster than before, so the change looks like an improvement.
- **Mechanism and observable signal:** Without the mask, each position reads the next token, which is its own training target; the loss goes close to zero while generated text is poor, because at generation time the next token does not exist.
- **Production practice and trade-off:** Test that a change of a later token leaves all earlier outputs equal, as [`../examples/ts/08-attention.test.ts`](../examples/ts/08-attention.test.ts) › `"with the causal mask, a new token does not change an earlier output"` does; the trade-off is one more test for each attention variant, and a fused kernel needs a tolerance instead of exact equality.

## Expert and Niche Boundary Cases

- **Odd embedding dimension or unaligned RoPE offset — Trigger:** Passing an odd-length head vector `d_h` to pairwise 2D rotary embedding, or applying unequal absolute shifts when comparing cached keys against incoming queries. **Observable signal:** `RangeError` raised immediately on odd `d_h`, while equal shifts `(m, n) -> (m + delta, n + delta)` preserve `<q_m, k_n>` within `< 1e-11` tolerance. **Blast radius:** Kernel launch failure on custom head geometries or silent relative-attention corruption when KV positions drift. **Decision/containment rule:** Validate even `head_dim` at model-config load time and run relative-offset invariance checks after any RoPE kernel change. Proof: [`../examples/ts/02-nn-and-quantization.test.ts`](../examples/ts/02-nn-and-quantization.test.ts) › `"proves RoPE dot product <q_m, k_n> depends strictly on relative offset (n - m)"` — asserts `|(q_5 · k_17) - (q_100 · k_112)| < 1e-11` while shifting offset to `n = 18` diverges by `> 1e-2`.
- **Disjoint-support JSD saturation in early GAN training — Trigger:** Discriminator `D` cleanly separates generated samples `p_g` from real samples `p_data` supported on lower-dimensional manifolds in pixel or audio space. **Observable signal:** `D(G(z))` saturates at `0.0` (`JSD ≈ log 2`), vanishing the minimax generator gradient while discriminator loss stays flat near `0`. **Blast radius:** Stalled generator synthesis burning GPU hours with no NaN or divergence alert. **Decision/containment rule:** Monitor discriminator logit margin with the non-saturating generator objective `-E[log D(G(z))]` or choose Wasserstein/diffusion formulations when convergence stability outweighs single-step latency. Proof: non-executable — adversarial minimax dynamics require multi-step stochastic optimization over continuous manifolds outside the deterministic TypeScript suite in `../examples/`; see [§3.1](#31-minimax-objective--jsd-equilibrium-goodfellow-et-al-2014-arxiv14062661).
- **DDPM schedule tail mismatch (`alpha_bar_T` far from zero) — Trigger:** Short noise schedules stop with `sqrt(alpha_bar_T)` non-negligible, leaving residual clean-signal mean and variance inside `x_T`. **Observable signal:** Systematic global brightness or contrast bias because training endpoints `q(x_T | x_0)` diverge from the `N(0, I)` inference prior. **Blast radius:** Degraded sample fidelity across every generated image without runtime errors. **Decision/containment rule:** Use cosine or zero-terminal-SNR rescaling and verify `sqrt(alpha_bar_T) ≈ 0` during schedule validation before launching training. Proof: non-executable — multi-step diffusion sampling fidelity requires empirical generative evaluation beyond the deterministic TypeScript suite in `../examples/`; see [§4.1](#41-forward-closed-form--reverse-objective-ho-et-al-2020-arxiv200611239).

## Continuity

- **Previous module:** [Module 03: Neural Networks — MLP, CNN, and LSTM](03-neural-networks-mlp-cnn-lstm.md) — introduces backpropagation, normalization, convolutional receptive fields, and gated recurrence.
- **Next module:** [Module 05: KV-Cache Compression & Inference Math](05-kv-cache-compression-and-inference-math.md) — derives the exact Transformer decoding memory bottleneck and eight compression techniques.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-learning-route) — Stop 4 of 7 on the ordered core route.
- **Cross-track ownership:** [algorithms/dsa · Module 07 §1: Graph Representations: Adjacency Matrix vs Adjacency List](../../dsa/modules/07-graph-foundations-and-traversals.md#1-graph-representations-adjacency-matrix-vs-adjacency-list) owns classical graph representations and traversals; this track owns GNN message passing (GCN/GAT).
- **Cross-track ownership:** [architecture/ai-engineering · Module 08 §1.2: Sparse Mixture-of-Experts (MoE) Mechanics](../../../architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md#12-sparse-mixture-of-experts-moe-mechanics) owns sparse MoE routing and post-training LLM architectures; this track owns core dense Transformer, RoPE, VAE, GAN, DDPM, and GNN equations.

## 7. Interview Drill

### 1. Why does RoPE produce attention scores that depend only on relative distance $n - m$, unlike adding sinusoidal positional vectors $PE_m$?

<details><summary>Answer</summary>

With additive embeddings $(x_m + PE_m)W_q$ and $(x_n + PE_n)W_k$, the dot product expands into four cross-terms including content-position noise $PE_m W_q W_k^\top x_n^\top$. RoPE applies orthogonal block rotations $R_{\Theta,m}^d$ directly to projected queries and keys; since $(R_{\Theta,m}^d)^\top R_{\Theta,n}^d = R_{\Theta,n-m}^d$, only the relative offset $n - m$ survives inside $\langle q_m, k_n \rangle$.

</details>

### 2. Why is the reparameterization trick $\mathbf{z} = \boldsymbol{\mu} + \boldsymbol{\sigma}\odot\boldsymbol{\varepsilon}$ required to train a VAE with backpropagation?

<details><summary>Answer</summary>

Sampling $\mathbf{z} \sim \mathcal{N}(\boldsymbol{\mu}, \boldsymbol{\sigma}^2)$ directly is a non-differentiable random node, blocking pathwise gradients $\nabla_\phi$ from flowing through $\mathbf{z}$ back to encoder weights $\phi$ (leaving only high-variance REINFORCE/score-function estimators). Isolating the random draw into parameter-free $\boldsymbol{\varepsilon} \sim \mathcal{N}(\mathbf{0}, I)$ makes $\mathbf{z}$ a deterministic differentiable function of $\boldsymbol{\mu}$ and $\boldsymbol{\sigma}$.

</details>

### 3. Prove why $V(D^*, G) = -\log 4$ at the GAN Nash equilibrium $p_g = p_{\text{data}}$.

<details><summary>Answer</summary>

When $p_g = p_{\text{data}}$, the optimal discriminator satisfies $D^{\star}(\mathbf{x}) = \frac{p_{\text{data}}}{p_{\text{data}} + p_g} = \frac{1}{2}$ everywhere on the support. Plugging $D^{\star} = \frac{1}{2}$ into $V(D^{\star}, G) = \mathbb{E}_{p_{\text{data}}}[\log \tfrac{1}{2}] + \mathbb{E}_{p_g}[\log(1 - \tfrac{1}{2})] = \log\tfrac{1}{2} + \log\tfrac{1}{2} = -\log 4$, which matches $-\log 4 + 2\,\mathrm{JSD}(p_{\text{data}} \Vert p_g)$ when $\mathrm{JSD} = 0$.

</details>

### 4. How does DDPM sample a noisy image $\mathbf{x}_{500}$ during training without running steps $t = 1 \dots 499$?

<details><summary>Answer</summary>

Because every forward transition is Gaussian with linear mean $\sqrt{\alpha_t}\mathbf{x}_{t-1}$, composing $t$ independent Gaussians collapses analytically into $q(\mathbf{x}_t \mid \mathbf{x}_0) = \mathcal{N}(\sqrt{\bar\alpha_t}\mathbf{x}_0, (1 - \bar\alpha_t)I)$ where $\bar\alpha_t = \prod_{s=1}^t \alpha_s$. Training therefore samples $t \sim \mathrm{Unif}\{1, \dots, T\}$ and computes $\mathbf{x}_t$ in $O(1)$ time.

</details>

### 5. Why does a 12-layer GCN often perform worse than a 2- or 3-layer GCN on node classification, and what is the structural fix?

<details><summary>Answer</summary>

Stacking $\tilde D^{-1/2}\tilde A\tilde D^{-1/2}$ repeatedly averages neighbor representations across increasing hop radii until distinct node embeddings converge to a uniform graph-wide stationary distribution (**over-smoothing**). Fixes include residual/skip connections (GCNII), jumping-knowledge (`JK-Net`) layer concatenation, DropEdge, or shallow GNNs paired with deeper per-node MLPs.

</details>

### 6. Why is a KV cache correct for a decoder, and why would it be wrong without the causal mask?

<details><summary>Answer</summary>

With the mask, the output at position $i$ uses only keys and values at positions $1 \dots i$. A new token adds a row and a column, but the earlier rows give its column the weight 0, so their outputs stay the same in every layer. The stored keys and values of old tokens therefore stay valid, and only the newest query is new. Without the mask, the new token gets a weight in every earlier row. The earlier outputs change, and so do the keys and values that the next layer makes from them. See [§1.1](#the-causal-mask).

</details>

### 7. Why are the scores divided by $\sqrt{d_k}$?

<details><summary>Answer</summary>

If the entries of a query and a key are independent, with mean 0 and variance 1, their dot product has the variance $d_k$. For large $d_k$ the scores are far apart, the softmax gives almost all weight to one key, and its gradient is close to zero. The division brings the variance back to 1. The test `test_without_scaling_the_largest_weight_goes_to_one` in [`test_attention.py`](../examples/py/test_attention.py) shows the effect for $d_k = 512$.

</details>

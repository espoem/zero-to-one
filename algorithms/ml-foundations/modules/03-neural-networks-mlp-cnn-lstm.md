# Module 03: Neural Networks — MLP, CNN, and LSTM

Classical linear models rely on hand-crafted basis expansions $\phi(\mathbf{x})$. Deep neural networks replace fixed basis functions with **hierarchical learned representations** trained end-to-end via reverse-mode automatic differentiation. This module covers universal approximation, backpropagation mechanics, and the three foundational neural architectures—**MLP**, **CNN**, and **LSTM**—alongside their formal equations and visual schematics.

---

## 1. Universal Approximation & Backpropagation

### 1.1 Universal Approximation Theorems

- **Cybenko (1989), Hornik (1991) & Leshno et al. (1993)**: A feedforward network with a single hidden layer containing finitely many units and any continuous, bounded, non-constant activation (Cybenko / Hornik) — or any locally bounded piecewise continuous non-polynomial activation (Leshno, Lin, Pinkus & Schocken, 1993) — can approximate any continuous function $f \in C(K)$ on a compact set $K \subset \mathbb{R}^d$ to arbitrary $\varepsilon > 0$ accuracy in the supremum norm.
- **Why depth matters**: Universal approximation is an existence statement, not a parameter-efficiency guarantee. Representing compositions or parity-like functions with width alone can demand $\mathcal{O}(2^n)$ hidden units in depth-2 networks, whereas deep architectures compose hierarchical features in $\mathcal{O}(\mathrm{poly}(n))$ parameters.

### 1.2 Reverse-Mode Automatic Differentiation (VJP)

Given a scalar loss $\mathcal{L} = \ell(f_\theta(\mathbf{x}), y)$, forward-mode AD computes one directional derivative per pass ($\mathcal{O}(\lvert\theta\rvert)$ passes for $\lvert\theta\rvert$ parameters). **Reverse-mode AD (backpropagation)** computes the entire gradient vector $\nabla_\theta \mathcal{L}$ in **one forward pass** (caching intermediate activations) followed by **one backward pass** propagating vector-Jacobian products (VJPs):

$$\boldsymbol{\delta}^{(L)} = \nabla_{\mathbf{z}^{(L)}} \mathcal{L}, \qquad \boldsymbol{\delta}^{(l)} = \left(\left(W^{(l+1)}\right)^{\top}\boldsymbol{\delta}^{(l+1)}\right) \odot \sigma'\!\left(\mathbf{z}^{(l)}\right)$$

$$\nabla_{W^{(l)}}\mathcal{L} = \boldsymbol{\delta}^{(l)} \left(\mathbf{h}^{(l-1)}\right)^{\top}, \qquad \nabla_{\mathbf{b}^{(l)}}\mathcal{L} = \boldsymbol{\delta}^{(l)}$$

Memory cost scales linearly with depth and batch size because pre-activation tensors $\mathbf{z}^{(l)}$ must remain live until the backward sweep consumes them—motivating **activation checkpointing** (trading recompute FLOPs for VRAM).

### 1.3 Optimizers and Learning-Rate Dynamics

Backpropagation computes gradients; **optimizers** decide how to turn them into parameter updates. Let $g_t = \nabla_\theta \mathcal{L}(\theta_{t-1}; \mathcal{B}_t)$ be the gradient on mini-batch $\mathcal{B}_t$ of size $B$. The mini-batch gradient is an unbiased estimator of the full gradient with variance scaling as $\sigma^2 / B$, so increasing $B$ reduces gradient noise while raising per-step compute; full-batch GD is the $B = N$ limit and SGD is $B=1$. Standard SGD updates $\theta_t = \theta_{t-1} - \eta g_t$. On the scalar quadratic $L(\theta) = \tfrac{1}{2} a \theta^2$, the iteration is $\theta_t = (1 - \eta a)^t \theta_0$ and converges **iff** $|1-\eta a| < 1$, i.e. $0 < \eta < 2/a$ (for a general $L$-smooth objective the local stability window is $\eta < 2/L$); too-large $\eta$ diverges or oscillates, too-small $\eta$ crawls.

| Method | Update rule (per parameter, elementwise) | Key idea / failure mode |
| :-- | :-- | :-- |
| **Momentum** | $m_t = \beta m_{t-1} + g_t$, $\theta_t = \theta_{t-1} - \eta m_t$ | Smooths noisy gradients; $\beta \in [0,1)$ (often `0.9`); too high overshoots |
| **Nesterov** | Momentum evaluated at lookahead $\theta_{t-1} - \eta \beta m_{t-1}$ | Anticipates curvature; same order of cost |
| **AdaGrad** | $s_t = s_{t-1} + g_t^2$, $\theta_t = \theta_{t-1} - \eta g_t / (\sqrt{s_t}+\epsilon)$ | Per-parameter decay; accumulator grows forever, learning rate can collapse |
| **RMSProp** | $s_t = \rho s_{t-1} + (1-\rho) g_t^2$, update with $\eta g_t/(\sqrt{s_t}+\epsilon)$ | Exponential moving average fixes AdaGrad's collapse; no momentum by itself |
| **Adam** | $m_t=\beta_1 m_{t-1}+(1-\beta_1)g_t$, $v_t=\beta_2 v_{t-1}+(1-\beta_2)g_t^2$; $\hat m_t=m_t/(1-\beta_1^t)$, $\hat v_t=v_t/(1-\beta_2^t)$; $\theta_t=\theta_{t-1}-\eta \hat m_t/(\sqrt{\hat v_t}+\epsilon)$ | Bias correction for zero-initialized moments; adapts per-coordinate step sizes (Kingma & Ba, `arXiv:1412.6980`) |
| **AdamW** | Adam step plus **decoupled** weight decay $\theta_t \leftarrow \theta_t - \eta(\hat m_t/(\sqrt{\hat v_t}+\epsilon) + \lambda\theta_{t-1})$ | Decouples L2 decay from adaptive scaling; often preferable to coupled L2 (Loshchilov & Hutter, `arXiv:1711.05101`) |

Hyperparameters are not universal constants: the common defaults (`β₁ = 0.9`, `β₂ = 0.999`, `ε = 1e-8`, `lr = 1e-3` being typical starting points for Adam/AdamW) are heuristics that must be tuned on validation loss and checked for divergence; AdamW decoupling matters because coupled L2 interacts with the adaptive denominator.

---

## 2. Multi-Layer Perceptron (MLP)

![Multi-Layer Perceptron Forward and Backpropagation Flow](../assets/nn-mlp-animated.svg)

An $L$-layer **MLP** composes affine projections with elementwise nonlinearities $\sigma$ (ReLU, GELU, SiLU/SwiGLU) followed by a linear output head:

$$\mathbf{h}^{(0)} = \mathbf{x}, \qquad \mathbf{h}^{(l)} = \sigma\!\left(W^{(l)}\mathbf{h}^{(l-1)} + \mathbf{b}^{(l)}\right), \quad l = 1, \dots, L - 1$$

$$f(\mathbf{x}) = W^{(L)}\mathbf{h}^{(L-1)} + \mathbf{b}^{(L)}$$

- **Initialization & variance preservation**: Naive standard-normal weights collapse or explode activation variance across depth. **Xavier/Glorot** ($\mathrm{Var}(W) = \frac{2}{d_{\text{in}} + d_{\text{out}}}$) preserves variance for linear/$\tanh$ activations; **Kaiming/He** ($\mathrm{Var}(W) = \frac{2}{d_{\text{in}}}$) compensates for ReLU halving expected variance.
- **Architectural limits**: MLPs assume fixed-length unstructured vectors and lack spatial or temporal weight sharing. Applying an MLP directly to a $224 \times 224 \times 3$ image needs $150{,}528$ weights per single first-layer neuron and fails to generalize under translations.

### 2.1 The Artificial Neuron: Weighted Sum, Bias, Logistic Sigmoid, and LIF Contrast

The affine-plus-nonlinearity neuron is $z = \sum_i w_i x_i + b$ followed by $y = \sigma(z)$. For the **logistic sigmoid** $\sigma(z) = 1/(1+e^{-z})$:

- $\sigma(0) = \tfrac{1}{2}$, $\sigma(-z) = 1 - \sigma(z)$, and $\sigma(z) \in (0,1)$ is strictly increasing.
- $\sigma'(z) = \sigma(z)(1-\sigma(z)) \le \tfrac{1}{4}$, with equality at $z=0$. Chaining $L$ sigmoid layers multiplies derivatives by at most $4^{-L}$ (absent compensating weight norm growth), the mechanism behind vanishing gradients in deep sigmoid stacks; modern MLPs therefore default to ReLU-family activations.

| Activation | Range | Derivative | Typical use | Failure mode |
| :-- | :-- | :-- | :-- | :-- |
| **Sigmoid** | $(0,1)$ | $\sigma(1-\sigma)$, $\le 1/4$ | Binary output / gate (LSTM/GRU) | Vanishing gradient in deep stacks; saturates for large $\lvert z\rvert$ |
| **Tanh** | $(-1,1)$ | $1-\tanh^2 z$, $\le 1$ | RNN hidden state | Saturates at $\pm1$; still decays over depth |
| **ReLU** | $[0,\infty)$ | $1$ if $z>0$ else $0$ (subgradient at 0) | Default deep MLP/CNN activation | Dead units for persistently negative pre-activations |
| **Leaky ReLU** | $(-\infty,\infty)$ | $1$ if $z>0$ else $\alpha$ ($\alpha>0$, often `0.01`) | Avoid dead ReLU units | Slight extra hyperparameter; no hard sparsity |
| **GELU** | $(\approx -0.17,\infty)$ | $\Phi(z)+z\phi(z)$ for $z\Phi(z)$ | Transformers / modern MLPs (Hendrycks & Gimpel, `arXiv:1606.08415`) | More expensive than ReLU; approximate implementations vary |
| **Softmax** | $(0,1)$, entries sum to 1 | Jacobian $\mathrm{diag}(p)-pp^\top$ | Multi-class output / attention weights | Couples classes; numerically shift logits before exponentiating |

> [!NOTE]
> **Biological LIF contrast (different model class).** A leaky integrate-and-fire neuron models membrane voltage as $\tau \frac{dV}{dt} = -(V - V_{\text{rest}}) + RI$; when $V$ reaches threshold $V_{\text{th}}$ it emits a spike and resets to $V_{\text{reset}}$ (often with a refractory period), rather than outputting a continuous activation value. For constant input, the inter-spike interval from reset to threshold is $\tau \ln\!\big((V_\infty - V_{\text{reset}})/(V_\infty - V_{\text{th}})\big)$ when $V_\infty = V_{\text{rest}} + RI > V_{\text{th}}$. Spiking neurons are event-driven; the sigmoid neuron is a continuous rate approximation, not a literal model of membrane voltage. Values such as $-55$ mV or $-70$ mV are textbook examples that vary by cell type and model; verify before teaching them as universal (Dayan & Abbott, _Theoretical Neuroscience_, 2001; Izhikevich, 2003).

### 2.2 Regularization and Normalization Mechanics

- **Dropout** (Srivastava et al., `arXiv:1207.0580`): during training, zero each activation independently with probability $p$ and scale surviving activations by $1/(1-p)$ (**inverted dropout**) so the expected activation is unchanged; at inference dropout is off and the scaling is already baked in. It approximates an ensemble of thinned subnetworks, at the cost of higher gradient variance and longer training; deterministic inference and batch-independent behaviour are why it interacts poorly with some recurrent setups.
- **Batch Normalization** (Ioffe & Szegedy, `arXiv:1502.03167`): for each feature, normalize over the current mini-batch using batch mean/variance, then apply learnable scale $\gamma$ and shift $\beta$. It keeps running estimates for inference. **Consequence:** a sample's training-mode output depends on its batch companions (and small batches give noisy statistics); use `track_running_stats` carefully and do not mix train/eval semantics.
- **Layer Normalization** (Ba, Kiros & Hinton, `arXiv:1607.06450`): normalize over the feature dimension of each individual sample, so a sample's output is **identical regardless of batch companions**. This per-sample independence makes LayerNorm suitable for Transformers, sequence models, and small batches; BatchNorm's batch dependence is the reason it is paired with CNNs and large batches.

<!-- algorithm: LAYER_NORM lib=../examples/ts/lib/03-optimizers-activations-and-normalization.ts#layerNorm -->

```text
LAYER_NORM(vector, epsilon)
1  n <- len(vector)
2  mean <- (sum_{i=0}^{n-1} vector[i]) / n
3  variance <- (sum_{i=0}^{n-1} (vector[i] - mean)^2) / n
4  denom <- sqrt(variance + epsilon)
5  out <- new array of length n
6  for i <- 0 to n - 1
7      // invariant: out[0..i-1] contains normalized coordinates independent of any other sample in the batch
8      out[i] <- (vector[i] - mean) / denom
9  return out
```

Time complexity: $\mathcal{O}(d)$ for feature dimension $d$; space complexity: $\mathcal{O}(d)$ for the output vector. Reference implementation: [`../examples/ts/lib/03-optimizers-activations-and-normalization.ts`](../examples/ts/lib/03-optimizers-activations-and-normalization.ts) (`layerNorm`).

**Optimizations:** Fused Welford single-pass mean/variance kernels cut global-memory reads in half on GPU SRAM (eliminating a second sweep over `vector`); trade-off is slightly trickier parallel tree-reduction bookkeeping across warps.

- **Early stopping**: monitor validation loss each epoch, stop after a patience window without improvement, and restore the best checkpoint; it trades a little training bias for variance reduction and avoids overfitting when no validation signal returns.
- **Input noise and data augmentation**: train on changed copies of each sample whose label stays valid, for example shifted images or added noise. For small Gaussian noise this acts like a penalty on the slope of the output ([Bishop, 1995](https://doi.org/10.1162/neco.1995.7.1.108)). For linear regression with squared error it is exact: the squared error, averaged over noise with variance $\sigma^2$ on every input of $n$ samples, has its minimum at the ridge solution with $\lambda = n\sigma^2$.

The example fits $y \approx x_1 + x_2$ to four samples with two almost equal features. Each sample is replaced by four copies with balanced noise, so the result does not depend on chance. The numbers are our own run:

| $\sigma$ | Same as $\lambda$ | Weights     | Training error | Error on new points |
| -------: | ----------------: | :---------- | -------------: | ------------------: |
|        0 |                 0 | −1.00, 3.00 |         0.0000 |              0.3200 |
|      0.3 |              0.36 | 0.89, 1.09  |         0.0362 |              0.0051 |
|        1 |                 4 | 0.92, 0.94  |         0.1551 |              0.1394 |

Without noise the fit is perfect on the training data and wrong elsewhere. Too much noise makes both errors larger, so choose $\sigma$ on validation data like any other hyperparameter. An augmentation that changes the meaning adds wrong labels: a rotation by 180 degrees turns a 6 into a 9. Augment only the training split, after the split, or copies of one sample end up on both sides.

Property tests in [`examples/ts/03-optimizers-activations-and-normalization.test.ts`](../examples/ts/03-optimizers-activations-and-normalization.test.ts) verify the sigmoid identities and $4^{-L}$ bound, the LIF analytic inter-spike interval, quadratic GD convergence/divergence regimes, the LayerNorm-vs-BatchNorm batch-dependence counterexample, and the equality of input noise and the ridge penalty.

---

## 3. Convolutional Neural Networks (CNN)

![2D Convolutional Neural Network Cross-Correlation and Receptive Field](../assets/nn-cnn-animated.svg)

### 3.1 2D Cross-Correlation, Stride, Padding, and Dilation

In deep learning libraries (PyTorch `Conv2d`, TensorFlow), the implemented forward operator is **cross-correlation** (sliding the kernel without spatial flipping; flipping only matters in analytical convolution):

$$(I \star K)(i, j) = \sum_{m=0}^{k-1}\sum_{n=0}^{k-1} I\!\left(i \cdot s + m d,\; j \cdot s + n d\right) K(m, n) + b$$

For input height $H$, zero-padding $p$, kernel size $k$, stride $s$, and dilation $d$, the output spatial extent is:

$$H_{\text{out}} = \left\lfloor\frac{H + 2p - d(k - 1) - 1}{s}\right\rfloor + 1$$

### 3.2 Receptive Field Recurrence

With initial receptive field $r_0 = 1$ and jump (effective stride in input pixels) $j_0 = 1$, stacking convolutional layers with kernel size $k_l$ and stride $s_l$ (for $d_l=1$) grows the receptive field monotonically:

$$j_l = j_{l-1} s_l, \qquad r_l = r_{l-1} + (k_l - 1)\,j_{l-1}$$

Solving the recurrence yields the closed form across $L$ layers:

$$r_L = 1 + \sum_{l=1}^{L}(k_l - 1)\prod_{i=1}^{l-1}s_i$$

<!-- algorithm: RECEPTIVE_FIELD lib=../examples/ts/lib/02-nn-and-quantization.ts#receptiveField -->

```text
RECEPTIVE_FIELD(layers)
1  rf <- 1
2  jump <- 1
3  for each layer in layers
4      // invariant: rf and jump equal exact input-space receptive field and effective stride after all preceding layers
5      d <- layer.dilation ?? 1
6      effKernel <- d * (layer.kernel - 1) + 1
7      rf <- rf + (effKernel - 1) * jump
8      jump <- jump * layer.stride
9  return (rf, jump)
```

Time complexity: $\mathcal{O}(L)$ for $L$ convolutional layers; space complexity: $\mathcal{O}(1)$ auxiliary. Reference implementation: [`../examples/ts/lib/02-nn-and-quantization.ts`](../examples/ts/lib/02-nn-and-quantization.ts) (`receptiveField`).

**Optimizations:** Tracking running `jump` avoids recomputing the prefix product $\prod_{i=1}^{l-1} s_i$ at each layer (reducing $\mathcal{O}(L^2)$ to $\mathcal{O}(L)$) and folds dilation $d$ into `effKernel` directly; trade-off is that this closed form assumes uniform symmetric padding and ignores boundary truncation at image edges.

- **Verification**: Two $3\times 3$ layers at $s = 1$ yield $r_2 = 1 + 2 + 2 = 5$ using only $2 \times 9 = 18$ weights per channel pair instead of $25$ for a single $5\times 5$ kernel, while inserting an extra nonlinearity. A $3\times 3$ ($s=2$) followed by $3\times 3$ ($s=1$) yields $r_2 = 1 + 2 + 2\cdot 2 = 7$. (Tested in [`examples/ts/02-nn-and-quantization.test.ts`](../examples/ts/02-nn-and-quantization.test.ts).)
- **Inductive biases**: **Translation equivariance** (shifting input shifts feature maps identically) and **spatial parameter sharing**; pooled/global-averaged heads yield approximate translation invariance.

### 3.3 Pooling: Max, Average, and Global-Average

Pooling is a **parameter-free** local downsampling operator. For a window of size $k \times k$ and stride $s$, output extent is $\lfloor (H - k)/s \rfloor + 1$: **max pooling** keeps the strongest activation in each window (useful for detecting a feature's presence and tolerating small translations), while **average pooling** smooths activations; **global average pooling** collapses each channel to one value, replacing large fully connected heads with a translation-tolerant, parameter-light summary. Pooling gains approximate local invariance at the cost of spatial localization and can discard weak spatial signal; it is not a replacement for learned strided convolution and should be paired with residual/normalization choices in modern backbones.

<!-- algorithm: MAX_POOL_2D lib=../examples/ts/lib/03-optimizers-activations-and-normalization.ts#maxPool2d -->

```text
MAX_POOL_2D(input, kernel, stride)
1  outHeight <- floor((height(input) - kernel) / stride) + 1
2  outWidth <- floor((width(input) - kernel) / stride) + 1
3  output <- matrix(outHeight, outWidth)
4  for r <- 0 to outHeight - 1
5      for c <- 0 to outWidth - 1
6          best <- -infinity
7          for dr <- 0 to kernel - 1
8              for dc <- 0 to kernel - 1
9                  // invariant: best equals max over all visited entries inside the k x k window rooted at (r * stride, c * stride)
10                 best <- max(best, input[r * stride + dr][c * stride + dc])
11         output[r][c] <- best
12 return output
```

Time complexity: $\mathcal{O}(H_{\text{out}} W_{\text{out}} k^2)$; space complexity: $\mathcal{O}(H_{\text{out}} W_{\text{out}})$ for the downsampled output map. Reference implementation: [`../examples/ts/lib/03-optimizers-activations-and-normalization.ts`](../examples/ts/lib/03-optimizers-activations-and-normalization.ts) (`maxPool2d`).

**Optimizations:** Caching the argmax index during the forward pass lets backward pooling route upstream gradients directly in $\mathcal{O}(1)$ per output element without re-scanning the window; trade-off is storing one extra integer index per output cell in VRAM.

---

## 4. Long Short-Term Memory (LSTM)

![LSTM Cell and Constant-Error Carousel](../assets/nn-lstm-animated.svg)

Vanilla recurrent neural networks ($\mathbf{h}_t = \tanh(W\mathbf{x}_t + U\mathbf{h}_{t-1})$) suffer exponential gradient decay or blow-up across $T$ steps because $\frac{\partial \mathbf{h}_T}{\partial \mathbf{h}_t} = \prod_{k=t+1}^T \mathrm{diag}(\tanh'(\mathbf{z}_k)) U$, whose singular values deviate from $1$.

### 4.1 Gated Equations & Constant-Error Carousel (Hochreiter & Schmidhuber 1997; Graves 2013)

The **LSTM** decouples long-term memory into an additive **cell state** $\mathbf{c}_t$ regulated by three sigmoid gates $(\mathbf{i}_t, \mathbf{f}_t, \mathbf{o}_t)$ and a candidate update $\tilde{\mathbf{c}}_t$:

$$\mathbf{i}_t = \sigma\!\left(W_i\mathbf{x}_t + U_i\mathbf{h}_{t-1} + \mathbf{b}_i\right), \qquad \mathbf{f}_t = \sigma\!\left(W_f\mathbf{x}_t + U_f\mathbf{h}_{t-1} + \mathbf{b}_f\right)$$

$$\mathbf{o}_t = \sigma\!\left(W_o\mathbf{x}_t + U_o\mathbf{h}_{t-1} + \mathbf{b}_o\right), \qquad \tilde{\mathbf{c}}_t = \tanh\!\left(W_c\mathbf{x}_t + U_c\mathbf{h}_{t-1} + \mathbf{b}_c\right)$$

$$\mathbf{c}_t = \mathbf{f}_t \odot \mathbf{c}_{t-1} + \mathbf{i}_t \odot \tilde{\mathbf{c}}_t, \qquad \mathbf{h}_t = \mathbf{o}_t \odot \tanh(\mathbf{c}_t)$$

- **Constant-Error Carousel (CEC)**: Differentiating the cell update gives $\frac{\partial \mathbf{c}_t}{\partial \mathbf{c}_{t-1}} = \mathrm{diag}(\mathbf{f}_t)$ plus indirect gate terms. When the forget gate stays open ($\mathbf{f}_t \approx \mathbf{1}$, typically encouraged by initializing $\mathbf{b}_f = +\mathbf{1}$), gradients flow backward without shrinking through $\tanh'$ saturation or repeated matrix $U^\top$ multiplications.
- **Sequential bottleneck**: Unlike CNNs and Transformers, step $t$ strictly depends on $(\mathbf{h}_{t-1}, \mathbf{c}_{t-1})$, forcing $\mathcal{O}(T)$ sequential latency during training and making large-scale pretraining slower than self-attention.

### 4.2 Gated Recurrent Unit (GRU) Extension

The **GRU** (Cho et al., `arXiv:1406.1078`) simplifies the LSTM: it exposes the hidden state directly (no separate cell state) and uses two gates plus a candidate:

$$\mathbf{r}_t = \sigma(W_r\mathbf{x}_t + U_r\mathbf{h}_{t-1} + \mathbf{b}_r), \qquad \mathbf{z}_t = \sigma(W_z\mathbf{x}_t + U_z\mathbf{h}_{t-1} + \mathbf{b}_z)$$

$$\tilde{\mathbf{h}}_t = \tanh\!\big(W_h\mathbf{x}_t + U_h(\mathbf{r}_t \odot \mathbf{h}_{t-1}) + \mathbf{b}_h\big), \qquad \mathbf{h}_t = (1-\mathbf{z}_t)\odot \mathbf{h}_{t-1} + \mathbf{z}_t \odot \tilde{\mathbf{h}}_t$$

The reset gate $\mathbf{r}_t$ controls how much previous state enters the candidate; the update gate $\mathbf{z}_t$ interpolates old hidden state and candidate. With input dimension $d_{\text{in}}$ and hidden size $d_h$, a GRU has three affine parameter blocks (two gate matrices plus candidate) versus four in an LSTM, reducing parameters and sequential state complexity while retaining gated long-range flow.

### Text Preprocessing before Word Vectors and Transformers

Classic text models count words, so the text is first reduced to a small set of terms. [Manning, Raghavan and Schütze, chapter 2](https://nlp.stanford.edu/IR-book/html/htmledition/the-term-vocabulary-and-postings-lists-1.html) describe these steps:

| Step | What it does | What it can destroy |
| :-- | :-- | :-- |
| **Tokenization** | Splits text into units | `C++`, `co-op` or a product number, if the rule splits at punctuation |
| **Normalization** | Maps variants to one form, such as lower case | `US` becomes `us` |
| **Stop-word removal** | Drops very frequent words | "not good" becomes "good"; "to be or not to be" disappears |
| **Stemming** | Cuts endings by rule, fast | Different words meet: the Porter stemmer maps `universal` and `university` to `univers` |
| **Lemmatization** | Finds the dictionary form with the word class | Needs a dictionary and more time; `saw` is `see` or `saw` |
| **Named entity recognition** | Marks names of people, places and organizations | It is a model with its own error rate, not a cleaning step |

A Transformer does not want these steps. Its tokenizer splits text into subwords from a fixed vocabulary, and the model learned from full sentences with stop words and endings. Removing them makes the input unlike the training data. Use the tokenizer that belongs to the model. The classic steps still matter for keyword search, where the query and the documents must pass through the same steps ([data-systems · Module 03 §2](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#2-inverted-indexes-and-text-retrieval-tf-idf-and-bm25)).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Serving a BatchNorm CNN without switching to `eval()` mode**

- **Naive assumption / failure mode:** Deploying a trained CNN handler directly into an inference microservice without calling `model.eval()` leaves BatchNorm computing live per-batch means and variances.
- **Mechanism and observable signal:** Identical input images produce fluctuating class logits depending on co-batched neighbor images, and single-item requests (`batch_size = 1`) collapse variance toward zero so `epsilon` dominates the normalized output.
- **Production practice and trade-off:** Freeze `eval()` mode during artifact export and assert batch-permutation invariance in a pre-deploy parity check; trade-off is that stale running statistics still need retraining checks if input domains shift substantially.

**Case 2: Coupled L2 penalty inside Adam distorting scale-invariant decay**

- **Naive assumption / failure mode:** Adding `lambda * theta` directly to raw gradients inside Adam assumes weight decay acts uniformly across parameters, just as in plain SGD.
- **Mechanism and observable signal:** Adaptive division by `sqrt(v_hat)` shrinks the effective penalty on high-gradient coordinates relative to low-gradient ones, causing validation loss to stall under high peak learning rates and producing skewed weight norms across embedding versus dense layers.
- **Production practice and trade-off:** Use decoupled AdamW weight decay outside the adaptive denominator and exclude bias vectors and normalization gains (`gamma`, `beta`) from decay; trade-off is maintaining separate parameter-group configs in the optimizer.

**Case 3: Zero-initialized LSTM forget bias stalling long-range credit assignment**

- **Naive assumption / failure mode:** Initializing all LSTM gate biases to zero treats the forget gate symmetrically with input and output gates.
- **Mechanism and observable signal:** `sigma(0) = 0.5` multiplies the cell-state gradient by `0.5` per step (`0.5^50 ≈ 8.9e-16`), causing flat loss curves on long-horizon sequences even when input features carry the signal.
- **Production practice and trade-off:** Initialize forget-gate bias positively (`+1.0` to `+2.0`) so the CEC stays open early in training, paired with global gradient-norm clipping; trade-off is mild initial bias toward retaining stale early cell state until gates specialize.

## Expert and Niche Boundary Cases

- **Sigmoid derivative saturation compounding across depth — Trigger:** Deep feedforward stacks chain `L` logistic-sigmoid hidden layers without residual skips or normalization. **Observable signal:** Per-layer Jacobian factors stay at or below `0.25`, bounding the chained derivative product by `4^-L` so early-layer gradients vanish toward floating-point underflow. **Blast radius:** Early layers freeze near random initialization while training loss plateaus indefinitely. **Decision/containment rule:** Default hidden stacks to ReLU/GELU with residual shortcuts and confine logistic sigmoid to binary probability heads and explicit gates. Proof: [`../examples/ts/03-optimizers-activations-and-normalization.test.ts`](../examples/ts/03-optimizers-activations-and-normalization.test.ts) › `"sigmoid identities hold and a chain of L sigmoid derivatives is bounded by 4^-L"` — asserts every derivative lies in `[0, 0.25]` and chained products across lengths `1, 2, 5, 10` never exceed `4^-L`.
- **Quadratic gradient-descent divergence above `eta = 2 / a` — Trigger:** Aggressive learning-rate peaks or sharp local loss curvature push effective step size past `2 / L` (`2 / a` on `0.5 * a * theta^2`). **Observable signal:** Iterate magnitude `|theta_t|` alternates sign and grows exponentially rather than contracting toward zero. **Blast radius:** Sudden loss explosion, `Inf`/`NaN` weights, and corrupted optimizer momentum buffers forcing checkpoint rollback. **Decision/containment rule:** Gate learning-rate sweeps with warmup and cosine decay while monitoring parameter-update norms against local curvature ceilings. Proof: [`../examples/ts/03-optimizers-activations-and-normalization.test.ts`](../examples/ts/03-optimizers-activations-and-normalization.test.ts) › `"quadratic gradient descent converges below eta=2/a and diverges above it"` — asserts contraction at `eta = 0.5` and divergence past `|theta_0|` at `eta = 2.5`.
- **Batch-companion coupling in train-mode BatchNorm — Trigger:** Small or heterogeneous micro-batches run through dynamic BatchNorm statistics instead of per-sample LayerNorm. **Observable signal:** The normalized output vector of an identical input sample shifts whenever companion rows in the mini-batch change, whereas LayerNorm stays invariant. **Blast radius:** Noisy gradient variance on small micro-batches and non-deterministic outputs whenever `eval()` mode is missed. **Decision/containment rule:** Prefer LayerNorm/RMSNorm for sequence models and small or variable batch sizes; reserve BatchNorm for large homogeneous batches with strictly frozen inference running stats. Proof: [`../examples/ts/03-optimizers-activations-and-normalization.test.ts`](../examples/ts/03-optimizers-activations-and-normalization.test.ts) › `"LayerNorm is batch-independent while train-mode BatchNorm depends on batch companions"` — asserts identical LayerNorm outputs versus diverging BatchNorm coordinates across two companion batches.

## Continuity

- **Previous module:** [Module 02: ML Fundamentals & Evaluation Metrics](02-ml-fundamentals-and-metrics.md) — establishes ERM, bias-variance, and metrics extended here to learned neural representations.
- **Next module:** [Module 04: Modern Architectures — Transformers, VAE, GAN, Diffusion, and GNN](04-transformers-autoencoders-gans-diffusion-gnn.md) — generalizes feedforward, grid, and sequential inductive biases to attention, generative manifolds, and graphs.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-learning-route) — Stop 3 of 6 on the ordered core route.
- **Cross-track ownership:** [architecture/ai-engineering · Module 08 §1.1: Pre-Training vs. Inference-Optimal vs. Test-Time Compute Scaling](../../../architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md#11-pre-training-vs-inference-optimal-vs-test-time-compute-scaling) owns LLM post-training compute-scaling laws; this track owns foundational backpropagation, optimizers, normalization, MLP, CNN, and LSTM mechanics.

## 5. Interview Drill

### 1. If a single-hidden-layer MLP is a universal approximator, why do modern architectures use dozens of layers?

<details><summary>Answer</summary>

Universal approximation proves existence of a width-$N$ approximator on compact domains, not tractable parameter count or sample efficiency. Certain compositional and hierarchical functions require exponential width $\mathcal{O}(2^n)$ in a shallow 2-layer network, whereas depth reduces the requirement to $\mathcal{O}(\mathrm{poly}(n))$ parameters by reusing intermediate feature representations across layers.

</details>

### 2. Why does Kaiming (He) initialization scale variance by $2 / d_{\text{in}}$ instead of Xavier's $1 / d_{\text{in}}$?

<details><summary>Answer</summary>

ReLU zeroes out negative pre-activations, which cuts expected output variance in half for symmetric zero-mean distributions ($\mathbb{E}[\mathrm{ReLU}(z)^2] = \frac{1}{2}\mathrm{Var}(z)$). Multiplying the weight variance by $2$ restores unit activation variance across stacked ReLU layers instead of collapsing activations exponentially toward zero.

</details>

### 3. Compute the output size and receptive field of three stacked $3\times 3$ convolutions with padding $p=1$, dilation $d=1$, and strides $(1, 2, 1)$ on a $32 \times 32$ input.

<details><summary>Answer</summary>

Spatial extent: $L_1: \lfloor(32 + 2 - 2 - 1)/1\rfloor + 1 = 32$; $L_2: \lfloor(32 + 2 - 2 - 1)/2\rfloor + 1 = 16$; $L_3: 16 \times 16$. Receptive field recurrence ($r_0=1, j_0=1$): $L_1: r_1 = 1 + 2\cdot 1 = 3, j_1 = 1$; $L_2: r_2 = 3 + 2\cdot 1 = 5, j_2 = 2$; $L_3: r_3 = 5 + 2\cdot 2 = 9$.

</details>

### 4. Why does an LSTM still need gradient clipping during training if the constant-error carousel solves vanishing gradients?

<details><summary>Answer</summary>

The CEC stabilizes the **additive cell path** against vanishing gradients, not against **exploding gradients** through the recurrent hidden-state matrix multiplications $U_i, U_f, U_o, U_c$ or steep loss landscapes along long BPTT unrolls. Norm clipping ($\lVert \mathbf{g} \rVert_2 \le g_{\max}$) caps rare high-curvature spikes without altering gradient direction.

</details>

### 5. Why do two stacked $3 \times 3$ convolutions outperform a single $5 \times 5$ convolution in standard CNN backbones?

<details><summary>Answer</summary>

Both achieve an identical $5 \times 5$ receptive field, but two $3 \times 3$ layers use $2 \times 9 C^2 = 18 C^2$ parameters versus $25 C^2$ ($28\%$ fewer weights and MACs) while inserting an extra nonlinear activation between layers, increasing representational expressiveness.

</details>

### 6. Why does a sigmoid stack vanish faster than a ReLU stack, and when is the logistic sigmoid still the right activation?

<details><summary>Answer</summary>

The logistic derivative is $\sigma'(z)=\sigma(z)(1-\sigma(z))\le 1/4$, so a chain of $L$ sigmoid layers multiplies gradient contributions by at most $4^{-L}$ absent compensating weight gain; this produces vanishing gradients in deep stacks. ReLU-family derivatives stay $1$ for positive pre-activations, avoiding that multiplicative decay (at the cost of dead units for persistently negative inputs). The sigmoid remains appropriate for probabilities, binary outputs, and gates (LSTM/GRU), where bounded $(0,1)$ values and explicit gating are the desired semantics.

- Ref: [modules/03-neural-networks-mlp-cnn-lstm.md](03-neural-networks-mlp-cnn-lstm.md#21-the-artificial-neuron-weighted-sum-bias-logistic-sigmoid-and-lif-contrast), https://arxiv.org/abs/1606.08415

</details>

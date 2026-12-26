# Machine Learning Foundations: Study Path & Mastery Ladder

Navigation map for the six modules in `algorithms/ml-foundations/`, covering the ordered route, per-module mastery ladder, job-to-be-done routes, ownership boundaries, and verification commands. All modules follow one progressive narrative without audience-tier labels.

---

## Ordered Learning Route

Start at [Module 01](modules/01-python-for-ai-and-data-engineering.md) and proceed sequentially to [Module 06](modules/06-quantization-and-ml-monitoring.md). Each stop layers formal math, executable proofs, failure-mode study cases, boundary cases, and interview drills atop the previous stop.

```mermaid
flowchart TD
    M01["Stop 1: 01 Python, Strides &amp; Leakage"] --> M02["Stop 2: 02 Classical ML &amp; Metrics"]
    M02 --> M03["Stop 3: 03 MLP, CNN &amp; LSTM"]
    M03 --> M04["Stop 4: 04 Transformer, VAE, GAN, DDPM &amp; GNN"]
    M04 --> M05["Stop 5: 05 KV-Cache Compression (8 Ways)"]
    M05 --> M06["Stop 6: 06 Quantization &amp; Drift Monitoring"]
```

| Stop | Module | Checkpoint Proof / Command |
| :-: | --- | --- |
| 1 | [01 · Python for AI & Data Engineering](modules/01-python-for-ai-and-data-engineering.md) | `mise exec -- node --test examples/ts/04-strided-and-metrics.test.ts` and `mise exec -- uv run pytest -k "numpy_strided or pydantic_manifest or leakage_free"` |
| 2 | [02 · ML Fundamentals & Evaluation Metrics](modules/02-ml-fundamentals-and-metrics.md) | `mise exec -- node --test examples/ts/04-strided-and-metrics.test.ts examples/ts/06-tabular-q-learning.test.ts` and `mise exec -- uv run pytest -k "pr_auc or q_learning"` |
| 3 | [03 · Neural Networks: MLP, CNN, and LSTM](modules/03-neural-networks-mlp-cnn-lstm.md) | `mise exec -- node --test examples/ts/03-optimizers-activations-and-normalization.test.ts` and `mise exec -- node --test examples/ts/02-nn-and-quantization.test.ts` |
| 4 | [04 · Transformers, VAE, GAN, Diffusion, and GNN](modules/04-transformers-autoencoders-gans-diffusion-gnn.md) | `mise exec -- node --test examples/ts/02-nn-and-quantization.test.ts` (RoPE offset invariance) |
| 5 | [05 · KV-Cache Compression & Inference Math](modules/05-kv-cache-compression-and-inference-math.md) | `mise exec -- node --test examples/ts/01-kv-cache-compression.test.ts examples/ts/05-kv-state-machines.test.ts` and `mise exec -- npm run test:tla` |
| 6 | [06 · Quantization & Production ML Monitoring](modules/06-quantization-and-ml-monitoring.md) | `mise exec -- node --test examples/ts/02-nn-and-quantization.test.ts` and `mise exec -- uv run pytest -k psi_and_ks` |

---

## Mastery Ladder

Every module's Study Cases and Expert sections are linked directly. The **Expert / Niche Edge** column enumerates every bullet from the corresponding module's Expert section.

| Module | Fundamental Concepts | Advanced Concepts | Expert / Niche Edge | Study Case Focus |
| --- | --- | --- | --- | --- |
| [01-python-for-ai-and-data-engineering.md](modules/01-python-for-ai-and-data-engineering.md) | C/F-order `ndarray` strides, zero-copy views vs copies, broadcasting, SIMD ufuncs, leakage-free splits, Pydantic manifests | `ASOF` point-in-time joins, `StratifiedGroupKFold`, `TimeSeriesSplit`, DVC content-addressed lineage vs LakeFS branching | [Expert](modules/01-python-for-ai-and-data-engineering.md#expert-and-niche-boundary-cases): out-of-bounds or rank-mismatched stride indexing; incompatible broadcast trailing dimensions or rank contraction; writable stride-0 broadcast views corrupting repeated rows (`non-executable`) | [Study Cases](modules/01-python-for-ai-and-data-engineering.md#study-cases-common-failure-modes-vs-production-practice): view mutation aliasing; label-horizon embargo gaps; unpushed DVC remote drift |
| [02-ml-fundamentals-and-metrics.md](modules/02-ml-fundamentals-and-metrics.md) | ERM, bias-variance decomposition, $L_1/L_2$/Elastic Net, `Pipeline` + `ColumnTransformer`, Precision/Recall/$F_\beta$, RMSE/MAE/$R^2$ | PR-AUC vs ROC-AUC under class skew, log-loss & Brier proper scoring rules, post-hoc Platt/isotonic calibration, perplexity, tabular Q-learning and policy gradient, Bayes cost threshold $\tau^*$ | [Expert](modules/02-ml-fundamentals-and-metrics.md#expert-and-niche-boundary-cases): tied-score ordering distortion in PR-AUC; zero-positive-prediction threshold collapse (`TP + FP = 0`); all-negative slice passed to Average Precision | [Study Cases](modules/02-ml-fundamentals-and-metrics.md#study-cases-common-failure-modes-vs-production-practice): pre-fold global target encoding; test-slice threshold overfitting; unweighted log-loss vs dollar-weighted fraud cost |
| [03-neural-networks-mlp-cnn-lstm.md](modules/03-neural-networks-mlp-cnn-lstm.md) | Universal approximation, reverse-mode AD (VJP), SGD/momentum/Adam, activations & sigmoid vs LIF contrast, MLP, CNN cross-correlation, pooling, LSTM/GRU | Activation checkpointing, decoupled AdamW weight decay, Xavier/Kaiming init, LayerNorm vs BatchNorm, receptive-field recurrence, Constant-Error Carousel | [Expert](modules/03-neural-networks-mlp-cnn-lstm.md#expert-and-niche-boundary-cases): sigmoid derivative saturation compounding across depth (`4^-L`); quadratic GD divergence above `eta = 2 / a`; batch-companion coupling in train-mode BatchNorm | [Study Cases](modules/03-neural-networks-mlp-cnn-lstm.md#study-cases-common-failure-modes-vs-production-practice): BatchNorm train mode in serving; coupled L2 in Adam vs AdamW; zero forget-gate bias stalling LSTM BPTT |
| [04-transformers-autoencoders-gans-diffusion-gnn.md](modules/04-transformers-autoencoders-gans-diffusion-gnn.md) | Scaled dot-product & multi-head attention, Autoencoders/VAE, GAN minimax objective, DDPM forward noising, GCN/GAT message passing | RoPE relative-offset invariance, ELBO + reparameterization + posterior collapse, JSD equilibrium, $\mathcal{L}_{\text{simple}}$ reverse chain, GCN renormalization & over-smoothing | [Expert](modules/04-transformers-autoencoders-gans-diffusion-gnn.md#expert-and-niche-boundary-cases): odd embedding dimension or unaligned RoPE offset; disjoint-support JSD saturation in early GAN training (`non-executable`); DDPM schedule tail mismatch (`alpha_bar_T`, `non-executable`) | [Study Cases](modules/04-transformers-autoencoders-gans-diffusion-gnn.md#study-cases-common-failure-modes-vs-production-practice): mismatched `rope_theta` base; missing KL annealing in VAE; hub-node neighbor explosion in GCN |
| [05-kv-cache-compression-and-inference-math.md](modules/05-kv-cache-compression-and-inference-math.md) | Exact KV-cache VRAM equation $M_{\text{KV}} = 2 L n_{kv} d_h b T B$, H100 batch sizing, MQA, GQA, Sliding-Window Attention | DeepSeek-V2 MLA RoPE decoupling & matrix absorption, Attention Sinks (StreamingLLM), PagedAttention CoW block tables, RadixAttention prefix tries, KIVI asymmetric 2-bit KV quantization | [Expert](modules/05-kv-cache-compression-and-inference-math.md#expert-and-niche-boundary-cases): physical frame exhaustion during PagedAttention CoW write; invalid GQA group division or zero geometry dimensions; StreamingLLM sink permanence across rolling-window eviction | [Study Cases](modules/05-kv-cache-compression-and-inference-math.md#study-cases-common-failure-modes-vs-production-practice): payload-only KIVI sizing omitting metadata/residual; dynamic headers breaking RadixAttention; decompressed MLA defeating HBM savings |
| [06-quantization-and-ml-monitoring.md](modules/06-quantization-and-ml-monitoring.md) | Symmetric/asymmetric uniform affine quantization, PTQ vs QAT (STE), FP16/FP8/INT4 sizing, magnitude pruning, covariate/label/concept drift, PSI, two-sample KS | GPTQ second-order Hessian compensation, AWQ salient-channel scaling, temperature-scaled knowledge distillation, SHAP/LIME/Grad-CAM, KS effect-size gating, shadow & canary gates | [Expert](modules/06-quantization-and-ml-monitoring.md#expert-and-niche-boundary-cases): activation outlier channel crushing naive symmetric RTN INT4 scale; per-channel ReLU in Grad-CAM masking opposing-channel cancellation; non-zero distillation soft CE at student-teacher identity | [Study Cases](modules/06-quantization-and-ml-monitoring.md#study-cases-common-failure-modes-vs-production-practice): narrow GPTQ calibration corpus; live PSI bin-edge recomputation; causal misreading of local SHAP |

---

## Job-to-be-Done Routes

| Goal | Ordered Modules | Companion Artifacts |
| --- | --- | --- |
| **Audit tabular/time-series ML pipelines for leakage & skew** | [01](modules/01-python-for-ai-and-data-engineering.md) → [02](modules/02-ml-fundamentals-and-metrics.md) → [06](modules/06-quantization-and-ml-monitoring.md) | [`examples/py/test_ml_pipeline_and_drift.py`](examples/py/test_ml_pipeline_and_drift.py), [`examples/ts/04-strided-and-metrics.test.ts`](examples/ts/04-strided-and-metrics.test.ts) |
| **Size and compress LLM inference KV cache & weights** | [04](modules/04-transformers-autoencoders-gans-diffusion-gnn.md) → [05](modules/05-kv-cache-compression-and-inference-math.md) → [06](modules/06-quantization-and-ml-monitoring.md) | [`examples/ts/01-kv-cache-compression.test.ts`](examples/ts/01-kv-cache-compression.test.ts), [`examples/ts/05-kv-state-machines.test.ts`](examples/ts/05-kv-state-machines.test.ts), [`examples/ts/tla/`](examples/ts/tla/) |
| **Build deep-learning math intuition across all 8 architectures** | [03](modules/03-neural-networks-mlp-cnn-lstm.md) → [04](modules/04-transformers-autoencoders-gans-diffusion-gnn.md) | [`assets/`](assets/), [`CHEATSHEET.md`](CHEATSHEET.md), [`examples/ts/03-optimizers-activations-and-normalization.test.ts`](examples/ts/03-optimizers-activations-and-normalization.test.ts) |
| **Prepare for ML Engineer interviews & `MLA-C01` overlap** | [01](modules/01-python-for-ai-and-data-engineering.md) → [02](modules/02-ml-fundamentals-and-metrics.md) → [03](modules/03-neural-networks-mlp-cnn-lstm.md) → [04](modules/04-transformers-autoencoders-gans-diffusion-gnn.md) → [05](modules/05-kv-cache-compression-and-inference-math.md) → [06](modules/06-quantization-and-ml-monitoring.md) | [`exams/README.md`](exams/README.md), [`exams/ml-foundations.md`](exams/ml-foundations.md), [`GLOSSARY.md`](GLOSSARY.md) |

---

## Ownership Boundaries

Matches `.agents/OWNERSHIP.md` and module `Continuity` links.

| Concept Cluster | Owning Track & Module | What `algorithms/ml-foundations` Adds |
| --- | --- | --- |
| CPython heap/object allocator & Pydantic service contracts | [languages/python · Module 08 §5](../../languages/python/modules/08-cpython-internals-and-bytecode.md#5-memory-allocator-architecture-pymalloc--mimalloc), [Module 15 §2](../../languages/python/modules/15-fastapi-and-pydantic-services.md#2-pydantic-v2-as-an-input-and-output-contract) | NumPy strided `ndarray` layout, feature-leakage prevention, dataset snapshot manifests (Module 01) |
| Cache-line memory layout & classical graph representations | [algorithms/dsa · Module 02 §1](../../algorithms/dsa/modules/02-linear-structures-and-memory-layout.md#1-physical-memory-layout--the-cache-hierarchy), [Module 07 §1](../../algorithms/dsa/modules/07-graph-foundations-and-traversals.md#1-graph-representations-adjacency-matrix-vs-adjacency-list) | C/F-order SIMD stride mechanics (Module 01) and GCN/GAT message passing (Module 04) |
| Recommender training–serving loop & temporal leakage architecture | [architecture/system-design · Module 09 §7.1](../../architecture/system-design/modules/09-search-geospatial-and-specialized-components.md#71-feature-parity-and-temporal-leakage-in-the-trainingserving-loop) | Split taxonomy and `ASOF` point-in-time feature leakage rules (Module 01) |
| Application-layer LLM calibration, HITL routing & drift response | [architecture/system-design · Module 25 §3.2](../../architecture/system-design/modules/25-reliable-ai-systems.md#32-why-verbalized-llm-confidence-fails-calibration-ece-brier-score-and-drift), [§3.3](../../architecture/system-design/modules/25-reliable-ai-systems.md#33-cost-matrix-uncertainty-routing-and-capacity-bounded-hitl-architecture) | Classical ERM, proper scoring rules, Bayes cost thresholds (Module 02), PSI/KS drift math & shadow/canary gates (Module 06) |
| Cluster LLM serving & LLMOps engine deployment | [architecture/system-design · Module 14 §6.3](../../architecture/system-design/modules/14-canonical-designs-transactional-and-staff.md#63-kv-cache-vram-mathematics--worked-sizing), [architecture/ai-engineering · Module 06 §1](../../architecture/ai-engineering/modules/06-llmops-serving-observability-and-cicd.md#1-serving-open-source-models-vllm-sglang--disaggregated-prefilldecode) | Exact KV-cache VRAM equation, all 8 compression methods, and bounded allocator/sink state models (Module 05) |
| Post-training compute scaling, MoE, QLoRA & LLM distillation apps | [architecture/ai-engineering · Module 08 §1.1](../../architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md#11-pre-training-vs-inference-optimal-vs-test-time-compute-scaling), [§1.2](../../architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md#12-sparse-mixture-of-experts-moe-mechanics), [§3.2](../../architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md#32-qlora-quantized-lora), [§4.2](../../architecture/ai-engineering/modules/08-finetuning-alignment-and-post-training.md#42-knowledge-distillation) | Foundational neural nets (Module 03–04), PTQ/QAT/GPTQ/AWQ quantization, and distillation loss math (Module 06) |

---

## Navigation Hygiene

- **Choosing a route**: Follow the Ordered Learning Route (`01` → `06`) on a first pass; jump straight to a Job-to-be-Done row when debugging a specific production problem (leakage, VRAM OOM, or drift).
- **Using Study Cases and Expert sections**: Read **Study Cases** after the main theory to contrast naive assumptions against observable production signals and containment trade-offs. Read **Expert and Niche Boundary Cases** before changing thresholds, kernels, or allocator logic to review failure triggers, blast radius, and verified test proofs.
- **What `non-executable` means**: In Expert bullets, `Proof: non-executable — <reason>` marks a real boundary that cannot be demonstrated deterministically inside the local TypeScript test suite (for example, CPython `as_strided` writability flags or stochastic multi-step GAN/DDPM training dynamics), pointing to the exact prose anchor instead of fabricating a test citation.
- **Running proofs and bounded model checks**: From `algorithms/ml-foundations/`, run `mise exec -- npm test` to execute all Node 26 TypeScript unit tests (`test:ts`), pytest Python suites (`test:py`), and bounded TLA-ts state-space checks (`test:tla`). Passing TLA-ts runs prove only that no modeled invariant is violated inside the finite declared bounds (`// Bounds:`), not for all possible inputs. Run `mise exec -- npm run typecheck`, `mise exec -- npm run lint`, and `mise exec -- npm run fmt:check` after edits.

# Review: algorithms/ml-foundations · mastery revitalization lane (Antigravity Helium) · 2026-12-20

## Produced

- Antigravity Helium lane completed the mastery layers, `STUDY-PATH.md`, pseudocode markers (16), implementation extraction into `examples/ts/lib/`, and TLA-ts specs (2 positive, 6 negative, 6 mutants; integrator added overflow and leak mutants to cover every modeled invariant) for this track on `track/mastery-revitalization-2026-12`.
- Integrator verified the lane output and recorded the TLA-ts triage below.

## TLA-ts triage

- `examples/ts/tla/05-paged-block-allocator.tla.ts`: modeled PagedAttention copy-on-write and block-table bounds; mutants in `examples/ts/tla/negative/mutants/`.
- `examples/ts/tla/05-streaming-sink-cache.tla.ts`: modeled StreamingLLM sink retention and rolling-window eviction; mutants in `examples/ts/tla/negative/mutants/`.
- `examples/ts/lib/01-kv-cache-compression.ts`: tla: not applicable — pure closed-form VRAM arithmetic formulas with no mutable state machine.
- `examples/ts/lib/01-strided-ndarray.ts`: tla: not applicable — pure affine index and broadcasting stride arithmetic with no state transitions.
- `examples/ts/lib/02-metrics-and-thresholding.ts`: tla: not applicable — pure batch scoring and threshold arithmetic without stateful transitions.
- `examples/ts/lib/02-nn-and-quantization.ts`: tla: not applicable — pure numerical transforms (receptive field, RoPE, INT4 RTN, pruning, distillation, SHAP, Grad-CAM) with no finite state machine.
- `examples/ts/lib/03-optimizers-activations-and-normalization.ts`: tla: not applicable — continuous floating-point equations and single-call normalizers with no discrete state machine.
- `examples/ts/lib/02-tabular-q-learning.ts`: tla: not applicable — real-valued updates over a randomly sampled process; value iteration is the oracle in the property tests.
- `examples/py/test_ml_pipeline_and_drift.py`: tla: not applicable — Python/NumPy/SciPy/scikit-learn statistical pipeline and PSI/KS tests (no discrete finite state machine).

## Instagram source 119 · 2026-12-26

- M02 §1.4: decision process, Bellman equation, Q-learning in TypeScript and Python, policy gradient. No Scala version, because the track has no Scala toolchain. M02 §3.3: categorical cross-entropy, KL divergence, perplexity, contrastive loss.
- `OWNERSHIP.md` gave Q-learning and a survey of classical models to M02, but neither had ever been written in any branch. Q-learning is now written; the survey is marked as reserved.

## Module 07: classical model families (2026-12-26)

- New module, `examples/ts/lib/07-kmeans-and-gini-split.ts`, its Python counterpart and tests against scikit-learn 1.9.1, seven questions (`Q-MLF-061` to `Q-MLF-067`), ten glossary terms. `OWNERSHIP.md` no longer lists the survey as reserved.
- No Scala version: scikit-learn is the oracle, and the track has no Scala code.
- tla: not applicable — both functions are pure calculations without a protocol or shared state; the falling inertia is a property test.
- Neon (`gemini-4-neon-medium`): six findings in two readings of the module (number of methods, two errors in pseudocode, how boosting differs from a forest outside the known range, the score of an SVM), then `verdict: pass`. One finding in the questions (what shuffled folds hide), fixed.
- Tests: 57 TypeScript and 56 Python tests pass.

## Attention with numbers and the causal mask · 2027-01-01

- M04 §1.1, with `examples/ts/lib/04-attention.ts`, `examples/py/attention.py` and a picture of the weights with and without the mask. The glossary has no entry for the causal mask, because no Czech source for the term was found.
- tla: not applicable — `04-attention.ts` is a pure calculation without state.

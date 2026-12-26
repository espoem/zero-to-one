# Module 01: Python for AI & Data Engineering

Production machine learning systems fail far more often in data engineering and numerical memory layout than in gradient-descent math. Treating NumPy arrays like Python lists causes silent `O(n)` copies, cache-line thrashing, and `100x` slowdowns, while ad-hoc feature scripts leak future statistics across train/test boundaries. This module grounds numerical computing in CPython and NumPy `ndarray` stride mechanics, formalizes leakage-free dataset splitting and feature pipelines, and establishes content-addressed data versioning with `DVC 3.67.1` and LakeFS.

Prerequisites: CPython object headers, typing, and packaging internals are covered in [Python](../../../languages/python/README.md); asymptotic memory analysis and contiguous linear layouts are covered in [Data Structures & Algorithms](../../dsa/README.md).

---

## 1. NumPy `ndarray` Strided Memory Layout

A Python `list` stores an array of `PyObject*` pointers scattered across the heap, forcing pointer-chasing and per-element dynamic type checks on every arithmetic operation. By contrast, a `numpy.ndarray` (`2.5.5`, requiring Python `>=3.12`) pairs a **single contiguous raw byte buffer** (`data` pointer) with a fixed-dtype descriptor (`dtype`), a `shape` tuple $(N_0, \dots, N_{d-1})$, and a `strides` tuple $(s_0, \dots, s_{d-1})$ measured in **bytes**.

### 1.1 Stride Addressing & C-Order vs. Fortran-Order

For any $d$-dimensional index $(i_0, i_1, \dots, i_{d-1})$, the exact byte offset from the buffer base pointer is an affine linear combination:

$$\text{offset}(i_0, \dots, i_{d-1}) = \sum_{k=0}^{d-1} i_k \cdot s_k$$

- **Row-major (C-order, NumPy default)**: The last axis has the smallest stride (`itemsize` bytes). For a `float64` (`8` bytes) matrix of shape $(R, C)$, `strides = (8 * C, 8)`. Scanning along rows (`axis=1`) hits sequential 64-byte L1 cache lines.
- **Column-major (Fortran-order, `order='F'`)**: The first axis has stride `itemsize`, so `strides = (8, 8 * R)`. BLAS/LAPACK routines (`DGEMM`) historically prefer column-major buffers; NumPy handles both by passing stride metadata or transposing views.

```mermaid
flowchart LR
    META["ndarray Header: shape=(2,3), strides=(24,8), dtype=float64"] -->|"offset = 24*i + 8*j"| BUF["Contiguous 48-byte Buffer: [a00 | a01 | a02 | a10 | a11 | a12]"]
    META -.->|"Transpose .T view: strides=(8,24), zero-copy"| BUF
```

<!-- algorithm: STRIDED_OFFSET lib=../examples/ts/lib/01-strided-ndarray.ts#stridedOffset -->

```text
STRIDED_OFFSET(indices, strides, shape)
1  if len(indices) != len(strides) then error "rank mismatch"
2  if shape != undefined and len(shape) != len(indices) then error "shape rank mismatch"
3  offset <- 0
4  for axis <- 0 to len(indices) - 1
5      // invariant: offset == sum_{k=0}^{axis-1} indices[k] * strides[k], and all checked indices[k] lie in [0, shape[k])
6      idx <- indices[axis]
7      if shape != undefined and (idx is not integer or idx < 0 or idx >= shape[axis])
8          error "index out of bounds"
9      offset <- offset + idx * strides[axis]
10 return offset
```

Time complexity: $\mathcal{O}(d)$ for tensor rank $d$; space complexity: $\mathcal{O}(1)$ auxiliary. Reference implementation: [`../examples/ts/lib/01-strided-ndarray.ts`](../examples/ts/lib/01-strided-ndarray.ts) (`stridedOffset`).

**Optimizations:** Skipping bounds checking on trusted internal C-loops saves one branch and integer check per axis ($\mathcal{O}(1)$ per dimension), while negative or non-integer stride checks remain mandatory at untrusted boundaries; trade-off is potential silent out-of-bounds memory reads if a caller violates shape preconditions.

### 1.2 Views vs. Copies & Broadcasting

Because indexing is purely arithmetic over `(shape, strides)`, operations that can be expressed as a new `(base_ptr, shape, strides)` tuple return an **$O(1)$ zero-copy view** sharing the underlying memory (`arr.base is not None`):

- **Zero-copy views**: Basic slicing (`a[::2, 1:4]`), transpose (`a.T`), `np.reshape` when the existing strides remain compatible (contiguous or cleanly factorizable), and `np.broadcast_to`. Mutating a view mutates the parent array!
- **Materialized copies**: Fancy indexing (`a[[0, 2]]`), boolean masking (`a[a > 0]`), and `reshape` across incompatible non-contiguous layouts (e.g., `a.T.reshape(-1)`).

**Broadcasting** avoids allocating expanded tensors by setting `stride = 0` along broadcast axes. Comparing trailing dimensions right-to-left, two shapes are compatible iff for every axis pair $(d_1, d_2)$, either $d_1 = d_2$, $d_1 = 1$, or $d_2 = 1$. Subtracting per-column means from an `(N, D)` matrix via `X - X.mean(axis=0)` (`(N, D) - (D,)`) broadcasts the `(D,)` mean vector with `stride = (0, 8)` in $O(1)$ extra memory rather than tiling an $N \times D$ matrix.

<!-- algorithm: BROADCAST_STRIDES lib=../examples/ts/lib/01-strided-ndarray.ts#broadcastStrides -->

```text
BROADCAST_STRIDES(sourceShape, sourceStrides, targetShape)
1  if len(sourceShape) != len(sourceStrides) then error "rank mismatch"
2  if len(sourceShape) > len(targetShape) then error "cannot contract rank"
3  rankDiff <- len(targetShape) - len(sourceShape)
4  result <- array of length len(targetShape) filled with 0
5  for axis <- 0 to len(targetShape) - 1
6      // invariant: result[0..axis-1] holds valid broadcast strides aligned to targetShape[0..axis-1]
7      if axis < rankDiff then result[axis] <- 0; continue
8      srcIdx <- axis - rankDiff
9      if sourceShape[srcIdx] == targetShape[axis] then result[axis] <- sourceStrides[srcIdx]
10     else if sourceShape[srcIdx] == 1 then result[axis] <- 0
11     else error "incompatible broadcast dimensions"
12 return result
```

Time complexity: $\mathcal{O}(d_{\text{target}})$ for target rank $d_{\text{target}}$; space complexity: $\mathcal{O}(d_{\text{target}})$ for the output stride tuple. Reference implementation: [`../examples/ts/lib/01-strided-ndarray.ts`](../examples/ts/lib/01-strided-ndarray.ts) (`broadcastStrides`).

**Optimizations:** Assigning `stride = 0` avoids materializing an $\mathcal{O}(\prod_k N_k)$ tiled copy in DRAM, keeping memory bandwidth bound to the output tensor; trade-off is that broadcast views must remain read-only because in-place writes alias every logically repeated coordinate onto one physical element.

### 1.3 SIMD Vectorization vs. Python Loops

NumPy's universal functions (`ufunc`) execute tight C loops compiled with AVX2/AVX-512 (x86-64) or NEON (ARM64) SIMD intrinsics directly over contiguous buffers without acquiring the GIL for pure numeric loops.

| Pattern (1M `float64` elements) | Execution Mechanism | Memory / Dispatch Overhead |
| --- | --- | --- |
| Python `for` loop + `math.exp` | Bytecode dispatch + `PyFloatObject` boxing (`24 B` + `8 B` ptr per elem) | `~50–100x` slower; pointer chasing |
| `np.exp(x)` on contiguous C-array | Single Python call into vectorized SIMD C loop | L1/DRAM bandwidth-bound |
| `np.sum(a[:, 0])` on non-contiguous `C` slice | Strided gather across cache lines (`stride = 8*C`) | Degrades vectorization if `C` is large |

> [!TIP]
> Check `arr.flags['C_CONTIGUOUS']` or call `np.ascontiguousarray(arr)` before tight inner loops or C/CUDA FFI boundaries so the CPU prefetcher streams sequential cache lines.

---

## 2. Feature Engineering Pipelines & Data-Leakage Prevention

**Data leakage** occurs whenever information from the validation set, test set, or future timestamps influences training features, transformations, or model selection. Leakage inflates offline metrics while guaranteeing failure in production.

### 2.1 Common Leakage Vectors

| Leakage Vector | Concrete Bug | Fix |
| --- | --- | --- |
| **Pre-split scaling / imputation** | Computing `StandardScaler().fit(X_all)` before `train_test_split` | Fit transformers strictly inside `Pipeline` on training folds only |
| **Target leakage (future proxy)** | Including `days_since_chargeback` or `account_closed_flag` when predicting fraud at checkout | Audit every feature against its exact **feature-availability timestamp** at prediction time |
| **Group / entity leakage** | Random row split puts user `u_42`'s transactions in both train and test | Use `GroupKFold` / `StratifiedGroupKFold` keyed by `user_id` or `session_id` |
| **Temporal lookahead** | Random K-fold on time-series lets Tuesday's price regime predict Monday's return | Use expanding/rolling `TimeSeriesSplit` with embargo gap if labels have horizon delay |

### 2.2 Leakage-Free Split Taxonomy

1. **IID tabular classification**: `StratifiedKFold` preserves class priors across folds when no group or time structure exists.
2. **Grouped entities (medical patients, users, devices)**: `StratifiedGroupKFold` ensures zero entity overlap across train and validation folds.
3. **Time-ordered streams (fraud, demand forecasting, CTR)**: Chronological split (`train < val < test`) or `TimeSeriesSplit`, plus point-in-time joins (`ASOF JOIN`) in the feature store so rolling aggregations (`tx_count_24h`) never peek past the event timestamp.

---

## 3. Data Versioning & Reproducible Lineage

Code in Git alone does not make an ML build reproducible: training runs depend on the triple $(\text{code commit}, \text{dataset snapshot}, \text{hyperparameter/seed config})$. Storing multi-gigabyte Parquet or TFRecord shards directly in Git bloats object packs and breaks clones.

### 3.1 Content-Addressed Versioning (`DVC 3.67.1` vs. LakeFS)

- **DVC (`3.67.1`)**: Tracks large datasets and model binaries via small `.dvc` YAML pointer files committed to Git, containing the file size and cryptographic content hash (`md5` / `sha256`). Raw blobs live in S3/GCS/Azure/SSH remotes organized by content hash, giving automatic deduplication and deterministic `dvc checkout` alongside `git checkout`.
- **LakeFS**: Brings Git-like branching, zero-copy copy-on-write commits, and atomic merge hooks directly to S3/GCS object-store prefixes at petabyte scale, enabling atomic multi-table snapshot isolation for Spark/DuckDB/Ray feature pipelines.
- **Typed dataset contracts (`Pydantic 2.14.4`)**: Enforce schema invariants (column types, non-null rates, valid category sets, timestamp monotonicity) at pipeline ingress before expensive feature computation or training begins.

```python
from pydantic import BaseModel, Field


class FeatureSnapshotManifest(BaseModel):
    dataset_uri: str
    content_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    row_count: int = Field(gt=0)
    cutoff_utc: str
    schema_version: int = Field(ge=1)
```

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Mutating a zero-copy slice corrupts the raw training buffer**

- **Naive assumption / failure mode:** A preprocessing script slices `window = raw[::2]` or `X_t = raw.T` and applies in-place standardization (`window -= mean`) assuming Python slice syntax allocates an independent copy.
- **Mechanism and observable signal:** NumPy returns an $\mathcal{O}(1)$ view sharing the underlying byte buffer, so in-place arithmetic overwrites untouched folds; `np.shares_memory(raw, window)` returns `True` and checksums on held-out slices drift after preprocessing.
- **Production practice and trade-off:** Mark raw memory-mapped or Arrow-backed buffers read-only (`arr.setflags(write=False)`) and call `.copy()` explicitly before mutation; trade-off is extra peak RAM for the copied working buffer.

**Case 2: Chronological split missing a label-horizon embargo leaks maturing targets**

- **Naive assumption / failure mode:** Splitting fraud or churn logs strictly by `event_ts` (`train < val < test`) without an embargo gap assumes labels are known immediately when an event happens.
- **Mechanism and observable signal:** When chargeback or churn labels take horizon `H` days to finalize, training rows inside `[cutoff - H, cutoff)` carry labels observed after `cutoff` or suffer systematic right-censoring (false negatives); offline validation PR-AUC materially exceeds live cohort PR-AUC evaluated after full `H`-day label maturity.
- **Production practice and trade-off:** Track both `event_ts` and `label_available_ts`, enforce `gap >= H` via `TimeSeriesSplit(gap=...)`, and filter training rows by `label_available_ts < cutoff`; trade-off is sacrificing `H` days of the freshest traffic from training.

**Case 3: Unpushed DVC blobs break CI reproducibility against local laptop caches**

- **Naive assumption / failure mode:** An engineer updates a Parquet snapshot, commits the `.dvc` pointer file to Git, and runs local training cleanly without pushing the content-addressed blob to remote object storage.
- **Mechanism and observable signal:** Training succeeds only where the developer's local `.dvc/cache` happens to hold the hash, while clean CI runners fail late with `dvc pull` HTTP `404` / missing-object errors or reject a mismatched `content_sha256` inside `FeatureSnapshotManifest`.
- **Production practice and trade-off:** Enforce bucket versioning on the remote store, require `dvc status --cloud` clean checks and Pydantic manifest verification in CI before allocating GPU jobs; trade-off is an extra pre-flight manifest gate and object-storage retention cost.

## Expert and Niche Boundary Cases

- **Out-of-bounds or rank-mismatched stride indexing — Trigger:** A caller supplies an index vector whose rank differs from `strides` or passes a negative, fractional, or `>= extent` index into affine offset math. **Observable signal:** `RangeError` thrown before multiplying indices by byte strides to form an offset. **Blast radius:** Silent cross-row feature aliasing or out-of-bounds reads in custom FFI/native kernels when unchecked. **Decision/containment rule:** Validate rank equality, integer indices, and `[0, extent)` bounds at every external indexing boundary before stride multiplication. Proof: [`../examples/ts/04-strided-and-metrics.test.ts`](../examples/ts/04-strided-and-metrics.test.ts) › `"rejects rank mismatch and out-of-bounds indices when shape bounds are supplied"` — asserts `RangeError` on rank mismatch, `idx >= extent`, negative index, and non-integer index.
- **Incompatible broadcast trailing dimensions or rank contraction — Trigger:** Elementwise arithmetic attempts to broadcast incompatible axis lengths (such as `(3,)` against `(4,)`) or contract a higher-rank source `(2, 3, 4)` into a lower-rank target `(3, 4)`. **Observable signal:** `RangeError` reporting the conflicting target axis dimensions (mirroring NumPy broadcast failure). **Blast radius:** Runtime serving crash when unexpected batch dimensions or degenerate singleton axes reach inference. **Decision/containment rule:** Validate exact input shapes at ingestion boundaries and reject incompatible or rank-contracting broadcasts explicitly before execution. Proof: [`../examples/ts/04-strided-and-metrics.test.ts`](../examples/ts/04-strided-and-metrics.test.ts) › `"rejects incompatible trailing dimensions and higher-rank to lower-rank broadcast"` — asserts `RangeError` for incompatible sizes, rank contraction, and source shape/stride rank mismatch.
- **Writable stride-0 broadcast views corrupting repeated rows — Trigger:** Low-level `stride_tricks.as_strided` code constructs a writable view with `stride = 0` and passes it to an in-place scatter or loop expecting distinct rows. **Observable signal:** `ValueError: assignment destination is read-only` under standard `np.broadcast_to`, or silent collapse of every repeated row to the final written value when writability flags are forced on. **Blast radius:** Silent feature corruption across an entire batch tensor with no crash. **Decision/containment rule:** Never bypass read-only flags on stride-0 views; materialize a contiguous copy whenever an operator writes in place. Proof: non-executable — NumPy `as_strided` writability flags operate inside CPython rather than the TypeScript suite in `../examples/`; see [§1.2](#12-views-vs-copies--broadcasting).

## Continuity

- **Next module:** [Module 02: ML Fundamentals & Evaluation Metrics](02-ml-fundamentals-and-metrics.md) — builds statistical risk minimization, pipelines, and evaluation metrics atop the leakage-free splits and strided tensors introduced here.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-learning-route) — Stop 1 of 7 on the ordered core route.
- **Cross-track ownership:** [languages/python · Module 08 §5: Memory Allocator Architecture: `pymalloc` & `mimalloc`](../../../languages/python/modules/08-cpython-internals-and-bytecode.md#5-memory-allocator-architecture-pymalloc--mimalloc) owns CPython heap/object allocation internals; [languages/python · Module 15 §2: Pydantic v2 as an Input and Output Contract](../../../languages/python/modules/15-fastapi-and-pydantic-services.md#2-pydantic-v2-as-an-input-and-output-contract) owns Pydantic service contracts; this track adds NumPy strided layout, feature-leakage controls, and dataset-versioning manifests.
- **Cross-track ownership:** [algorithms/dsa · Module 02 §1: Physical Memory Layout & The Cache Hierarchy](../../dsa/modules/02-linear-structures-and-memory-layout.md#1-physical-memory-layout--the-cache-hierarchy) owns language-neutral cache-line layout; this track applies it to C/F-order `ndarray` strides and SIMD ufuncs.
- **Cross-track ownership:** [architecture/system-design · Module 09 §7.1: Feature Parity and Temporal Leakage in the Training–Serving Loop](../../../architecture/system-design/modules/09-search-geospatial-and-specialized-components.md#71-feature-parity-and-temporal-leakage-in-the-trainingserving-loop) owns end-to-end recommender training–serving loop architecture; this track owns the foundational split taxonomy and point-in-time feature leakage rules.

## 4. Interview Drill

### 1. Why does transposing a large 2D NumPy array (`X.T`) take $O(1)$ time, and when does a subsequent `.reshape(-1)` trigger an $O(N)$ copy?

<details><summary>Answer</summary>

`X.T` returns a zero-copy view by reversing `shape` and `strides` in the `ndarray` metadata header (`O(1)`). Calling `.reshape(-1)` requires representing the flattened array with a single constant byte stride; because `X.T` has non-contiguous strides `(itemsize, itemsize * R)`, no single stride can step through elements in row-major order, forcing NumPy to allocate a fresh contiguous buffer and copy all `N` elements (`X.ravel()` also copies here, whereas `X.reshape(-1)` on a contiguous array returns a view).

</details>

### 2. How does NumPy broadcasting compute `X - X.mean(axis=0)` without allocating an expanded mean matrix?

<details><summary>Answer</summary>

`X` has shape `(N, D)` and `X.mean(axis=0)` has shape `(D,)`. NumPy right-aligns the shapes `(N, D)` and `(1, D)` and sets the broadcast stride on axis 0 of the mean view to `0` bytes (`strides=(0, 8)`). The ufunc C loop reads the exact same `D` floats on every row iteration with zero extra heap allocation beyond the `(N, D)` output buffer.

</details>

### 3. Why can fitting `StandardScaler` on the full dataset prior to `train_test_split` invalidate cross-validation accuracy even when labels `y` are untouched?

<details><summary>Answer</summary>

Unsupervised preprocessing still leaks test-distribution moments ($\mu_{\text{test}}$, $\sigma_{\text{test}}$) into training representations and subtly shifts decision boundaries—especially severe when outliers, class imbalance, or distribution shifts exist across splits. In time-series or rare-event tasks, future variance spikes bleed backward into training scaling. Putting `StandardScaler` inside a `scikit-learn` `Pipeline` fits statistics strictly on each training fold.

</details>

### 4. You are predicting credit-card fraud at authorization time (`t_0`). Why must you reject a training feature called `merchant_dispute_rate_7d` unless built with an `ASOF` point-in-time join?

<details><summary>Answer</summary>

A naive SQL `GROUP BY merchant_id` aggregates future disputes after `t_0` into historical transactions—and if `t_0` itself resulted in a dispute 3 days later, it encodes the target label directly into the feature (**temporal target leakage**). A point-in-time `ASOF` join restricts the window strictly to `[t_0 - 7d, t_0)` using only records available before `t_0`.

</details>

### 5. When would you choose LakeFS over `DVC 3.67.1` for dataset versioning?

<details><summary>Answer</summary>

`DVC` works well for Git-centric teams versioning moderate file trees (gigabytes to low terabytes) synced to object storage via `.dvc` manifests. At multi-terabyte or petabyte scale across millions of Parquet objects processed by distributed engines (Spark, Trino, Ray), hashing and pulling locally does not scale; **LakeFS** operates natively on the object store via zero-copy metadata branching, atomic commits, and S3-compatible branch URIs (`s3://repo/branch/...`).

</details>

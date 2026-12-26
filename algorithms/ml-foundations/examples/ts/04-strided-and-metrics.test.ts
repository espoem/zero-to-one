import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { broadcastStrides, stridedOffset } from './lib/01-strided-ndarray.ts';
import {
  averagePrecision,
  bayesOptimalThreshold,
  confusionMetrics,
  perplexity,
} from './lib/02-metrics-and-thresholding.ts';

describe('Strided ndarray addressing and broadcasting', () => {
  it('computes C-order, F-order, and transposed view offsets without copying', () => {
    const shape = [3, 4];
    const cStrides = [32, 8];
    const fStrides = [8, 24];
    assert.equal(stridedOffset([0, 0], cStrides, shape), 0);
    assert.equal(stridedOffset([2, 3], cStrides, shape), 88);
    assert.equal(stridedOffset([2, 3], fStrides, shape), 88);
    assert.equal(stridedOffset([1, 2], cStrides, shape), 48);
    assert.equal(stridedOffset([1, 2], fStrides, shape), 56);

    // Transpose swaps shape and strides so (j, i) resolves to the same byte offset as (i, j)
    const tShape = [4, 3];
    const tStrides = [8, 32];
    for (let i = 0; i < 3; i += 1) {
      for (let j = 0; j < 4; j += 1) {
        assert.equal(
          stridedOffset([j, i], tStrides, tShape),
          stridedOffset([i, j], cStrides, shape),
        );
      }
    }
  });

  it('rejects rank mismatch and out-of-bounds indices when shape bounds are supplied', () => {
    assert.throws(() => stridedOffset([1], [32, 8]), RangeError);
    assert.throws(() => stridedOffset([1, 2], [32, 8], [3]), RangeError);
    assert.throws(() => stridedOffset([3, 0], [32, 8], [3, 4]), RangeError);
    assert.throws(() => stridedOffset([-1, 0], [32, 8], [3, 4]), RangeError);
    assert.throws(() => stridedOffset([1.5, 0], [32, 8], [3, 4]), RangeError);
  });

  it('sets stride 0 on length-1 and prepended dimensions for zero-copy broadcasting', () => {
    assert.deepEqual(broadcastStrides([4], [8], [10, 4]), [0, 8]);
    assert.deepEqual(broadcastStrides([1, 4], [32, 8], [10, 4]), [0, 8]);
    assert.deepEqual(broadcastStrides([3, 1], [8, 8], [2, 3, 5]), [0, 8, 0]);
    assert.equal(stridedOffset([7, 2], broadcastStrides([4], [8], [10, 4]), [10, 4]), 16);
  });

  it('rejects incompatible trailing dimensions and higher-rank to lower-rank broadcast', () => {
    assert.throws(() => broadcastStrides([3], [8], [4]), RangeError);
    assert.throws(() => broadcastStrides([2, 3, 4], [96, 32, 8], [3, 4]), RangeError);
    assert.throws(() => broadcastStrides([3], [8, 8], [3, 4]), RangeError);
  });
});

describe('Classical ML metrics, Bayes thresholding, and PR-AUC', () => {
  it('computes Bayes optimal threshold for asymmetric fraud costs and exposes accuracy paradox at tau=0.5', () => {
    const tau = bayesOptimalThreshold(5, 200);
    assert.ok(Math.abs(tau - 5 / 205) < 1e-12);

    const labels: (0 | 1)[] = [...Array.from({ length: 99 }, () => 0 as const), 1];
    const scores = [...Array.from({ length: 99 }, () => 0.01), 0.12];
    const atDefault = confusionMetrics(labels, scores, 0.5);
    assert.equal(atDefault.tp, 0);
    assert.equal(atDefault.fn, 1);
    assert.equal(atDefault.recall, 0);

    const atOptimal = confusionMetrics(labels, scores, tau);
    assert.equal(atOptimal.tp, 1);
    assert.equal(atOptimal.fp, 0);
    assert.equal(atOptimal.precision, 1);
    assert.equal(atOptimal.recall, 1);
    assert.equal(atOptimal.fBeta, 1);
  });

  it('returns zero precision and F1 when threshold suppresses all positive predictions', () => {
    const metrics = confusionMetrics([0, 1, 0, 1], [0.1, 0.2, 0.3, 0.4], 0.9);
    assert.equal(metrics.tp, 0);
    assert.equal(metrics.fp, 0);
    assert.equal(metrics.fn, 2);
    assert.equal(metrics.precision, 0);
    assert.equal(metrics.fBeta, 0);
    assert.equal(metrics.fpr, 0);
  });

  it('rejects zero total cost, non-positive beta, and empty or mismatched label/score arrays', () => {
    assert.throws(() => bayesOptimalThreshold(0, 0), RangeError);
    assert.throws(() => bayesOptimalThreshold(-1, 5), RangeError);
    assert.throws(() => confusionMetrics([], [], 0.5), RangeError);
    assert.throws(() => confusionMetrics([0, 1], [0.5], 0.5), RangeError);
    assert.throws(() => confusionMetrics([0, 1], [0.1, 0.9], 0.5, 0), RangeError);
  });

  it('batches tied scores into one precision-recall step independent of input ordering', () => {
    // All four rows tie at score 0.5: two positives and two negatives -> precision 0.5, recall 1.0 -> AP = 0.5
    const apA = averagePrecision([1, 0, 1, 0], [0.5, 0.5, 0.5, 0.5]);
    const apB = averagePrecision([0, 0, 1, 1], [0.5, 0.5, 0.5, 0.5]);
    const apC = averagePrecision([1, 1, 0, 0], [0.5, 0.5, 0.5, 0.5]);
    assert.equal(apA, 0.5);
    assert.equal(apB, 0.5);
    assert.equal(apC, 0.5);
  });

  it('separates PR-AUC collapse from high true-positive ranking under extreme class skew', () => {
    const labels: (0 | 1)[] = [...Array.from({ length: 198 }, () => 0 as const), 1, 1];
    // 18 high-scoring false positives outrank both positives
    const scores = [
      ...Array.from({ length: 180 }, () => 0.1),
      ...Array.from({ length: 18 }, () => 0.9),
      0.8,
      0.7,
    ];
    const ap = averagePrecision(labels, scores);
    assert.ok(ap < 0.15, `expected collapsed AP, got ${ap}`);
    const atCutoff = confusionMetrics(labels, scores, 0.65);
    assert.equal(atCutoff.recall, 1);
    assert.ok(atCutoff.fpr < 0.1);
    assert.equal(atCutoff.precision, 0.1);
  });

  it('rejects datasets containing zero positive labels', () => {
    assert.throws(() => averagePrecision([0, 0, 0], [0.1, 0.5, 0.9]), RangeError);
    assert.throws(() => averagePrecision([], []), RangeError);
    assert.throws(() => averagePrecision([0, 1], [0.2]), RangeError);
  });

  it('gives a uniform guess over V tokens the perplexity V, and one impossible token infinity', () => {
    const uniform = Array.from({ length: 7 }, () => Math.log(1 / 50));
    assert.ok(Math.abs(perplexity(uniform) - 50) < 1e-9);
    assert.equal(perplexity([0, 0]), 1);
    assert.equal(perplexity([0, 0, -Infinity]), Infinity);
    assert.throws(() => perplexity([]), RangeError);
    assert.throws(() => perplexity([0.1]), RangeError);
  });
});

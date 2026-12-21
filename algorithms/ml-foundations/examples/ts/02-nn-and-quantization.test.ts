import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  applyRope,
  convOutputExtent,
  crossEntropy,
  distillationLoss,
  dot,
  gradCam,
  magnitudePrune,
  matVec,
  quantizeSymmetricInt4,
  receptiveField,
  shapleyValues,
  softmaxWithTemperature,
} from './lib/02-nn-and-quantization.ts';

describe('CNN Receptive Field, RoPE Invariance, and AWQ Quantization', () => {
  it('verifies CNN output extent and receptive field recurrence', () => {
    assert.deepEqual(
      receptiveField([
        { kernel: 3, stride: 1 },
        { kernel: 3, stride: 1 },
      ]),
      {
        rf: 5,
        jump: 1,
      },
    );
    assert.deepEqual(
      receptiveField([
        { kernel: 3, stride: 2 },
        { kernel: 3, stride: 1 },
      ]),
      {
        rf: 7,
        jump: 2,
      },
    );
    assert.deepEqual(
      receptiveField([
        { kernel: 3, stride: 1 },
        { kernel: 3, stride: 2 },
        { kernel: 3, stride: 1 },
      ]),
      { rf: 9, jump: 2 },
    );

    assert.equal(convOutputExtent(32, { kernel: 3, stride: 2, padding: 1 }), 16);
    assert.equal(convOutputExtent(32, { kernel: 3, stride: 1, padding: 1, dilation: 2 }), 30);
  });

  it('proves RoPE dot product <q_m, k_n> depends strictly on relative offset (n - m)', () => {
    const qBase = [0.7, -1.2, 0.4, 0.9, -0.3, 1.5, 0.2, -0.8];
    const kBase = [-0.5, 0.6, 1.1, -0.4, 0.8, 0.2, -1.3, 0.5];

    const pair1 = dot(applyRope(qBase, 5), applyRope(kBase, 17));
    const pair2 = dot(applyRope(qBase, 100), applyRope(kBase, 112));
    const diffOffset = dot(applyRope(qBase, 5), applyRope(kBase, 18));

    assert.ok(Math.abs(pair1 - pair2) < 1e-11);
    assert.ok(Math.abs(pair1 - diffOffset) > 1e-2);
  });

  it('proves AWQ salient-channel scaling lowers INT4 output error vs naive RTN', () => {
    // Channel 0 has large mean activation magnitude across calibration samples, while weights stay moderate.
    const w = [0.12, 0.95, -0.88, 0.72, -0.64, 0.55, -0.41, 0.33];
    const xCalib = [
      [42.0, 0.4, -0.3, 0.5, -0.2, 0.6, -0.4, 0.25],
      [38.0, -0.3, 0.4, -0.4, 0.3, -0.5, 0.3, -0.2],
      [40.0, 0.2, -0.2, 0.3, -0.3, 0.4, -0.2, 0.3],
    ];
    const yCalib = xCalib.map((x) => matVec(w, x));

    // Naive RTN INT4 quantizes w[0] = 0.12 against scale = 0.95/7 = 0.1357 -> severe error on channel 0
    const wRtn = quantizeSymmetricInt4(w);
    const mseRtn =
      xCalib.reduce((acc, x, k) => acc + (yCalib[k]! - matVec(wRtn, x)) ** 2, 0) / xCalib.length;

    // AWQ computes per-channel mean activation magnitude s_X = mean(|X_{:,j}|) and grid-searches alpha in [0, 1]
    const meanAbsX = w.map(
      (_, j) => xCalib.reduce((sum, row) => sum + Math.abs(row[j]!), 0) / xCalib.length,
    );
    let bestErr = Number.POSITIVE_INFINITY;
    let bestAlpha = 0;
    for (let step = 0; step <= 10; step++) {
      const alpha = step / 10;
      const s = meanAbsX.map((m) => m ** alpha);
      const wScaled = w.map((v, i) => v * s[i]!);
      const wAwqQuant = quantizeSymmetricInt4(wScaled);
      const mseAwq =
        xCalib.reduce(
          (acc, x, k) =>
            acc +
            (yCalib[k]! -
              matVec(
                wAwqQuant,
                x.map((v, i) => v / s[i]!),
              )) **
              2,
          0,
        ) / xCalib.length;
      if (mseAwq < bestErr) {
        bestErr = mseAwq;
        bestAlpha = alpha;
      }
    }

    assert.ok(bestAlpha > 0, 'grid search must select positive activation exponent alpha');
    assert.ok(bestErr < mseRtn * 0.1, `expected AWQ MSE (${bestErr}) << RTN MSE (${mseRtn})`);
  });
});

describe('Pruning, distillation, SHAP, and Grad-CAM invariants', () => {
  it('magnitude pruning zeros the smallest weights and preserves the largest', () => {
    const weights = [0.1, -0.9, 0.4, -0.05, 0.7, 0.02];
    const pruned = magnitudePrune(weights, 3);
    assert.deepEqual(pruned, [0, -0.9, 0.4, 0, 0.7, 0]);
    const nonZero = pruned.filter((weight) => weight !== 0).length;
    assert.equal(1 - nonZero / weights.length, 0.5);
    assert.deepEqual(magnitudePrune(weights, 0), [0, 0, 0, 0, 0, 0]);
    assert.deepEqual(magnitudePrune(weights, weights.length), weights);
    assert.deepEqual(magnitudePrune([0.5, -0.5, 0.5], 1), [0.5, 0, 0], 'ties break by index');
    assert.throws(() => magnitudePrune(weights, -1), RangeError);
  });

  it('temperature-scaled distillation exposes soft targets and blends hard CE with teacher-entropy soft CE for an identical student', () => {
    const logits = [4.0, 1.0, -1.0];
    const t1 = softmaxWithTemperature(logits, 1);
    const t2 = softmaxWithTemperature(logits, 2);
    assert.ok(Math.max(...t1) - Math.min(...t1) > Math.max(...t2) - Math.min(...t2));
    assert.ok(Math.abs(t1.reduce((a, b) => a + b, 0) - 1) < 1e-12);
    assert.deepEqual(softmaxWithTemperature([2, 2], 3), [0.5, 0.5]);

    const teacherSoft = softmaxWithTemperature(logits, 2);
    const entropy = -teacherSoft.reduce((acc, p) => acc + p * Math.log(Math.max(1e-12, p)), 0);
    const hardLoss = crossEntropy(
      logits.map((_, index) => (index === 0 ? 1 : 0)),
      softmaxWithTemperature(logits, 1),
    );
    const same = distillationLoss({
      studentLogits: logits,
      teacherLogits: logits,
      hardLabel: 0,
      alpha: 0.5,
      temperature: 2,
    });
    // Cross-entropy(p, p) equals teacher entropy, not zero; only KL vanishes at identity.
    assert.ok(Math.abs(same - (0.5 * hardLoss + 0.5 * 4 * entropy)) < 1e-9);
    const pureSoft = distillationLoss({
      studentLogits: logits,
      teacherLogits: logits,
      hardLabel: 0,
      alpha: 0,
      temperature: 2,
    });
    assert.ok(Math.abs(pureSoft - 4 * entropy) < 1e-9);
    assert.throws(
      () =>
        distillationLoss({
          studentLogits: logits,
          teacherLogits: logits,
          hardLabel: 0,
          alpha: 1.5,
          temperature: 1,
        }),
      RangeError,
    );
  });

  it('SHAP satisfies local accuracy and gives zero attribution to a dummy feature', () => {
    const weights = [2, 0, 5];
    const additive = shapleyValues(3, (subset) =>
      [...subset].reduce((acc, index) => acc + (weights[index] ?? 0), 0),
    );
    assert.deepEqual(additive, weights);

    // Non-additive game: v(S) = (sum_{i in S} w_i)^2.
    const value = (subset: ReadonlySet<number>): number => {
      const sum = [...subset].reduce((acc, index) => acc + (weights[index] ?? 0), 0);
      return sum * sum;
    };
    const phis = shapleyValues(3, value);
    assert.ok(
      Math.abs(value(new Set([0, 1, 2])) - (value(new Set()) + phis.reduce((a, b) => a + b, 0))) <
        1e-10,
    );
    assert.ok(Math.abs(phis[1] ?? 1) < 1e-12, 'dummy feature has zero Shapley value');
  });

  it('property: SHAP values satisfy the efficiency axiom sum(phi_i) = v(N) - v(empty)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -8, max: 8 }), { minLength: 1, maxLength: 4 }),
        (weights) => {
          const value = (subset: ReadonlySet<number>): number => {
            let sum = 0;
            for (const i of subset) sum += weights[i] ?? 0;
            return sum * sum;
          };
          const phis = shapleyValues(weights.length, value);
          const efficiency = value(new Set(weights.map((_, i) => i)));
          const phiSum = phis.reduce((acc, phi) => acc + phi, 0);
          assert.ok(Math.abs(phiSum - efficiency) < 1e-8);
        },
      ),
      { seed: 5, numRuns: 100 },
    );
  });

  it('property: symmetric INT4 quantization stays within half a scale step of each input', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }), {
          maxLength: 30,
        }),
        (weights) => {
          const quantized = quantizeSymmetricInt4(weights);
          assert.equal(quantized.length, weights.length);
          let maxAbs = 0;
          for (const w of weights) maxAbs = Math.max(maxAbs, Math.abs(w));
          if (maxAbs === 0) {
            assert.ok(quantized.every((value) => value === 0));
            return;
          }
          const scale = maxAbs / 7;
          for (let i = 0; i < weights.length; i++) {
            const error = Math.abs(quantized[i]! - weights[i]!);
            assert.ok(error <= scale / 2 + 1e-9, `error ${error} exceeds half-step ${scale / 2}`);
            assert.ok(Math.abs(quantized[i]!) <= maxAbs + 1e-9);
            const step = Math.round(quantized[i]! / scale);
            assert.ok(Math.abs(quantized[i]! - step * scale) < 1e-9);
          }
        },
      ),
      { seed: 6, numRuns: 150 },
    );
  });

  it('Grad-CAM weights feature channels by mean gradient and applies ReLU', () => {
    const featureMap = [
      [
        [1, 0],
        [0, 0],
      ],
      [
        [0, 1],
        [1, 0],
      ],
    ];
    const gradients = [
      [
        [1, 1],
        [1, 1],
      ],
      [
        [0, 0],
        [0, 0],
      ],
    ];
    const heatmap = gradCam(featureMap, gradients);
    assert.deepEqual(heatmap, [
      [1, 0],
      [0, 0],
    ]);

    const negative = gradCam(featureMap, [
      [
        [-1, -1],
        [-1, -1],
      ],
      [
        [-1, -1],
        [-1, -1],
      ],
    ]);
    assert.deepEqual(negative, [
      [0, 0],
      [0, 0],
    ]);

    // ReLU is applied after summing channel contributions: +2 and -3 cancel to -1 -> 0,
    // whereas per-channel ReLU would incorrectly keep 2.
    const mixedSign = gradCam([[[2]], [[-3]]], [[[1]], [[1]]]);
    assert.deepEqual(mixedSign, [[0]]);
  });
});

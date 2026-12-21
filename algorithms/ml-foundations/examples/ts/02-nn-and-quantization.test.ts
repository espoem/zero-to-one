import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

interface ConvLayerSpec {
  kernel: number;
  stride: number;
  padding?: number;
  dilation?: number;
}

function convOutputExtent(inputSize: number, spec: ConvLayerSpec): number {
  const p = spec.padding ?? 0;
  const d = spec.dilation ?? 1;
  return Math.floor((inputSize + 2 * p - d * (spec.kernel - 1) - 1) / spec.stride) + 1;
}

function receptiveField(layers: readonly ConvLayerSpec[]): { rf: number; jump: number } {
  let rf = 1;
  let jump = 1;
  for (const layer of layers) {
    const d = layer.dilation ?? 1;
    const effKernel = d * (layer.kernel - 1) + 1;
    rf += (effKernel - 1) * jump;
    jump *= layer.stride;
  }
  return { rf, jump };
}

function applyRope(vec: readonly number[], pos: number, base = 10_000): number[] {
  const d = vec.length;
  if (d % 2 !== 0) {
    throw new RangeError('RoPE requires even embedding dimension');
  }
  const out = new Array<number>(d);
  for (let i = 0; i < d / 2; i++) {
    const theta = base ** ((-2 * i) / d);
    const angle = pos * theta;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const x0 = vec[2 * i] ?? 0;
    const x1 = vec[2 * i + 1] ?? 0;
    out[2 * i] = x0 * c - x1 * s;
    out[2 * i + 1] = x0 * s + x1 * c;
  }
  return out;
}

function dot(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return sum;
}

function quantizeSymmetricInt4(weights: readonly number[]): number[] {
  let maxAbs = 0;
  for (const w of weights) {
    const a = Math.abs(w);
    if (a > maxAbs) maxAbs = a;
  }
  const qMax = 7; // signed 4-bit symmetric [-7, 7]
  const scale = maxAbs === 0 ? 1 : maxAbs / qMax;
  return weights.map((w) => {
    const q = Math.max(-qMax, Math.min(qMax, Math.round(w / scale)));
    return q * scale;
  });
}

function matVec(weights: readonly number[], x: readonly number[]): number {
  return dot(weights, x);
}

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

function magnitudePrune(values: readonly number[], keepCount: number): number[] {
  if (!Number.isInteger(keepCount) || keepCount < 0 || keepCount > values.length) {
    throw new RangeError('keepCount must be within [0, values.length]');
  }
  const ranked = values
    .map((value, index) => ({ abs: Math.abs(value), index }))
    .sort((a, b) => (b.abs !== a.abs ? b.abs - a.abs : a.index - b.index));
  const keep = new Set(ranked.slice(0, keepCount).map((entry) => entry.index));
  return values.map((value, index) => (keep.has(index) ? value : 0));
}

function softmaxWithTemperature(logits: readonly number[], temperature: number): number[] {
  if (temperature <= 0) throw new RangeError('temperature must be > 0');
  const scaled = logits.map((logit) => logit / temperature);
  const max = Math.max(...scaled);
  const exps = scaled.map((value) => Math.exp(value - max));
  const sum = exps.reduce((acc, value) => acc + value, 0);
  return exps.map((value) => value / sum);
}

function crossEntropy(target: readonly number[], predicted: readonly number[]): number {
  if (target.length !== predicted.length) throw new RangeError('length mismatch');
  return -target.reduce((acc, t, i) => acc + t * Math.log(Math.max(1e-12, predicted[i] ?? 0)), 0);
}

function distillationLoss(params: {
  studentLogits: readonly number[];
  teacherLogits: readonly number[];
  hardLabel: number;
  alpha: number;
  temperature: number;
}): number {
  const { studentLogits, teacherLogits, hardLabel, alpha, temperature } = params;
  if (alpha < 0 || alpha > 1) throw new RangeError('alpha must be in [0, 1]');
  const studentSoft = softmaxWithTemperature(studentLogits, temperature);
  const teacherSoft = softmaxWithTemperature(teacherLogits, temperature);
  const studentHard = softmaxWithTemperature(studentLogits, 1);
  const hard = studentLogits.map((_, index) => (index === hardLabel ? 1 : 0));
  const hardLoss = crossEntropy(hard, studentHard);
  const softLoss = crossEntropy(teacherSoft, studentSoft);
  return alpha * hardLoss + (1 - alpha) * temperature ** 2 * softLoss;
}

function shapleyValues(
  featureCount: number,
  value: (subset: ReadonlySet<number>) => number,
): number[] {
  const factorial = (n: number): number => {
    let result = 1;
    for (let i = 2; i <= n; i += 1) result *= i;
    return result;
  };
  const phis: number[] = [];
  for (let i = 0; i < featureCount; i += 1) {
    let phi = 0;
    for (let mask = 0; mask < 1 << featureCount; mask += 1) {
      if ((mask & (1 << i)) !== 0) continue;
      const subset = new Set<number>();
      for (let j = 0; j < featureCount; j += 1) {
        if ((mask & (1 << j)) !== 0) subset.add(j);
      }
      const withI = new Set(subset);
      withI.add(i);
      const size = subset.size;
      const weight =
        (factorial(size) * factorial(featureCount - size - 1)) / factorial(featureCount);
      phi += weight * (value(withI) - value(subset));
    }
    phis.push(phi);
  }
  return phis;
}

function gradCam(
  featureMap: readonly (readonly (readonly number[])[])[],
  gradients: readonly (readonly (readonly number[])[])[],
): number[][] {
  const channels = featureMap.length;
  const height = featureMap[0]?.length ?? 0;
  const width = featureMap[0]?.[0]?.length ?? 0;
  const heatmap = Array.from({ length: height }, () => new Array<number>(width).fill(0));
  for (let k = 0; k < channels; k += 1) {
    let gradSum = 0;
    for (let i = 0; i < height; i += 1) {
      for (let j = 0; j < width; j += 1) gradSum += gradients[k]?.[i]?.[j] ?? 0;
    }
    const alpha = gradSum / (height * width);
    for (let i = 0; i < height; i += 1) {
      const row = heatmap[i];
      if (!row) continue;
      for (let j = 0; j < width; j += 1) {
        row[j] = (row[j] ?? 0) + alpha * (featureMap[k]?.[i]?.[j] ?? 0);
      }
    }
  }
  return heatmap.map((row) => row.map((value) => Math.max(0, value)));
}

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

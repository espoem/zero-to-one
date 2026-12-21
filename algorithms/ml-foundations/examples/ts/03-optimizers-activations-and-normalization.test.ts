import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

function sigmoidDerivative(z: number): number {
  const s = sigmoid(z);
  return s * (1 - s);
}

function lifFirstSpikeTime(params: {
  tauMs: number;
  inputCurrent: number;
  restVoltage: number;
  thresholdVoltage: number;
  resetVoltage: number;
  dtMs: number;
  maxTimeMs: number;
}): number | null {
  let voltage = params.resetVoltage;
  for (let t = 0; t < params.maxTimeMs; t += params.dtMs) {
    voltage +=
      (params.dtMs / params.tauMs) * (-(voltage - params.restVoltage) + params.inputCurrent);
    if (voltage >= params.thresholdVoltage) return t + params.dtMs;
  }
  return null;
}

function gradientDescentQuadratic(a: number, eta: number, theta0: number, steps: number): number {
  let theta = theta0;
  for (let i = 0; i < steps; i++) theta -= eta * a * theta;
  return theta;
}

function adamFirstStepUpdate(gradient: number, eta: number, beta1 = 0.9, beta2 = 0.999): number {
  const m = (1 - beta1) * gradient;
  const v = (1 - beta2) * gradient * gradient;
  const mHat = m / (1 - beta1);
  const vHat = v / (1 - beta2);
  return eta * (mHat / (Math.sqrt(vHat) + 1e-8));
}

function layerNorm(vector: readonly number[], epsilon = 1e-5): number[] {
  const mean = vector.reduce((sum, x) => sum + x, 0) / vector.length;
  const variance = vector.reduce((sum, x) => sum + (x - mean) ** 2, 0) / vector.length;
  return vector.map((x) => (x - mean) / Math.sqrt(variance + epsilon));
}

function batchNormTrain(batch: readonly (readonly number[])[], epsilon = 1e-5): number[][] {
  const featureCount = batch[0]!.length;
  const means = new Array<number>(featureCount).fill(0);
  const variances = new Array<number>(featureCount).fill(0);
  for (const row of batch) {
    for (let j = 0; j < featureCount; j++) means[j] = means[j]! + row[j]! / batch.length;
  }
  for (const row of batch) {
    for (let j = 0; j < featureCount; j++) {
      variances[j] = variances[j]! + (row[j]! - means[j]!) ** 2 / batch.length;
    }
  }
  return batch.map((row) =>
    row.map((value, j) => (value - means[j]!) / Math.sqrt(variances[j]! + epsilon)),
  );
}

function maxPool2d(
  input: readonly (readonly number[])[],
  kernel: number,
  stride: number,
): number[][] {
  const height = input.length;
  const width = input[0]?.length ?? 0;
  const outHeight = Math.floor((height - kernel) / stride) + 1;
  const outWidth = Math.floor((width - kernel) / stride) + 1;
  const output: number[][] = [];
  for (let r = 0; r < outHeight; r++) {
    const row: number[] = [];
    for (let c = 0; c < outWidth; c++) {
      let best = -Infinity;
      for (let dr = 0; dr < kernel; dr++) {
        for (let dc = 0; dc < kernel; dc++) {
          best = Math.max(best, input[r * stride + dr]![c * stride + dc]!);
        }
      }
      row.push(best);
    }
    output.push(row);
  }
  return output;
}

describe('Neural-network foundations: sigmoid, LIF, optimizers, normalization, pooling', () => {
  it('sigmoid identities hold and a chain of L sigmoid derivatives is bounded by 4^-L', () => {
    assert.ok(Math.abs(sigmoid(0) - 0.5) < 1e-15);
    for (const z of [-8, -2, -0.5, 0.5, 2, 8]) {
      assert.ok(Math.abs(sigmoid(z) + sigmoid(-z) - 1) < 1e-15);
      assert.ok(sigmoidDerivative(z) <= 0.25 + 1e-15);
      assert.ok(sigmoidDerivative(z) >= 0);
    }
    for (const layers of [1, 2, 5, 10]) {
      let product = 1;
      for (let i = 0; i < layers; i++) product *= sigmoidDerivative(i * 0.3 - 1);
      assert.ok(product <= 4 ** -layers + 1e-15);
    }
    for (const preActs of [
      [-3, -1, 0, 1, 3],
      [-10, 10],
      [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7],
      [2, -2, 4, -4, 6, -6, 8, -8, 0, 1],
    ]) {
      let product = 1;
      for (const z of preActs) product *= sigmoidDerivative(z);
      assert.ok(product <= 4 ** -preActs.length + 1e-15);
    }
  });

  it('LIF first-spike time matches the analytic inter-spike interval tau*ln((V_inf - V_reset)/(V_inf - V_th))', () => {
    const tau = 10;
    const input = 1.5;
    const rest = 0;
    const threshold = 1;
    const reset = 0;
    const analytic = tau * Math.log((rest + input - reset) / (rest + input - threshold));
    const simulated = lifFirstSpikeTime({
      tauMs: tau,
      inputCurrent: input,
      restVoltage: rest,
      thresholdVoltage: threshold,
      resetVoltage: reset,
      dtMs: 0.01,
      maxTimeMs: 30,
    });
    assert.ok(simulated !== null);
    assert.ok(Math.abs(simulated - analytic) <= 0.05);
    assert.equal(
      lifFirstSpikeTime({
        tauMs: tau,
        inputCurrent: 0.5,
        restVoltage: rest,
        thresholdVoltage: threshold,
        resetVoltage: reset,
        dtMs: 0.01,
        maxTimeMs: 30,
      }),
      null,
    );
  });

  it('quadratic gradient descent converges below eta=2/a and diverges above it', () => {
    const a = 1;
    const theta0 = 1;
    const converged = gradientDescentQuadratic(a, 0.5, theta0, 10);
    assert.ok(Math.abs(converged - (1 - 0.5 * a) ** 10 * theta0) < 1e-12);
    assert.ok(Math.abs(converged) < Math.abs(theta0));
    const diverged = gradientDescentQuadratic(a, 2.5, theta0, 10);
    assert.ok(Math.abs(diverged) > 1);
    assert.ok(Math.abs(diverged - (1 - 2.5 * a) ** 10 * theta0) < 1e-9);
  });

  it('Adam bias correction makes the first step magnitude approximately eta regardless of gradient scale', () => {
    for (const gradient of [0.001, 1, 100]) {
      const update = adamFirstStepUpdate(gradient, 0.01);
      assert.ok(Math.abs(update - 0.01) < 1e-6);
    }
  });

  it('LayerNorm is batch-independent while train-mode BatchNorm depends on batch companions', () => {
    const sample = [1, 2, 3];
    const batchA = [sample, [10, 20, 30]];
    const batchB = [sample, [-5, -10, -15]];
    const layer = layerNorm(sample);
    assert.deepEqual(layer, layerNorm([...sample]));
    const batchNormA = batchNormTrain(batchA)[0]!;
    const batchNormB = batchNormTrain(batchB)[0]!;
    assert.notDeepEqual(batchNormA, batchNormB);
    assert.ok(Math.abs(batchNormA[0]! - batchNormB[0]!) > 1e-6);
  });

  it('max pooling output extent follows floor((H - k)/s) + 1 and selects window maxima', () => {
    const input = [
      [1, 2, 3, 4],
      [5, 6, 7, 8],
      [9, 10, 11, 12],
      [13, 14, 15, 16],
    ];
    assert.deepEqual(maxPool2d(input, 2, 2), [
      [6, 8],
      [14, 16],
    ]);
    assert.deepEqual(maxPool2d(input, 2, 2).length, Math.floor((4 - 2) / 2) + 1);
  });
});

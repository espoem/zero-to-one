import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  adamFirstStepUpdate,
  batchNormTrain,
  gradientDescentQuadratic,
  layerNorm,
  lifFirstSpikeTime,
  maxPool2d,
  ridgeFit,
  sigmoid,
  sigmoidDerivative,
  type Sample,
  withInputNoise,
} from './lib/03-optimizers-activations-and-normalization.ts';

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

  it('balanced input noise gives the ridge solution and a smaller error on new points', () => {
    const train: Sample[] = [
      { x: [1, 1.1], y: 2.3 },
      { x: [2, 1.9], y: 3.7 },
      { x: [3, 3.1], y: 6.3 },
      { x: [4, 3.9], y: 7.7 },
    ];
    const unseen: Sample[] = [
      { x: [1, 1], y: 2 },
      { x: [2, 2.4], y: 4.4 },
      { x: [3, 2.6], y: 5.6 },
      { x: [4, 4], y: 8 },
    ];
    const error = ([a, b]: [number, number], samples: Sample[]) =>
      samples.reduce((sum, { x, y }) => sum + (a * x[0] + b * x[1] - y) ** 2, 0) / samples.length;

    for (const sigma of [0.1, 0.3, 1]) {
      const noisy = ridgeFit(withInputNoise(train, sigma));
      const penalized = ridgeFit(train, train.length * sigma ** 2);
      assert.ok(Math.abs(noisy[0] - penalized[0]) < 1e-9);
      assert.ok(Math.abs(noisy[1] - penalized[1]) < 1e-9);
    }
    const plain = ridgeFit(train);
    const some = ridgeFit(withInputNoise(train, 0.3));
    const much = ridgeFit(withInputNoise(train, 1));
    assert.ok(error(plain, train) < 1e-9);
    assert.equal(error(plain, unseen).toFixed(4), '0.3200');
    assert.equal(error(some, unseen).toFixed(4), '0.0051');
    assert.equal(error(much, unseen).toFixed(4), '0.1394');
    assert.throws(() => ridgeFit([{ x: [1, 1], y: 2 }]), /linearly dependent/);
  });
});

export function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-z));
}

export function sigmoidDerivative(z: number): number {
  const s = sigmoid(z);
  return s * (1 - s);
}

export function lifFirstSpikeTime(params: {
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

export function gradientDescentQuadratic(
  a: number,
  eta: number,
  theta0: number,
  steps: number,
): number {
  let theta = theta0;
  for (let i = 0; i < steps; i++) theta -= eta * a * theta;
  return theta;
}

export function adamFirstStepUpdate(
  gradient: number,
  eta: number,
  beta1 = 0.9,
  beta2 = 0.999,
): number {
  const m = (1 - beta1) * gradient;
  const v = (1 - beta2) * gradient * gradient;
  const mHat = m / (1 - beta1);
  const vHat = v / (1 - beta2);
  return eta * (mHat / (Math.sqrt(vHat) + 1e-8));
}

export function layerNorm(vector: readonly number[], epsilon = 1e-5): number[] {
  const mean = vector.reduce((sum, x) => sum + x, 0) / vector.length;
  const variance = vector.reduce((sum, x) => sum + (x - mean) ** 2, 0) / vector.length;
  return vector.map((x) => (x - mean) / Math.sqrt(variance + epsilon));
}

export function batchNormTrain(batch: readonly (readonly number[])[], epsilon = 1e-5): number[][] {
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

export function maxPool2d(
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

/** Two input features and one target. */
export type Sample = { x: readonly [number, number]; y: number };

/** Minimizes the sum of squared errors plus `penalty` times the squared length of the weights. */
export function ridgeFit(samples: readonly Sample[], penalty = 0): [number, number] {
  let [a, b, c, p, q] = [penalty, 0, penalty, 0, 0];
  for (const { x, y } of samples) {
    a += x[0] * x[0];
    b += x[0] * x[1];
    c += x[1] * x[1];
    p += x[0] * y;
    q += x[1] * y;
  }
  const determinant = a * c - b * b;
  if (determinant === 0) throw new Error('the features are linearly dependent; add a penalty');
  return [(c * p - b * q) / determinant, (a * q - b * p) / determinant];
}

/** Four noisy copies of each sample. Per feature their noise has mean 0 and variance `sigma ** 2`. */
export function withInputNoise(samples: readonly Sample[], sigma: number): Sample[] {
  const step = sigma * Math.SQRT2;
  return samples.flatMap(({ x: [u, v], y }): Sample[] => [
    { x: [u + step, v], y },
    { x: [u - step, v], y },
    { x: [u, v + step], y },
    { x: [u, v - step], y },
  ]);
}

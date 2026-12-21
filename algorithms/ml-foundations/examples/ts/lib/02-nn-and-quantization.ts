export interface ConvLayerSpec {
  kernel: number;
  stride: number;
  padding?: number;
  dilation?: number;
}

export function convOutputExtent(inputSize: number, spec: ConvLayerSpec): number {
  const p = spec.padding ?? 0;
  const d = spec.dilation ?? 1;
  return Math.floor((inputSize + 2 * p - d * (spec.kernel - 1) - 1) / spec.stride) + 1;
}

export function receptiveField(layers: readonly ConvLayerSpec[]): { rf: number; jump: number } {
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

export function applyRope(vec: readonly number[], pos: number, base = 10_000): number[] {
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

export function dot(a: readonly number[], b: readonly number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return sum;
}

export function quantizeSymmetricInt4(weights: readonly number[]): number[] {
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

export function matVec(weights: readonly number[], x: readonly number[]): number {
  return dot(weights, x);
}

export function magnitudePrune(values: readonly number[], keepCount: number): number[] {
  if (!Number.isInteger(keepCount) || keepCount < 0 || keepCount > values.length) {
    throw new RangeError('keepCount must be within [0, values.length]');
  }
  const ranked = values
    .map((value, index) => ({ abs: Math.abs(value), index }))
    .sort((a, b) => (b.abs !== a.abs ? b.abs - a.abs : a.index - b.index));
  const keep = new Set(ranked.slice(0, keepCount).map((entry) => entry.index));
  return values.map((value, index) => (keep.has(index) ? value : 0));
}

export function softmaxWithTemperature(logits: readonly number[], temperature: number): number[] {
  if (temperature <= 0) throw new RangeError('temperature must be > 0');
  const scaled = logits.map((logit) => logit / temperature);
  const max = Math.max(...scaled);
  const exps = scaled.map((value) => Math.exp(value - max));
  const sum = exps.reduce((acc, value) => acc + value, 0);
  return exps.map((value) => value / sum);
}

export function crossEntropy(target: readonly number[], predicted: readonly number[]): number {
  if (target.length !== predicted.length) throw new RangeError('length mismatch');
  return -target.reduce((acc, t, i) => acc + t * Math.log(Math.max(1e-12, predicted[i] ?? 0)), 0);
}

export function distillationLoss(params: {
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

export function shapleyValues(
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

export function gradCam(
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

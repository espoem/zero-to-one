export interface ConfusionMetrics {
  tp: number;
  fp: number;
  tn: number;
  fn: number;
  precision: number;
  recall: number;
  fpr: number;
  fBeta: number;
}

export function confusionMetrics(
  labels: readonly (0 | 1)[],
  scores: readonly number[],
  threshold: number,
  beta = 1,
): ConfusionMetrics {
  if (labels.length !== scores.length || labels.length === 0) {
    throw new RangeError('labels and scores must be non-empty and have equal length');
  }
  if (beta <= 0) {
    throw new RangeError('beta must be positive');
  }
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (let i = 0; i < labels.length; i += 1) {
    const predPositive = scores[i]! >= threshold;
    if (labels[i] === 1) {
      if (predPositive) tp += 1;
      else fn += 1;
    } else if (predPositive) {
      fp += 1;
    } else {
      tn += 1;
    }
  }
  const precision = tp + fp === 0 ? 0 : tp / (tp + fp);
  const recall = tp + fn === 0 ? 0 : tp / (tp + fn);
  const fpr = fp + tn === 0 ? 0 : fp / (fp + tn);
  const betaSq = beta * beta;
  const fBeta =
    betaSq * precision + recall === 0
      ? 0
      : ((1 + betaSq) * precision * recall) / (betaSq * precision + recall);
  return { tp, fp, tn, fn, precision, recall, fpr, fBeta };
}

export function bayesOptimalThreshold(costFp: number, costFn: number): number {
  if (costFp < 0 || costFn < 0 || costFp + costFn === 0) {
    throw new RangeError('costs must be non-negative with positive sum');
  }
  return costFp / (costFp + costFn);
}

export function averagePrecision(labels: readonly (0 | 1)[], scores: readonly number[]): number {
  if (labels.length !== scores.length || labels.length === 0) {
    throw new RangeError('labels and scores must be non-empty and have equal length');
  }
  const totalPos = labels.reduce<number>((acc, y) => acc + y, 0);
  if (totalPos === 0) {
    throw new RangeError('averagePrecision requires at least one positive label');
  }
  const order = labels
    .map((label, index) => ({ label, score: scores[index]! }))
    .sort((a, b) => b.score - a.score);

  let tp = 0;
  let fp = 0;
  let prevRecall = 0;
  let ap = 0;
  let i = 0;
  while (i < order.length) {
    const currentScore = order[i]!.score;
    while (i < order.length && order[i]!.score === currentScore) {
      if (order[i]!.label === 1) tp += 1;
      else fp += 1;
      i += 1;
    }
    const recall = tp / totalPos;
    const precision = tp / (tp + fp);
    ap += (recall - prevRecall) * precision;
    prevRecall = recall;
  }
  return ap;
}

/** Perplexity of a text from the natural-log probability that the model gave to each token. */
export function perplexity(tokenLogProbs: readonly number[]): number {
  if (tokenLogProbs.length === 0 || tokenLogProbs.some((logProb) => !(logProb <= 0))) {
    throw new RangeError('needs at least one log probability, each at most 0');
  }
  return Math.exp(-tokenLogProbs.reduce((sum, logProb) => sum + logProb, 0) / tokenLogProbs.length);
}

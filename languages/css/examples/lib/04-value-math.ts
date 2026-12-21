export type RoundStrategy = 'nearest' | 'up' | 'down' | 'to-zero';

/**
 * CSS Values 4 clamp(MIN, VAL, MAX) = max(MIN, min(VAL, MAX)).
 * When MIN > MAX, the minimum wins, matching the spec's max(min(...)) definition.
 */
export function clampValue(min: number, val: number, max: number): number {
  return Math.max(min, Math.min(val, max));
}

/**
 * CSS Values 4 round(strategy, value, interval).
 * `nearest` rounds ties away from zero toward +∞ (Math.round semantics for positive
 * intervals; CSS defines nearest with ties toward +∞).
 */
export function roundValue(strategy: RoundStrategy, value: number, interval: number): number {
  if (interval <= 0) throw new RangeError('interval must be positive');
  const ratio = value / interval;
  let steps: number;
  switch (strategy) {
    case 'nearest':
      steps = Math.floor(ratio + 0.5);
      break;
    case 'up':
      steps = Math.ceil(ratio);
      break;
    case 'down':
      steps = Math.floor(ratio);
      break;
    case 'to-zero':
      steps = Math.trunc(ratio);
      break;
  }
  return steps * interval;
}

/** CSS Values 4 mod(A, B): remainder with the sign of the divisor. */
export function cssMod(a: number, b: number): number {
  if (b === 0) return Number.NaN;
  return a - b * Math.floor(a / b);
}

/** CSS Values 4 rem(A, B): remainder with the sign of the dividend. */
export function cssRem(a: number, b: number): number {
  if (b === 0) return Number.NaN;
  return a % b;
}

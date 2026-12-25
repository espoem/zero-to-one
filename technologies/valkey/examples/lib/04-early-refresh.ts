export interface Freshness {
  /** All times in the same unit. */
  readonly now: number;
  readonly expiresAt: number;
  /** How long the last load took. */
  readonly loadTime: number;
  /** More than 1 refreshes earlier, less than 1 later. */
  readonly beta?: number;
}

/** Decides at each read whether this reader loads the value again before it expires. */
export function refreshEarly(entry: Freshness, random: () => number): boolean {
  const { now, expiresAt, loadTime, beta = 1 } = entry;
  // 1 − random() is never 0, so the logarithm is always finite.
  const lead = -loadTime * beta * Math.log(1 - random());
  return now + lead >= expiresAt;
}

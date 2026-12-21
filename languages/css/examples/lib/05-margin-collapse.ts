/**
 * Collapses a set of adjoining CSS block margins (CSS 2.1 §8.3.1):
 * - all positive: the largest positive margin;
 * - all negative: the most negative margin;
 * - mixed: the largest positive plus the most negative.
 */
export function collapseMargins(margins: number[]): number {
  if (margins.length === 0) return 0;
  let maxPositive = 0;
  let minNegative = 0;
  for (const margin of margins) {
    if (margin > maxPositive) maxPositive = margin;
    if (margin < minNegative) minNegative = margin;
  }
  return maxPositive + minNegative;
}

/** Counts values in buckets. Bucket i holds values up to `bounds[i]`; the last one holds the rest. */
export function histogram(bounds: readonly number[], values: readonly number[]): number[] {
  const counts = Array.from({ length: bounds.length + 1 }, () => 0);
  for (const value of values) {
    const found = bounds.findIndex((bound) => value <= bound);
    const index = found === -1 ? bounds.length : found;
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts;
}

/**
 * Estimates the value below which `percent` of all values lie. The result is in the right bucket.
 * For the last bucket, it is the last bound, because the bucket has no end.
 */
export function quantile(
  bounds: readonly number[],
  counts: readonly number[],
  percent: number,
): number | undefined {
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total === 0) return undefined;
  const rank = Math.max(1, Math.ceil((percent * total) / 100));
  let before = 0;
  let low = 0;
  for (const [i, high] of bounds.entries()) {
    const count = counts[i] ?? 0;
    if (before + count >= rank) return low + ((high - low) * (rank - before)) / count;
    before += count;
    low = high;
  }
  return low;
}

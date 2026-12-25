/** A snapshot held from `start` (inclusive) to `end` (exclusive), in any one time unit. */
export interface SnapshotSpan {
  start: number;
  end: number;
}

export interface HorizonProfile {
  /** Greatest age reached by the oldest live snapshot. */
  maxLag: number;
  /** Longest stretch during which at least one snapshot was always live. */
  longestPinned: number;
}

/**
 * Sweeps snapshot spans once in start order.
 *
 * Overlap extends `longestPinned`, but `maxLag` stays at the longest single span: when the oldest
 * snapshot ends, the horizon moves to the start of the next oldest one.
 */
export function horizonProfile(spans: readonly SnapshotSpan[]): HorizonProfile {
  let maxLag = 0;
  let longestPinned = 0;
  let clusterStart = 0;
  let clusterEnd = Number.NEGATIVE_INFINITY;
  for (const span of spans.toSorted((a, b) => a.start - b.start)) {
    if (span.end <= span.start) throw new RangeError('span must have a positive length');
    if (span.start > clusterEnd) clusterStart = span.start;
    clusterEnd = Math.max(clusterEnd, span.end);
    maxLag = Math.max(maxLag, span.end - span.start);
    longestPinned = Math.max(longestPinned, clusterEnd - clusterStart);
  }
  return { maxLag, longestPinned };
}

/**
 * Upper estimate of dead rows present just before a vacuum pass: everything deleted since the
 * horizon, plus everything deleted since the previous pass.
 */
export function deadRowEstimate(
  deletesPerSecond: number,
  horizonLagSeconds: number,
  secondsBetweenVacuums: number,
): number {
  return deletesPerSecond * (horizonLagSeconds + secondsBetweenVacuums);
}

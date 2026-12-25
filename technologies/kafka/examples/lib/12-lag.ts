/** One look at a partition of a group. */
export interface LagSample {
  readonly at: number;
  /** The committed offset of the group. */
  readonly committed: number;
  /** The end of the log. */
  readonly end: number;
}

export type LagState = 'ok' | 'behind' | 'stuck';

/**
 * Judges a partition by its movement, not by the size of the lag. Pass the samples of the last
 * minutes, ordered by time. A single sample shows no movement and counts as `ok`.
 */
export function lagState(samples: readonly LagSample[]): LagState {
  const first = samples[0];
  const last = samples.at(-1);
  if (first === undefined || last === undefined || samples.length < 2) return 'ok';
  if (samples.some(({ committed, end }) => committed >= end)) return 'ok';
  if (last.committed === first.committed) return 'stuck';
  const lags = samples.map(({ committed, end }) => end - committed);
  const everGrowing = lags.every((lag, index) => index === 0 || lag > lags[index - 1]!);
  return everGrowing ? 'behind' : 'ok';
}

/**
 * How old is the oldest record that waits? Looks for the time when the log ended where the group is
 * now. Returns `undefined` if the samples do not reach back far enough.
 */
export function lagInTime(samples: readonly LagSample[]): number | undefined {
  const last = samples.at(-1);
  if (last === undefined) return undefined;
  if (last.committed >= last.end) return 0;
  for (let index = samples.length - 1; index > 0; index -= 1) {
    const newer = samples[index]!;
    const older = samples[index - 1]!;
    if (older.end <= last.committed && last.committed < newer.end) {
      const share = (last.committed - older.end) / (newer.end - older.end);
      return last.at - (older.at + share * (newer.at - older.at));
    }
  }
  return undefined;
}

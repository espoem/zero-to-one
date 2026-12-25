// Seeded-bug spec: the mutant counts a record although its window is closed (exit 12).
// Bounds: windows of two time units with a grace period of one, one key, and up to four records with a time from 0 to 5 in any order. Unmodeled: several keys, several partitions with their own time, and the loss of state.
// Implementation: technologies/kafka/examples/lib/10-windowed-count.ts (WindowedCount).
import { WindowedCountNoGraceCheck as WindowedCount } from './mutants/10-windowed-count-accept-late.ts';

let windows = new WindowedCount(2, 1);
let records = 0;
let accepted: readonly number[] = [];
let final: readonly { readonly start: number; readonly count: number }[] = [];

export const add = (timestamp: 0 | 1 | 2 | 3 | 4 | 5) => {
  if (records === 4) return;
  records += 1;
  const update = windows.add('Brno', timestamp);
  if (update) accepted = [...accepted, update.start];
  for (const { start, count } of windows.takeClosed()) final = [...final, { start, count }];
};

// Invariant: [Module 10 §4](../../../modules/10-kafka-streams.md#4-time-and-windows) — a final count is never followed by another record or another result for the same window.
export const finalMeansFinal = (): boolean =>
  final.every(
    ({ start, count }) =>
      count === accepted.filter((other) => other === start).length &&
      final.filter((other) => other.start === start).length === 1,
  );

// Seeded-bug spec: the mutant commits the highest finished offset, so it passes a record that is still running (exit 12).
// Bounds: one partition, offsets 0..3 started in order, workers finish them in any order, at most 8 steps. Unmodeled: offset gaps, rebalances, the commit request itself, and crashes.
// Implementation: technologies/kafka/examples/lib/04-commit-tracker.ts (CommitTracker).
import { CommitTrackerBug as CommitTracker } from './mutants/04-commit-tracker-bug.ts';

let tracker = new CommitTracker(0);
let started = 0;
let finished: boolean[] = [false, false, false, false];

export const start = () => {
  if (started >= 4) return;
  tracker.start(started);
  started += 1;
};

export const finish = (offset: 0 | 1 | 2 | 3) => {
  if (offset >= started || finished[offset]) return;
  tracker.finish(offset);
  finished[offset] = true;
};

// Invariant: [Module 04 §4](../../../modules/04-consumers-groups-offsets-and-rebalancing.md#4-processing-records-in-parallel) — every record below the committed position has been handled.
export const committedRecordsAreHandled = (): boolean =>
  finished.every((done, offset) => done || offset >= tracker.position);

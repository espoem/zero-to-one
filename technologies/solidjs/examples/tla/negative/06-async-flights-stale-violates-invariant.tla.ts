// Seeded-bug negative spec (expected exit 12).
// Bounds: at most 3 begin calls and 3 settle calls; run ids in {1, 2, 3}; settled values in {'a', 'b'}.
// Unmodeled: real promise timing, AbortController cancellation, AsyncIterable streams, cleanup ownership.
// Implementation: technologies/solidjs/examples/lib/06-async-flights.ts (FlightTracker).
import { FlightTracker } from './mutants/06-async-flights-stale.ts';

const tracker = new FlightTracker();
let launches = 0;
let settlements = 0;
let latestRunId = 0;
let expectedCommitted = '';
let expectedAcceptedId = 0;

export const launchRun = () => {
  if (launches >= 3) return;
  latestRunId = tracker.begin();
  launches += 1;
};

export const settleRun = (runId: 1 | 2 | 3, value: 'a' | 'b') => {
  if (settlements >= 3) return;
  const accepted = tracker.settle(runId, value);
  if (runId === latestRunId && accepted) {
    expectedCommitted = value;
    expectedAcceptedId = runId;
  }
  settlements += 1;
};

// Invariant: [Module 06 §4.1](../../../modules/06-colorless-async.md#41-races-formally) — only a settlement from the latest launched run becomes committed; stale flights are discarded, so committed state always matches the last accepted run.
export const lastRunWins = (): boolean => {
  const committed = tracker.committed === null ? '' : tracker.committed;
  return committed === expectedCommitted && tracker.acceptedRunId === expectedAcceptedId;
};

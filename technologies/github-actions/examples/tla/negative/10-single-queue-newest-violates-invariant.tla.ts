// Seeded-bug negative spec: the group cancels the new run instead of the waiting one (expected exit 12).
// Bounds: one group with one waiting run, with and without cancel-in-progress, four runs, at most 8 steps.
// Unmodeled: several groups, a run that is cancelled by hand, and runs that start to wait in another order than they were triggered.
// Implementation: technologies/github-actions/examples/lib/concurrency-group.ts (ConcurrencyGroup).
import { ConcurrencyGroup } from './mutants/drops-newest.ts';

let group = new ConcurrencyGroup({ queue: 'single', cancelInProgress: false });
let arrived = 0;
let steps = 0;

export const configure = (cancelInProgress: boolean) => {
  if (steps > 0) return;
  group = new ConcurrencyGroup({ queue: 'single', cancelInProgress });
};

export const arrive = () => {
  if (steps >= 8 || arrived >= 4) return;
  steps += 1;
  arrived += 1;
  group.arrive(arrived);
};

export const leave = () => {
  if (steps >= 8) return;
  steps += 1;
  group.leave();
};

// Invariant: [Module 10 §3](../../../modules/10-deployments-and-concurrency.md#3-concurrency-groups) — the newest run is never cancelled.
export const newestRunSurvives = (): boolean => !group.cancelled.includes(arrived);

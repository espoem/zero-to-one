// Bounds: one group with two waiting runs, four runs, at most 8 steps.
// Unmodeled: several groups, a run that is cancelled by hand, and runs that start to wait in another order than they were triggered.
// Implementation: technologies/github-actions/examples/lib/concurrency-group.ts (ConcurrencyGroup).
import { ConcurrencyGroup } from '../lib/concurrency-group.ts';

const group = new ConcurrencyGroup({ queue: 'max', cancelInProgress: false, limit: 2 });
let arrived = 0;
let steps = 0;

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

// Invariant: [Module 10 §3](../../modules/10-deployments-and-concurrency.md#3-concurrency-groups) — runs finish in the order in which they arrived.
export const runsFinishInOrder = (): boolean =>
  group.finished.every((run, index) => index === 0 || run > (group.finished[index - 1] ?? 0));

// Invariant: [Module 10 §3](../../modules/10-deployments-and-concurrency.md#3-concurrency-groups) — each run waits, runs, finished or was cancelled, and none is counted twice.
export const everyRunIsAccountedFor = (): boolean =>
  group.pending.length +
    group.finished.length +
    group.cancelled.length +
    (group.running === undefined ? 0 : 1) ===
  arrived;

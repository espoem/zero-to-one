// Seeded-bug spec: a waiting run never starts (exit 13).
// Bounds: three runs in one group, one waiting run or a queue, with and without cancel-in-progress.
// Unmodeled: a run that never ends, several groups, and the limit of the time in the queue.
// Fairness: each running run ends at some time. A new run is possible, but never required.
// Implementation: technologies/github-actions/examples/lib/concurrency-group.ts (ConcurrencyGroup).
import { ConcurrencyGroup } from './mutants/never-starts-waiting.ts';

let group = new ConcurrencyGroup({ queue: 'single', cancelInProgress: false });
let arrived = 0;

export const configure = (queue: 'single' | 'max', cancelInProgress: boolean) => {
  if (arrived > 0 || (queue === 'max' && cancelInProgress)) return;
  group = new ConcurrencyGroup({ queue, cancelInProgress });
};

export const arrive = () => {
  if (arrived >= 3) return;
  arrived += 1;
  group.arrive(arrived);
};

/** @fair */
export const leave = () => {
  group.leave();
};

// Invariant: [Module 10 §3](../../../modules/10-deployments-and-concurrency.md#3-concurrency-groups) — no run waits forever: from some time on, nothing runs and nothing waits.
/** @eventuallyAlways */
export const groupDrains = (): boolean => group.running === undefined && group.pending.length === 0;

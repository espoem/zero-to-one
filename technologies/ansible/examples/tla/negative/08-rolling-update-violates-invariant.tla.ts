// Seeded-bug negative spec: the limit is measured against all hosts, so a failed first batch does not stop the update (expected exit 12).
// Bounds: four hosts in the batches [a], [b, c], [d], a limit of 50 percent, each check healthy or not, at most 7 steps. Unmodeled: unreachable hosts, rescue blocks, handlers, and hosts that fail during the change itself.
// Implementation: technologies/ansible/examples/lib/rolling-update.ts (RollingUpdate).
import { RollingUpdate } from './mutants/rolling-update.ts';

const batches = [['a'], ['b', 'c'], ['d']];
const update = new RollingUpdate(batches, 50);
let steps = 0;

export const changeBatch = () => {
  if (steps >= 7) return;
  update.updateBatch();
  steps += 1;
};

export const checkHost = (healthy: boolean) => {
  if (steps >= 7) return;
  update.checkNext(healthy);
  steps += 1;
};

// Invariant: [Module 08 §3](../../../modules/08-strategies-batches-and-delegation.md#3-rolling-updates) — a batch in which more than half of the hosts failed is the last batch that was changed.
export const badBatchIsTheLast = (): boolean =>
  batches.every((batch, index) => {
    const failed = batch.filter((host) => update.failed.includes(host)).length;
    const next = batches[index + 1] ?? [];
    return failed * 2 <= batch.length || next.every((host) => !update.updated.includes(host));
  });

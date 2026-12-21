// Seeded-bug spec: the mutant ignores shuffle-sharded hands and shares queue 0, so quietTenantIsolatedFromNoisyTenant must fail (exit 12).
// Bounds: 64 queues with hand size 8; one noisy burst of 200 requests followed by one quiet request; at most 2 actions.
// Unmodeled: multiple priority levels, concurrency share accounting, real apiserver clocks, request cancellation, and multiple quiet tenants.
// Implementation: technologies/kubernetes/examples/ts/lib/kubernetes-model.ts (ApfQueueSimulator).
import { ApfQueueSimulator } from './mutants/apf-shuffle-bug.ts';

const apf = new ApfQueueSimulator(64, 8);
let noisyBurstDone = false;
let quietAssigned = false;
let quietDepth: 0 | 1 | 2 | 3 = 0;
let steps: 0 | 1 | 2 = 0;

export const enqueueNoisyBurst = () => {
  if (steps >= 2 || noisyBurstDone) return;
  for (let i = 0; i < 200; i += 1) {
    apf.assignQueue('tenant-noisy-crawler', `noisy-req-${i}`);
  }
  noisyBurstDone = true;
  steps = (steps + 1) as 0 | 1 | 2;
};

export const enqueueQuiet = () => {
  if (steps >= 2 || !noisyBurstDone || quietAssigned) return;
  const queue = apf.assignQueue('tenant-critical-checkout', 'checkout-req-1');
  const depth = apf.getQueueDepth(queue);
  quietDepth = depth >= 3 ? 3 : depth === 2 ? 2 : depth === 1 ? 1 : 0;
  quietAssigned = true;
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 14 §4.2](../../../../modules/14-production-architecture-and-scale.md#42-shuffle-sharding-mechanics)
// After a noisy tenant floods its own queues, the quiet tenant is still enqueued into an empty queue in its independent shuffle-sharded hand.
export const quietTenantIsolatedFromNoisyTenant = (): boolean => {
  if (quietAssigned && quietDepth !== 1) return false;
  return true;
};

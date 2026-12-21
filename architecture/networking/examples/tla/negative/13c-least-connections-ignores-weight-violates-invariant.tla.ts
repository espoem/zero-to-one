// Seeded bug: least-connections scoring ignores backend weight and compares raw active counts.
// Bounds: one LeastConnectionsBalancer with backends a(weight 1) and b(weight 2), at most 4 acquire actions.
// Unmodeled: real request duration, connection release timing, health checks, and slow-start weight ramping.
// Implementation: architecture/networking/examples/lib/15-balancing-core.ts (LeastConnectionsBalancer).
import { LeastConnectionsBalancer } from './mutants/15-balancing-least-connections-ignores-weight.ts';

const lc = new LeastConnectionsBalancer([
  { id: 'a', weight: 1 },
  { id: 'b', weight: 2 },
]);
let steps = 0;
let activeA = 0;
let activeB = 0;
let lastPicked = '';
let expectedPick = '';

export const acquire = () => {
  if (steps >= 4) return;
  expectedPick = activeA / 1 <= activeB / 2 ? 'a' : 'b';
  lastPicked = lc.acquire();
  if (lastPicked === 'a') activeA += 1;
  else if (lastPicked === 'b') activeB += 1;
  steps += 1;
};

export const release = (id: 'a' | 'b') => {
  if (steps >= 4) return;
  lc.release(id);
  if (id === 'a' && activeA > 0) activeA -= 1;
  if (id === 'b' && activeB > 0) activeB -= 1;
  steps += 1;
};

// Invariant: [Module 13 §7](../../../modules/13-load-balancing-cdn-nat.md#3-least-connections-lc)
// Each acquire selects the backend minimizing active / weight (ties to the first backend) and increments only the selected backend's active count.
export const leastConnectionsMinimizesWeightedActiveLoad = (): boolean => {
  if (steps === 0) return true;
  return lastPicked === expectedPick && activeA >= 0 && activeB >= 0;
};

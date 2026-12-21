// Seeded bug: selected backend never subtracts totalWeight, breaking the zero-sum current-weight invariant.
// Bounds: one Smooth WRR balancer with backends a(weight 2), b(weight 1), at most 4 selections.
// Unmodeled: dynamic weight updates, slow-start ramp, backend health ejection, and concurrent picker threads.
// Implementation: architecture/networking/examples/lib/15-balancing-core.ts (SmoothWeightedRoundRobinBalancer, re-exported by 15-load-balancing.ts).
import { SmoothWeightedRoundRobinBalancer } from './mutants/15-load-balancing-no-smoothing-subtract.ts';

const balancer = new SmoothWeightedRoundRobinBalancer([
  { id: 'a', weight: 2 },
  { id: 'b', weight: 1 },
]);
let steps = 0;
let countA = 0;
let countB = 0;

export const next = () => {
  if (steps >= 4) return;
  const id = balancer.next();
  if (id === 'a') countA += 1;
  else if (id === 'b') countB += 1;
  steps += 1;
};

// Invariant: [Module 13 §7](../../../modules/13-load-balancing-cdn-nat.md#2-weighted-round-robin-nginx-smooth-wrr)
// The dynamic current-weight vector sums to zero after every pick, and every completed 3-pick cycle gives a 2:1 split matching the weights.
export const smoothWrrMaintainsZeroSumAndExactCycleShares = (): boolean => {
  const sum = balancer.snapshotCurrentWeights().reduce((acc, value) => acc + value, 0);
  if (sum !== 0) return false;
  if (steps > 0 && steps % 3 === 0) {
    const cycles = steps / 3;
    return countA === 2 * cycles && countB === cycles;
  }
  return true;
};

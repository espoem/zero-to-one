// Seeded-bug spec: mutant violates roundRobinSpreadsAdmissions with a seeded bug, so exit 12 is expected.
// Bounds: 2 node token buckets each capacity 1 and refill 1/s, one key 'k', at most 3 allow calls at clock 0.
// Unmodeled: >2 nodes, clock advancement/refill, heterogeneous node capacities, and per-node failure.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (RoundRobinClusterLimiter with TokenBucketLimiter nodes).
import { FakeClock, TokenBucketLimiter } from '../../lib/system-design-models.ts';
import { RoundRobinClusterLimiter } from './mutants/round-robin-cluster-limiter-bug.ts';

const clock = new FakeClock(0);
let steps = 0;
let allowedCount = 0;
const limiter = new RoundRobinClusterLimiter([
  new TokenBucketLimiter(1, 1, clock),
  new TokenBucketLimiter(1, 1, clock),
]);

export const allowOnce = () => {
  if (steps >= 3) return;
  const decision = limiter.allow('k');
  if (decision.allowed) allowedCount += 1;
  steps += 1;
};

// Invariant: [Module 08 §3.1](../../../modules/08-rate-limiting-load-shedding-and-resilience.md#31-the-per-node-trap)
// With two independent capacity-1 nodes, round-robin distributes the first two admissions to
// different nodes so exactly min(steps, 2) requests are admitted, and the third is rejected.
export const roundRobinSpreadsAdmissions = (): boolean => {
  const expected = steps < 2 ? steps : 2;
  return allowedCount === expected;
};

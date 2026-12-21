// Seeded bug: cursor resets to 0 after every pick, pinning all selections to the first backend.
// Bounds: one RoundRobinBalancer over backends {b0, b1, b2}, at most 4 selections.
// Unmodeled: backend health, heterogeneous request cost, weights, and concurrent picker instances.
// Implementation: architecture/networking/examples/lib/15-balancing-core.ts (RoundRobinBalancer).
import { RoundRobinBalancer } from './mutants/15-balancing-round-robin-stuck.ts';

const rr = new RoundRobinBalancer(['b0', 'b1', 'b2']);
let steps = 0;
let lastPicked = '';

export const next = () => {
  if (steps >= 4) return;
  lastPicked = rr.next();
  steps += 1;
};

// Invariant: [Module 13 §7](../../../modules/13-load-balancing-cdn-nat.md#1-round-robin-rr)
// Selection k of the cyclic balancer returns backend index (k - 1) mod 3, so every completed cycle visits each backend exactly once.
export const roundRobinCyclesUniformlyInOrder = (): boolean => {
  if (steps === 0) return true;
  return lastPicked === `b${(steps - 1) % 3}`;
};

// Seeded-bug spec: the mutant canFailover ignores the reachable majority, so sentinelFailoverNeedsMajority must fail (exit 12).
// Bounds: 3 sentinels, quorum 2, reachable sentinels in {0,1,2,3}, subjective-down votes in {0,1,2,3}, at most 4 actions per run. Unmodeled: configuration epochs, leader election protocol messages, replica selection, and network partitions.
// Implementation: technologies/redis/examples/ts/lib/replication.ts (canFailover, objectivelyDown).
import { canFailover, objectivelyDown } from './mutants/10-sentinel-bug.ts';

let view = { total: 3, quorum: 2 };
let reachable: 0 | 1 | 2 | 3 = 3;
let sdown: 0 | 1 | 2 | 3 = 0;
let steps = 0;
let minorityFailover = false;
let falseOdown = false;

export const setReachable = (n: 0 | 1 | 2 | 3) => {
  if (steps >= 4) return;
  if (canFailover(view, n, sdown) && n < 2) minorityFailover = true;
  reachable = n;
  steps += 1;
};

export const setSdown = (n: 0 | 1 | 2 | 3) => {
  if (steps >= 4) return;
  if (objectivelyDown(view, n) && n < 2) falseOdown = true;
  if (canFailover(view, reachable, n) && reachable < 2) minorityFailover = true;
  sdown = n;
  steps += 1;
};

export const attemptFailover = () => {
  if (steps >= 4) return;
  if (canFailover(view, reachable, sdown) && (reachable < 2 || sdown < 2)) minorityFailover = true;
  steps += 1;
};

// Invariant: [Module 10 §5](../../../../modules/10-replication-and-sentinel.md#5-sentinel-quorum-failover-and-configuration-epochs) — ODOWN needs quorum votes, but failover requires both ODOWN and a majority of all sentinels reachable, so a minority partition can never trigger a failover.
export const sentinelFailoverNeedsMajority = (): boolean => !minorityFailover && !falseOdown;

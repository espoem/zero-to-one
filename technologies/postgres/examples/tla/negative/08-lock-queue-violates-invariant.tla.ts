// Seeded-bug spec: mutant ignores lock conflict matrix, violating noConflictingGrants (exit 12).
// Bounds: 3 owners ('r1', 'd1', 'r2'), 3 lock modes ('ACCESS_SHARE', 'ROW_EXCLUSIVE', 'ACCESS_EXCLUSIVE'), at most 3 steps. Unmodeled: deadlock detection, row-level locks, LockMode upgrade, and the remaining 5 modes (all 8x8 pairs are tested in unit tests).
// Implementation: technologies/postgres/examples/lib/08-mvcc-locking.ts (TableLockQueue).
import { TableLockQueueBug as TableLockQueue } from './mutants/08-lock-queue-bug.ts';

let queue = new TableLockQueue();
let steps = 0;

export const requestLock = (
  owner: 'r1' | 'd1' | 'r2',
  mode: 'ACCESS_SHARE' | 'ROW_EXCLUSIVE' | 'ACCESS_EXCLUSIVE',
) => {
  if (steps >= 3) return;
  queue.request(owner, mode);
  steps += 1;
};

export const releaseOrTimeout = (owner: 'r1' | 'd1' | 'r2') => {
  if (steps >= 3) return;
  if (!queue.releaseOrTimeout(owner)) return;
  steps += 1;
};

// Invariant: [Module 08 §5](../../../modules/08-concurrency-mvcc-and-isolation.md#5-the-lock-queue-hazard--production-ddl-pileups) — no two conflicting lock modes are granted simultaneously.
export const noConflictingGrants = (): boolean => !queue.hasConflictingGrants();

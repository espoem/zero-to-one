// Seeded-bug spec: tryAcquire grants a permit when none is available, driving the count negative, so permitsConserved must be violated (exit 12).
// Bounds: pool of 2 permits, holders counted 0..2, operations tryAcquire and paired release, at most 4 operations.
// Unmodeled: blocking waits, FIFO fairness, unpaired over-release (rejected by a throw and covered by the node:test suite).
// Implementation: algorithms/dsa/examples/lib/14-concurrency-and-interview.ts (CountingSemaphore).
import { CountingSemaphore } from './mutants/semaphore-acquire-bug.ts';

let sem = new CountingSemaphore(2);
let holders = 0;
let steps = 0;

export const acquire = () => {
  if (steps >= 4) return;
  if (sem.tryAcquire()) holders += 1;
  steps += 1;
};

export const release = () => {
  if (steps >= 4 || holders === 0) return;
  sem.release();
  holders -= 1;
  steps += 1;
};

// Invariant: [Module 14 §2.4](../../../modules/14-parallel-algorithms-concurrency-and-interview-execution.md#4-mutual-exclusion-semaphores-and-shared-state-races) — available permits plus current holders equals the pool size,
// and the permit count stays within [0, max].
export const permitsConserved = (): boolean =>
  sem.permits + holders === 2 && sem.permits >= 0 && sem.permits <= 2;

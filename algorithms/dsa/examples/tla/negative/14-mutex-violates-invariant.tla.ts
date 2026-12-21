// Seeded-bug spec: tryAcquire lets a second thread take a held mutex, so singleOwner must be violated (exit 12).
// Bounds: threads in {"t1", "t2"}, operations tryAcquire and release, at most 4 operations.
// Unmodeled: blocking acquisition, recursive locking, fairness; non-owner release is attempted and must throw.
// Implementation: algorithms/dsa/examples/lib/14-concurrency-and-interview.ts (Mutex).
import { Mutex } from './mutants/mutex-steal-bug.ts';

let mutex = new Mutex();
let owner: string | null = null;
let diverged = false;
let steps = 0;

export const acquire = (thread: 't1' | 't2') => {
  if (steps >= 4) return;
  const ok = mutex.tryAcquire(thread);
  if (ok !== (owner === null)) diverged = true;
  if (ok) owner = thread;
  steps += 1;
};

export const release = (thread: 't1' | 't2') => {
  if (steps >= 4) return;
  let threw = false;
  try {
    mutex.release(thread);
  } catch {
    threw = true;
  }
  if (threw !== (owner !== thread)) diverged = true;
  if (!threw) owner = null;
  steps += 1;
};

// Invariant: [Module 14 §2.4](../../../modules/14-parallel-algorithms-concurrency-and-interview-execution.md#4-mutual-exclusion-semaphores-and-shared-state-races) — at most one owner at a time, only the owner can release,
// and heldBy always names the model owner.
export const singleOwner = (): boolean => !diverged && mutex.heldBy === owner;

// Seeded-bug negative spec: leaving stale incoming Wait-For edges after lock release creates false deadlock cycles under canonical ordering (expected exit 12).
// Bounds: 2 transactions ('T1', 'T2'), 2 resources ('r1', 'r2') acquired in canonical sorted order ('r1' then 'r2'), at most 6 steps. Unmodeled: lock upgrades (S to X), lock timeouts, non-canonical request order, and wait-die/wound-wait timestamps.
// Implementation: architecture/data-systems/examples/lib/13-caching-and-deadlocks.ts (WaitForLockManager).
import { WaitForLockManager } from './mutants/13-wait-for-lock.ts';

let lm = new WaitForLockManager();
let t1Idx = 0;
let t2Idx = 0;
let steps = 0;

export const stepT1 = () => {
  if (steps >= 6) return;
  if (t1Idx === 0) {
    if (lm.acquire('T1', 'r1')) t1Idx = 1;
  } else if (t1Idx === 1) {
    if (lm.acquire('T1', 'r2')) t1Idx = 2;
  } else {
    lm.abort('T1');
    t1Idx = 0;
  }
  steps += 1;
};

export const stepT2 = () => {
  if (steps >= 6) return;
  if (t2Idx === 0) {
    if (lm.acquire('T2', 'r1')) t2Idx = 1;
  } else if (t2Idx === 1) {
    if (lm.acquire('T2', 'r2')) t2Idx = 2;
  } else {
    lm.abort('T2');
    t2Idx = 0;
  }
  steps += 1;
};

// Invariant: [Module 05 §4](../../../modules/05-transactions-acid-and-isolation-levels.md#1-two-phase-locking-2pl-and-deadlock-management) — under canonical sorted lock ordering, the Wait-For Graph remains cycle-free (no deadlock).
export const canonicalLockOrderingDeadlockFree = (): boolean => lm.detectCycle() === null;

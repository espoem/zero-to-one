// Seeded-bug spec: the mutant grants RESERVED to two connections at once, violating singleWriterHolds (exit 12).
// Bounds: 2 connections ('a', 'b'), lock states in {UNLOCKED, SHARED, RESERVED, PENDING, EXCLUSIVE}, at most 4 actions per run.
// Unmodeled: busy-handler timeouts, OS fcntl implementation, crash recovery, and more than two connections.
// Implementation: technologies/sqlite/examples/ts/lib/05-lock-protocol.ts (RollbackLockManager).
import { RollbackLockManagerBug as RollbackLockManager } from './mutants/05-lock-protocol-bug.ts';

let locks = new RollbackLockManager(['a', 'b']);
let steps = 0;

export const acquireShared = (id: 'a' | 'b') => {
  if (steps >= 4) return;
  locks.acquireShared(id);
  steps += 1;
};

export const beginImmediate = (id: 'a' | 'b') => {
  if (steps >= 4) return;
  locks.acquireReserved(id);
  steps += 1;
};

export const commitExclusive = (id: 'a' | 'b') => {
  if (steps >= 4) return;
  locks.acquireExclusive(id);
  steps += 1;
};

export const release = (id: 'a' | 'b') => {
  if (steps >= 4) return;
  locks.release(id);
  steps += 1;
};

// Invariant: [Module 05 §2](../../../../modules/05-transactions-locking-and-rollback-journal.md#2-the-five-lock-states) — at most one connection holds RESERVED/PENDING/EXCLUSIVE at a time, and EXCLUSIVE never coexists with another connection's lock.
export const singleWriterHolds = (): boolean => locks.singleWriter();

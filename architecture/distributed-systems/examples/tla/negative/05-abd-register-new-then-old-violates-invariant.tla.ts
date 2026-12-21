// Seeded failure: mutant skips read-repair write-back, allowing new-then-old regression across majority quorums.
// Bounds: N = 3 replicas (indices 0, 1, 2); R = W = 2; initial partial write (version 1, val 1) on node 0;
// majority read/repair quorums in {{0,1}, {0,2}, {1,2}}; at most 2 reads after an initial repaired read.
// Unmodeled: concurrent multi-writer conflicts, message loss during write-back, and crash-restart.
import { AbdRegister } from './mutants/05-replication-quorums-no-repair.ts';

let reg = new AbdRegister(3);
let initialized = false;
let sawNew = false;
let regressedToOld = false;
let steps = 0;

function quorumFor(q: 0 | 1 | 2): number[] {
  if (q === 0) return [0, 1];
  if (q === 1) return [0, 2];
  return [1, 2];
}

export function initPartialWrite(): void {
  if (initialized) return;
  reg.replicas[0] = { version: 1, val: 1 };
  initialized = true;
}

export function readRegister(rq: 0 | 1 | 2, wq: 0 | 1 | 2): void {
  if (!initialized || steps >= 3) return;
  const v = reg.readWithRepair(quorumFor(rq), quorumFor(wq));
  if (sawNew && v === 0) {
    regressedToOld = true;
  }
  if (v === 1) {
    sawNew = true;
  }
  steps += 1;
}

// Invariant: [Module 05 §3](../../../modules/05-replication-protocols-and-quorums.md#3-quorum-systems-and-the-abd-protocol)
// Once a reader observes the new value (1) and completes ABD read-repair write-back to a majority
// quorum, no subsequent majority quorum read can regress to the old value (0).
export function noNewThenOldAfterRepair(): boolean {
  return !regressedToOld;
}

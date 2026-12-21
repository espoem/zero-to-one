// Seeded failure: mutant drops heldLock in prepare() before the Phase 2 global decision.
// Bounds: 2 participants (p1, p2) locking 'row_a' and 'row_b'; single transaction executing
// prepare with boolean votes followed by coordinated commit or abort; at most 4 steps.
// Unmodeled: coordinator WAL crash recovery after Phase 2 log flush and participant restart recovery.
import { TwoPhaseParticipant } from './mutants/09-transactions-early-unlock.ts';

let p1 = new TwoPhaseParticipant();
let p2 = new TwoPhaseParticipant();
let decided: 'NONE' | 'COMMIT' | 'ABORT' = 'NONE';
let p1Prepared = false;
let p2Prepared = false;
let steps = 0;

export function prepareBoth(vote1: boolean, vote2: boolean): void {
  if (steps !== 0) return;
  p1Prepared = p1.prepare('row_a', vote1);
  p2Prepared = p2.prepare('row_b', vote2);
  steps = 1;
}

export function coordinateDecision(): void {
  if (steps !== 1) return;
  if (p1Prepared && p2Prepared) {
    decided = 'COMMIT';
    p1.commit();
    p2.commit();
  } else {
    decided = 'ABORT';
    p1.abort();
    p2.abort();
  }
  steps = 2;
}

// Invariant: [Module 09 §2](../../../modules/09-distributed-transactions-and-atomic-commit.md#2-two-phase-commit-2pc-protocol-and-the-blocking-flaw)
// Every participant in PREPARED retains its exclusive lock until the global decision is delivered,
// and finalized participants never disagree between COMMITTED and ABORTED.
export function preparedHoldsLockAndUniformOutcome(): boolean {
  const lockOk1 = p1.state !== 'PREPARED' || p1.heldLock !== null;
  const lockOk2 = p2.state !== 'PREPARED' || p2.heldLock !== null;
  const agree =
    !(p1.state === 'COMMITTED' && p2.state === 'ABORTED') &&
    !(p1.state === 'ABORTED' && p2.state === 'COMMITTED');
  const decisionOk =
    decided === 'NONE' ||
    (decided === 'COMMIT' && p1.state === 'COMMITTED' && p2.state === 'COMMITTED') ||
    (decided === 'ABORT' && p1.state === 'ABORTED' && p2.state === 'ABORTED');
  return lockOk1 && lockOk2 && agree && decisionOk;
}

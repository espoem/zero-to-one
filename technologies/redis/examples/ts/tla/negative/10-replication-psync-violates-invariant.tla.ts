// Seeded-bug spec: the mutant psync ignores backlog offsets, so psyncPartialResyncBoundary must fail (exit 12).
// Bounds: backlog [50, 100], offsets sampled at {40, 50, 100}, replid r1/r2, at most 4 actions per run. Unmodeled: replication stream bytes, network latency, partial write boundaries, and WAIT acknowledgments.
// Implementation: technologies/redis/examples/ts/lib/replication.ts (psync, promote, PrimaryReplState).
import { psync, promote, type PrimaryReplState } from './mutants/10-psync-bug.ts';

let p: PrimaryReplState = {
  replid: 'r1',
  replid2: '',
  secondReplidOffset: 0,
  backlogStart: 50,
  masterOffset: 100,
  backlogAllocated: true,
};
let steps = 0;
let badDecision = false;
let promoted = false;

export const continueInBacklog = () => {
  if (steps >= 4) return;
  if (psync(p, 'r1', 50) !== 'CONTINUE') badDecision = true;
  steps += 1;
};

export const offsetBeforeBacklog = () => {
  if (steps >= 4) return;
  if (psync(p, 'r1', 40) !== 'FULLRESYNC') badDecision = true;
  steps += 1;
};

export const promotePrimary = () => {
  if (steps >= 4 || promoted) return;
  p = promote(p, 'r2');
  promoted = true;
  steps += 1;
};

export const oldIdAfterPromotion = () => {
  if (steps >= 4 || !promoted) return;
  if (psync(p, 'r1', 100) !== 'CONTINUE') badDecision = true;
  steps += 1;
};

// Invariant: [Module 10 §1](../../../../modules/10-replication-and-sentinel.md#1-replication-mechanics) — PSYNC continues only when the offset lies inside the backlog and the replid matches (or replid2 within secondReplidOffset), and promotion keeps the old replid valid for replicas resuming up to that offset.
export const psyncPartialResyncBoundary = (): boolean => !badDecision;

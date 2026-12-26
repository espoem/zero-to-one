// Seeded-bug spec: the mutant IdempotencyStore ignores fingerprint conflicts, so idempotencyKeySemantics must fail (exit 12).
// Bounds: one idempotency key, two request fingerprints (body-A, body-B), one stored result, at most 5 actions per run. Unmodeled: TTL expiry, concurrent network delivery, owner-checked release, and database backing.
// Implementation: technologies/redis/examples/ts/lib/coordination.ts (IdempotencyStore).
import { IdempotencyStore } from './mutants/07-idempotency-bug.ts';

let store = new IdempotencyStore();
let steps = 0;
let begun = false;
let completed = false;
let badBegin = false;
let conflictMissed = false;
let replayMissed = false;

export const beginFirst = () => {
  if (steps >= 5 || begun) return;
  if (store.begin('pay-1', 'body-A') !== 'proceed') badBegin = true;
  begun = true;
  steps += 1;
};

export const beginSame = () => {
  if (steps >= 5 || !begun) return;
  const r = store.begin('pay-1', 'body-A');
  if (!completed && r !== 'in-progress') badBegin = true;
  if (completed && (typeof r !== 'object' || r.replay !== 'ok')) replayMissed = true;
  steps += 1;
};

export const beginDifferent = () => {
  if (steps >= 5 || !begun) return;
  if (store.begin('pay-1', 'body-B') !== 'conflict') conflictMissed = true;
  steps += 1;
};

export const completeFirst = () => {
  if (steps >= 5 || !begun) return;
  store.complete('pay-1', 'body-A', 'ok');
  completed = true;
  steps += 1;
};

/** The work surely had no effect, so the claim is released and a retry may start. */
export const abortFirst = () => {
  if (steps >= 5 || !begun || completed) return;
  store.abort('pay-1');
  begun = false;
  steps += 1;
};

// Invariant: [Module 07 §5](../../../../modules/07-coordination-rate-limits-locks-and-idempotency.md#5-idempotency-keys) — a first request proceeds, also again after its claim was released, a concurrent duplicate with the same body sees in-progress, a completed key replays its stored result, and reusing the key with a different request body is a conflict.
export const idempotencyKeySemantics = (): boolean => !badBegin && !conflictMissed && !replayMissed;

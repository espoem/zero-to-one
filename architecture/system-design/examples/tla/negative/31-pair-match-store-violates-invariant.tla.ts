// Seeded-bug spec: mutant violates pairMatchCreatesAtMostOneMatch with a seeded bug, so exit 12 is expected.
// Bounds: two users u1|u2, swipe like true|false including self-swipes, at most 4 swipes.
// Unmodeled: >2 users, candidate stacks, seen-item suppression, and concurrent cross-partition writes.
// Implementation: architecture/system-design/examples/lib/hello-interview-models.ts (PairMatchStore).
import { PairMatchStore } from './mutants/pair-match-store-bug.ts';

const store = new PairMatchStore();
let steps = 0;
let liked12 = false;
let liked21 = false;
let matched = false;
let violation = false;

export const swipe = (actor: 'u1' | 'u2', target: 'u1' | 'u2', like: boolean) => {
  if (steps >= 4) return;
  if (actor === target) {
    let threw = false;
    try {
      store.swipe(actor, target, like);
    } catch {
      threw = true;
    }
    if (!threw) violation = true;
    steps += 1;
    return;
  }
  if (!like) {
    const res = store.swipe(actor, target, false);
    if (res.matched) violation = true;
    steps += 1;
    return;
  }
  const alreadyMatched = matched;
  let shouldMatchNow = false;
  if (actor === 'u1') {
    if (liked21 && !matched) shouldMatchNow = true;
    liked12 = true;
  } else {
    if (liked12 && !matched) shouldMatchNow = true;
    liked21 = true;
  }
  const res = store.swipe(actor, target, true);
  if (res.matched !== shouldMatchNow) violation = true;
  if (shouldMatchNow) matched = true;
  const expectedCount = matched ? 1 : 0;
  if (store.matchCount() !== expectedCount) violation = true;
  if (alreadyMatched && res.matched) violation = true;
  steps += 1;
};

// Invariant: [Module 31 §2.1](../../../modules/31-canonical-designs-v-production-deltas.md#21-the-reciprocal-swipe-race)
// A mutual like creates exactly one match; repeated swipes never create a second match and self-swipes are rejected.
export const pairMatchCreatesAtMostOneMatch = (): boolean => {
  if (violation) return false;
  return store.matchCount() === (matched ? 1 : 0);
};

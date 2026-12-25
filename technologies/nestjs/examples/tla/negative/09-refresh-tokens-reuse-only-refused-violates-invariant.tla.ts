// Seeded-bug spec: the mutant differs in that a reuse is refused, but the family goes on (exit 12).
// Bounds: one family with at most three tokens; the owner and a thief refresh in any order, and the thief can copy the token of the owner at any moment. Unmodeled: the end of the lifetime, access tokens that are still valid after the family has ended, answers that get lost.
// Implementation: technologies/nestjs/examples/lib/09-refresh-tokens.ts (refresh).
import {
  newFamily,
  refresh,
  type TokenFamily,
} from './mutants/09-refresh-tokens-reuse-only-refused.ts';

let family: TokenFamily = newFamily;
let owner = 1;
// The number of the token that the thief has; 0 means none.
let thief = 0;
let usedTwice = false;
let renewedAfterReuse = false;
let reused = false;
let lastRenewed = 0;

export const steal = () => {
  thief = owner;
};

export const use = (who: 'owner' | 'thief') => {
  const token = who === 'owner' ? owner : thief;
  if (token === 0 || family.current === 3) return;
  const [next, result] = refresh(family, token);
  family = next;
  // A token that is not the newest one has been used before.
  if (token <= lastRenewed) {
    if (result === 'renewed') usedTwice = true;
    reused = true;
    return;
  }
  if (result !== 'renewed') return;
  if (reused) renewedAfterReuse = true;
  lastRenewed = token;
  if (who === 'owner') owner = token + 1;
  else thief = token + 1;
};

// Invariant: [Module 09 §4](../../../modules/09-authentication-and-authorization.md#4-access-and-refresh-tokens) — no token works twice.
export const tokensWorkOnce = (): boolean => !usedTwice;

// Invariant: [Module 09 §4](../../../modules/09-authentication-and-authorization.md#4-access-and-refresh-tokens) — after a reuse, neither the owner nor the thief gets new tokens.
export const reuseEndsTheFamily = (): boolean => !renewedAfterReuse;

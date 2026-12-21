// Seeded failure: imports the mutated implementation that exhibits the seeded bug.
// Bounds: 2 fixed uppercase breach hashes ('AAAAA' + 35 chars, 'BBBBB' + 35 chars),
// 1 breached probe and 1 unbreached probe; at most 3 steps.
// Unmodeled: SHA-1 hashing, network transport of the 5-hex prefix, upstream HIBP responses, and rate limits.
import { BreachedHashIndex } from './mutants/03-passwords-no-breach-match.ts';

const BREACHED_A = 'AAAAA0123456789012345678901234567890';
const BREACHED_B = 'BBBBB0123456789012345678901234567890';
const UNBREACHED = 'CCCCC0123456789012345678901234567890';

let index = new BreachedHashIndex();
let phase = 0;
let breachedDetected = false;
let safeAccepted = false;

export function loadBreachedDatabase(): void {
  if (phase !== 0) return;
  index.addHash(BREACHED_A);
  index.addHash(BREACHED_B);
  phase = 1;
}

export function checkKnownBreached(): void {
  if (phase !== 1) return;
  breachedDetected = index.containsHash(BREACHED_A);
  phase = 2;
}

export function checkUnknownPassword(): void {
  if (phase !== 2) return;
  safeAccepted = !index.containsHash(UNBREACHED);
  phase = 3;
}

// Invariant: [Module 03 §4](../../../modules/03-passwords-and-secrets-at-rest.md#4-breached-password-defense--k-anonymity)
// After the breached corpus loads, a stored breach hash is always detected through its 5-char
// prefix and an unbreached hash is never rejected.
export function kAnonymityDetectsBreachedOnly(): boolean {
  if (phase === 0) return !breachedDetected && !safeAccepted;
  const known = index.containsHash(BREACHED_A);
  const unknown = index.containsHash(UNBREACHED);
  if (!known || unknown) return false;
  if (phase >= 2 && !breachedDetected) return false;
  if (phase >= 3 && !safeAccepted) return false;
  return true;
}

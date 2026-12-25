// Seeded failure: imports the mutated implementation that exhibits the seeded bug.
// Bounds: 1 account that can authenticate at AAL2, at most 5 steps, at most 2 issued codes and
// at most 5 saved codes; each attempt presents no code, the oldest or the newest code of each kind.
// Unmodeled: wrong guesses and throttling, a remaining bound authenticator, code delivery,
// hashing, and concurrent database transactions (each recovery attempt is one atomic step).
import {
  AccountRecovery,
  ISSUED_CODE_MAX_AGE_MS,
} from './mutants/09-account-recovery-accepts-one-method.ts';

type Pick = 'none' | 'oldest' | 'newest';

let codeCount = 0;
let service = new AccountRecovery({
  newCode: () => {
    codeCount += 1;
    return `code-${codeCount}`;
  },
  seal: (code) => code,
  matches: (code, sealed) => code === sealed,
});
let savedCodes: string[] = [service.enroll('ada', 'aal2')];
let issuedCodes: string[] = [];
let now = 0;
let steps = 0;
let acceptedCodes: string[] = [];
let acceptedWithOneMethod = false;

function pickCode(codes: string[], pick: Pick): string | undefined {
  if (pick === 'none') return undefined;
  return pick === 'oldest' ? codes[0] : codes[codes.length - 1];
}

export function requestCode(): void {
  if (steps >= 5 || issuedCodes.length >= 2) return;
  steps += 1;
  const { delivery } = service.requestCode('ada', 'email', now);
  if (delivery !== null) issuedCodes = [...issuedCodes, delivery];
}

export function letIssuedCodeExpire(): void {
  if (steps >= 5 || now > 0) return;
  steps += 1;
  now = ISSUED_CODE_MAX_AGE_MS.email;
}

export function attemptRecovery(saved: Pick, issued: Pick): void {
  if (steps >= 5) return;
  steps += 1;
  const savedCode = pickCode(savedCodes, saved);
  const issuedCode = pickCode(issuedCodes, issued);
  const result = service.recover('ada', { savedCode, issuedCode }, now);
  if (!result.ok) return;
  if (savedCode === undefined || issuedCode === undefined) acceptedWithOneMethod = true;
  if (savedCode !== undefined) acceptedCodes = [...acceptedCodes, savedCode];
  if (issuedCode !== undefined) acceptedCodes = [...acceptedCodes, issuedCode];
  savedCodes = [...savedCodes, result.newSavedCode];
}

// Invariant: [Module 09 §6](../../../modules/09-passkeys-webauthn-and-mfa.md#account-recovery-the-second-sign-in-path)
// No recovery code, saved or issued, is accepted in more than one completed recovery.
export function everyCodeWorksOnce(): boolean {
  return new Set(acceptedCodes).size === acceptedCodes.length;
}

// Invariant: [Module 09 §6](../../../modules/09-passkeys-webauthn-and-mfa.md#account-recovery-the-second-sign-in-path)
// An account that can authenticate at AAL2 never recovers with one method alone.
export function twoMethodsAreRequired(): boolean {
  return !acceptedWithOneMethod;
}

// Seeded failure: imports the mutated implementation that exhibits the seeded bug.
// Bounds: 2 sessions ('session_abc', 'session_unknown'), 1 deterministic generated token,
// 1 tampered submission, at most 4 steps.
// Unmodeled: browser cookie storage, cross-origin transport, and CPU timing side channels.
import { CSRFTokenStore } from './mutants/05-sessions-trusts-unknown-session.ts';

const ISSUED = 'issued-token-0123456789abcdef0123456789abcdef0123456789abcdef0123456789ab';
let manager = new CSRFTokenStore(
  () => ISSUED,
  (a, b) => a === b,
);
let token = '';
let phase = 0;
let verified = false;
let tamperRejected = false;
let unknownRejected = false;

export function issueToken(): void {
  if (phase !== 0) return;
  token = manager.generateToken('session_abc');
  phase = 1;
}

export function verifyIssuedToken(): void {
  if (phase !== 1) return;
  verified = manager.verifyToken('session_abc', token);
  phase = 2;
}

export function rejectTamperedToken(): void {
  if (phase !== 2) return;
  tamperRejected = !manager.verifyToken('session_abc', 'tampered_token_1234');
  phase = 3;
}

export function rejectUnknownSession(): void {
  if (phase !== 3) return;
  unknownRejected = !manager.verifyToken('session_unknown', token);
  phase = 4;
}

// Invariant: [Module 05 §4](../../../modules/05-sessions-cookies-and-browser-security.md#4-cross-site-request-forgery-csrf--defensive-architecture)
// A synchronizer token verifies only for its bound session and only when the exact token matches;
// tampered tokens and unbound sessions are always rejected.
export function sessionBoundTokenVerification(): boolean {
  if (phase === 0) return true;
  if (!manager.verifyToken('session_abc', token)) return false;
  if (phase >= 2 && !verified) return false;
  if (phase >= 3 && !tamperRejected) return false;
  if (phase >= 4 && !unknownRejected) return false;
  return manager.verifyToken('session_unknown', token) === false;
}

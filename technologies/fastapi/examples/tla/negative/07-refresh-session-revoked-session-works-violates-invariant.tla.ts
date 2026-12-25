// Seeded-bug spec: the mutant differs in that it does not look whether the session has ended (exit 12).
// Bounds: one session; one owner and one thief who can copy the token of the owner; at most three exchanges with success; time 0 to 3; the grace time is 1. Unmodeled: the end of a session by age, how the token was stolen.
// Implementation: technologies/fastapi/examples/lib/07-refresh-session.ts (refresh).
import {
  newSession,
  refresh,
  type Session,
} from './mutants/07-refresh-session-revoked-session-works.ts';

const GRACE = 1;

let session: Session = newSession(0);
let now = 0;
let held: Record<string, number> = { owner: 1, thief: 0 };
let uses: { token: number; at: number }[] = [];
let workedAfterRevoke = false;

export const tick = () => {
  if (now < 3) now += 1;
};

export const steal = () => {
  held = { ...held, thief: held['owner'] ?? 0 };
};

export const exchange = (who: 'owner' | 'thief') => {
  const token = held[who] ?? 0;
  if (token === 0 || uses.length === 3) return;
  const wasRevoked = session.revoked;
  const result = refresh(session, token, now, GRACE);
  session = result.session;
  if (result.next === 'refused') return;
  if (wasRevoked) workedAfterRevoke = true;
  uses = [...uses, { token, at: now }];
  held = { ...held, [who]: result.next };
};

// Invariant: [Module 07 §4](../../../modules/07-authentication-and-scopes.md#4-short-tokens-and-their-renewal) — no token works at two moments that are further apart than the grace time.
export const oneUsePerToken = (): boolean =>
  uses.every((a) => uses.every((b) => a.token !== b.token || b.at - a.at <= GRACE));

// Invariant: [Module 07 §4](../../../modules/07-authentication-and-scopes.md#4-short-tokens-and-their-renewal) — after the end of a session none of its tokens works.
export const revokedMeansRevoked = (): boolean => !workedAfterRevoke;

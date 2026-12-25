// Seeded-bug spec: the mutant lets a new login change the user (exit 12).
// Bounds: times 0 to 5, a session limit of 2, one deletion of the user, logins as the same or another user. Unmodeled: tokens with an end of their own, several connections, clocks that differ and the messages of a login.
// Implementation: technologies/kafka/examples/lib/11-sasl-session.ts (SaslSession).
import { SaslSessionNewUser as SaslSession } from './mutants/11-sasl-session-new-user.ts';

const MAX_AGE = 2;

let now = 0;
let session = new SaslSession({ principal: 'anna', at: 0 }, MAX_AGE);
let deletedAt = -1;
let acceptedAt = 0;
let acceptedAs = 'anna';

export const tick = () => {
  if (now < 5) now += 1;
};

export const deleteUser = () => {
  if (deletedAt < 0) deletedAt = now;
};

export const loginAgain = (principal: 'a' | 'b') => {
  if (principal === 'a' && deletedAt >= 0) session.loginFailed();
  else session.loginAgain({ principal: principal === 'a' ? 'anna' : 'boris', at: now });
};

export const request = () => {
  if (!session.request(now)) return;
  acceptedAt = now;
  acceptedAs = session.principal;
};

// Invariant: [Module 11 §3](../../../modules/11-security.md#3-who-are-you) — a deleted user has no access later than the session limit after the deletion.
export const deletedUserIsOut = (): boolean => deletedAt < 0 || acceptedAt <= deletedAt + MAX_AGE;

// Invariant: [Module 11 §3](../../../modules/11-security.md#3-who-are-you) — a connection belongs to one user for its whole life.
export const userNeverChanges = (): boolean => acceptedAs === 'anna';

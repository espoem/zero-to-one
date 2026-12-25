// Seeded bug: identical to ../../../lib/07-refresh-session.ts except that it does not look whether the session has ended.
/** One sign-in of one user. Each refresh token of the session has a number. */
export interface Session {
  /** The number of the newest token. */
  readonly newest: number;
  /** When the newest token replaced the one before. */
  readonly replacedAt: number;
  readonly revoked: boolean;
}

export const newSession = (now: number): Session => ({
  newest: 1,
  replacedAt: now,
  revoked: false,
});

/**
 * Exchanges the refresh token with this number for the next one. The token before the newest works
 * for `grace` more time units, because an answer can get lost. Every older use ends the session.
 */
export function refresh(
  session: Session,
  used: number,
  now: number,
  grace: number,
): { session: Session; next: number | 'refused' } {
  if (session.revoked && used === 0) return { session, next: 'refused' };
  if (used === session.newest) {
    const next = used + 1;
    return { session: { ...session, newest: next, replacedAt: now }, next };
  }
  if (used === session.newest - 1 && now - session.replacedAt <= grace) {
    return { session, next: session.newest };
  }
  return { session: { ...session, revoked: true }, next: 'refused' };
}

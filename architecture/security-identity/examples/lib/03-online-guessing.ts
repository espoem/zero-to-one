/**
 * Module 03: decisions against online password guessing.
 * Pure functions over a failure count and over recent failures; the caller stores both.
 */

/** Upper bound for consecutive failures per authenticator (NIST SP 800-63B-4 §3.2.2). */
export const MAX_CONSECUTIVE_FAILURES = 100;
const FREE_FAILURES = 3;
const FIRST_WAIT_SECONDS = 30;
const LONGEST_WAIT_SECONDS = 3600;

export type GuessDecision =
  | { action: 'allow' }
  | { action: 'wait'; seconds: number }
  | { action: 'disable-authenticator' };

/** What must happen before the next attempt after `failures` consecutive failures. */
export function afterFailures(failures: number): GuessDecision {
  if (failures >= MAX_CONSECUTIVE_FAILURES) return { action: 'disable-authenticator' };
  if (failures < FREE_FAILURES) return { action: 'allow' };
  const seconds = Math.min(
    FIRST_WAIT_SECONDS * 2 ** (failures - FREE_FAILURES),
    LONGEST_WAIT_SECONDS,
  );
  return { action: 'wait', seconds };
}

export interface FailedSignIn {
  account: string;
  at: number;
}

/** Number of different accounts with a failed sign-in in the window that ends at `now`. */
export function accountsWithFailures(
  failures: FailedSignIn[],
  now: number,
  windowMs: number,
): number {
  const accounts = new Set<string>();
  for (const failure of failures) {
    if (failure.at > now - windowMs && failure.at <= now) accounts.add(failure.account);
  }
  return accounts.size;
}

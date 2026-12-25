export interface Breaker {
  mode: 'closed' | 'open' | 'probing';
  /** Failures in a row. */
  failures: number;
  /** While the breaker is open, no call may start before this time. */
  openUntil: number;
  /** Grows when the breaker opens and when a probe starts. Results of older calls do not count. */
  epoch: number;
}

export interface BreakerRules {
  maxFailures: number;
  pause: number;
}

export const closedBreaker: Breaker = { mode: 'closed', failures: 0, openUntil: 0, epoch: 1 };

/** May a call start now? If yes, the caller keeps `breaker.epoch` and gives it to `record`. */
export function allow(breaker: Breaker, now: number): { breaker: Breaker; allowed: boolean } {
  if (breaker.mode === 'closed') return { breaker, allowed: true };
  if (breaker.mode === 'probing' || now < breaker.openUntil) return { breaker, allowed: false };
  return { breaker: { ...breaker, mode: 'probing', epoch: breaker.epoch + 1 }, allowed: true };
}

export function record(
  breaker: Breaker,
  epoch: number,
  success: boolean,
  now: number,
  { maxFailures, pause }: BreakerRules,
): Breaker {
  if (epoch !== breaker.epoch) return breaker;
  if (success) return { ...breaker, mode: 'closed', failures: 0 };
  const failures = breaker.failures + 1;
  if (breaker.mode === 'closed' && failures < maxFailures) return { ...breaker, failures };
  return { mode: 'open', failures, openUntil: now + pause, epoch: epoch + 1 };
}

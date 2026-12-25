// Seeded bug: identical to ../../../lib/08-rate-limit.ts except that the burst is one request too large.
/** `interval` time units per request on average, and `burst` requests at once after a quiet time. */
export interface Rate {
  readonly interval: number;
  readonly burst: number;
}

/**
 * Decides about one request. `free` is the moment when everything used so far is paid back.
 * Returns the new moment and how long the client has to wait. A wait of 0 means yes.
 */
export function take(free: number, now: number, rate: Rate): { free: number; wait: number } {
  const start = Math.max(free, now);
  const wait = start - now - rate.burst * rate.interval;
  if (wait > 0) return { free, wait };
  return { free: start + rate.interval, wait: 0 };
}

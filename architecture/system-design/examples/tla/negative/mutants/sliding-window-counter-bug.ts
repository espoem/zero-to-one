// Faithful copy of Clock/FakeClock and SlidingWindowCounterLimiter
// from architecture/system-design/examples/lib/system-design-models.ts with one seeded bug:
// admission check uses estimated <= this.limit instead of estimated + 1 <= this.limit.
export interface Clock {
  now(): number;
}

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
}

export interface RateLimiter {
  allow(key: string): RateLimitDecision;
}

export class FakeClock implements Clock {
  private currentMs: number;

  constructor(initialMs = 0) {
    this.currentMs = initialMs;
  }

  now(): number {
    return this.currentMs;
  }

  advance(deltaMs: number): number {
    this.currentMs += deltaMs;
    return this.currentMs;
  }

  set(ms: number): void {
    this.currentMs = ms;
  }
}

export class SlidingWindowCounterLimiter implements RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly clock: Clock;
  private readonly state = new Map<
    string,
    { currentWindowId: number; currentCount: number; prevCount: number }
  >();

  constructor(limit: number, windowMs: number, clock: Clock) {
    if (limit <= 0 || windowMs <= 0) {
      throw new RangeError('limit and windowMs must be positive');
    }
    this.limit = limit;
    this.windowMs = windowMs;
    this.clock = clock;
  }

  allow(key: string): RateLimitDecision {
    const now = this.clock.now();
    const windowId = Math.floor(now / this.windowMs);
    const windowStart = windowId * this.windowMs;
    const elapsedInCurrent = now - windowStart;
    const prevWeight = (this.windowMs - elapsedInCurrent) / this.windowMs;

    let entry = this.state.get(key);
    if (!entry) {
      entry = { currentWindowId: windowId, currentCount: 0, prevCount: 0 };
    } else if (entry.currentWindowId !== windowId) {
      const gap = windowId - entry.currentWindowId;
      entry = {
        currentWindowId: windowId,
        currentCount: 0,
        prevCount: gap === 1 ? entry.currentCount : 0,
      };
    }

    const estimated = entry.prevCount * prevWeight + entry.currentCount;
    // Seeded bug: checks estimated <= limit instead of estimated + 1 <= limit.
    if (estimated <= this.limit) {
      entry.currentCount += 1;
      this.state.set(key, entry);
      return {
        allowed: true,
        remaining: Math.max(0, Math.floor(this.limit - (estimated + 1))),
        retryAfterMs: 0,
      };
    }

    this.state.set(key, entry);
    const excess = estimated + 1 - this.limit;
    const retryAfterMs =
      entry.prevCount > 0
        ? Math.ceil((excess / entry.prevCount) * this.windowMs)
        : Math.max(1, this.windowMs - elapsedInCurrent);
    return { allowed: false, remaining: 0, retryAfterMs };
  }
}

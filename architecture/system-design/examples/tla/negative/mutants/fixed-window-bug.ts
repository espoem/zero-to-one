// Faithful copy of Clock/FakeClock and FixedWindowLimiter from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: off-by-one check admits limit + 1 requests per window.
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

export class FixedWindowLimiter implements RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly clock: Clock;
  private readonly windows = new Map<string, { windowId: number; count: number }>();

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
    const existing = this.windows.get(key);
    const count = existing && existing.windowId === windowId ? existing.count : 0;

    // Seeded bug: uses <= instead of < so limit + 1 requests are admitted per window.
    if (count <= this.limit) {
      const nextCount = count + 1;
      this.windows.set(key, { windowId, count: nextCount });
      return { allowed: true, remaining: this.limit - nextCount, retryAfterMs: 0 };
    }

    const nextWindowStart = (windowId + 1) * this.windowMs;
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.max(0, nextWindowStart - now),
    };
  }
}

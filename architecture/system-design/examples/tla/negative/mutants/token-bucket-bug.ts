// Faithful copy of Clock/FakeClock and TokenBucketLimiter from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: token refill omits the capacity cap.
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

export class TokenBucketLimiter implements RateLimiter {
  private readonly capacity: number;
  private readonly refillRatePerMs: number;
  private readonly clock: Clock;
  private readonly buckets = new Map<string, { tokens: number; lastRefillMs: number }>();

  constructor(capacity: number, refillRatePerSec: number, clock: Clock) {
    if (capacity <= 0 || refillRatePerSec <= 0) {
      throw new RangeError('capacity and refillRatePerSec must be positive');
    }
    this.capacity = capacity;
    this.refillRatePerMs = refillRatePerSec / 1000;
    this.clock = clock;
  }

  allow(key: string): RateLimitDecision {
    const now = this.clock.now();
    const existing = this.buckets.get(key) ?? { tokens: this.capacity, lastRefillMs: now };
    const elapsed = Math.max(0, now - existing.lastRefillMs);
    // Seeded bug: refill is not capped at this.capacity.
    const refilled = existing.tokens + elapsed * this.refillRatePerMs;

    if (refilled >= 1) {
      const remaining = refilled - 1;
      this.buckets.set(key, { tokens: remaining, lastRefillMs: now });
      return { allowed: true, remaining: Math.floor(remaining), retryAfterMs: 0 };
    }

    this.buckets.set(key, { tokens: refilled, lastRefillMs: now });
    const missing = 1 - refilled;
    return {
      allowed: false,
      remaining: 0,
      retryAfterMs: Math.ceil(missing / this.refillRatePerMs),
    };
  }
}

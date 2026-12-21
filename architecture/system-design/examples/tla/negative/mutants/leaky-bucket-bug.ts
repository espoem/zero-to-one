// Faithful copy of Clock/FakeClock and LeakyBucketLimiter from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: off-by-one overflow check admits capacity + 1 requests.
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

export class LeakyBucketLimiter implements RateLimiter {
  private readonly capacity: number;
  private readonly leakRatePerSec: number;
  private readonly clock: Clock;
  private readonly buckets = new Map<string, { water: number; lastLeakMs: number }>();

  constructor(capacity: number, leakRatePerSec: number, clock: Clock) {
    if (capacity <= 0 || leakRatePerSec <= 0) {
      throw new RangeError('capacity and leakRatePerSec must be positive');
    }
    this.capacity = capacity;
    this.leakRatePerSec = leakRatePerSec;
    this.clock = clock;
  }

  allow(key: string): RateLimitDecision {
    const now = this.clock.now();
    const existing = this.buckets.get(key) ?? { water: 0, lastLeakMs: now };
    const elapsedSec = Math.max(0, now - existing.lastLeakMs) / 1000;
    const water = Math.max(0, existing.water - elapsedSec * this.leakRatePerSec);

    // Seeded bug: checks water <= capacity instead of water + 1 <= capacity.
    if (water <= this.capacity) {
      const nextWater = water + 1;
      this.buckets.set(key, { water: nextWater, lastLeakMs: now });
      return {
        allowed: true,
        remaining: Math.floor(this.capacity - nextWater),
        retryAfterMs: 0,
      };
    }

    this.buckets.set(key, { water, lastLeakMs: now });
    const retryAfterMs = Math.ceil(((water + 1 - this.capacity) / this.leakRatePerSec) * 1000);
    return {
      allowed: false,
      remaining: Math.floor(this.capacity - water),
      retryAfterMs,
    };
  }
}

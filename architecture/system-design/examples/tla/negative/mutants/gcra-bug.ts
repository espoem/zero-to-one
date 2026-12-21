// Faithful copy of Clock/FakeClock and GcraLimiter from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: tauScaled omits (burst - 1n) so GCRA admits burst + 1 requests immediately.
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

export class GcraLimiter implements RateLimiter {
  private readonly limit: bigint;
  private readonly periodMs: bigint;
  private readonly burst: bigint;
  private readonly clock: Clock;
  private readonly tatMap = new Map<string, bigint>();

  constructor(limit: number, periodMs: number, burst: number, clock: Clock) {
    if (limit <= 0 || periodMs <= 0 || burst < 1) {
      throw new RangeError('limit > 0, periodMs > 0, burst >= 1 required');
    }
    this.limit = BigInt(Math.trunc(limit));
    this.periodMs = BigInt(Math.trunc(periodMs));
    this.burst = BigInt(Math.trunc(burst));
    this.clock = clock;
  }

  allow(key: string): RateLimitDecision {
    const nowScaled = BigInt(Math.trunc(this.clock.now())) * this.limit;
    const tatScaled = this.tatMap.get(key) ?? nowScaled;
    // Seeded bug: uses burst instead of (burst - 1n), granting an extra burst slot.
    const tauScaled = this.burst * this.periodMs;
    const allowAtScaled = tatScaled - tauScaled;

    if (nowScaled < allowAtScaled) {
      const waitScaled = allowAtScaled - nowScaled;
      const retryAfterMs = Number((waitScaled + this.limit - 1n) / this.limit);
      return { allowed: false, remaining: 0, retryAfterMs };
    }

    const baseTat = nowScaled > tatScaled ? nowScaled : tatScaled;
    const newTat = baseTat + this.periodMs;
    this.tatMap.set(key, newTat);

    const headroom = nowScaled + tauScaled - newTat;
    const remaining = headroom < 0n ? 0 : Number(headroom / this.periodMs) + 1;
    return { allowed: true, remaining, retryAfterMs: 0 };
  }
}

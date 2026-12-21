// Seeded-bug mutant of KeyVaultThrottleBucket: bypasses throttling.
export class KeyVaultThrottleBucketBug {
  limit: number;
  windowMs: number;
  events: { atMs: number; weight: number }[] = [];

  constructor(options?: { limit?: number; windowMs?: number }) {
    this.limit = options !== undefined && options.limit !== undefined ? options.limit : 2_000;
    this.windowMs =
      options !== undefined && options.windowMs !== undefined ? options.windowMs : 10_000;
  }

  consume(
    weight = 1,
    nowMs = 0,
  ): {
    allowed: boolean;
    status: number;
    code?: string;
    remaining: number;
    retryAfterSeconds: number;
  } {
    const kept: { atMs: number; weight: number }[] = [];
    let used = 0;
    for (let i = 0; i < this.events.length; i += 1) {
      const e = this.events[i]!;
      if (nowMs - e.atMs < this.windowMs) {
        kept.push(e);
        used += e.weight;
      }
    }
    this.events = kept;
    // Seeded bug: the throttling branch is unreachable, so every consume is accepted.
    if (used + weight > this.limit && weight < 0) {
      let waitMs = this.windowMs;
      if (this.events.length > 0) {
        const oldest = this.events[0]!;
        const candidate = oldest.atMs + this.windowMs - nowMs;
        waitMs = candidate > 1 ? candidate : 1;
      }
      let remaining = this.limit - used;
      if (remaining < 0) remaining = 0;
      return {
        allowed: false,
        status: 429,
        code: 'Throttled',
        remaining,
        retryAfterSeconds: Math.ceil(waitMs / 1000),
      };
    }
    this.events.push({ atMs: nowMs, weight });
    return {
      allowed: true,
      status: 200,
      remaining: this.limit - (used + weight),
      retryAfterSeconds: 0,
    };
  }
}

// Seeded-bug mutant of ApimLlmTokenLimiter: bypasses token rejection.
export class ApimLlmTokenLimiterBug {
  tokensPerMinute: number;
  buckets: { counterKey: string; tokens: number; lastRefillMs: number }[] = [];

  constructor(tokensPerMinute: number) {
    if (tokensPerMinute <= 0) {
      throw new Error('tokensPerMinute must be positive');
    }
    this.tokensPerMinute = tokensPerMinute;
  }

  consume(
    counterKey: string,
    requestedTokens: number,
    nowMs: number,
  ): { allowed: boolean; status: number; remainingTokens: number; retryAfterSeconds: number } {
    let index = -1;
    for (let i = 0; i < this.buckets.length; i += 1) {
      if (this.buckets[i]!.counterKey === counterKey) index = i;
    }
    let tokens = this.tokensPerMinute;
    let lastRefillMs = nowMs;
    if (index !== -1) {
      tokens = this.buckets[index]!.tokens;
      lastRefillMs = this.buckets[index]!.lastRefillMs;
    }
    let elapsedMs = nowMs - lastRefillMs;
    if (elapsedMs < 0) elapsedMs = 0;
    let refilled = tokens + (elapsedMs / 60_000) * this.tokensPerMinute;
    if (refilled > this.tokensPerMinute) refilled = this.tokensPerMinute;
    // Seeded bug: the rejection branch is unreachable, so all requests are granted.
    if (requestedTokens > refilled && requestedTokens < 0) {
      if (index === -1) {
        this.buckets.push({ counterKey, tokens: refilled, lastRefillMs: nowMs });
      } else {
        this.buckets[index]!.tokens = refilled;
        this.buckets[index]!.lastRefillMs = nowMs;
      }
      const deficit = requestedTokens - refilled;
      let retryAfterSeconds = Math.ceil(deficit / (this.tokensPerMinute / 60));
      if (retryAfterSeconds < 1) retryAfterSeconds = 1;
      return {
        allowed: false,
        status: 429,
        remainingTokens: Math.floor(refilled),
        retryAfterSeconds,
      };
    }
    const remaining = refilled - requestedTokens;
    if (index === -1) {
      this.buckets.push({ counterKey, tokens: remaining, lastRefillMs: nowMs });
    } else {
      this.buckets[index]!.tokens = remaining;
      this.buckets[index]!.lastRefillMs = nowMs;
    }
    return {
      allowed: true,
      status: 200,
      remainingTokens: Math.floor(remaining),
      retryAfterSeconds: 0,
    };
  }
}

// Seeded bug: a failed half-open probe does not reopen the circuit.
// Resilience primitives for module 08: a per-key token bucket and a closed/open/half-open circuit breaker.
// No Node built-ins, so bounded model checks can import this file directly.

/** Token bucket per key. Invariant: 0 <= tokens <= capacity; tokens refill linearly with time. */
export class TokenBucket {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();
  private readonly capacity: number;
  private readonly refillPerMs: number;
  private readonly now: () => number;
  constructor(
    capacity: number,
    refillPerSecond: number,
    now: () => number = () => performance.now(),
  ) {
    this.capacity = capacity;
    this.refillPerMs = refillPerSecond / 1000;
    this.now = now;
  }
  tokensFor(key: string): number {
    return this.buckets.get(key)?.tokens ?? this.capacity;
  }
  take(key: string): { ok: boolean; retryAfterMs: number } {
    const t = this.now();
    const b = this.buckets.get(key) ?? { tokens: this.capacity, at: t };
    b.tokens = Math.min(this.capacity, b.tokens + (t - b.at) * this.refillPerMs);
    b.at = t;
    this.buckets.set(key, b);
    if (b.tokens >= 1) {
      b.tokens -= 1;
      return { ok: true, retryAfterMs: 0 };
    }
    return { ok: false, retryAfterMs: Math.ceil((1 - b.tokens) / this.refillPerMs) };
  }
}

/** Closed → open → half-open circuit breaker with an injectable clock. */
export class CircuitBreaker {
  private state: 'closed' | 'open' | 'half-open' = 'closed';
  private failures = 0;
  private openedAt = 0;
  private probing = false;
  private readonly threshold: number;
  private readonly coolDownMs: number;
  private readonly now: () => number;
  constructor(threshold: number, coolDownMs: number, now: () => number = () => performance.now()) {
    this.threshold = threshold;
    this.coolDownMs = coolDownMs;
    this.now = now;
  }
  get current() {
    return this.state;
  }
  async call<T>(fn: () => Promise<T>): Promise<T> {
    const open = () => Object.assign(new Error('circuit open'), { code: 'E_CIRCUIT_OPEN' });
    if (this.state === 'open') {
      if (this.now() - this.openedAt < this.coolDownMs) throw open();
      this.state = 'half-open';
    }
    if (this.state === 'half-open') {
      if (this.probing) throw open();
      this.probing = true;
    }
    try {
      const result = await fn();
      this.failures = 0;
      this.state = 'closed';
      return result;
    } catch (err) {
      this.failures++;
      if (this.state !== 'half-open' && this.failures >= this.threshold) {
        this.state = 'open';
        this.openedAt = this.now();
      }
      throw err;
    } finally {
      this.probing = false;
    }
  }
}

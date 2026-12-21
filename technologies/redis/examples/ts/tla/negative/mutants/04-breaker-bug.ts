// Faithful copy of BreakerState and CircuitBreaker from technologies/redis/examples/ts/lib/cachepatterns.ts
// with one seeded bug: allow() in half-open no longer rejects concurrent probes while a probe is in flight.
export type BreakerState = 'closed' | 'open' | 'half-open';

export class CircuitBreaker {
  state: BreakerState = 'closed';
  private failures = 0;
  private openedAt = 0;
  private probing = false;
  private readonly threshold: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  constructor(threshold: number, cooldownMs: number, now: () => number) {
    if (threshold < 1) throw new RangeError('threshold must be at least 1');
    this.threshold = threshold;
    this.cooldownMs = cooldownMs;
    this.now = now;
  }
  allow(): boolean {
    if (this.state === 'closed') return true;
    if (this.state === 'open') {
      if (this.now() - this.openedAt < this.cooldownMs) return false;
      this.state = 'half-open';
      this.probing = false;
    }
    this.probing = true;
    return true;
  }
  success(): void {
    this.failures = 0;
    this.state = 'closed';
    this.probing = false;
  }
  failure(): void {
    this.probing = false;
    if (this.state === 'half-open' || ++this.failures >= this.threshold) {
      this.state = 'open';
      this.openedAt = this.now();
    }
  }
}

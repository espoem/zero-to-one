// Faithful copy of SlidingLog from technologies/redis/examples/ts/lib/coordination.ts
// with one seeded bug: expired timestamps are never pruned from the log.
export class SlidingLog {
  private log: number[] = [];
  private readonly limit: number;
  private readonly window: number;
  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.window = windowMs;
  }
  allow(now: number): boolean {
    // seeded bug: old entries are never filtered out
    if (this.log.length >= this.limit) return false;
    this.log.push(now);
    return true;
  }
}

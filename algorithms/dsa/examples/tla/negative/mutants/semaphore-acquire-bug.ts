// Seeded bug for the TLA-ts invariant check: tryAcquire grants a permit when none is available, driving the count negative.
// Copied from ../../../lib/14-concurrency-and-interview.ts; only the marked defect differs.
export class CountingSemaphore {
  private available: number;
  private readonly maxPermits: number;

  /**
   * Bounded counting semaphore. `initialPermits = 0, maxPermits = 1` models a
   * binary signalling semaphore where a pre-wait signal is retained as a credit;
   * `new CountingSemaphore(N)` models a pool of N permits. Releasing past the
   * bound throws instead of silently over-posting. Blocking waits, FIFO
   * fairness, and recursive locks are prose-level claims not modelled here.
   */
  constructor(initialPermits: number, maxPermits: number = initialPermits) {
    if (!Number.isInteger(initialPermits) || initialPermits < 0) {
      throw new RangeError('initialPermits must be a non-negative integer');
    }
    if (!Number.isInteger(maxPermits) || maxPermits < initialPermits) {
      throw new RangeError('maxPermits must be an integer >= initialPermits');
    }
    this.available = initialPermits;
    this.maxPermits = maxPermits;
  }

  tryAcquire(): boolean {
    this.available -= 1;
    return true;
  }

  release(): void {
    if (this.available >= this.maxPermits) {
      throw new Error('semaphore over-release');
    }
    this.available += 1;
  }

  get permits(): number {
    return this.available;
  }
}

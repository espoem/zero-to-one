interface Sample {
  readonly start: number;
  last: number;
  bytes: number;
}

/** Measures the byte rate of one group of clients and says how long they must wait. */
export class QuotaMeter {
  private readonly quota: number;
  private readonly count: number;
  private readonly length: number;
  private samples: Sample[] = [];

  /** `quota` in bytes per second; `count` samples of `length` milliseconds, as `quota.window.num`. */
  constructor(quota: number, count = 11, length = 1000) {
    this.quota = quota;
    this.count = count;
    this.length = length;
  }

  /** Counts a request and returns the delay in milliseconds. 0 means no throttling. */
  record(bytes: number, now: number): number {
    const current = this.samples.at(-1);
    if (current === undefined || now - current.start >= this.length) {
      this.samples.push({ start: now, last: now, bytes });
      // One sample more than needed, because the oldest may lie only partly in the window.
      if (this.samples.length > this.count + 1) this.samples.shift();
    } else {
      current.last = now;
      current.bytes += bytes;
    }
    this.samples = this.samples.filter(({ last }) => now - last < this.count * this.length);

    const window = this.window(now);
    const rate = this.samples.reduce((sum, sample) => sum + sample.bytes, 0) / (window / 1000);
    return rate > this.quota ? Math.round(((rate - this.quota) / this.quota) * window) : 0;
  }

  /** A new client counts as if it had been silent before, so a short burst is allowed. */
  private window(now: number): number {
    const elapsed = now - this.samples[0]!.start;
    const missing = Math.max(0, this.count - 1 - Math.floor(elapsed / this.length));
    return Math.max(elapsed + missing * this.length, 1);
  }
}

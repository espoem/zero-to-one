export type Decision =
  | { readonly allowed: true }
  | { readonly allowed: false; readonly retryAfter: number };

/** Counts requests in fixed windows, like `INCREX key EX … ENX UBOUND limit`. */
export class FixedWindow {
  private count = 0;
  private endsAt = 0;
  private readonly limit: number;
  private readonly length: number;

  constructor(limit: number, length: number) {
    this.limit = limit;
    this.length = length;
  }

  request(now: number): Decision {
    if (now >= this.endsAt) {
      this.count = 0;
      this.endsAt = now + this.length;
    }
    if (this.count >= this.limit) return { allowed: false, retryAfter: this.endsAt - now };
    this.count += 1;
    return { allowed: true };
  }
}

/**
 * The generic cell rate algorithm. It allows one request per `interval` on average and up to
 * `burst` at once, and it stores one number.
 */
export class Gcra {
  /** The theoretical arrival time: when the bucket would be empty again. */
  private arrival = 0;
  private readonly interval: number;
  private readonly burst: number;

  constructor(interval: number, burst: number) {
    this.interval = interval;
    this.burst = burst;
  }

  request(now: number): Decision {
    const next = Math.max(this.arrival, now) + this.interval;
    const allowedAt = next - this.interval * this.burst;
    if (now < allowedAt) return { allowed: false, retryAfter: allowedAt - now };
    this.arrival = next;
    return { allowed: true };
  }
}

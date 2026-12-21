export class AimdSimulator {
  cwnd: number;
  ssthresh: number;
  readonly mss: number;

  constructor(initialCwnd = 10, ssthresh = 64, mss = 1) {
    this.cwnd = initialCwnd;
    this.ssthresh = ssthresh;
    this.mss = mss;
  }

  onAck(): void {
    if (this.cwnd < this.ssthresh) {
      // Slow Start: +1 MSS per ACK
      this.cwnd += this.mss;
    } else {
      // Congestion Avoidance: +1/cwnd MSS per ACK (increases by 1 MSS per RTT)
      this.cwnd += (this.mss * this.mss) / this.cwnd;
    }
  }

  onPacketLoss(): void {
    this.ssthresh = Math.max(2 * this.mss, Math.floor(this.cwnd / 2));
    this.cwnd = this.ssthresh;
  }
}

/**
 * RFC 9438 CUBIC Congestion Window Model
 */
export class CubicModel {
  readonly C: number;
  readonly beta: number;
  wMax: number;
  K: number;

  constructor(wMax: number, C = 0.4, beta = 0.7) {
    this.C = C;
    this.beta = beta;
    this.wMax = wMax;
    // K = cbrt(wMax * (1 - beta) / C)
    this.K = Math.cbrt((this.wMax * (1 - this.beta)) / this.C);
  }

  computeWindow(tSeconds: number): number {
    const diff = tSeconds - this.K;
    return this.C * Math.pow(diff, 3) + this.wMax;
  }
}

/**
 * Token Bucket rate limiter / traffic shaper (Module 07 §7).
 * Refills continuously at refillRatePerSec up to capacity; each allowed
 * transmission consumes cost tokens. Max allowed in interval T is capacity + rate * T.
 */
export class TokenBucket {
  readonly capacity: number;
  readonly refillRatePerSec: number;
  private tokens: number;
  private lastRefillMs: number;

  constructor(capacity: number, refillRatePerSec: number, initialNowMs = 0) {
    if (capacity <= 0) throw new Error(`Invalid token bucket capacity: ${capacity}`);
    if (refillRatePerSec <= 0) {
      throw new Error(`Invalid token bucket refill rate: ${refillRatePerSec}`);
    }
    this.capacity = capacity;
    this.refillRatePerSec = refillRatePerSec;
    this.tokens = capacity;
    this.lastRefillMs = initialNowMs;
  }

  allow(nowMs: number, cost = 1): boolean {
    if (nowMs < this.lastRefillMs) throw new Error('Token bucket clock must be monotonic');
    if (cost <= 0) throw new Error(`Invalid token cost: ${cost}`);
    const elapsedSec = (nowMs - this.lastRefillMs) / 1000;
    this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.refillRatePerSec);
    this.lastRefillMs = nowMs;
    if (this.tokens >= cost) {
      this.tokens -= cost;
      return true;
    }
    return false;
  }

  availableTokens(): number {
    return this.tokens;
  }
}

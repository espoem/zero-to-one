// Dependency-free core extracted from kv-store-models.ts so tla-ts can load it without node:crypto.
function erfc(x: number): number {
  const z = Math.abs(x);
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? r : 2 - r;
}

/**
 * Hayashibara et al. (SRDS 2004) Phi Accrual Failure Detector:
 *   phi(t_now) = -log10(P_later(t_now - t_last))
 */
export class PhiAccrualDetector {
  private readonly intervals: number[] = [];
  private readonly maxWindow: number;
  private readonly minStdDevMs: number;
  private lastHeartbeatMs: number | undefined;

  constructor(options?: { maxWindow?: number; minStdDevMs?: number }) {
    this.maxWindow = options?.maxWindow ?? 200;
    this.minStdDevMs = options?.minStdDevMs ?? 50;
  }

  get sampleCount(): number {
    return this.intervals.length;
  }

  heartbeat(timestampMs: number): void {
    if (this.lastHeartbeatMs !== undefined) {
      const delta = timestampMs - this.lastHeartbeatMs;
      if (delta >= 0) {
        this.intervals.push(delta);
        if (this.intervals.length > this.maxWindow) {
          this.intervals.shift();
        }
      }
    }
    this.lastHeartbeatMs = timestampMs;
  }

  phi(nowMs: number): number {
    if (this.lastHeartbeatMs === undefined || this.intervals.length < 2) {
      return 0;
    }
    const elapsed = Math.max(0, nowMs - this.lastHeartbeatMs);
    const mean = this.intervals.reduce((sum, x) => sum + x, 0) / this.intervals.length;
    const variance =
      this.intervals.reduce((sum, x) => sum + (x - mean) ** 2, 0) / this.intervals.length;
    const stdDev = Math.max(this.minStdDevMs, Math.sqrt(variance));
    // Normal survival function P(X > elapsed) = 0.5 * erfc((elapsed - mean) / (stdDev * sqrt(2)))
    const pLater = 0.5 * erfc((elapsed - mean) / (stdDev * Math.SQRT2));
    if (pLater <= Number.MIN_VALUE) {
      return 300;
    }
    return -Math.log10(pLater);
  }
}

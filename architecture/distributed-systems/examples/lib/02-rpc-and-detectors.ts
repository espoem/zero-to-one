/**
 * Server-side Idempotency Deduplication Table.
 */
export interface DedupeRecord<T> {
  seqNum: number;
  status: 'IN_FLIGHT' | 'COMPLETED';
  response?: T;
}

export class IdempotentRpcServer<Req, Res> {
  private readonly clientTables = new Map<string, Map<number, DedupeRecord<Res>>>();
  private executionCount = 0;
  private readonly handler: (req: Req) => Res;

  constructor(handler: (req: Req) => Res) {
    this.handler = handler;
  }

  execute(clientId: string, seqNum: number, req: Req): { res: Res; replayed: boolean } {
    let table = this.clientTables.get(clientId);
    if (!table) {
      table = new Map();
      this.clientTables.set(clientId, table);
    }

    const record = table.get(seqNum);
    if (record) {
      if (record.status === 'COMPLETED' && record.response !== undefined) {
        return { res: record.response, replayed: true };
      }
      throw new Error(`RPC ${clientId}:${seqNum} is currently in flight`);
    }

    // Register IN_FLIGHT
    table.set(seqNum, { seqNum, status: 'IN_FLIGHT' });
    this.executionCount++;
    const res = this.handler(req);
    table.set(seqNum, { seqNum, status: 'COMPLETED', response: res });
    return { res, replayed: false };
  }

  get totalExecutions(): number {
    return this.executionCount;
  }
}

/**
 * Exponential backoff with Full Jitter and Decorrelated Jitter.
 */
export function fullJitterBackoff(
  attempt: number,
  baseMs = 100,
  capMs = 5000,
  randomFn = Math.random,
): number {
  const maxWait = Math.min(capMs, baseMs * Math.pow(2, attempt));
  return Math.floor(randomFn() * maxWait);
}

export function decorrelatedJitterBackoff(
  prevSleepMs: number,
  baseMs = 100,
  capMs = 5000,
  randomFn = Math.random,
): number {
  const ceiling = Math.min(capMs, prevSleepMs * 3);
  const sleep = baseMs + randomFn() * (ceiling - baseMs);
  return Math.floor(Math.min(capMs, sleep));
}

/**
 * Simplified Phi-Accrual Failure Detector.
 * Phi = -log10(P_later(delta_t))
 */
export class PhiAccrualFailureDetector {
  private readonly intervals: number[] = [];
  private lastHeartbeat: number | null = null;
  private readonly windowSize: number;

  constructor(windowSize = 20) {
    this.windowSize = windowSize;
  }

  heartbeat(timestampMs: number): void {
    if (this.lastHeartbeat !== null) {
      const delta = timestampMs - this.lastHeartbeat;
      this.intervals.push(delta);
      if (this.intervals.length > this.windowSize) {
        this.intervals.shift();
      }
    }
    this.lastHeartbeat = timestampMs;
  }

  phi(nowMs: number): number {
    if (this.lastHeartbeat === null || this.intervals.length < 2) {
      return 0; // Not enough samples
    }

    const delta = nowMs - this.lastHeartbeat;
    // Compute mean and standard deviation of heartbeat intervals
    let sum = 0;
    for (const d of this.intervals) sum += d;
    const mean = sum / this.intervals.length;

    let varSum = 0;
    for (const d of this.intervals) varSum += Math.pow(d - mean, 2);
    const variance = varSum / this.intervals.length;
    const stdDev = Math.max(10, Math.sqrt(variance)); // Floor avoids division by zero or extreme sensitivity

    // Standard normal distribution tail P(X >= delta)
    const z = (delta - mean) / stdDev;
    if (z <= 0) return 0; // Heartbeat is on time or earlier than mean

    // For large z, calculate -log10(P) directly to avoid underflow
    if (z > 8) {
      const log10P = -((z * z) / 2) * Math.LOG10E - Math.log10(z * Math.sqrt(2 * Math.PI));
      return Math.min(16, -log10P);
    }

    // Standard rational approximation for normal upper tail
    const t = 1.0 / (1.0 + 0.2316419 * z);
    const poly =
      t *
      (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
    const pLater = (1.0 / Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * z * z) * poly;
    const phi = -Math.log10(Math.max(1e-16, pLater));
    return Math.min(16, phi);
  }
}

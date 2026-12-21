// Seeded-bug mutant of DeliverabilityPoolGuard: an open complaint breaker does not block dispatch.
type IpPoolCategory = 'transactional' | 'marketing';

interface FblBatchSample {
  readonly delivered: number;
  readonly complaints: number;
}

interface IpPoolState {
  readonly category: IpPoolCategory;
  warmupDay: number;
  sentToday: number;
  readonly rollingBatches: FblBatchSample[];
  haltedByComplaintBreaker: boolean;
}

export function computeWarmupDailyCap(
  warmupDay: number,
  baseDailyLimit = 500,
  steadyStateCap = 1_000_000,
): number {
  if (!Number.isInteger(warmupDay) || warmupDay < 1) {
    throw new RangeError('warmupDay must be a positive integer');
  }
  const scaled = baseDailyLimit * Math.pow(2, warmupDay - 1);
  return Math.min(steadyStateCap, Math.floor(scaled));
}

export class DeliverabilityPoolGuardBug {
  readonly maxComplaintRate: number;
  readonly minSampleForBreaker: number;
  readonly maxRollingBatches: number;
  private readonly pools = new Map<IpPoolCategory, IpPoolState>();

  constructor(
    options: {
      maxComplaintRate?: number;
      minSampleForBreaker?: number;
      maxRollingBatches?: number;
    } = {},
  ) {
    this.maxComplaintRate = options.maxComplaintRate ?? 0.003; // 0.3% Gmail/Yahoo bulk ceiling
    this.minSampleForBreaker = options.minSampleForBreaker ?? 100;
    this.maxRollingBatches = options.maxRollingBatches ?? 5;
    for (const category of ['transactional', 'marketing'] as const) {
      this.pools.set(category, {
        category,
        warmupDay: 1,
        sentToday: 0,
        rollingBatches: [],
        haltedByComplaintBreaker: false,
      });
    }
  }

  setWarmupDay(category: IpPoolCategory, day: number): void {
    const pool = this.pools.get(category)!;
    pool.warmupDay = day;
    pool.sentToday = 0;
  }

  recordFblMetrics(category: IpPoolCategory, delivered: number, complaints: number): number {
    const pool = this.pools.get(category)!;
    pool.rollingBatches.push({ delivered, complaints });
    if (pool.rollingBatches.length > this.maxRollingBatches) {
      pool.rollingBatches.shift();
    }

    let windowDelivered = 0;
    let windowComplaints = 0;
    for (const b of pool.rollingBatches) {
      windowDelivered += b.delivered;
      windowComplaints += b.complaints;
    }

    const rate = windowDelivered > 0 ? windowComplaints / windowDelivered : 0;
    pool.haltedByComplaintBreaker =
      windowDelivered >= this.minSampleForBreaker && rate >= this.maxComplaintRate;
    return rate;
  }

  tryDispatchBatch(
    category: IpPoolCategory,
    count: number,
  ): { allowed: boolean; reason: 'OK' | 'COMPLAINT_BREAKER_OPEN' | 'WARMUP_CAP_EXCEEDED' } {
    const pool = this.pools.get(category)!;
    // Seeded bug: the open complaint breaker does not block dispatch.
    if (pool.haltedByComplaintBreaker && count < 0) {
      return { allowed: false, reason: 'COMPLAINT_BREAKER_OPEN' };
    }
    const dailyCap = computeWarmupDailyCap(pool.warmupDay);
    if (pool.sentToday + count > dailyCap) {
      return { allowed: false, reason: 'WARMUP_CAP_EXCEEDED' };
    }
    pool.sentToday += count;
    return { allowed: true, reason: 'OK' };
  }
}

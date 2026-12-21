// Dependency-free core extracted from email-models.ts so tla-ts can load it without node:crypto.
// email-models.ts injects the SHA-256 hasher by subclassing ContentAddressedAttachmentStore.
interface AttachmentBlob {
  readonly sha256: string;
  readonly byteSize: number;
  readonly mimeType: string;
  refCount: number;
}

/**
 * Content-Addressed Attachment Store (CAS) keying binary blobs by `SHA-256` digest
 * with reference-counted garbage collection across `(userId, emailId, filename)` links.
 */
export class ContentAddressedAttachmentStore {
  private readonly blobs = new Map<string, AttachmentBlob>();
  private readonly messageRefs = new Map<string, string>(); // `${userId}:${emailId}:${filename}` -> sha256
  private readonly digest: (content: string | Uint8Array) => string;

  constructor(
    digest: (content: string | Uint8Array) => string = (content) =>
      typeof content === 'string' ? `key:${content}` : `key:${Array.from(content).join(',')}`,
  ) {
    this.digest = digest;
  }

  putAttachment(params: {
    userId: string;
    emailId: string;
    filename: string;
    content: string | Uint8Array;
    mimeType: string;
  }): { sha256: string; deduplicated: boolean; refCount: number } {
    const refKey = `${params.userId}:${params.emailId}:${params.filename}`;
    const sha256 = this.digest(params.content);

    // Idempotent retry if the exact same user message attachment link already points to this sha256
    const existingSha = this.messageRefs.get(refKey);
    if (existingSha === sha256) {
      const blob = this.blobs.get(sha256)!;
      return { sha256, deduplicated: true, refCount: blob.refCount };
    }

    // Overwrite safety: if `(userId, emailId, filename)` previously referenced a different blob
    // (e.g. user replaced an attachment on a draft), release the old blob reference first!
    if (existingSha !== undefined) {
      this.deleteAttachmentRef({
        userId: params.userId,
        emailId: params.emailId,
        filename: params.filename,
      });
    }

    const byteSize =
      typeof params.content === 'string'
        ? new TextEncoder().encode(params.content).length
        : params.content.byteLength;

    let blob = this.blobs.get(sha256);
    let deduplicated = false;
    if (blob) {
      blob.refCount += 1;
      deduplicated = true;
    } else {
      blob = { sha256, byteSize, mimeType: params.mimeType, refCount: 1 };
      this.blobs.set(sha256, blob);
    }

    this.messageRefs.set(refKey, sha256);
    return { sha256, deduplicated, refCount: blob.refCount };
  }

  deleteAttachmentRef(params: { userId: string; emailId: string; filename: string }): {
    reclaimedBlob: boolean;
    remainingRefs: number;
  } {
    const refKey = `${params.userId}:${params.emailId}:${params.filename}`;
    const sha256 = this.messageRefs.get(refKey);
    if (!sha256) {
      return { reclaimedBlob: false, remainingRefs: 0 };
    }

    this.messageRefs.delete(refKey);
    const blob = this.blobs.get(sha256);
    if (!blob) {
      return { reclaimedBlob: false, remainingRefs: 0 };
    }

    blob.refCount -= 1;
    if (blob.refCount <= 0) {
      this.blobs.delete(sha256);
      return { reclaimedBlob: true, remainingRefs: 0 };
    }
    return { reclaimedBlob: false, remainingRefs: blob.refCount };
  }

  get physicalBlobCount(): number {
    return this.blobs.size;
  }

  get totalPhysicalBytes(): number {
    let sum = 0;
    for (const blob of this.blobs.values()) {
      sum += blob.byteSize;
    }
    return sum;
  }
}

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

/**
 * Computes the maximum daily emails permitted for a dedicated IP on `warmupDay` (1..42)
 * using an exponential warm-up schedule (`baseDailyLimit * 2^(day - 1)` clamped to `steadyStateCap`).
 */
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

/**
 * Outbound deliverability controller isolating `transactional` (2FA, password resets) and
 * `marketing` IP pools, enforcing IP warm-up daily caps and evaluating a rolling sliding
 * window of ISP Feedback Loop (FBL) batches against the 0.3% (0.003) bulk-sender threshold.
 */
export class DeliverabilityPoolGuard {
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
    if (pool.haltedByComplaintBreaker) {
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

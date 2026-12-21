/**
 * Seeded-bug mutant of CloudStorageBucketModel: setRetentionPolicy no longer blocks reducing retention on a locked bucket.
 */

export interface StorageObjectMetadata {
  generation: number;
  sizeBytes: number;
  md5Hash: string;
  createdAt: number;
  retentionExpiresAt?: number;
}

export class CloudStorageBucketModelBug {
  public readonly name: string;
  public readonly uniformBucketLevelAccess: boolean;
  public retentionPeriodSeconds?: number;
  public isBucketLocked: boolean = false;
  private objects: Map<string, StorageObjectMetadata> = new Map();
  private generationCounter: number = 1000;

  constructor(name: string, uniformBucketLevelAccess: boolean = true) {
    this.name = name;
    this.uniformBucketLevelAccess = uniformBucketLevelAccess;
  }

  public setRetentionPolicy(seconds: number): void {
    // Seeded bug: the Bucket Lock reduction guard is removed.
    this.retentionPeriodSeconds = seconds;
  }

  public lockBucket(): void {
    if (!this.retentionPeriodSeconds || this.retentionPeriodSeconds <= 0) {
      throw new Error('Cannot lock a bucket without an existing retention policy');
    }
    this.isBucketLocked = true;
  }

  public putObject(
    name: string,
    sizeBytes: number,
    md5Hash: string,
    nowMs: number = Date.now(),
  ): StorageObjectMetadata {
    this.generationCounter++;
    const meta: StorageObjectMetadata = {
      generation: this.generationCounter,
      sizeBytes,
      md5Hash,
      createdAt: nowMs,
      retentionExpiresAt: this.retentionPeriodSeconds
        ? nowMs + this.retentionPeriodSeconds * 1000
        : undefined,
    };

    this.objects.set(name, meta);
    return meta;
  }

  public getObject(name: string): StorageObjectMetadata | undefined {
    return this.objects.get(name);
  }

  public deleteObject(name: string, nowMs: number = Date.now()): boolean {
    const existing = this.objects.get(name);
    if (!existing) return false;

    if (existing.retentionExpiresAt && nowMs < existing.retentionExpiresAt) {
      throw new Error(
        `Object Retention Violation: Object ${name} is protected by retention until ${new Date(
          existing.retentionExpiresAt,
        ).toISOString()}`,
      );
    }

    this.objects.delete(name);
    return true;
  }
}

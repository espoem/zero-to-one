// Dependency-free core extracted from scaling-models.ts so tla-ts can load it without node:crypto.
export interface ReplicaWriteEvent {
  lsn: number;
  key: string;
  value: string;
  appliedAtMs: number;
}

/**
 * Minimal deterministic Primary + Async Read Replica model proving:
 * 1. Naive immediate read from an async replica after a write returns stale data when elapsed < lagMs.
 * 2. LSN-pinned routing (read-your-writes) routes to primary or waits until replica_lsn >= minLsn.
 */
export class PrimaryReplicaCluster {
  private primaryState = new Map<string, string>();
  private replicaState = new Map<string, string>();
  private primaryLsn = 0;
  private replicaLsn = 0;
  private walQueue: ReplicaWriteEvent[] = [];
  private nowMs = 0;
  private readonly replicationLagMs: number;

  constructor(replicationLagMs: number) {
    if (replicationLagMs < 0) {
      throw new RangeError('replicationLagMs must be >= 0');
    }
    this.replicationLagMs = replicationLagMs;
  }

  advanceClock(deltaMs: number): void {
    if (deltaMs < 0) {
      throw new RangeError('clock cannot move backwards');
    }
    this.nowMs += deltaMs;
    this.flushEligibleWal();
  }

  write(key: string, value: string): { lsn: number } {
    this.primaryLsn++;
    this.primaryState.set(key, value);
    this.walQueue.push({
      lsn: this.primaryLsn,
      key,
      value,
      appliedAtMs: this.nowMs + this.replicationLagMs,
    });
    return { lsn: this.primaryLsn };
  }

  readNaiveReplica(key: string): {
    value: string | undefined;
    servedBy: 'replica';
    replicaLsn: number;
  } {
    this.flushEligibleWal();
    return {
      value: this.replicaState.get(key),
      servedBy: 'replica',
      replicaLsn: this.replicaLsn,
    };
  }

  readWithLsnPin(
    key: string,
    minLsn: number,
  ): { value: string | undefined; servedBy: 'primary' | 'replica'; observedLsn: number } {
    this.flushEligibleWal();
    if (this.replicaLsn >= minLsn) {
      return {
        value: this.replicaState.get(key),
        servedBy: 'replica',
        observedLsn: this.replicaLsn,
      };
    }
    return {
      value: this.primaryState.get(key),
      servedBy: 'primary',
      observedLsn: this.primaryLsn,
    };
  }

  private flushEligibleWal(): void {
    while (this.walQueue.length > 0) {
      const next = this.walQueue[0];
      if (!next || next.appliedAtMs > this.nowMs) {
        break;
      }
      this.walQueue.shift();
      this.replicaState.set(next.key, next.value);
      this.replicaLsn = next.lsn;
    }
  }
}

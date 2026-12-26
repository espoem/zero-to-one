// Faithful copy of StateLockError, S3BackendLockManager from technologies/terraform/examples/ts/lib/terraform-model.ts
// with one seeded bug: a forced unlock ignores the ID of the lock.
import type { LockInfo, StateV4 } from '../../../lib/terraform-model.ts';

export class StateLockError extends Error {
  readonly lockInfo: LockInfo;
  constructor(lockInfo: LockInfo) {
    super(
      `Error acquiring the state lock: State is currently locked by operation '${lockInfo.Operation}' by '${lockInfo.Who}' (Lock ID: ${lockInfo.ID})`,
    );
    this.lockInfo = lockInfo;
    this.name = 'StateLockError';
  }
}

export class S3BackendLockManager {
  private activeLock: LockInfo | null = null;
  private stateStorage = new Map<string, StateV4>();

  acquireLock(info: LockInfo): void {
    if (this.activeLock !== null) {
      throw new StateLockError(this.activeLock);
    }
    this.activeLock = { ...info };
  }

  releaseLock(lockId: string): void {
    if (!this.activeLock) return;
    if (this.activeLock.ID !== lockId) {
      throw new Error(`Cannot release lock '${lockId}': active lock is '${this.activeLock.ID}'`);
    }
    this.activeLock = null;
  }

  forceUnlock(lockId: string): void {
    // Unconditional release (gotcha: leads to concurrent write races!)
    void lockId;
    this.activeLock = null;
  }

  isLocked(): boolean {
    return this.activeLock !== null;
  }

  getActiveLock(): LockInfo | null {
    return this.activeLock ? { ...this.activeLock } : null;
  }

  /**
   * CAS write to state: serial must match expected serial or increment monotonically.
   */
  writeState(key: string, state: StateV4, expectedSerial: number): void {
    const existing = this.stateStorage.get(key);
    if (existing) {
      if (existing.lineage !== state.lineage) {
        throw new Error(
          `State lineage mismatch: expected ${existing.lineage}, got ${state.lineage}`,
        );
      }
      if (existing.serial !== expectedSerial) {
        throw new Error(
          `CAS violation: expected serial ${expectedSerial}, current state serial is ${existing.serial}`,
        );
      }
    }
    this.stateStorage.set(key, JSON.parse(JSON.stringify(state)));
  }

  readState(key: string): StateV4 | undefined {
    const val = this.stateStorage.get(key);
    return val ? JSON.parse(JSON.stringify(val)) : undefined;
  }
}

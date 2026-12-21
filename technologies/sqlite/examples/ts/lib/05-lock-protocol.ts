// Pure state machine for SQLite's rollback-journal file locks (Module 05 §2, https://www.sqlite.org/lockingv3.html).
// Each connection holds one of the five lock states; transitions are checked against the compatibility matrix.
export type LockState = 'UNLOCKED' | 'SHARED' | 'RESERVED' | 'PENDING' | 'EXCLUSIVE';

export interface LockHolder {
  id: string;
  state: LockState;
}

export type LockResult = 'OK' | 'BUSY' | 'WAIT';

export class RollbackLockManager {
  holders: LockHolder[] = [];
  deadlockReturned = false;

  constructor(ids: readonly string[] = ['a', 'b']) {
    for (let i = 0; i < ids.length; i += 1) {
      this.holders.push({ id: ids[i]!, state: 'UNLOCKED' });
    }
  }

  indexOf(id: string): number {
    for (let i = 0; i < this.holders.length; i += 1) {
      if (this.holders[i]!.id === id) return i;
    }
    return -1;
  }

  stateOf(id: string): LockState {
    const i = this.indexOf(id);
    if (i < 0) return 'UNLOCKED';
    return this.holders[i]!.state;
  }

  setState(id: string, state: LockState): void {
    const i = this.indexOf(id);
    if (i >= 0) this.holders[i]!.state = state;
  }

  private othersIn(id: string, states: readonly LockState[]): boolean {
    for (let i = 0; i < this.holders.length; i += 1) {
      const h = this.holders[i]!;
      if (h.id === id) continue;
      for (let j = 0; j < states.length; j += 1) {
        if (h.state === states[j]) return true;
      }
    }
    return false;
  }

  /** Acquire SHARED for a read (first read of a transaction). */
  acquireShared(id: string): LockResult {
    const state = this.stateOf(id);
    if (state === 'UNLOCKED') {
      if (this.othersIn(id, ['PENDING', 'EXCLUSIVE'])) return 'BUSY';
      this.setState(id, 'SHARED');
    }
    return 'OK';
  }

  /** Acquire RESERVED (BEGIN IMMEDIATE or first write) on top of SHARED/UNLOCKED. */
  acquireReserved(id: string): LockResult {
    const state = this.stateOf(id);
    if (state === 'RESERVED' || state === 'PENDING' || state === 'EXCLUSIVE') return 'OK';
    if (this.othersIn(id, ['RESERVED', 'PENDING', 'EXCLUSIVE'])) {
      // A holder of SHARED that asks for RESERVED while another holds it can never succeed:
      // the other writer is waiting for this connection's SHARED lock to drain.
      if (state === 'SHARED') this.deadlockReturned = true;
      return 'BUSY';
    }
    this.setState(id, 'RESERVED');
    return 'OK';
  }

  /** Request EXCLUSIVE at commit: become PENDING while other SHARED readers exist, else EXCLUSIVE. */
  acquireExclusive(id: string): LockResult {
    const state = this.stateOf(id);
    if (state !== 'RESERVED' && state !== 'PENDING') return 'BUSY';
    let others = false;
    for (let i = 0; i < this.holders.length; i += 1) {
      const h = this.holders[i]!;
      if (h.id !== id && h.state !== 'UNLOCKED') others = true;
    }
    if (others) {
      this.setState(id, 'PENDING');
      return 'WAIT';
    }
    this.setState(id, 'EXCLUSIVE');
    return 'OK';
  }

  /** Release all locks (end of transaction or rollback). */
  release(id: string): void {
    this.setState(id, 'UNLOCKED');
  }

  /** Invariant: at most one writer beyond SHARED, and EXCLUSIVE never coexists with any other lock. */
  singleWriter(): boolean {
    let reservedLike = 0;
    let exclusive = 0;
    let nonUnlocked = 0;
    for (let i = 0; i < this.holders.length; i += 1) {
      const state = this.holders[i]!.state;
      if (state !== 'UNLOCKED') {
        nonUnlocked += 1;
        if (state === 'RESERVED') reservedLike += 1;
        if (state === 'PENDING') reservedLike += 1;
        if (state === 'EXCLUSIVE') {
          exclusive += 1;
          reservedLike += 1;
        }
      }
    }
    if (exclusive > 0 && nonUnlocked > 1) return false;
    return reservedLike <= 1;
  }
}

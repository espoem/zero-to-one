// Seeded bug: request() inverts the lock conflict check, granting conflicting locks concurrently.
export interface Snapshot {
  xmin: number;
  xmax: number;
  activeXids: readonly number[];
}

export interface TupleHeader {
  xmin: number;
  xmax: number;
  committedXids: readonly number[];
}

/**
 * Evaluates MVCC tuple visibility against a snapshot (simplified committed/in-progress model
 * matching Module 08 §3: Snapshot = (XMIN, XMAX, xip[])).
 */
export function isTupleVisible(tuple: TupleHeader, snap: Snapshot): boolean {
  const isCommitted = (xid: number) => tuple.committedXids.includes(xid);
  const inSnapshot = (xid: number) =>
    xid >= snap.xmin && (xid >= snap.xmax || snap.activeXids.includes(xid));

  if (tuple.xmin === 0) return false;
  if (inSnapshot(tuple.xmin) || !isCommitted(tuple.xmin)) return false;

  if (tuple.xmax === 0) return true;
  if (inSnapshot(tuple.xmax) || !isCommitted(tuple.xmax)) return true;
  return false;
}

export type TableLockMode =
  | 'ACCESS_SHARE'
  | 'ROW_SHARE'
  | 'ROW_EXCLUSIVE'
  | 'SHARE_UPDATE_EXCLUSIVE'
  | 'SHARE'
  | 'SHARE_ROW_EXCLUSIVE'
  | 'EXCLUSIVE'
  | 'ACCESS_EXCLUSIVE';

const LOCK_INDEX: Record<TableLockMode, number> = {
  ACCESS_SHARE: 0,
  ROW_SHARE: 1,
  ROW_EXCLUSIVE: 2,
  SHARE_UPDATE_EXCLUSIVE: 3,
  SHARE: 4,
  SHARE_ROW_EXCLUSIVE: 5,
  EXCLUSIVE: 6,
  ACCESS_EXCLUSIVE: 7,
};

// Exact 8x8 conflict matrix from PostgreSQL docs / Module 08 §4.
// 1 indicates conflict; 0 indicates compatible.
const CONFLICT_MATRIX: readonly (readonly number[])[] = [
  [0, 0, 0, 0, 0, 0, 0, 1], // ACCESS_SHARE
  [0, 0, 0, 0, 0, 0, 1, 1], // ROW_SHARE
  [0, 0, 0, 0, 1, 1, 1, 1], // ROW_EXCLUSIVE
  [0, 0, 0, 1, 1, 1, 1, 1], // SHARE_UPDATE_EXCLUSIVE
  [0, 0, 1, 1, 0, 1, 1, 1], // SHARE
  [0, 0, 1, 1, 1, 1, 1, 1], // SHARE_ROW_EXCLUSIVE
  [0, 1, 1, 1, 1, 1, 1, 1], // EXCLUSIVE
  [1, 1, 1, 1, 1, 1, 1, 1], // ACCESS_EXCLUSIVE
];

export function locksConflict(a: TableLockMode, b: TableLockMode): boolean {
  return CONFLICT_MATRIX[LOCK_INDEX[a]]![LOCK_INDEX[b]] === 1;
}

export interface LockEntry {
  owner: string;
  mode: TableLockMode;
  granted: boolean;
}

/**
 * FIFO table lock queue modeling PostgreSQL's head-of-line blocking behavior.
 * An incoming request waits if it conflicts with ANY granted lock OR ANY earlier waiting lock.
 */
export class TableLockQueueBug {
  entries: LockEntry[] = [];

  request(owner: string, mode: TableLockMode): 'GRANTED' | 'WAITING' {
    for (const existing of this.entries) {
      if (existing.owner === owner) return existing.granted ? 'GRANTED' : 'WAITING';
    }

    let mustWait = false;
    for (const existing of this.entries) {
      if (!locksConflict(mode, existing.mode)) {
        mustWait = true;
        break;
      }
    }

    this.entries.push({ owner, mode, granted: !mustWait });
    return mustWait ? 'WAITING' : 'GRANTED';
  }

  releaseOrTimeout(owner: string): boolean {
    const nextEntries: LockEntry[] = [];
    let removed = false;
    for (const entry of this.entries) {
      if (entry.owner === owner) {
        removed = true;
        continue;
      }
      nextEntries.push(entry);
    }
    this.entries = nextEntries;
    if (removed) this.promoteWaiters();
    return removed;
  }

  private promoteWaiters(): void {
    // Walk FIFO queue strictly in arrival order; stop promoting past any waiter
    // that conflicts with granted locks or earlier still-waiting locks.
    for (let i = 0; i < this.entries.length; i += 1) {
      const candidate = this.entries[i]!;
      if (candidate.granted) continue;

      let blocked = false;
      for (let j = 0; j < i; j += 1) {
        const earlier = this.entries[j]!;
        if (locksConflict(candidate.mode, earlier.mode)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) {
        candidate.granted = true;
      }
    }
  }

  hasConflictingGrants(): boolean {
    for (let i = 0; i < this.entries.length; i += 1) {
      const a = this.entries[i]!;
      if (!a.granted) continue;
      for (let j = i + 1; j < this.entries.length; j += 1) {
        const b = this.entries[j]!;
        if (!b.granted) continue;
        if (locksConflict(a.mode, b.mode)) return true;
      }
    }
    return false;
  }
}

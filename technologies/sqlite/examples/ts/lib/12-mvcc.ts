// Optimistic row-conflict detection for Turso-style MVCC (Module 12 §3.2).
export interface ConcurrentWrite {
  tx: string;
  row: string;
}

/**
 * Two concurrent transactions that write the same row conflict; disjoint row sets both commit.
 * Invariant: a conflict is reported iff the intersection of the two write sets is non-empty.
 */
export function mvccConflict(
  a: readonly ConcurrentWrite[],
  b: readonly ConcurrentWrite[],
): boolean {
  for (const wa of a) {
    for (const wb of b) {
      if (wa.tx !== wb.tx && wa.row === wb.row) return true;
    }
  }
  return false;
}

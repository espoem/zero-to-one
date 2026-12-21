// Seeded-bug negative spec: skipping xmin visibility checks leaks concurrent uncommitted post-snapshot writes (expected exit 12).
// Bounds: 1 fixed row ('a'), seed transaction plus at most 2 concurrent transactions (T1, T2), at most 4 steps. Unmodeled: predicate phantom scans, garbage collection/VACUUM of dead versions, crash recovery, and read-only optimizations.
// Implementation: architecture/data-systems/examples/lib/05-mvcc-transaction-manager.ts (MVCCTransactionManager).
import { MVCCTransactionManager } from './mutants/05-mvcc-transaction-manager.ts';

let mvcc = new MVCCTransactionManager<number>();
let initialized = false;
let t1Id = 0;
let t2Id = 0;
let t1Snap: { txnId: number; activeTxnIds: Set<number> } | null = null;
let t2Snap: { txnId: number; activeTxnIds: Set<number> } | null = null;
let steps = 0;

export const init = () => {
  if (initialized) return;
  const t0 = mvcc.beginTransaction();
  mvcc.insert(t0, 'a', 1);
  mvcc.commit(t0.txnId);
  t1Snap = mvcc.beginTransaction();
  t1Id = t1Snap.txnId;
  t2Snap = mvcc.beginTransaction();
  t2Id = t2Snap.txnId;
  initialized = true;
  steps += 1;
};

export const commitT1 = () => {
  if (!initialized || steps >= 4 || !mvcc.activeTxns.has(t1Id)) return;
  mvcc.commit(t1Id);
  steps += 1;
};

export const updateT2 = () => {
  if (!initialized || steps >= 4 || t2Snap === null || !mvcc.activeTxns.has(t2Id)) return;
  const row = mvcc.get(t2Snap, 'a');
  if (row === null) return;
  if (row.xmax !== null && (mvcc.activeTxns.has(row.xmax) || mvcc.committedTxns.has(row.xmax))) {
    return;
  }
  mvcc.update(t2Snap, 'a', 2);
  steps += 1;
};

export const updateT1 = () => {
  if (!initialized || steps >= 4 || t1Snap === null || !mvcc.activeTxns.has(t1Id)) return;
  const row = mvcc.get(t1Snap, 'a');
  if (row === null) return;
  if (row.xmax !== null && (mvcc.activeTxns.has(row.xmax) || mvcc.committedTxns.has(row.xmax))) {
    return;
  }
  mvcc.update(t1Snap, 'a', 3);
  steps += 1;
};

// Invariant: [Module 05 §4](../../../modules/05-transactions-acid-and-isolation-levels.md#2-multi-version-concurrency-control-mvcc-and-snapshot-isolation) — snapshot reads remain isolated from concurrent uncommitted or post-snapshot writes, and active/committed transaction sets stay disjoint.
export const mvccSnapshotConsistent = (): boolean => {
  for (const txn of mvcc.activeTxns) {
    if (mvcc.committedTxns.has(txn)) return false;
  }
  if (!initialized || t1Snap === null) return true;
  const seen = mvcc.get(t1Snap, 'a');
  if (seen === null) return false;
  if (mvcc.activeTxns.has(t1Id) && seen.data === 2) return false;
  return true;
};

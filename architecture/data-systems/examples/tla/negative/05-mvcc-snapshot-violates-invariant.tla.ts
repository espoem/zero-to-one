// Seeded-bug negative spec: skipping xmin visibility checks leaks concurrent uncommitted post-snapshot writes (expected exit 12).
// Bounds: 1 fixed row ('a'), seed transaction, 2 concurrent transactions (T1, T2) that commit or abort, one later reader (T3), at most 6 steps. Unmodeled: predicate phantom scans, garbage collection/VACUUM of dead versions, crash recovery, and read-only optimizations.
// Implementation: architecture/data-systems/examples/lib/mvcc-transaction-manager.ts (MVCCTransactionManager).
import { MVCCTransactionManager } from './mutants/mvcc-transaction-manager.ts';

let mvcc = new MVCCTransactionManager<number>();
let initialized = false;
let t1Id = 0;
let t2Id = 0;
let t1Snap: { txnId: number; activeTxnIds: Set<number> } | null = null;
let t2Snap: { txnId: number; activeTxnIds: Set<number> } | null = null;
let t3Snap: { txnId: number; activeTxnIds: Set<number> } | null = null;
let committedValue = 1;
let expectedByT3 = 1;
let t1Wrote = false;
let t2Wrote = false;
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
  if (!initialized || steps >= 6 || !mvcc.activeTxns.has(t1Id)) return;
  mvcc.commit(t1Id);
  if (t1Wrote) committedValue = 3;
  steps += 1;
};

export const abortT1 = () => {
  if (!initialized || steps >= 6 || !mvcc.activeTxns.has(t1Id)) return;
  mvcc.abort(t1Id);
  steps += 1;
};

export const commitT2 = () => {
  if (!initialized || steps >= 6 || !mvcc.activeTxns.has(t2Id)) return;
  mvcc.commit(t2Id);
  if (t2Wrote) committedValue = 2;
  steps += 1;
};

export const beginT3 = () => {
  if (!initialized || steps >= 6 || t3Snap !== null) return;
  t3Snap = mvcc.beginTransaction();
  expectedByT3 = committedValue;
  steps += 1;
};

export const updateT2 = () => {
  if (!initialized || steps >= 6 || t2Snap === null || !mvcc.activeTxns.has(t2Id)) return;
  const row = mvcc.get(t2Snap, 'a');
  if (row === null) return;
  if (row.xmax !== null && (mvcc.activeTxns.has(row.xmax) || mvcc.committedTxns.has(row.xmax))) {
    return;
  }
  mvcc.update(t2Snap, 'a', 2);
  t2Wrote = true;
  steps += 1;
};

export const updateT1 = () => {
  if (!initialized || steps >= 6 || t1Snap === null || !mvcc.activeTxns.has(t1Id)) return;
  const row = mvcc.get(t1Snap, 'a');
  if (row === null) return;
  if (row.xmax !== null && (mvcc.activeTxns.has(row.xmax) || mvcc.committedTxns.has(row.xmax))) {
    return;
  }
  mvcc.update(t1Snap, 'a', 3);
  t1Wrote = true;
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

// Invariant: [Module 05 §4](../../../modules/05-transactions-acid-and-isolation-levels.md#2-multi-version-concurrency-control-mvcc-and-snapshot-isolation) — a transaction reads the value that was committed when it began, never one of an aborted or later transaction.
export const readerSeesCommittedValue = (): boolean =>
  t3Snap === null || mvcc.get(t3Snap, 'a')?.data === expectedByT3;

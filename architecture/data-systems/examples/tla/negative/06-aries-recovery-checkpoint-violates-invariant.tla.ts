// Seeded-bug spec: a transaction that was open at the checkpoint is not rolled back (exit 12).
// Bounds: transactions 1 and 2 with one page each (10 and 20), values 0 and 10 or 20, one checkpoint at any time, a flush of a page at any time, at most 2 recoveries.
// Unmodeled: several updates in a transaction, two transactions on one page, full page images for torn pages, log truncation, and a crash in the middle of a recovery.
// Implementation: architecture/data-systems/examples/lib/aries-wal-recovery.ts (ARIESRecoveryEngine).
import { ARIESRecoveryEngine } from './mutants/aries-checkpoint-without-table.ts';

type Txn = 1 | 2;

let engine = new ARIESRecoveryEngine();
let phase: Record<Txn, 'new' | 'open' | 'updated' | 'committed'> = { 1: 'new', 2: 'new' };
let lastLsn: Record<Txn, number> = { 1: 0, 2: 0 };
let checkpointed = false;
let recoveries = 0;

const pageOf = (txn: Txn): number => txn * 10;

export const advance = (txn: Txn) => {
  if (recoveries > 0) return;
  if (phase[txn] === 'new') {
    lastLsn[txn] = engine.appendLog(txn, 'BEGIN', 0).lsn;
    phase[txn] = 'open';
  } else if (phase[txn] === 'open') {
    const change = { pageId: pageOf(txn), beforeVal: 0, afterVal: pageOf(txn) };
    lastLsn[txn] = engine.appendLog(txn, 'UPDATE', lastLsn[txn], change).lsn;
    phase[txn] = 'updated';
  } else if (phase[txn] === 'updated') {
    engine.appendLog(txn, 'COMMIT', lastLsn[txn]);
    phase[txn] = 'committed';
  }
};

/** The buffer pool may write a page before the commit (steal). */
export const flush = (txn: Txn) => {
  if (recoveries > 0 || phase[txn] !== 'updated') return;
  engine.diskPages.set(pageOf(txn), { value: pageOf(txn), pageLsn: lastLsn[txn] });
};

export const checkpoint = () => {
  if (checkpointed) return;
  engine.checkpoint();
  checkpointed = true;
};

export const recover = () => {
  if (recoveries >= 2) return;
  engine.recover();
  recoveries += 1;
};

const recovered = (txn: Txn): boolean =>
  (engine.diskPages.get(pageOf(txn))?.value ?? 0) ===
  (phase[txn] === 'committed' ? pageOf(txn) : 0);

// Invariant: [Module 06 §3](../../../modules/06-durability-wal-and-crash-recovery.md#3-the-undo-pass-rolling-back-loser-transactions) — after each recovery, the page of a committed transaction has its value, and the page of an open one has the old value, wherever the checkpoint was.
export const ariesRecoveryIdempotent = (): boolean =>
  recoveries === 0 || (recovered(1) && recovered(2));

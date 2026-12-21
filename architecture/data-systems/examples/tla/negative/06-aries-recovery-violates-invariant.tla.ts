// Seeded-bug negative spec: omitting beforeVal restore in Undo leaves loser page dirty after recovery (expected exit 12).
// Bounds: 2 transactions (T1 committed, T2 loser), 2 pages (10, 20), before/after values in {0, 10, 20}, at most 2 recovery invocations. Unmodeled: fuzzy checkpoints spanning concurrent writers, full page images for torn pages, and log truncation.
// Implementation: architecture/data-systems/examples/lib/06-aries-wal-recovery.ts (ARIESRecoveryEngine).
import { ARIESRecoveryEngine } from './mutants/06-aries-wal-recovery.ts';

let engine = new ARIESRecoveryEngine();
let seeded = false;
let recoveries = 0;

export const seedCrash = (t2Flushed: 0 | 1) => {
  if (seeded) return;
  const l1 = engine.appendLog(1, 'BEGIN', 0);
  const l2 = engine.appendLog(1, 'UPDATE', l1.lsn, { pageId: 10, beforeVal: 0, afterVal: 10 });
  engine.diskPages.set(10, { value: 10, pageLsn: l2.lsn });
  engine.appendLog(1, 'COMMIT', l2.lsn);

  const l4 = engine.appendLog(2, 'BEGIN', 0);
  const l5 = engine.appendLog(2, 'UPDATE', l4.lsn, { pageId: 20, beforeVal: 0, afterVal: 20 });
  if (t2Flushed === 1) {
    engine.diskPages.set(20, { value: 20, pageLsn: l5.lsn });
  }
  seeded = true;
};

export const runRecovery = () => {
  if (!seeded || recoveries >= 2) return;
  engine.recover();
  recoveries += 1;
};

// Invariant: [Module 06 §3](../../../modules/06-durability-wal-and-crash-recovery.md#3-the-undo-pass-rolling-back-loser-transactions) — after recovery, committed page 10 retains 10, loser page 20 is rolled back to 0, and repeated recovery is idempotent.
export const ariesRecoveryIdempotent = (): boolean => {
  if (!seeded || recoveries === 0) return true;
  const p10 = engine.diskPages.get(10);
  const p20 = engine.diskPages.get(20);
  if (!p10 || p10.value !== 10) return false;
  if (!p20 || p20.value !== 0) return false;
  return true;
};

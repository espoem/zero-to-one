// Seeded-bug spec: DoubleEntryLedger commits unbalanced entries, so ledgerBalancedAndIdempotent must fail (exit 12).
// Bounds: entryIds e1|e2, accounts a|b, debit 10|20, credit 0|10|20, at most 3 steps.
// Unmodeled: multi-currency FX conversion, >2 postings per journal, floating-point inputs, and persistent audit logs.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (DoubleEntryLedger).
import { DoubleEntryLedger } from './mutants/double-entry-ledger-bug.ts';

let ledger = new DoubleEntryLedger();
let steps = 0;
let committedCount = 0;
let seenE1 = false;
let seenE2 = false;
let violation = false;

export const post = (entryId: 'e1' | 'e2', debitMinor: 10 | 20, creditMinor: 0 | 10 | 20) => {
  if (steps >= 3) return;
  const beforeDebits = ledger.totalDebits();
  const beforeCredits = ledger.totalCredits();
  const beforeCount = ledger.getJournals().length;
  const already = entryId === 'e1' ? seenE1 : seenE2;
  let threw = false;
  try {
    ledger.postJournalEntry(entryId, [
      { accountId: 'a', side: 'DEBIT', amountMinor: debitMinor },
      { accountId: 'b', side: 'CREDIT', amountMinor: creditMinor },
    ]);
  } catch {
    threw = true;
    if (already) violation = true;
    if (debitMinor === creditMinor && creditMinor > 0) violation = true;
    if (
      ledger.totalDebits() !== beforeDebits ||
      ledger.totalCredits() !== beforeCredits ||
      ledger.getJournals().length !== beforeCount
    ) {
      violation = true;
    }
  }
  if (!threw) {
    if (already) {
      if (ledger.getJournals().length !== beforeCount) violation = true;
    } else {
      if (creditMinor <= 0 || debitMinor !== creditMinor) violation = true;
      committedCount += 1;
      if (entryId === 'e1') seenE1 = true;
      if (entryId === 'e2') seenE2 = true;
    }
  }
  steps += 1;
};

// Invariant: [Module 10 §2.2](../../../modules/10-contention-inventory-and-financial-correctness.md#22-double-entry-accounting-ledger)
// Every committed journal balances debits and credits, total ledger net sum is zero,
// rejected entries never mutate state, and duplicate entryIds are idempotent.
export const ledgerBalancedAndIdempotent = (): boolean => {
  if (violation) return false;
  if (ledger.totalDebits() !== ledger.totalCredits()) return false;
  if (ledger.netLedgerSum() !== 0) return false;
  return ledger.getJournals().length === committedCount;
};

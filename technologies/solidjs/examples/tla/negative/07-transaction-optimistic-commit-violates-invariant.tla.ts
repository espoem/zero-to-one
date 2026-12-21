// Seeded-bug negative spec (expected exit 12).
// Bounds: values in {1, 2, 3}; at most 4 actions over begin/writePlain/writeOptimistic/settle; settle flag in {0, 1}; committed starts at 0.
// Unmodeled: multiple concurrent entangled transactions, microtask flushes, store proxies, until predicates, effect scheduling.
// Implementation: technologies/solidjs/examples/lib/07-transaction.ts (TransactionRunner).
import { TransactionRunner } from './mutants/07-transaction-optimistic-commit.ts';

const tx = new TransactionRunner();
let steps = 0;
let committedAtBegin = 0;
let plainHistory: number[] = [];

export const begin = () => {
  if (steps >= 4) return;
  if (!tx.open) committedAtBegin = tx.committed;
  tx.begin();
  steps += 1;
};

export const writePlain = (value: 1 | 2 | 3) => {
  if (steps >= 4) return;
  if (tx.open) plainHistory = [...plainHistory, value];
  tx.writePlain(value);
  steps += 1;
};

export const writeOptimistic = (value: 1 | 2 | 3) => {
  if (steps >= 4) return;
  tx.writeOptimistic(value);
  steps += 1;
};

export const settle = (ok: 0 | 1) => {
  if (steps >= 4) return;
  tx.settle(ok === 1);
  steps += 1;
};

// Invariant: [Module 07 §1](../../../modules/07-actions-and-optimistic-state.md#1-transactions-and-holds-formally) — committed state changes only on successful settlement to a value written as a plain (non-optimistic) write.
export const committedOnlyFromPlainWrites = (): boolean => {
  if (tx.committed === 0) return true;
  let found = false;
  for (const value of plainHistory) if (value === tx.committed) found = true;
  return found;
};

// Invariant: [Module 07 §1](../../../modules/07-actions-and-optimistic-state.md#1-transactions-and-holds-formally) — while a transaction is open, the committed frame stays frozen at the value it had when the transaction began.
export const committedFrozenWhileOpen = (): boolean => {
  if (!tx.open) return true;
  return tx.committed === committedAtBegin;
};

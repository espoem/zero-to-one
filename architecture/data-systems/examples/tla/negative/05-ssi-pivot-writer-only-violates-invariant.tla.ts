// Seeded-bug spec: a pivot is missed when its incoming edge comes first (exit 12).
// Bounds: three open transactions, rw-edges between them in every order, until the first one is refused.
// Unmodeled: how the engine finds the edges, commits and aborts, predicate locks, and the choice of the transaction to abort.
// Implementation: architecture/data-systems/examples/lib/mvcc-transaction-manager.ts (MVCCTransactionManager).
import { MVCCTransactionManager } from './mutants/05-ssi-checks-writer-only.ts';

type Txn = 1 | 2 | 3;

let mvcc = new MVCCTransactionManager<number>();
for (let i = 0; i < 3; i += 1) mvcc.beginTransaction();
let refused = false;

export const readBeforeWrite = (reader: Txn, writer: Txn) => {
  if (refused) return;
  try {
    mvcc.recordRwEdge(reader, writer);
  } catch {
    refused = true;
  }
};

// Invariant: [Module 05 §4](../../../modules/05-transactions-acid-and-isolation-levels.md#3-serializable-snapshot-isolation-ssi)
// The engine refuses an edge exactly when a transaction gets both an incoming and an outgoing edge, in whichever order they appear.
export const everyPivotIsRefused = (): boolean => {
  const hasPivot = [1, 2, 3].some(
    (txn) => mvcc.inRwEdges.get(txn)!.size > 0 && mvcc.outRwEdges.get(txn)!.size > 0,
  );
  return hasPivot === refused;
};

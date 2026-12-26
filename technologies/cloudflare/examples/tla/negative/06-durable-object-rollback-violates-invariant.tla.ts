// Seeded-bug spec: a rollback removes the committed change of another request (exit 12).
// Bounds: one key, balance values '100'|'50', at most 4 commit/throw transactions.
// Unmodeled: multi-key SQL statements, two transactions that change the same key at the same time, SQLite WAL/PITR, and storage quotas.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (DurableObjectActor).
import { DurableObjectActor } from './mutants/06-durable-object-rollback-bug.ts';

let actor = new DurableObjectActor('account');
let committed = 'unset';
let steps = 0;
let violation = false;

export const commitBalance = async (value: '100' | '50') => {
  if (steps >= 4) return;
  await actor.sqlTransaction(async (tx) => {
    tx.put('balance', value);
  });
  committed = value;
  if (actor.getStorage('balance') !== committed) violation = true;
  steps += 1;
};

/** The object waits for external I/O, so another request commits before the failure. */
export const failWhileAnotherCommits = async (value: '100' | '50') => {
  if (steps >= 4) return;
  try {
    await actor.sqlTransaction(async (tx) => {
      tx.put('other', 'staged');
      await actor.sqlTransaction(async (inner) => {
        inner.put('balance', value);
      });
      throw new Error('constraint failure');
    });
  } catch {
    // Expected rollback path.
  }
  committed = value;
  if (actor.getStorage('balance') !== committed) violation = true;
  if (actor.getStorage('other') !== undefined) violation = true;
  steps += 1;
};

export const failingTransaction = async (value: '100' | '50') => {
  if (steps >= 4) return;
  try {
    await actor.sqlTransaction(async (tx) => {
      tx.put('balance', value);
      throw new Error('constraint failure');
    });
  } catch {
    // Expected rollback path.
  }
  const visible = committed === 'unset' ? undefined : committed;
  if (actor.getStorage('balance') !== visible) violation = true;
  steps += 1;
};

// Invariant: [Module 06 §3](../../../modules/06-durable-objects-and-actor-model.md#3-storage-engine-embedded-sqlite-and-transactional-rollback) — committed storage equals the last committed transaction and a throwing transaction leaves no staged mutation visible and removes nothing that another request committed.
export const transactionAtomicityHolds = (): boolean => !violation;

// Seeded-bug spec: the mutant does not start a new history, so different data look the same (exit 12).
// Bounds: two servers, at most three writes on each, one failover, a backlog that holds everything. Unmodeled: a backlog that is too short, more than one failover, and the transfer itself.
// Implementation: technologies/valkey/examples/lib/10-replication.ts (ReplicatedLog).
import { ReplicatedLogBug as ReplicatedLog } from './mutants/10-replication-same-history.ts';

let old = new ReplicatedLog('h1', 9);
let replica = new ReplicatedLog('h1', 9);
let promoted = false;
let joined = false;
let same = true;

export const writeToOld = () => {
  // The old primary can be cut off and does not know about the failover.
  if (!joined && old.data.length < 3) old.write('old');
};

export const copy = () => {
  if (promoted) return;
  replica.syncFrom(old);
};

export const failover = () => {
  if (promoted) return;
  replica.promote('h2');
  promoted = true;
};

export const writeToNew = () => {
  if (promoted && replica.data.length < 3) replica.write('new');
};

export const oldComesBack = () => {
  if (!promoted) return;
  joined = true;
  old.syncFrom(replica);
  same = old.data.join() === replica.data.join();
};

// Invariant: [Module 10 §2](../../../modules/10-replication-and-sentinel.md#2-how-a-replica-catches-up) — after a sync both servers have the same data.
export const syncMakesThemEqual = (): boolean => same;

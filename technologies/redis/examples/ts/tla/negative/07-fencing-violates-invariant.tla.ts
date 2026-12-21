// Seeded-bug spec: the mutant Storage ignores fencing tokens, so fencingRejectsStaleHolder must fail (exit 12).
// Bounds: one client paused past a 10 s lease, one new holder with a higher token, 3 writes, at most 4 actions per run. Unmodeled: Redis replication delay, clock drift, real GC pauses, and multi-key lock names.
// Implementation: technologies/redis/examples/ts/lib/coordination.ts (LockService, Storage).
import { LockService } from '../../lib/coordination.ts';
import { Storage } from './mutants/07-fencing-bug.ts';

let locks = new LockService();
let storage = new Storage(true);
let token1 = 0;
let token2 = 0;
let steps = 0;
let staleWriteAccepted = false;
let secondWrote = false;

export const acquireFirst = () => {
  if (steps >= 4 || token1 !== 0) return;
  token1 = locks.acquire('client-1', 0, 10000)!;
  steps += 1;
};

export const acquireSecond = () => {
  if (steps >= 4 || token1 === 0 || token2 !== 0) return;
  token2 = locks.acquire('client-2', 12000, 10000)!;
  steps += 1;
};

export const writeSecond = () => {
  if (steps >= 4 || token2 === 0) return;
  storage.write('client-2', token2, 'B');
  secondWrote = true;
  steps += 1;
};

export const writeFirstAfterPause = () => {
  if (steps >= 4 || token1 === 0 || token2 === 0 || !secondWrote) return;
  if (storage.write('client-1', token1, 'A')) staleWriteAccepted = true;
  steps += 1;
};

// Invariant: [Module 07 §2](../../../../modules/07-coordination-rate-limits-locks-and-idempotency.md#2-distributed-locks) — with a fencing token checked at the storage layer, a paused lease holder whose token is older than a newer holder's token is rejected and cannot write.
export const fencingRejectsStaleHolder = (): boolean => !staleWriteAccepted;

// Seeded-bug spec: a forced unlock with an old ID removes the lock of another job (exit 12).
// Bounds: state serial in {10, 11, 12}; expected baseline serial in {10, 11}; lineage in {main, foreign}; at most 3 actions.
// Unmodeled: actual S3 conditional HTTP calls, lock lease expiry, network partitions, and state payload resource contents.
// Implementation: technologies/terraform/examples/ts/lib/terraform-model.ts (S3BackendLockManager).
import { S3BackendLockManager } from './mutants/06-force-unlock-bug.ts';
import type { StateV4, LockInfo } from '../../lib/terraform-model.ts';

const stateKey = 'env/prod/terraform.tfstate';
const lineageMain = 'lineage-main';

const makeState = (serial: 10 | 11 | 12, lineage: 'main' | 'foreign'): StateV4 => ({
  format_version: '1.0',
  terraform_version: '1.17.0',
  serial,
  lineage: lineage === 'main' ? lineageMain : 'lineage-foreign',
  resources: [],
});

const makeLock = (who: 'job-a' | 'job-b'): LockInfo => ({
  ID: `${who}-lock`,
  Operation: 'OperationTypeApply',
  Info: '',
  Who: who,
  Version: '1.17.0',
  Created: '2026-11-07T12:00:00Z',
  Path: stateKey,
});

let manager = new S3BackendLockManager();
manager.writeState(stateKey, makeState(10, 'main'), 10);
let steps: 0 | 1 | 2 | 3 = 0;
let maxSerial: 10 | 11 | 12 = 10;
let lockOwner: 'none' | 'job-a' | 'job-b' = 'none';
let violation = false;

export const acquire = (who: 'job-a' | 'job-b') => {
  if (steps >= 3) return;
  try {
    manager.acquireLock(makeLock(who));
    if (lockOwner !== 'none') violation = true;
    lockOwner = who;
  } catch {
    if (lockOwner === 'none') violation = true;
  }
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

export const release = (who: 'job-a' | 'job-b') => {
  if (steps >= 3 || lockOwner !== who) return;
  manager.releaseLock(`${who}-lock`);
  lockOwner = 'none';
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

/** An operator removes a lock by its ID, for example after a crash of its job. */
export const forceUnlock = (who: 'job-a' | 'job-b') => {
  if (steps >= 3) return;
  manager.forceUnlock(`${who}-lock`);
  if (lockOwner === who) lockOwner = 'none';
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

export const write = (expected: 10 | 11, lineage: 'main' | 'foreign') => {
  if (steps >= 3) return;
  const proposedSerial = (expected + 1) as 11 | 12;
  try {
    manager.writeState(stateKey, makeState(proposedSerial, lineage), expected);
    if (lineage === 'foreign') violation = true;
    else if (proposedSerial > maxSerial) maxSerial = proposedSerial;
  } catch {
    // Rejections are expected for stale serials and foreign lineages.
  }
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 06 §4](../../../../modules/06-state-internals-and-backends.md#4-remote-backends--distributed-concurrency-locking)
// State serial never regresses below the highest accepted serial, lineage stays immutable, at most one lock owner exists, and a forced unlock removes only the lock with the given ID.
export const stateCasMaintainsMonotonicSerial = (): boolean => {
  if (violation) return false;
  const stored = manager.readState(stateKey);
  if (!stored) return false;
  if (stored.lineage !== lineageMain) return false;
  if (stored.serial < maxSerial) return false;
  if (manager.isLocked() !== (lockOwner !== 'none')) return false;
  const active = manager.getActiveLock();
  if (active !== null && active.ID !== `${lockOwner}-lock`) return false;
  return true;
};

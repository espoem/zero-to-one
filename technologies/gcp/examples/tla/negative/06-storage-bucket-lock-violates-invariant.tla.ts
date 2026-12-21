// Seeded-bug spec: mutant allows reducing retention after Bucket Lock (exit 12).
// Bounds: single bucket with retention periods {1, 2} seconds; object stored at {0, 1000} ms; clock in {0, 500, 1000, 1500, 2000, 3000, 4000} ms; at most 7 steps; rejected retention/delete attempts are caught so the API guard is exercised. Unmodeled: multiple objects, UBLA/ACL evaluation, object overwrite generations, autoclass transitions, and dual-region replication.
// Implementation: technologies/gcp/examples/lib/gcp-models.ts (CloudStorageBucketModel).
import { CloudStorageBucketModelBug as CloudStorageBucketModel } from './mutants/06-bucket-lock-guard-removed.ts';

const bucket = new CloudStorageBucketModel('compliance-vault');
let currentRetention: 0 | 1 | 2 = 0;
let lockedFloor: 0 | 1 | 2 = 0;
let everStored = false;
let deleted = false;
let objectStoredAt: 0 | 1000 = 0;
let retentionAtStore: 0 | 1 | 2 = 0;
let nowTime: 0 | 500 | 1000 | 1500 | 2000 | 3000 | 4000 = 0;
let steps = 0;

export const setRetention = (seconds: 1 | 2): void => {
  if (steps >= 7) return;
  try {
    bucket.setRetentionPolicy(seconds);
    currentRetention = seconds;
  } catch {
    // A locked bucket rejects reducing its retention floor.
  }
  steps += 1;
};

export const lockBucket = (): void => {
  if (steps >= 7) return;
  if (currentRetention === 0 || bucket.isBucketLocked) return;
  bucket.lockBucket();
  lockedFloor = currentRetention;
  steps += 1;
};

export const putDocument = (storedAt: 0 | 1000): void => {
  if (steps >= 7) return;
  if (everStored) return;
  bucket.putObject('contracts/agreement.pdf', 2048, 'pdfhash', storedAt);
  everStored = true;
  objectStoredAt = storedAt;
  retentionAtStore = currentRetention;
  nowTime = storedAt;
  steps += 1;
};

export const advanceClock = (time: 0 | 500 | 1000 | 1500 | 2000 | 3000 | 4000): void => {
  if (steps >= 7) return;
  if (time < nowTime) return;
  nowTime = time;
  steps += 1;
};

export const deleteDocument = (time: 0 | 500 | 1000 | 1500 | 2000 | 3000 | 4000): void => {
  if (steps >= 7) return;
  if (!everStored || deleted || time < nowTime) return;
  let removed = false;
  try {
    removed = bucket.deleteObject('contracts/agreement.pdf', time);
  } catch {
    // An active object retention policy rejects premature deletion.
    steps += 1;
    return;
  }
  if (!removed) return;
  deleted = true;
  nowTime = time;
  steps += 1;
};

// Invariant: [Module 06 §1](../../../modules/06-storage-cloud-sql-alloydb-spanner-and-firestore.md#1-cloud-storage-architecture--global-strong-consistency) — once Bucket Lock is applied, the locked retention floor can be increased but never reduced.
export const lockedRetentionMonotonic = (): boolean => {
  if (lockedFloor === 0) return true;
  return (
    bucket.isBucketLocked === true &&
    bucket.retentionPeriodSeconds === currentRetention &&
    currentRetention >= lockedFloor
  );
};

// Invariant: [Module 06 §1](../../../modules/06-storage-cloud-sql-alloydb-spanner-and-firestore.md#1-cloud-storage-architecture--global-strong-consistency) — an object stored under an active retention policy remains readable until its retention expiry even after an early delete attempt.
export const retainedObjectSurvivesUntilExpiry = (): boolean => {
  if (!everStored || retentionAtStore === 0) return true;
  if (nowTime >= objectStoredAt + retentionAtStore * 1000) return true;
  if (deleted) return false;
  return bucket.getObject('contracts/agreement.pdf') !== undefined;
};

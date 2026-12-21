// Seeded-bug spec: the mutant checkpoints past a live reader snapshot, violating snapshotIsolationHolds (exit 12).
// Bounds: 2 WAL readers ('r1', 'r2'), 2 pages (1..2), at most 4 actions per run (reads, commits, checkpoints, truncates).
// Unmodeled: frame byte layout and checksums, wal-index hash collisions, multiple dirty pages per transaction, and multi-process reset races.
// Implementation: technologies/sqlite/examples/ts/lib/06-wal-model.ts (WalSnapshotModel).
import { WalSnapshotModelBug as WalSnapshotModel } from './mutants/06-wal-model-bug.ts';

let model = new WalSnapshotModel();
let steps = 0;

export const beginRead = (id: 'r1' | 'r2') => {
  if (steps >= 4) return;
  model.beginRead(id);
  steps += 1;
};

export const endRead = (id: 'r1' | 'r2') => {
  if (steps >= 4) return;
  model.endRead(id);
  steps += 1;
};

export const commitWrite = (pgno: 1 | 2) => {
  if (steps >= 4) return;
  model.commitWrite(pgno);
  steps += 1;
};

export const checkpointPassive = () => {
  if (steps >= 4) return;
  model.checkpointPassive();
  steps += 1;
};

export const checkpointTruncate = () => {
  if (steps >= 4) return;
  model.checkpointTruncate();
  steps += 1;
};

// Invariant: [Module 06 §3](../../../../modules/06-wal-mode.md#3-reading-snapshots-and-read-marks) — a checkpoint never overwrites a page version newer than the oldest live reader's snapshot, and a WAL reset never drops frames an active reader still needs.
export const snapshotIsolationHolds = (): boolean => model.snapshotIsolationHolds();

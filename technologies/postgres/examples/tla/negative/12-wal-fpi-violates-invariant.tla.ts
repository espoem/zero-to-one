// Seeded-bug spec: mutant disables full_page_writes, leaving torn page unrecoverable (exit 12).
// Bounds: 2 page IDs (1..2), fullPageWrites = true, at most 3 steps before optional crash/recovery. Unmodeled: promotion to a new timeline, WAL segment rotation, CRC-32C checksums, multi-page transactions, and archive_command failures.
// Implementation: technologies/postgres/examples/lib/12-wal-checkpoint.ts (WalFpiTracker).
import { WalFpiTrackerBug as WalFpiTracker } from './mutants/12-wal-fpi-bug.ts';

let tracker = new WalFpiTracker(true);
let steps = 0;

export const writePage = (pageId: 1 | 2) => {
  if (steps >= 3) return;
  tracker.writePage(pageId);
  steps += 1;
};

export const checkpoint = () => {
  if (steps >= 3) return;
  tracker.checkpoint();
  steps += 1;
};

export const crashAndRecover = (pageId: 1 | 2) => {
  if (steps >= 3) return;
  tracker.crashWithTornPageAndRecover(pageId);
  steps += 1;
};

// Invariant: [Module 12 §2](../../../modules/12-durability-backup-and-pitr.md#2-write-ahead-log-wal-architecture--torn-page-protection) — with full_page_writes = on, a torn-page crash on any modified page recovers cleanly from its post-checkpoint FPI.
export const noUnrecoverableTornPage = (): boolean => !tracker.tornUnrecoverable;

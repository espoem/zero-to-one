// Seeded-bug spec: the mutant deletes the local segment while the copy still runs (exit 12).
// Bounds: up to two closed segments of one record each, copies that stop at any step, stable ends 0 to 2. Unmodeled: deletion by the total retention time, several leaders, indexes, failures of the remote storage.
// Implementation: technologies/kafka/examples/lib/13-tiered-log.ts (TieredLog).
import { TieredLogEarlyDelete as TieredLog } from './mutants/13-tiered-log-early-delete.ts';

let log = new TieredLog();
let stableUpTo = 0;
let copiedUnstable = false;

export const roll = () => {
  if (log.end < 2) log.roll(1);
};

export const stable = (offset: 1 | 2) => {
  log.stable(offset);
  if (offset > stableUpTo) stableUpTo = offset;
};

export const startCopy = () => {
  const segment = log.startCopy();
  if (segment && segment.end > stableUpTo) copiedUnstable = true;
};

export const finishCopy = () => {
  log.finishCopy();
};

export const expireLocal = () => {
  log.expireLocal();
};

// Invariant: [Module 13 §2](../../../modules/13-tiered-storage-replication-and-capacity.md#2-tiered-storage) — every record of the partition can be read from local or remote storage.
export const everyRecordReadable = (): boolean =>
  (log.end < 1 || log.source(0) !== 'nowhere') && (log.end < 2 || log.source(1) !== 'nowhere');

// Invariant: [Module 13 §2](../../../modules/13-tiered-storage-replication-and-capacity.md#2-tiered-storage) — a segment is copied only when all its records lie before the last stable offset.
export const onlyStableSegmentsAreCopied = (): boolean => !copiedUnstable;

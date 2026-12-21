// Seeded-bug spec: mutant violates segmentedLogOffsetsReadable with a seeded bug, so exit 12 is expected.
// Bounds: maxSegmentBytes 64, indexIntervalBytes 32, payloads a|b, timestamps 0|1, at most 3 appends/reads/truncates.
// Unmodeled: >2 segments, sparse index binary-search probes, retention policies, and disk I/O errors.
// Implementation: architecture/system-design/examples/lib/message-queue-models.ts (SegmentedCommitLog).
import { SegmentedCommitLog } from './mutants/segmented-commit-log-bug.ts';

const log = new SegmentedCommitLog({ maxSegmentBytes: 64, indexIntervalBytes: 32 });
let steps = 0;
let expectedEndOffset = 0;
let maxReadableOffset = -1;
let violation = false;

export const append = (payload: 'a' | 'b', timestampMs: 0 | 1) => {
  if (steps >= 3) return;
  const rec = log.append(null, payload, timestampMs);
  expectedEndOffset += 1;
  if (rec.offset !== expectedEndOffset - 1) violation = true;
  if (log.logEndOffset !== expectedEndOffset) violation = true;
  const found = log.readByOffset(rec.offset);
  if (found.record === null || found.record.payload !== payload) violation = true;
  if (rec.offset > maxReadableOffset) maxReadableOffset = rec.offset;
  steps += 1;
};

export const truncate = (cutoffMs: 0 | 1) => {
  if (steps >= 3) return;
  log.truncateExpiredSegments(cutoffMs);
  if (expectedEndOffset > 0 && log.segmentCount < 1) violation = true;
  if (log.logEndOffset !== expectedEndOffset) violation = true;
  steps += 1;
};

// Invariant: [Module 18 §2.1](../../../modules/18-distributed-message-queue.md#21-on-disk-segmented-commit-log-and-sparse-indexes)
// Offsets are contiguous and readable, truncation never drops the active segment or end offset, and logEndOffset tracks appends.
export const segmentedLogOffsetsReadable = (): boolean => {
  if (violation) return false;
  if (expectedEndOffset === 0) return log.segmentCount === 0 && log.logEndOffset === 0;
  return (
    log.segmentCount >= 1 &&
    log.logEndOffset === expectedEndOffset &&
    maxReadableOffset < expectedEndOffset
  );
};

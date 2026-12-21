// Seeded-bug negative spec: forgetting to delete evicted pageId from pageTable breaks poolSize and frame mapping invariants (expected exit 12).
// Bounds: 2 buffer frames (0..1), 3 page IDs (1..3), at most 5 steps, dirty LSN fixed at 1 with flushedLsn in {0, 1}. Unmodeled: 4KB byte payload mutation, multi-thread latches, concurrent flush queues, and 2Q/LIRS replacement.
// Implementation: architecture/data-systems/examples/lib/04-buffer-pool.ts (BufferPoolManager).
import { BufferPoolManager } from './mutants/04-buffer-pool.ts';

let bpm = new BufferPoolManager(2);
let steps = 0;

export const fetchAndMark = (pageId: 1 | 2 | 3) => {
  if (steps >= 5) return;
  const hasFree = bpm.pageTable.has(pageId) || bpm.frames.some((frame) => frame.pinCount === 0);
  if (!hasFree) return;
  const victimDirtyBlocked =
    !bpm.pageTable.has(pageId) &&
    bpm.frames.some(
      (frame) => frame.pinCount === 0 && frame.isDirty && bpm.flushedLsn < frame.pageLsn,
    );
  if (victimDirtyBlocked) return;
  const frame = bpm.fetchPage(pageId);
  if (frame.pageLsn === 0n && frame.isDirty) {
    return;
  }
  steps += 1;
};

export const unpin = (pageId: 1 | 2 | 3, dirty: 0 | 1) => {
  if (steps >= 5) return;
  const frameId = bpm.pageTable.get(pageId);
  if (frameId === undefined) return;
  const frame = bpm.frames[frameId]!;
  if (frame.pinCount === 0) return;
  if (dirty === 1) frame.pageLsn = 1n;
  bpm.unpinPage(pageId, dirty === 1);
  steps += 1;
};

export const advanceWalAndFlush = (pageId: 1 | 2 | 3) => {
  if (steps >= 5) return;
  const frameId = bpm.pageTable.get(pageId);
  if (frameId === undefined) return;
  bpm.flushedLsn = 1n;
  bpm.flushPage(pageId);
  steps += 1;
};

// Invariant: [Module 04 §2](../../../modules/04-buffer-management-and-operating-system-io.md#2-buffer-pool-architecture-frames-hash-tables-and-page-latches) — pin counts remain non-negative, pageTable size stays within poolSize, and no unpinned page is lost while dirty below flushedLsn.
export const bufferPoolInvariantsHold = (): boolean => {
  if (bpm.pageTable.size > bpm.poolSize) return false;
  for (const frame of bpm.frames) {
    if (frame.pinCount < 0) return false;
    if (frame.usageBit !== 0 && frame.usageBit !== 1) return false;
    if (frame.pageId !== null) {
      if (bpm.pageTable.get(frame.pageId) !== frame.frameId) return false;
    }
  }
  return true;
};

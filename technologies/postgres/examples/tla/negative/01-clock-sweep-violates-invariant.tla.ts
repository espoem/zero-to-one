// Seeded-bug spec: mutant evicts a pinned buffer frame, violating clockSweepSafe (exit 12).
// Bounds: 2 buffer frames (0..1), 3 page IDs (1..3), usage_count capped at 5, at most 5 steps. Unmodeled: concurrent LWLock acquisition, shared_buffers sizing, dirty writeback, and OS page cache.
// Implementation: technologies/postgres/examples/lib/01-buffer-pool.ts (ClockSweepPool).
import {
  ClockSweepPoolBug as ClockSweepPool,
  MAX_USAGE_COUNT,
} from './mutants/01-clock-sweep-bug.ts';

let pool = new ClockSweepPool(2);
let steps = 0;

export const loadPage = (pageId: 1 | 2 | 3) => {
  if (steps >= 5) return;
  pool.loadPage(pageId);
  steps += 1;
};

export const pinFrame = (frameId: 0 | 1) => {
  if (steps >= 5) return;
  if (!pool.pin(frameId)) return;
  steps += 1;
};

export const unpinFrame = (frameId: 0 | 1) => {
  if (steps >= 5) return;
  if (!pool.unpin(frameId)) return;
  steps += 1;
};

// Invariant: [Module 01 §3](../../../modules/01-architecture-process-memory-and-storage.md#3-shared-memory--double-buffering-mechanics) — clock sweep never evicts a pinned buffer, and usage counters stay in [0, 5].
export const clockSweepSafe = (): boolean => {
  if (pool.lastEvictedWasPinned) return false;
  for (const frame of pool.frames) {
    if (frame.usageCount < 0 || frame.usageCount > MAX_USAGE_COUNT) return false;
    if (frame.pinCount < 0) return false;
  }
  return true;
};

// Seeded failure: mutant reads up to uncommitted LEO instead of High Watermark.
// Bounds: 1 partition; at most 3 appended records; HW advances to values in {0, 1, 2, 3};
// consumer reads starting from offset in {0, 1, 2}; at most 4 steps.
// Unmodeled: follower fetch protocol, ISR shrink/expand, leader epoch truncation, and compaction.
import { LogPartition } from './mutants/10-log-partition-reads-to-leo.ts';

let part = new LogPartition();
let lastReadOffsets: number[] = [];
let hwSnapshot = 0;
let steps = 0;

export function appendRecord(val: 'm0' | 'm1'): void {
  if (steps >= 4 || part.LEO >= 3) return;
  part.append('k1', val);
  steps += 1;
}

export function advanceHW(hw: 0 | 1 | 2 | 3): void {
  if (steps >= 4) return;
  part.advanceHighWatermark(hw);
  steps += 1;
}

export function readFrom(offset: 0 | 1 | 2): void {
  if (steps >= 4) return;
  hwSnapshot = part.highWatermark;
  lastReadOffsets = part.readConsumer(offset).map((r) => r.offset);
  steps += 1;
}

// Invariant: [Module 10 §2](../../../modules/10-messaging-logs-and-delivery-semantics.md#2-apache-kafka-architecture-partitions-isr-and-high-watermark)
// High Watermark never exceeds LEO, and consumers never observe any record with offset >= HW.
export function consumerNeverReadsPastHW(): boolean {
  return part.highWatermark <= part.LEO && lastReadOffsets.every((o) => o < hwSnapshot);
}

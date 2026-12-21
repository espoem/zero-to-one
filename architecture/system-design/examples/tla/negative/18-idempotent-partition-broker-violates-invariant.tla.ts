// Seeded-bug spec: IdempotentPartitionBroker fails to fence stale epochs, so idempotentBrokerLinearAndFenced must fail (exit 12).
// Bounds: one producer 'p1', maxWindowSize 2, epochs 0|1, seqs 0|1|2, values v1|v2, at most 4 steps.
// Unmodeled: multiple producers, window sizes >2, persistent broker snapshots, and multi-partition transactions.
// Implementation: architecture/system-design/examples/lib/message-queue-models.ts (IdempotentPartitionBroker).
import { IdempotentPartitionBroker } from './mutants/idempotent-partition-broker-bug.ts';

let broker = new IdempotentPartitionBroker(2);
let steps = 0;
let activeEpoch = -1;
let lastSeq = -1;
let violation = false;
let windowSeqs: number[] = [];
let windowOffsets: number[] = [];

export const append = (epoch: 0 | 1, seq: 0 | 1 | 2, value: 'v1' | 'v2') => {
  if (steps >= 4) return;
  const lenBefore = broker.entries.length;
  let threw = false;
  let resOffset = -1;
  let resDedup = false;
  try {
    const res = broker.appendIdempotent({ producerId: 'p1', epoch, seq, value });
    resOffset = res.offset;
    resDedup = res.deduplicated;
  } catch {
    threw = true;
    const isFreshOrNewEpoch = activeEpoch === -1 || epoch > activeEpoch;
    const isRetryInWindow = epoch === activeEpoch && windowSeqs.includes(seq);
    const isNextSeq = epoch === activeEpoch && seq === lastSeq + 1;
    if (isFreshOrNewEpoch && seq === 0) violation = true;
    if (isRetryInWindow || isNextSeq) violation = true;
    if (broker.entries.length !== lenBefore) violation = true;
  }

  if (!threw) {
    if (activeEpoch === -1 || epoch > activeEpoch) {
      if (seq !== 0 || resDedup || resOffset !== lenBefore) violation = true;
      activeEpoch = epoch;
      lastSeq = 0;
      windowSeqs = [0];
      windowOffsets = [resOffset];
    } else if (epoch < activeEpoch) {
      violation = true;
    } else {
      const idx = windowSeqs.indexOf(seq);
      if (idx !== -1) {
        if (!resDedup || resOffset !== windowOffsets[idx] || broker.entries.length !== lenBefore) {
          violation = true;
        }
      } else {
        if (seq !== lastSeq + 1 || resDedup || resOffset !== lenBefore) violation = true;
        lastSeq = seq;
        windowSeqs = [...windowSeqs, seq];
        windowOffsets = [...windowOffsets, resOffset];
        if (windowSeqs.length > 2) {
          windowSeqs = windowSeqs.slice(1);
          windowOffsets = windowOffsets.slice(1);
        }
      }
    }
  }
  steps += 1;
};

// Invariant: [Module 18 §3.4](../../../modules/18-distributed-message-queue.md#34-producer-idempotence-pid--seq-and-2pc-transactions-kip-98)
// Log offsets are strictly contiguous, stale epochs are fenced, duplicates inside the
// sequence window return the original offset without appending, and gaps fail atomically.
export const idempotentBrokerLinearAndFenced = (): boolean => {
  if (violation) return false;
  const entries = broker.entries;
  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i]!.offset !== i) return false;
  }
  return true;
};

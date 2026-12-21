// Seeded-bug spec: mutant violates trainBitmaskNeverOverlaps with a seeded bug, so exit 12 is expected.
// Bounds: 1 seat, 3 stops (legs 0->1, 1->2, 0->2), PNRs p1|p2, at most 4 book/cancel actions.
// Unmodeled: >2 bookings, RAC queues, waitlist priority beyond FIFO, and concurrent transaction races.
// Implementation: architecture/system-design/examples/lib/case-studies-iv-models.ts (MultiSegmentTrainInventory).
import { MultiSegmentTrainInventory } from './mutants/multi-segment-train-inventory-bug.ts';

const inventory = new MultiSegmentTrainInventory(1, 3);
let steps = 0;
let bookedP1 = false;
let bookedP2 = false;
let violation = false;

const legIndices = (leg: 'l12' | 'l23' | 'l13'): { origin: number; dest: number } => {
  if (leg === 'l12') return { origin: 0, dest: 1 };
  if (leg === 'l23') return { origin: 1, dest: 2 };
  return { origin: 0, dest: 2 };
};

export const book = (pnr: 'p1' | 'p2', leg: 'l12' | 'l23' | 'l13') => {
  if (steps >= 4) return;
  if (pnr === 'p1' && bookedP1) return;
  if (pnr === 'p2' && bookedP2) return;
  const idx = legIndices(leg);
  const booking = inventory.book(pnr, idx.origin, idx.dest);
  if (booking.pnr !== pnr) violation = true;
  if (pnr === 'p1') bookedP1 = true;
  else bookedP2 = true;
  steps += 1;
};

export const cancel = (pnr: 'p1' | 'p2') => {
  if (steps >= 4) return;
  inventory.cancel(pnr);
  steps += 1;
};

// Invariant: [Module 28 §2.1](../../../modules/28-canonical-designs-case-studies-iv.md#21-segment-bitmask-seat-inventory-invariant)
// Segment bitmasks prevent overlapping confirmed journeys on the same seat and match the recomputed occupancy masks.
export const trainBitmaskNeverOverlaps = (): boolean => {
  if (violation) return false;
  return inventory.verifyNoOverlaps();
};

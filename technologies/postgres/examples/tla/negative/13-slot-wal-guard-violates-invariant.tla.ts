// Seeded-bug spec: mutant omits max_slot_wal_keep_size invalidation, exhausting disk (exit 12).
// Bounds: maxKeepWal = 2 units, WAL generation chunks in {1, 2}, at most 4 steps. Unmodeled: multiple slots, catalog_xmin tuple bloat, physical disk sizing, and async background checkpoint removal.
// Implementation: technologies/postgres/examples/lib/13-replication-quorum.ts (ReplicationSlotGuard).
import { ReplicationSlotGuardBug as ReplicationSlotGuard } from './mutants/13-slot-wal-guard-bug.ts';

let guard = new ReplicationSlotGuard(2);
let steps = 0;

export const disconnect = () => {
  if (steps >= 4) return;
  guard.disconnect();
  steps += 1;
};

export const reconnect = () => {
  if (steps >= 4) return;
  guard.reconnect();
  steps += 1;
};

export const generateWal = (amount: 1 | 2) => {
  if (steps >= 4) return;
  guard.generateWal(amount);
  steps += 1;
};

// Invariant: [Module 13 §3](../../../modules/13-high-availability-replication-and-extensions.md#3-replication-slots--the-inactive-slot-disk-exhaustion-hazard) — retained WAL for an inactive slot never exceeds max_slot_wal_keep_size without invalidating the slot.
export const walRetentionBounded = (): boolean =>
  !guard.diskExhausted && guard.slotRetainedWal <= guard.maxKeepWal;

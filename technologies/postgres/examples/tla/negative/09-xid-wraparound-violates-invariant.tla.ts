// Seeded-bug spec: mutant omits xidStopLimit halt, allowing wraparound (exit 12).
// Bounds: scaled wraparound window (maxAge = 4, warnLimitAge = 2, stopLimitAge = 3), XIDs starting at 3, freeze target in {3, 4, 5}, at most 5 steps. Unmodeled: 2^32 unsigned modular arithmetic wrap, MultiXact IDs, and autovacuum scheduling.
// Implementation: technologies/postgres/examples/lib/09-vacuum-horizon.ts (XidWraparoundGuard).
import { XidWraparoundGuardBug as XidWraparoundGuard } from './mutants/09-xid-wraparound-bug.ts';

let guard = new XidWraparoundGuard(4, 2, 3);
let steps = 0;

export const allocateWrite = () => {
  if (steps >= 5) return;
  guard.allocateWrite();
  steps += 1;
};

export const freezeUpTo = (target: 3 | 4 | 5) => {
  if (steps >= 5) return;
  guard.freezeUpTo(target);
  steps += 1;
};

// Invariant: [Module 09 §5](../../../modules/09-vacuum-freezing-and-bloat.md#5-transaction-id-xid-wraparound--emergency-freezing) — stopLimit halts new XID allocation before wraparound is reached.
export const neverWrapsAround = (): boolean => !guard.wrappedAround;

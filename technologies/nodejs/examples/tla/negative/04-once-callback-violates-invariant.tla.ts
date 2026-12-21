// Seeded-bug negative spec: imports a faithful mutant copy from negative/mutants/.
// Bounds: at most 4 deliveries to one OnceGate instance.
// Unmodeled: the wrapped callback body, Error construction, and process warnings for duplicates.
// Implementation: technologies/nodejs/examples/lib/04-control-flow.ts (OnceGate).
import { OnceGate } from './mutants/04-once-gate-bug.ts';

let gate = new OnceGate();
let deliveries = 0;
let accepted = 0;
let refused = 0;

export const deliver = () => {
  if (deliveries >= 4) return;
  deliveries += 1;
  if (gate.tryAcquire()) accepted += 1;
  else refused += 1;
};

// Invariant: [Module 04 §7.2](../../../modules/04-async-control-flow-and-errors.md#72-callbacks-called-at-most-once) — at most one callback delivery is accepted; every later call is refused and reported.
export const atMostOneAccepted = (): boolean => accepted <= 1 && accepted + refused === deliveries;

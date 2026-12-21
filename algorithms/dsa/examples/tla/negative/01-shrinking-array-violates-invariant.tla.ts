// Seeded-bug spec: pop triggers a shrink copy but forgets to halve capacity, violating shrinkPolicyMaintainsInvariant (exit 12).
// Bounds: initial capacity 1, shrinkAt 0.25, push/pop operations only (no pop below size 0), at most 6 operations (capacities 1 -> 2 -> 4 and back).
// Unmodeled: reads, value payloads, long random operation sequences beyond 6 steps, and amortized copy proofs for unbounded sequences (covered by the node:test property suite).
// Implementation: algorithms/dsa/examples/lib/01c-shrinking-array.ts (ShrinkingArray; re-exported by 01b-recurrences-and-amortization.ts).
import { ShrinkingArrayBug as ShrinkingArray } from './mutants/01-shrinking-array-bug.ts';

let array = new ShrinkingArray(0.25);
let steps = 0;

export const push = () => {
  if (steps >= 6) return;
  array.push();
  steps += 1;
};

export const pop = () => {
  if (steps >= 6 || array.size === 0) return;
  array.pop();
  steps += 1;
};

// Invariant: [Module 01 §8.2](../../../modules/01-models-of-computation-and-asymptotics.md#82-amortization-is-a-property-of-an-operation-_set_) — size stays within capacity, capacity stays a power of two >= 1, a shrink never leaves a pending shrink trigger, and element copies stay within the 3n amortized budget for the bounded operation count.
export const shrinkPolicyMaintainsInvariant = (): boolean => {
  if (array.size < 0 || array.size > array.cap || array.cap < 1) return false;
  if ((array.cap & (array.cap - 1)) !== 0) return false;
  if (array.cap !== 1 && array.size <= array.cap * array.shrinkAt) return false;
  return array.copies >= 0 && array.copies <= 3 * steps;
};

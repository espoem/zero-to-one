// Seeded-bug spec: increment never clears the carried low-order 1 bits, so the encoded value drifts from the logical count, so counterEncodesValue must be violated (exit 12).
// Bounds: counter width 3 (values 0..7 modulo 8), operations increment and decrement, at most 4 operations.
// Unmodeled: widths above 3, the aggregate flip bound for long increment-only sequences (covered by the node:test suite).
// Implementation: algorithms/dsa/examples/lib/01b-binary-counter.ts (BinaryCounter).
import { BinaryCounter } from './mutants/binary-counter-carry-bug.ts';

let counter = new BinaryCounter(3);
let value = 0;
let steps = 0;

export const increment = () => {
  if (steps >= 4) return;
  counter.increment();
  value = (value + 1) % 8;
  steps += 1;
};

export const decrement = () => {
  if (steps >= 4) return;
  counter.decrement();
  value = (value + 7) % 8;
  steps += 1;
};

// Invariant: [Module 01 §8.1](../../../modules/01-models-of-computation-and-asymptotics.md#81-the-binary-counter-potential--number-of-1-bits) — the bit vector always encodes the logical value modulo 2^width,
// and the potential (number of ones) equals the popcount of that value.
export const counterEncodesValue = (): boolean => {
  const bits = counter.bits;
  const encoded = (bits[0] ?? 0) + 2 * (bits[1] ?? 0) + 4 * (bits[2] ?? 0);
  const popcount = (value & 1) + ((value >> 1) & 1) + ((value >> 2) & 1);
  return encoded === value && counter.ones === popcount;
};

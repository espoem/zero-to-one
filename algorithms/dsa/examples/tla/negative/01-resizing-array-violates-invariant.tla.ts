// Seeded-bug spec: capacity triples instead of doubling, so capacity is no longer a power of two; lengthWithinCapacity must be violated (exit 12).
// Bounds: initial capacity 1, values in {"a", "b"}, push operations, at most 4 pushes (capacity grows 1 -> 2 -> 4 -> 8).
// Unmodeled: shrink/read operations (ResizingArray exposes only push), the aggregate copy bound over long sequences (covered by the node:test suite).
// Implementation: algorithms/dsa/examples/lib/01-models-and-asymptotics.ts (ResizingArray).
import { ResizingArray } from './mutants/resizing-array-treble-growth-bug.ts';

let array = new ResizingArray<string>(1);
let model: string[] = [];
let steps = 0;

export const push = (value: 'a' | 'b') => {
  if (steps >= 4) return;
  array.push(value);
  model = [...model, value];
  steps += 1;
};

// Invariant: [Module 01 §4](../../../modules/01-models-of-computation-and-asymptotics.md#case-study-dynamic-array-resizing-vector--arraylist) — size never exceeds capacity, capacity stays a power of two >= 1 after doubling, and length equals the number of pushed elements.
export const lengthWithinCapacity = (): boolean =>
  array.length === model.length &&
  array.capacity >= array.length &&
  array.capacity >= 1 &&
  (array.capacity & (array.capacity - 1)) === 0;

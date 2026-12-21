// Seeded-bug spec: siftUp swaps when the child is larger, breaking heap order on insert, so rootIsMinimum must be violated (exit 12).
// Bounds: keys in {-1, 0, 1}, operations push and pop, at most 4 operations, heap size <= 4 (two levels).
// Unmodeled: custom comparators, fromArray bottom-up construction (covered by the node:test suite), heaps deeper than 3 levels.
// Implementation: algorithms/dsa/examples/lib/06-trees-and-heaps.ts (MinHeap).
import { MinHeap } from './mutants/min-heap-sift-up-bug.ts';

let heap = new MinHeap<number>();
let model: number[] = [];
let diverged = false;
let steps = 0;

export const push = (x: -1 | 0 | 1) => {
  if (steps >= 4) return;
  heap.push(x);
  model = [...model, x];
  steps += 1;
};

export const pop = () => {
  if (steps >= 4) return;
  const got = heap.pop();
  if (model.length === 0) {
    if (got !== undefined) diverged = true;
  } else {
    const min = Math.min(...model);
    if (got !== min) diverged = true;
    const at = model.indexOf(min);
    model = [...model.slice(0, at), ...model.slice(at + 1)];
  }
  steps += 1;
};

// Invariant: [Module 06 §3](../../../modules/06-trees-heaps-and-priority-queues.md#3-binary-heaps--priority-queues) — the root is the minimum of the multiset, so peek and pop
// return the smallest live key and size tracks the multiset.
export const rootIsMinimum = (): boolean =>
  !diverged &&
  heap.size === model.length &&
  (model.length === 0 ? heap.peek() === undefined : heap.peek() === Math.min(...model));

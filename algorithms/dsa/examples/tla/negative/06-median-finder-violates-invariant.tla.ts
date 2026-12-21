// Seeded-bug spec: rebalancing lets the upper heap grow one larger than the lower heap, so medianMatchesSorted must be violated (exit 12).
// Bounds: stream values in {-1, 0, 1}, at most 4 addNum calls.
// Unmodeled: findMedian on an empty stream
// (undefined behaviour in the implementation, so the invariant is checked only after the first insert).
// Implementation: algorithms/dsa/examples/lib/06-trees-and-heaps.ts (MedianFinder, MinHeap).
import { MedianFinder } from './mutants/median-finder-balance-bug.ts';

let finder = new MedianFinder();
let model: number[] = [];
let steps = 0;

export const addNum = (x: -1 | 0 | 1) => {
  if (steps >= 4) return;
  finder.addNum(x);
  model = [...model, x].sort((a, b) => a - b);
  steps += 1;
};

// Invariant: [Module 06 §3](../../../modules/06-trees-heaps-and-priority-queues.md#3-binary-heaps--priority-queues) — the lower max-heap holds ceil(n/2) items, every lower item <= every
// upper item, so the median is the lower top (odd n) or the mean of both tops (even n).
export const medianMatchesSorted = (): boolean => {
  const n = model.length;
  if (n === 0) return true;
  const want =
    n % 2 === 1 ? model[(n - 1) / 2] : ((model[n / 2 - 1] ?? 0) + (model[n / 2] ?? 0)) / 2;
  return finder.findMedian() === want;
};

// Seeded-bug spec: add walks every later slot instead of jumping by lowbit, double-counting deltas in prefix sums, so prefixSumsMatch must be violated (exit 12).
// Bounds: tree size 4, indices in {0, 1, 2, 3}, deltas in {-1, 1}, at most 3 add operations.
// Unmodeled: sizes that are not powers of two beyond 4, out-of-range indices (caller contract).
// Implementation: algorithms/dsa/examples/lib/06-trees-and-heaps.ts (FenwickTree).
import { FenwickTree } from './mutants/fenwick-tree-update-bug.ts';

let tree = new FenwickTree(4);
let model = [0, 0, 0, 0];
let steps = 0;

export const add = (index: 0 | 1 | 2 | 3, delta: -1 | 1) => {
  if (steps >= 3) return;
  tree.add(index, delta);
  model = model.map((v, i) => (i === index ? v + delta : v));
  steps += 1;
};

// Invariant: [Module 06 §4](../../../modules/06-trees-heaps-and-priority-queues.md#fenwick-tree-binary-indexed-tree--bit) — tree[i] stores the sum of the lowbit(i)-long block ending at i,
// so every prefix and range query equals the naive sum over the backing array.
export const prefixSumsMatch = (): boolean =>
  [0, 1, 2, 3].every(
    (i) => tree.prefixSum(i) === model.slice(0, i + 1).reduce((a, b) => a + b, 0),
  ) && tree.rangeSum(1, 2) === (model[1] ?? 0) + (model[2] ?? 0);

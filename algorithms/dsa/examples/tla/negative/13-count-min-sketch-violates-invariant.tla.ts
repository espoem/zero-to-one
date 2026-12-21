// Seeded-bug spec: increment updates only the first row, so the row minimum underestimates, so neverUnderestimates must be violated (exit 12).
// Bounds: width 4, depth 2, items in {"a", "b", "c"}, increments in {1, 2}, at most 3 increments.
// Unmodeled: the epsilon-delta overestimate bound (probabilistic, checked statistically in the node:test suite).
// Implementation: algorithms/dsa/examples/lib/13-probabilistic-and-caches.ts (CountMinSketch, fnv1a).
import { CountMinSketch } from './mutants/count-min-row-skip-bug.ts';

let sketch = new CountMinSketch(4, 2);
let truth: Record<string, number> = { a: 0, b: 0, c: 0 };
let steps = 0;

export const increment = (item: 'a' | 'b' | 'c', count: 1 | 2) => {
  if (steps >= 3) return;
  sketch.increment(item, count);
  truth = { ...truth, [item]: (truth[item] ?? 0) + count };
  steps += 1;
};

// Invariant: [Module 13 §2](../../../modules/13-probabilistic-data-structures-and-randomized-algorithms.md#2-count-min-sketch-frequency-estimation) — every row counter for an item includes all of its increments,
// so the row minimum never underestimates the true frequency.
export const neverUnderestimates = (): boolean =>
  ['a', 'b', 'c'].every((item) => sketch.estimate(item) >= (truth[item] ?? 0));

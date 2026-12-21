// Seeded-bug spec: add sets only the first of k bits while has checks all k, creating false negatives, so noFalseNegatives must be violated (exit 12).
// Bounds: m = 16 bits, k = 2 hash functions, items in {"a", "b", "c"}, at most 3 adds.
// Unmodeled: the false-positive
// rate (a probability over many items, checked statistically in the node:test suite).
// Implementation: algorithms/dsa/examples/lib/13-probabilistic-and-caches.ts (BloomFilter, fnv1a).
import { BloomFilter } from './mutants/bloom-filter-partial-add-bug.ts';

let filter = new BloomFilter(16, 2);
let added: string[] = [];
let steps = 0;

export const add = (item: 'a' | 'b' | 'c') => {
  if (steps >= 3) return;
  filter.add(item);
  if (!added.includes(item)) added = [...added, item];
  steps += 1;
};

// Invariant: [Module 13 §1](../../../modules/13-probabilistic-data-structures-and-randomized-algorithms.md#1-bloom-filters-zero-false-negatives-and-error-math) — bits are only ever set, so every added item tests positive (zero false negatives).
export const noFalseNegatives = (): boolean => added.every((item) => filter.has(item));

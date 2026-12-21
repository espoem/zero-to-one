// Expected failure: exit 12 (violates inorderYieldsSortedKeys because mutant swaps left/right).
// Bounds: at most 3 insertions; keys drawn from {1, 2, 3} (duplicates allowed, they go right).
// Unmodeled: balancing (the tree is an unbalanced BST), keys outside the domain, the lazy-consumer
// early-stop behaviour (covered by the node:test suite), and the recursive traversal.
// Implementation: languages/javascript/examples/lib/05-iterators.js (bstInsert, inorderIter).
import { bstInsert, inorderIter } from './mutants/05-iterators.js';

type Node = { key: number; left: Node | null; right: Node | null };

let root: Node | null = null;
let inserted: number[] = [];

export const insert = (key: 1 | 2 | 3) => {
  if (inserted.length >= 3) return;
  root = bstInsert(root, key);
  inserted = [...inserted, key];
};

// Invariant: [Module 05 §4](../../../modules/05-iterators-generators.md#worked-example-lazy-in-order-traversal-of-a-binary-search-tree) — the traversal yields every inserted key in ascending order.
export const inorderYieldsSortedKeys = (): boolean => {
  const keys: number[] = [...inorderIter(root)];
  const expected = [...inserted].sort((a, b) => a - b);
  return keys.length === expected.length && keys.every((k, i) => k === expected[i]);
};

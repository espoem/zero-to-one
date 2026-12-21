// Seeded-bug negative spec: omitting leaf right-sibling pointer breaks range scan completeness (expected exit 12).
// Bounds: order 3 B+Tree, keys in {1, 2, 3, 4}, at most 4 inserts. Unmodeled: deletion/underflow merging, duplicate-key compaction histories beyond overwrites, and concurrent B-link splits.
// Implementation: architecture/data-systems/examples/lib/02-bplus-tree.ts (BPlusTree).
import { BPlusTree } from './mutants/02-bplus-tree.ts';

let tree = new BPlusTree<number, number>(3);
let insertedKeys = new Map<number, number>();
let steps = 0;

export const insertKey = (k: 1 | 2 | 3 | 4) => {
  if (steps >= 4) return;
  const v = k + steps;
  tree.insert(k, v);
  insertedKeys.set(k, v);
  steps += 1;
};

// Invariant: [Module 02 §2](../../../modules/02-storage-engines-b-trees-and-lsm.md#2-in-place-update-engines-b-trees-btrees-and-b-link-trees) — range scan returns all inserted keys in strictly ascending order with latest values matching point lookups.
export const bplusTreeSortedAndConsistent = (): boolean => {
  for (const [k, v] of insertedKeys.entries()) {
    if (tree.get(k) !== v) return false;
  }
  const scan = tree.rangeScan(1, 4);
  if (scan.length !== insertedKeys.size) return false;
  for (let i = 1; i < scan.length; i++) {
    if (scan[i]!.key <= scan[i - 1]!.key) return false;
  }
  return true;
};

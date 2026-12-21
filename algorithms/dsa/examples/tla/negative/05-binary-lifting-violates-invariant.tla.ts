// Seeded-bug spec: lca returns the lifted node itself instead of its parent after the descending loop, so lcaMatchesAncestorClimb must be violated (exit 12).
// Bounds: fixed 4-node rooted tree (parent [0, 0, 1, 1], depths 0, 1, 2, 2), query endpoints in {0, 1, 2, 3}, at most 4 lca queries.
// Unmodeled: arbitrary tree shapes and depths above 2 / log tables above 2 levels (covered by the node:test fast-check suite).
// Implementation: algorithms/dsa/examples/lib/05b-sweep-line-lca-and-tree-dp.ts (BinaryLifting, buildTree, lcaClimb).
import { BinaryLifting } from './mutants/binary-lifting-lca-parent-bug.ts';
import { buildTree, lcaClimb } from '../../lib/05b-sweep-line-lca-and-tree-dp.ts';

const tree = buildTree(4, [0, 0, 1, 1]);
let lifting = new BinaryLifting(tree);
let u = 0;
let v = 0;
let diverged = false;
let steps = 0;
// ancestorMask[x] has bit y set when y is an ancestor of x in the fixed tree.
const ancestorMask = [1, 3, 7, 11];

export const query = (a: 0 | 1 | 2 | 3, b: 0 | 1 | 2 | 3) => {
  if (steps >= 4) return;
  u = a;
  v = b;
  if (lifting.lca(a, b) !== lcaClimb(tree, a, b)) diverged = true;
  steps += 1;
};

// Invariant: [Module 06 §1](../../../modules/06-trees-heaps-and-priority-queues.md#lowest-common-ancestor-lca-parent-climbing-binary-lifting-and-euler-tour-rmq) — the jump table lifts each node by powers of two, so lca(u, v) equals the depth-climbing result and is an ancestor of both endpoints.
export const lcaMatchesAncestorClimb = (): boolean => {
  const got = lifting.lca(u, v);
  const want = lcaClimb(tree, u, v);
  return (
    !diverged &&
    got === want &&
    ((ancestorMask[u]! >> got) & 1) === 1 &&
    ((ancestorMask[v]! >> got) & 1) === 1
  );
};

// Seeded-bug spec: the equal-rank branch links the argument nodes instead of their roots, detaching the old root, so partitionMatchesModel must be violated (exit 12).
// Bounds: 4 elements {0, 1, 2, 3}, union arguments in that domain, at most 3 union calls (enough to merge everything).
// Unmodeled: the inverse-Ackermann amortized bound (a complexity claim, not a state invariant).
// Implementation: algorithms/dsa/examples/lib/08-shortest-paths-and-mst.ts (DisjointSetUnion).
import { DisjointSetUnion } from './mutants/dsu-link-non-root-bug.ts';

let dsu = new DisjointSetUnion(4);
let label = [0, 1, 2, 3];
let diverged = false;
let steps = 0;

export const union = (x: 0 | 1 | 2 | 3, y: 0 | 1 | 2 | 3) => {
  if (steps >= 3) return;
  const merged = dsu.union(x, y);
  const from = label[y] ?? y;
  const to = label[x] ?? x;
  if (merged !== (from !== to)) diverged = true;
  label = label.map((l) => (l === from ? to : l));
  // find() compresses paths (mutates parent pointers), so the partition comparison runs inside the action.
  const sameSet = [0, 1, 2, 3].every((a) =>
    [0, 1, 2, 3].every((b) => (dsu.find(a) === dsu.find(b)) === (label[a] === label[b])),
  );
  if (!sameSet) diverged = true;
  steps += 1;
};

// Invariant: [Module 08 §5](../../../modules/08-shortest-paths-mst-and-disjoint-sets.md#5-disjoint-set-union-dsu--union-find--the-inverse-ackermann-bound) — find(a) === find(b) exactly when a and b are in the same component of the
// naive relabelling model, and union reports a merge exactly when the components were distinct.
export const partitionMatchesModel = (): boolean => !diverged;

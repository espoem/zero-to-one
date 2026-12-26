// Seeded-bug spec: the removal of an edge forgets the opposite direction (exit 12).
// Bounds: 3 graph nodes, edges added and removed in any order, at most 4 actions.
// Unmodeled: the removal of a node, and how Terraform finds the edges.
// Implementation: technologies/terraform/examples/ts/lib/terraform-model.ts (DependencyGraph).
import { DependencyGraph } from './mutants/01-dag-keeps-dependent.ts';

type Node = 'A' | 'B' | 'C';

const nodes: Node[] = ['A', 'B', 'C'];
let graph = new DependencyGraph();
for (const id of nodes) graph.addNode({ id, type: 'resource', address: `resource.${id}` });
let steps = 0;

export const addEdge = (from: Node, to: Node) => {
  if (steps >= 4 || from === to) return;
  steps += 1;
  graph.addEdge(from, to);
};

export const removeEdge = (from: Node, to: Node) => {
  if (steps >= 4) return;
  steps += 1;
  graph.removeEdge(from, to);
};

// Invariant: [Module 01 §3](../../../../modules/01-iac-and-terraform-model.md#3-the-terraform-execution-model--graph-theory)
// Both directions of the graph agree: A depends on B exactly when B lists A as a dependent. A targeted run finds the skipped dependents this way.
export const bothDirectionsAgree = (): boolean =>
  nodes.every((from) =>
    nodes.every((to) => graph.getDependencies(from).has(to) === graph.getDependents(to).has(from)),
  );

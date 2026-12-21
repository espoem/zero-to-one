// Seeded-bug spec: isReachable reports every target as unreachable, so transitiveReduction keeps redundant edges and transitiveReductionPreservesReachability fails (exit 12).
// Bounds: 3 graph nodes {A, B, C}; at most 3 addEdge actions; at most 3 distinct directed edges.
// Unmodeled: provider/data/check node types, targeted subgraph selection, variable/output edges, and graphs larger than 3 nodes.
// Implementation: technologies/terraform/examples/ts/lib/terraform-model.ts (DependencyGraph).
import { DependencyGraph } from './mutants/01-dependency-graph-bug.ts';

type Node = 'A' | 'B' | 'C';
type Edge = { from: Node; to: Node };

const nodes: Node[] = ['A', 'B', 'C'];
let edges: Edge[] = [];
let steps: 0 | 1 | 2 | 3 = 0;

export const addEdge = (from: Node, to: Node) => {
  if (steps >= 3 || from === to) return;
  if (edges.some((e) => e.from === from && e.to === to)) return;
  edges = [...edges, { from, to }];
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

const buildGraph = (edgeList: Edge[]): DependencyGraph => {
  const graph = new DependencyGraph();
  for (const id of nodes) {
    graph.addNode({ id, type: 'resource', address: `resource.${id}` });
  }
  for (const edge of edgeList) graph.addEdge(edge.from, edge.to);
  return graph;
};

const reachable = (
  graph: DependencyGraph,
  start: Node,
  target: Node,
  skipDirect: boolean,
): boolean => {
  const queue: Node[] = [start];
  const seen = new Set<Node>([start]);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of graph.getDependencies(current)) {
      if (skipDirect && current === start && next === target) continue;
      if (next === target) return true;
      if (!seen.has(next as Node)) {
        seen.add(next as Node);
        queue.push(next as Node);
      }
    }
  }
  return false;
};

// Invariant: [Module 01 §3](../../../../modules/01-iac-and-terraform-model.md#3-the-terraform-execution-model--graph-theory)
// Every cycle-free graph gets a topological order that places dependencies first, and transitive reduction preserves
// reachability while dropping every edge for which an alternate path of length >= 2 exists.
export const transitiveReductionPreservesReachability = (): boolean => {
  const graph = buildGraph(edges);
  if (graph.detectCycles().length > 0) return true;
  let order: string[];
  try {
    order = graph.topologicalSort();
  } catch {
    return false;
  }
  const position = new Map<string, number>();
  order.forEach((id, index) => position.set(id, index));
  for (const edge of edges) {
    if ((position.get(edge.to) ?? -1) >= (position.get(edge.from) ?? -1)) return false;
  }
  const reduced = graph.transitiveReduction();
  for (const from of nodes) {
    for (const to of nodes) {
      if (from === to) continue;
      if (reachable(graph, from, to, false) !== reachable(reduced, from, to, false)) return false;
    }
  }
  for (const from of nodes) {
    for (const to of reduced.getDependencies(from) as Set<Node>) {
      if (reachable(reduced, from, to, true)) return false;
    }
  }
  return true;
};

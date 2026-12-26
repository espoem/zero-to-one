// Faithful copy from technologies/terraform/examples/ts/lib/terraform-model.ts
// with one seeded bug: the removal of an edge forgets the opposite direction.
export type NodeType = 'provider' | 'resource' | 'data' | 'variable' | 'output' | 'local' | 'check';

export class CycleError extends Error {
  readonly cyclePath: string[];
  constructor(cyclePath: string[]) {
    super(`Dependency cycle detected: ${cyclePath.join(' -> ')}`);
    this.cyclePath = cyclePath;
    this.name = 'CycleError';
  }
}

export interface GraphNode {
  id: string;
  type: NodeType;
  address: string;
  metadata?: Record<string, unknown>;
}

export class DependencyGraph {
  private nodes = new Map<string, GraphNode>();
  // Edges: fromNode -> set of toNodes (meaning fromNode depends on toNode; toNode must execute first)
  private dependencies = new Map<string, Set<string>>();
  // Reverse: toNode -> set of fromNodes (dependents)
  private dependents = new Map<string, Set<string>>();

  addNode(node: GraphNode): void {
    this.nodes.set(node.id, node);
    if (!this.dependencies.has(node.id)) this.dependencies.set(node.id, new Set());
    if (!this.dependents.has(node.id)) this.dependents.set(node.id, new Set());
  }

  getNode(id: string): GraphNode | undefined {
    return this.nodes.get(id);
  }

  getAllNodes(): GraphNode[] {
    return Array.from(this.nodes.values());
  }

  addEdge(fromId: string, toId: string): void {
    if (!this.nodes.has(fromId) || !this.nodes.has(toId)) {
      throw new Error(`Cannot add edge: node '${fromId}' or '${toId}' does not exist`);
    }
    this.dependencies.get(fromId)!.add(toId);
    this.dependents.get(toId)!.add(fromId);
  }

  removeEdge(fromId: string, toId: string): void {
    this.dependencies.get(fromId)?.delete(toId);
  }

  getDependencies(id: string): Set<string> {
    return new Set(this.dependencies.get(id) ?? []);
  }

  getDependents(id: string): Set<string> {
    return new Set(this.dependents.get(id) ?? []);
  }

  /**
   * Tarjan's strongly connected components or DFS cycle detector.
   */
  detectCycles(): string[][] {
    const visited = new Set<string>();
    const recStack = new Set<string>();
    const parentMap = new Map<string, string>();
    const cycles: string[][] = [];

    const dfs = (curr: string) => {
      visited.add(curr);
      recStack.add(curr);

      const neighbors = this.dependencies.get(curr) ?? new Set();
      for (const next of neighbors) {
        if (!visited.has(next)) {
          parentMap.set(next, curr);
          dfs(next);
        } else if (recStack.has(next)) {
          // Cycle found
          const cycle: string[] = [next];
          let p: string | undefined = curr;
          while (p && p !== next) {
            cycle.push(p);
            p = parentMap.get(p);
          }
          cycle.push(next);
          cycle.reverse();
          cycles.push(cycle);
        }
      }
      recStack.delete(curr);
    };

    for (const nodeId of this.nodes.keys()) {
      if (!visited.has(nodeId)) {
        dfs(nodeId);
      }
    }

    return cycles;
  }

  /**
   * Topological sort (Kahn's algorithm).
   * Returns nodes in execution order (dependencies first, dependents last).
   */
  topologicalSort(): string[] {
    const cycles = this.detectCycles();
    if (cycles.length > 0) {
      throw new CycleError(cycles[0]!);
    }

    // In-degree for topological order where dependency runs before dependent:
    // A depends on B means B must run before A.
    // So edge is B -> A in execution order graph.
    const inDegree = new Map<string, number>();
    for (const nodeId of this.nodes.keys()) {
      inDegree.set(nodeId, 0);
    }

    for (const [fromNode, deps] of this.dependencies.entries()) {
      // fromNode depends on deps. So each dep must finish before fromNode.
      // Thus fromNode has inDegree = number of dependencies.
      inDegree.set(fromNode, deps.size);
    }

    const queue: string[] = [];
    for (const [nodeId, deg] of inDegree.entries()) {
      if (deg === 0) {
        queue.push(nodeId);
      }
    }

    const order: string[] = [];
    while (queue.length > 0) {
      // Deterministic sort order among ready nodes
      queue.sort();
      const curr = queue.shift()!;
      order.push(curr);

      const dependents = this.dependents.get(curr) ?? new Set();
      for (const dep of dependents) {
        const newDeg = (inDegree.get(dep) ?? 1) - 1;
        inDegree.set(dep, newDeg);
        if (newDeg === 0) {
          queue.push(dep);
        }
      }
    }

    if (order.length !== this.nodes.size) {
      throw new Error('Graph contains unresolved cycles');
    }

    return order;
  }

  /**
   * Transitive reduction of a DAG:
   * If there is an edge u -> w and an alternate directed path u -> ... -> w of length >= 2,
   * remove edge u -> w.
   */
  transitiveReduction(): DependencyGraph {
    const reduced = new DependencyGraph();
    for (const node of this.nodes.values()) {
      reduced.addNode({ ...node });
    }

    // Precompute reachability using Floyd-Warshall or BFS
    const nodeIds = Array.from(this.nodes.keys());
    const isReachable = (start: string, end: string, skipEdge: [string, string]): boolean => {
      const q = [start];
      const visited = new Set<string>([start]);
      while (q.length > 0) {
        const u = q.shift()!;
        if (u === end) return true;
        for (const v of this.dependencies.get(u) ?? []) {
          if (u === skipEdge[0] && v === skipEdge[1]) continue;
          if (!visited.has(v)) {
            visited.add(v);
            q.push(v);
          }
        }
      }
      return false;
    };

    for (const u of nodeIds) {
      for (const v of this.dependencies.get(u) ?? []) {
        // Check if v is still reachable from u via path not using direct edge u -> v
        if (!isReachable(u, v, [u, v])) {
          reduced.addEdge(u, v);
        }
      }
    }

    return reduced;
  }

  /**
   * Generates a subgraph for targeted apply (-target=...).
   * Computes upstream dependencies of targets, demonstrating routine -target gotchas
   * (unselected downstream dependents and unselected siblings with shared dependencies).
   */
  subgraphForTargets(targets: string[]): {
    subgraph: DependencyGraph;
    skippedDependents: string[];
    driftRiskNodes: string[];
  } {
    const included = new Set<string>();
    const queue = [...targets];

    for (const t of targets) {
      if (!this.nodes.has(t)) {
        throw new Error(`Target '${t}' not found in graph`);
      }
      included.add(t);
    }

    // Walk upstream dependencies
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const dep of this.dependencies.get(curr) ?? []) {
        if (!included.has(dep)) {
          included.add(dep);
          queue.push(dep);
        }
      }
    }

    const subgraph = new DependencyGraph();
    for (const id of included) {
      subgraph.addNode({ ...this.nodes.get(id)! });
    }
    for (const u of included) {
      for (const v of this.dependencies.get(u) ?? []) {
        if (included.has(v)) {
          subgraph.addEdge(u, v);
        }
      }
    }

    // Find all nodes in the original graph that depend on anything in `included`
    // but are NOT themselves in `included`. These are skipped dependents (drift risk!).
    const skipped = new Set<string>();
    for (const id of included) {
      for (const dep of this.dependents.get(id) ?? []) {
        if (!included.has(dep)) {
          skipped.add(dep);
        }
      }
    }

    return {
      subgraph,
      skippedDependents: Array.from(skipped),
      driftRiskNodes: Array.from(skipped),
    };
  }

  toMermaid(): string {
    const lines: string[] = ['flowchart TD'];
    for (const node of this.nodes.values()) {
      lines.push(`  ${node.id}["${node.address} (${node.type})"]`);
    }
    for (const [from, deps] of this.dependencies.entries()) {
      for (const to of deps) {
        lines.push(`  ${from} --> ${to}`);
      }
    }
    return lines.join('\n');
  }
}

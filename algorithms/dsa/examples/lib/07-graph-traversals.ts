import { CircularDeque } from './02-linear-structures-and-deque.ts';
import { HeadIndexQueue } from './02b-queues-and-min-stack.ts';

// Kahn's Algorithm for Topological Sort & Cycle Detection
export function topologicalSortKahn(numNodes: number, edges: [number, number][]): number[] | null {
  const adj: number[][] = Array.from({ length: numNodes }, () => []);
  const inDegree = new Array(numNodes).fill(0);

  for (const [u, v] of edges) {
    adj[u]!.push(v);
    inDegree[v]++;
  }

  const queue = new HeadIndexQueue<number>();
  for (let i = 0; i < numNodes; i++) {
    if (inDegree[i] === 0) queue.enqueue(i);
  }

  const result: number[] = [];
  while (queue.length > 0) {
    const u = queue.dequeue()!;
    result.push(u);

    for (const v of adj[u]!) {
      inDegree[v]--;
      if (inDegree[v] === 0) {
        queue.enqueue(v);
      }
    }
  }

  // Cycle detection: if not all nodes visited, graph is not a DAG
  return result.length === numNodes ? result : null;
}

// Tarjan's Strongly Connected Components Algorithm
export function tarjanSCC(numNodes: number, edges: [number, number][]): number[][] {
  const adj: number[][] = Array.from({ length: numNodes }, () => []);
  for (const [u, v] of edges) {
    adj[u]!.push(v);
  }

  const discovery = new Array(numNodes).fill(-1);
  const low = new Array(numNodes).fill(-1);
  const onStack = new Array(numNodes).fill(false);
  const stack: number[] = [];
  const sccs: number[][] = [];
  let time = 0;

  function dfs(u: number): void {
    discovery[u] = low[u] = time++;
    stack.push(u);
    onStack[u] = true;

    for (const v of adj[u]!) {
      if (discovery[v] === -1) {
        dfs(v);
        low[u] = Math.min(low[u]!, low[v]!);
      } else if (onStack[v]) {
        low[u] = Math.min(low[u]!, discovery[v]!);
      }
    }

    if (low[u] === discovery[u]) {
      const component: number[] = [];
      while (true) {
        const v = stack.pop()!;
        onStack[v] = false;
        component.push(v);
        if (v === u) break;
      }
      sccs.push(component.sort((a, b) => a - b));
    }
  }

  for (let i = 0; i < numNodes; i++) {
    if (discovery[i] === -1) dfs(i);
  }

  return sccs.sort((a, b) => a[0]! - b[0]!);
}

// 0-1 BFS Shortest Path using Deque
export function zeroOneBFS(
  numNodes: number,
  edges: [number, number, 0 | 1][],
  source: number,
): number[] {
  const adj: [number, 0 | 1][][] = Array.from({ length: numNodes }, () => []);
  for (const [u, v, w] of edges) {
    adj[u]!.push([v, w]);
  }

  const dist = new Array(numNodes).fill(Infinity);
  dist[source] = 0;

  const deque = new CircularDeque<[number, number]>();
  deque.pushBack([source, 0]);

  while (deque.length > 0) {
    const [u, d] = deque.popFront()!;
    if (d !== dist[u]) continue; // Stale entry superseded by a cheaper relaxation

    for (const [v, weight] of adj[u]!) {
      if (d + weight < dist[v]!) {
        dist[v] = d + weight;
        if (weight === 0) {
          deque.pushFront([v, dist[v]!]); // Push front for weight 0
        } else {
          deque.pushBack([v, dist[v]!]); // Push back for weight 1
        }
      }
    }
  }

  return dist;
}

// Bipartite Graph Detection (2-Coloring via BFS)
export function isBipartite(numNodes: number, edges: [number, number][]): boolean {
  const adj: number[][] = Array.from({ length: numNodes }, () => []);
  for (const [u, v] of edges) {
    adj[u]!.push(v);
    adj[v]!.push(u); // Undirected
  }

  const colors = new Array(numNodes).fill(-1); // -1: uncolored, 0: red, 1: blue

  for (let start = 0; start < numNodes; start++) {
    if (colors[start] !== -1) continue;

    colors[start] = 0;
    const queue = new HeadIndexQueue<number>();
    queue.enqueue(start);

    while (queue.length > 0) {
      const u = queue.dequeue()!;
      for (const v of adj[u]!) {
        if (colors[v] === -1) {
          colors[v] = 1 - colors[u]!; // Alternate color
          queue.enqueue(v);
        } else if (colors[v] === colors[u]) {
          return false; // Adjacent nodes have same color -> NOT bipartite!
        }
      }
    }
  }

  return true;
}

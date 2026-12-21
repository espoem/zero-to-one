import { MinHeap } from './06-trees-and-heaps.ts';

// Disjoint-Set Union (DSU) with Path Compression and Union by Rank
export class DisjointSetUnion {
  private parent: number[];
  private rank: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
    this.rank = new Array(size).fill(0);
  }

  find(x: number): number {
    if (this.parent[x] !== x) {
      this.parent[x] = this.find(this.parent[x]!); // Path compression
    }
    return this.parent[x]!;
  }

  union(x: number, y: number): boolean {
    const rootX = this.find(x);
    const rootY = this.find(y);
    if (rootX === rootY) return false; // Already in same set

    // Union by rank
    if (this.rank[rootX]! < this.rank[rootY]!) {
      this.parent[rootX] = rootY;
    } else if (this.rank[rootX]! > this.rank[rootY]!) {
      this.parent[rootY] = rootX;
    } else {
      this.parent[rootY] = rootX;
      this.rank[rootX]!++;
    }
    return true;
  }
}

// Dijkstra's Shortest Path Algorithm
export function dijkstra(
  numNodes: number,
  edges: [number, number, number][],
  source: number,
): number[] {
  const adj: [number, number][][] = Array.from({ length: numNodes }, () => []);
  for (const [u, v, w] of edges) {
    adj[u]!.push([v, w]);
  }

  const dist = new Array(numNodes).fill(Infinity);
  dist[source] = 0;

  // Min-Heap of [distance, node] pairs for lazy decrease-key
  const pq = new MinHeap<[number, number]>((a, b) => a[0] - b[0]);
  pq.push([0, source]);

  while (pq.size > 0) {
    const [d, u] = pq.pop()!;

    if (d > dist[u]!) continue; // Outdated entry in lazy heap

    for (const [v, weight] of adj[u]!) {
      if (d + weight < dist[v]!) {
        dist[v] = d + weight;
        pq.push([dist[v]!, v]);
      }
    }
  }

  return dist;
}

// Bellman-Ford Algorithm with Negative Cycle Detection
export function bellmanFord(
  numNodes: number,
  edges: [number, number, number][],
  source: number,
): { dist: number[]; hasNegativeCycle: boolean } {
  const dist = new Array(numNodes).fill(Infinity);
  dist[source] = 0;

  // Relax all edges |V| - 1 times
  for (let i = 0; i < numNodes - 1; i++) {
    for (const [u, v, w] of edges) {
      if (dist[u] !== Infinity && dist[u] + w < dist[v]!) {
        dist[v] = dist[u] + w;
      }
    }
  }

  // Check for negative-weight cycle on V-th pass
  let hasNegativeCycle = false;
  for (const [u, v, w] of edges) {
    if (dist[u] !== Infinity && dist[u] + w < dist[v]!) {
      hasNegativeCycle = true;
      break;
    }
  }

  return { dist, hasNegativeCycle };
}

// Kruskal's Minimum Spanning Tree Algorithm
export function kruskalMST(
  numNodes: number,
  edges: [number, number, number][],
): { totalWeight: number; mstEdges: [number, number, number][] } {
  // Sort edges by weight in ascending order
  const sortedEdges = [...edges].sort((a, b) => a[2] - b[2]);
  const dsu = new DisjointSetUnion(numNodes);

  let totalWeight = 0;
  const mstEdges: [number, number, number][] = [];

  for (const [u, v, w] of sortedEdges) {
    if (dsu.union(u, v)) {
      totalWeight += w;
      mstEdges.push([u, v, w]);
      if (mstEdges.length === numNodes - 1) break;
    }
  }

  return { totalWeight, mstEdges };
}

// Floyd-Warshall All-Pairs Shortest Paths
export function floydWarshall(numNodes: number, edges: [number, number, number][]): number[][] {
  const dist: number[][] = Array.from({ length: numNodes }, (_, i) =>
    Array.from({ length: numNodes }, (_, j) => (i === j ? 0 : Infinity)),
  );

  for (const [u, v, w] of edges) {
    dist[u]![v] = Math.min(dist[u]![v]!, w);
  }

  for (let k = 0; k < numNodes; k++) {
    for (let i = 0; i < numNodes; i++) {
      for (let j = 0; j < numNodes; j++) {
        if (dist[i]![k]! !== Infinity && dist[k]![j]! !== Infinity) {
          dist[i]![j] = Math.min(dist[i]![j]!, dist[i]![k]! + dist[k]![j]!);
        }
      }
    }
  }

  return dist;
}

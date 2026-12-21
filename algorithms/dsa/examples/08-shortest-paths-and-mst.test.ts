import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  dijkstra,
  bellmanFord,
  kruskalMST,
  floydWarshall,
} from './lib/08-shortest-paths-and-mst.ts';

function primTotalWeight(numNodes: number, edges: [number, number, number][]): number {
  const adj: [number, number][][] = Array.from({ length: numNodes }, () => []);
  for (const [u, v, w] of edges) {
    adj[u]!.push([v, w]);
    adj[v]!.push([u, w]);
  }
  const best = new Array<number>(numNodes).fill(Infinity);
  const used = new Array<boolean>(numNodes).fill(false);
  best[0] = 0;
  let total = 0;
  for (let iter = 0; iter < numNodes; iter++) {
    let u = -1;
    for (let i = 0; i < numNodes; i++) {
      if (!used[i] && (u === -1 || best[i]! < best[u]!)) u = i;
    }
    used[u] = true;
    total += best[u]!;
    for (const [v, w] of adj[u]!) {
      if (!used[v] && w < best[v]!) best[v] = w;
    }
  }
  return total;
}

describe('Module 08: Shortest Paths, MST & Disjoint-Set Union', () => {
  it('Dijkstra accurately finds shortest paths on non-negative weighted graphs', () => {
    // 0 --(4)--> 1 --(1)--> 2
    // 0 --(2)--> 3 --(1)--> 1
    // Shortest path 0 -> 1 is: 0 -> 3 -> 1 (cost 3)
    const edges: [number, number, number][] = [
      [0, 1, 4],
      [1, 2, 1],
      [0, 3, 2],
      [3, 1, 1],
    ];

    const dist = dijkstra(4, edges, 0);
    assert.equal(dist[0], 0);
    assert.equal(dist[3], 2);
    assert.equal(dist[1], 3);
    assert.equal(dist[2], 4);
  });

  it('Bellman-Ford handles negative edge weights and flags negative-weight cycles', () => {
    // Valid negative edge graph without cycle
    const edgesNoCycle: [number, number, number][] = [
      [0, 1, 4],
      [0, 2, 5],
      [1, 2, -2], // 0 -> 1 -> 2 costs 4 + (-2) = 2 (better than 5)
    ];

    const res1 = bellmanFord(3, edgesNoCycle, 0);
    assert.equal(res1.hasNegativeCycle, false);
    assert.equal(res1.dist[2], 2);

    // Negative cycle: 1 -> 2 (cost 1), 2 -> 3 (cost -3), 3 -> 1 (cost 1) -> sum = -1
    const edgesWithCycle: [number, number, number][] = [
      [0, 1, 5],
      [1, 2, 1],
      [2, 3, -3],
      [3, 1, 1],
    ];

    const res2 = bellmanFord(4, edgesWithCycle, 0);
    assert.equal(res2.hasNegativeCycle, true);
  });

  it('property: Dijkstra agrees with Bellman-Ford on random non-negative graphs', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 7 }),
        fc.integer({ min: 0, max: 6 }),
        fc.array(
          fc.tuple(
            fc.integer({ min: 0, max: 6 }),
            fc.integer({ min: 0, max: 6 }),
            fc.integer({ min: 0, max: 12 }),
          ),
          { maxLength: 18 },
        ),
        (n, sourceRaw, rawEdges) => {
          const source = sourceRaw % n;
          const edges: [number, number, number][] = rawEdges.map(([u, v, w]) => [u % n, v % n, w]);
          const expected = bellmanFord(n, edges, source).dist;
          assert.deepEqual(dijkstra(n, edges, source), expected);
        },
      ),
      { seed: 31, numRuns: 120 },
    );
  });

  it('property: Kruskal MST matches a Prim oracle and every chosen edge is light across its cut', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 7 }),
        fc.array(
          fc.tuple(
            fc.integer({ min: 0, max: 20 }),
            fc.integer({ min: 0, max: 20 }),
            fc.integer({ min: 1, max: 20 }),
          ),
          { minLength: 12, maxLength: 12 },
        ),
        (n, raw) => {
          const edges: [number, number, number][] = [];
          for (let v = 1; v < n; v++) {
            const parent = raw[v - 1]![0] % v;
            edges.push([parent, v, (raw[v - 1]![2] % 20) + 1]);
          }
          for (let k = n - 1; k < raw.length; k++) {
            const [a, b, w] = raw[k]!;
            edges.push([a % n, b % n, (w % 20) + 1]);
          }
          const { totalWeight, mstEdges } = kruskalMST(n, edges);
          assert.equal(totalWeight, primTotalWeight(n, edges));
          assert.equal(mstEdges.length, n - 1);

          for (let cutEdge = 0; cutEdge < mstEdges.length; cutEdge++) {
            const [cutU, cutV, cutW] = mstEdges[cutEdge]!;
            const adj: number[][] = Array.from({ length: n }, () => []);
            for (let i = 0; i < mstEdges.length; i++) {
              if (i === cutEdge) continue;
              const [a, b] = mstEdges[i]!;
              adj[a]!.push(b);
              adj[b]!.push(a);
            }
            const reachable = new Array<boolean>(n).fill(false);
            const stack = [cutU];
            reachable[cutU] = true;
            while (stack.length > 0) {
              const u = stack.pop()!;
              for (const v of adj[u]!) {
                if (!reachable[v]) {
                  reachable[v] = true;
                  stack.push(v);
                }
              }
            }
            assert.equal(reachable[cutV], false, 'removing an MST edge separates its endpoints');
            let lightest = Infinity;
            for (const [a, b, w] of edges) {
              if (reachable[a] !== reachable[b]) lightest = Math.min(lightest, w);
            }
            assert.equal(lightest, cutW);
          }
        },
      ),
      { seed: 37, numRuns: 80 },
    );
  });

  it("Kruskal's algorithm computes the Minimum Spanning Tree using DSU", () => {
    // Undirected graph with 4 nodes:
    // (0, 1, 1), (1, 2, 2), (2, 3, 3), (0, 3, 4), (0, 2, 5)
    const edges: [number, number, number][] = [
      [0, 1, 1],
      [1, 2, 2],
      [2, 3, 3],
      [0, 3, 4],
      [0, 2, 5],
    ];

    const { totalWeight, mstEdges } = kruskalMST(4, edges);
    assert.equal(totalWeight, 1 + 2 + 3); // 6
    assert.equal(mstEdges.length, 3); // 3 edges for 4 nodes
  });

  it('Floyd-Warshall calculates all-pairs shortest paths accurately', () => {
    const edges: [number, number, number][] = [
      [0, 1, 3],
      [1, 2, 1],
      [0, 2, 8],
      [2, 0, 2],
    ];

    const matrix = floydWarshall(3, edges);
    assert.equal(matrix[0]![0], 0);
    assert.equal(matrix[0]![1], 3);
    assert.equal(matrix[0]![2], 4); // 0 -> 1 -> 2
    assert.equal(matrix[2]![1], 5); // 2 -> 0 -> 1
  });
});

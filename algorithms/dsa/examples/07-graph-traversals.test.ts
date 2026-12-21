import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  topologicalSortKahn,
  tarjanSCC,
  zeroOneBFS,
  isBipartite,
} from './lib/07-graph-traversals.ts';
import { bellmanFord } from './lib/08-shortest-paths-and-mst.ts';

function hasDirectedCycle(numNodes: number, edges: [number, number][]): boolean {
  const adj: number[][] = Array.from({ length: numNodes }, () => []);
  for (const [u, v] of edges) adj[u]!.push(v);
  const state = new Array<number>(numNodes).fill(0); // 0 unvisited, 1 active, 2 done
  const visit = (u: number): boolean => {
    state[u] = 1;
    for (const v of adj[u]!) {
      if (state[v] === 1) return true;
      if (state[v] === 0 && visit(v)) return true;
    }
    state[u] = 2;
    return false;
  };
  for (let i = 0; i < numNodes; i++) {
    if (state[i] === 0 && visit(i)) return true;
  }
  return false;
}

describe('Module 07: Graph Foundations, Traversals & Topological Sorting', () => {
  it("Kahn's algorithm produces valid topological sort on DAG and detects cycles", () => {
    // Valid DAG: 0 -> 1, 0 -> 2, 1 -> 3, 2 -> 3
    const dagEdges: [number, number][] = [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3],
    ];
    const order = topologicalSortKahn(4, dagEdges);
    assert.ok(order !== null);
    assert.equal(order[0], 0);
    assert.equal(order[3], 3);

    // Cyclic graph: 0 -> 1 -> 2 -> 0
    const cycleEdges: [number, number][] = [
      [0, 1],
      [1, 2],
      [2, 0],
    ];
    assert.equal(topologicalSortKahn(3, cycleEdges), null);
  });

  it("Tarjan's algorithm correctly decomposes graph into Strongly Connected Components", () => {
    // 0 -> 1 -> 2 -> 0 (SCC 1), 2 -> 3 (cross), 3 -> 4 -> 3 (SCC 2)
    const edges: [number, number][] = [
      [0, 1],
      [1, 2],
      [2, 0],
      [2, 3],
      [3, 4],
      [4, 3],
    ];

    const sccs = tarjanSCC(5, edges);
    assert.deepEqual(sccs, [
      [0, 1, 2],
      [3, 4],
    ]);
  });

  it('0-1 BFS finds shortest paths in O(V + E) time without binary heap overhead', () => {
    // Graph:
    // 0 --(1)--> 1 --(0)--> 2
    // 0 --(0)--> 3 --(1)--> 2
    // Shortest path to 2 should be: 0 -> 3 -> 2 (cost: 0 + 1 = 1)
    const edges: [number, number, 0 | 1][] = [
      [0, 1, 1],
      [1, 2, 0],
      [0, 3, 0],
      [3, 2, 1],
    ];

    const dist = zeroOneBFS(4, edges, 0);
    assert.equal(dist[0], 0);
    assert.equal(dist[1], 1);
    assert.equal(dist[2], 1);
    assert.equal(dist[3], 0);
  });

  it('property: Kahn order respects every edge and matches a cycle oracle', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 8 }),
        fc.array(fc.tuple(fc.integer({ min: 0, max: 7 }), fc.integer({ min: 0, max: 7 })), {
          maxLength: 14,
        }),
        (n, rawEdges) => {
          const edges: [number, number][] = rawEdges.map(([u, v]) => [u % n, v % n]);
          const cyclic = hasDirectedCycle(n, edges);
          const order = topologicalSortKahn(n, edges);
          if (cyclic) {
            assert.equal(order, null);
            return;
          }
          assert.ok(order !== null);
          assert.equal(order.length, n);
          assert.equal(new Set(order).size, n);
          const position = new Map<number, number>();
          order.forEach((node, i) => position.set(node, i));
          for (const [u, v] of edges) {
            assert.ok(position.get(u)! < position.get(v)!);
          }
        },
      ),
      { seed: 23, numRuns: 120 },
    );
  });

  it('property: 0-1 BFS distances agree with Bellman-Ford on random {0,1} graphs', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 7 }),
        fc.integer({ min: 0, max: 6 }),
        fc.array(
          fc.tuple(
            fc.integer({ min: 0, max: 6 }),
            fc.integer({ min: 0, max: 6 }),
            fc.constantFrom<0 | 1>(0, 1),
          ),
          { maxLength: 16 },
        ),
        (n, sourceRaw, rawEdges) => {
          const source = sourceRaw % n;
          const edges: [number, number, 0 | 1][] = rawEdges.map(([u, v, w]) => [u % n, v % n, w]);
          const expected = bellmanFord(
            n,
            edges.map(([u, v, w]) => [u, v, w]),
            source,
          ).dist;
          assert.deepEqual(zeroOneBFS(n, edges, source), expected);
        },
      ),
      { seed: 29, numRuns: 120 },
    );
  });

  it('Bipartite detection correctly identifies 2-colorable graphs vs odd-cycle graphs', () => {
    // Even cycle: 0 - 1 - 2 - 3 - 0 (Bipartite)
    const evenCycle: [number, number][] = [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
    ];
    assert.equal(isBipartite(4, evenCycle), true);

    // Triangle (odd cycle of 3): 0 - 1 - 2 - 0 (NOT Bipartite)
    const oddCycle: [number, number][] = [
      [0, 1],
      [1, 2],
      [2, 0],
    ];
    assert.equal(isBipartite(3, oddCycle), false);
  });
});

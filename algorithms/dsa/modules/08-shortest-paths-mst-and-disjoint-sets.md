# Module 08 — Shortest Paths, Minimum Spanning Trees & Disjoint Sets

Finding optimal paths and minimal spanning subgraphs in weighted networks represents a cornerstone of combinatorial optimization. This module examines Dijkstra's algorithm, negative cycle detection via Bellman-Ford, all-pairs shortest paths via Floyd-Warshall, minimum spanning tree invariants (Kruskal and Prim), and the near-constant-time Disjoint-Set Union (DSU) data structure.

---

## 1. Single-Source Shortest Paths: Dijkstra's Algorithm

Given a directed weighted graph $G = (V, E)$ with non-negative edge weights ($w(u, v) \ge 0$), **Dijkstra's Algorithm** finds the shortest path from a source $s$ to all vertices.

```mermaid
flowchart TD
    Init["Initialize dist[s] = 0, dist[v] = Infinity for all v != s\nInsert (0, s) into Min-Heap"] --> Pop["Pop node u with minimum dist[u] from Min-Heap"]
    Pop --> CheckSeen{"Has u been finalized?"}
    CheckSeen -->|"Yes"| Pop
    CheckSeen -->|"No"| Finalize["Mark u as finalized\nRelax all outgoing edges (u, v)"]
    Finalize --> Relax{"dist[u] + w(u, v) < dist[v]?"}
    Relax -->|"Yes"| Update["dist[v] = dist[u] + w(u, v)\nPush (dist[v], v) to Min-Heap"]
    Relax -->|"No"| CheckMore{"More edges?"}
    Update --> CheckMore
    CheckMore -->|"Yes"| Relax
    CheckMore -->|"No"| HeapEmpty{"Heap empty?"}
    HeapEmpty -->|"No"| Pop
    HeapEmpty -->|"Yes"| Done["All shortest paths finalized"]
```

![Animated trace of Dijkstra's algorithm showing min-heap extraction, edge relaxation, stale entry skipping, and the settled shortest-path tree](../assets/08-dijkstra-minheap-relaxation-animated.svg)

_Step-by-step Dijkstra execution: popping `(1, C)` relaxes `C -> B` from `4` to `3`, leaving `(4, B)` as a stale duplicate in the min-heap that is discarded in $O(1)$ when popped; the bottom-right panel summarizes the $A^{\ast}$ heuristic extension $f(n) = g(n) + h(n)$._

### Why Negative Edge Weights Break Dijkstra

Dijkstra relies on a **Greedy Monotonicity Invariant**: once a vertex $u$ is popped from the min-heap, its shortest path distance $\text{dist}[u]$ is permanently finalized and will never be improved. If an edge has a negative weight ($w(x, y) < 0$), a path traversing through $x$ and $y$ later could reduce $\text{dist}[u]$ after $u$ was already finalized, violating the greedy choice property and producing incorrect distances.

<!-- algorithm: DIJKSTRA lib=../examples/lib/shortest-paths-and-mst.ts#dijkstra -->

```text
DIJKSTRA(V, E, src)
1  dist = [INF]*V; dist[src] = 0
2  H = min-heap containing (0, src)
3  while H is not empty
4      // invariant: every finalized vertex popped with d == dist[u] holds its exact shortest-path distance
5      (d, u) = EXTRACT_MIN(H)
6      if d > dist[u]  continue
7      for each (v, w) in adj[u] where w >= 0
8          if dist[u] + w < dist[v]
9              dist[v] = dist[u] + w
10             INSERT(H, (dist[v], v))
11 return dist
```

**Complexity:** $O((V + E) \log V)$ time with binary heap (lazy deletion) and $O(V + E)$ space.

**Optimizations:** Lazy duplicate heap entries plus the `if d > dist[u] continue` guard skip stale relaxations in $O(1)$ without implementing decrease-key pointers, trading slightly higher peak heap size ($O(E)$ instead of $O(V)$) for simpler, cache-friendly code.

**Implementation:** [`shortest-paths-and-mst.ts`](../examples/lib/shortest-paths-and-mst.ts) (`dijkstra`). Python: [`dijkstra`](../examples/python/lib/shortest_paths_and_mst.py); Scala: [`dijkstra`](../examples/scala/lib/ShortestPathsAndMst.scala).

---

## 2. Negative Cycles & Bellman-Ford Algorithm

When edges can have negative weights, the **Bellman-Ford Algorithm** computes shortest paths and detects negative-weight cycles in $O(V \cdot E)$ time.

```mermaid
flowchart TD
    InitBF["Initialize dist[s] = 0, dist[v] = Infinity"] --> Rounds["Execute |V| - 1 Relaxation Passes over ALL edges E"]
    Rounds --> CheckRounds{"All |V| - 1 passes complete?"}
    CheckRounds -->|"No"| Rounds
    CheckRounds -->|"Yes"| PassV["Run 1 Additional Relaxation Pass (V-th Pass)"]
    PassV --> DidRelax{"Did ANY edge relax during pass V?"}
    DidRelax -->|"Yes"| NegCycle["NEGATIVE-WEIGHT CYCLE DETECTED!\nShortest paths undefined (-Infinity)"]
    DidRelax -->|"No"| ValidPaths["Valid Shortest Paths Finalized"]
```

### The Longest Simple Path Invariant

In a graph with $V$ vertices without negative cycles, any shortest path contains at most $V - 1$ edges. Therefore, relaxing all edges $V - 1$ times guarantees that all shortest paths are computed. If an edge can still relax on the $V$-th pass, a **negative-weight cycle** must exist, allowing an infinite loop of decreasing distances.

<!-- algorithm: BELLMAN_FORD lib=../examples/lib/shortest-paths-and-mst.ts#bellmanFord -->

```text
BELLMAN_FORD(V, E, src)
1  dist = [INF]*V; dist[src] = 0
2  for pass = 1 to V - 1
3      // invariant: after pass k, dist[v] <= shortest path to v using at most k edges
4      changed = false
5      for each (u, v, w) in E
6          if dist[u] != INF and dist[u] + w < dist[v]
7              dist[v] = dist[u] + w
8              changed = true
9      if not changed  break
10 hasNegCycle = false
11 for each (u, v, w) in E
12     if dist[u] != INF and dist[u] + w < dist[v]
13         hasNegCycle = true
14 return (dist, hasNegCycle)
```

**Complexity:** $O(V \cdot E)$ worst-case time and $\Theta(V)$ auxiliary space.

**Optimizations:** Checking `if not changed break` terminates early as soon as shortest paths converge (often well before $V - 1$ passes), and guarding `dist[u] != INF` avoids propagating negative cycles unreachable from `src` or subtracting from `Infinity`.

**Implementation:** [`shortest-paths-and-mst.ts`](../examples/lib/shortest-paths-and-mst.ts) (`bellmanFord`). Python: [`bellman_ford`](../examples/python/lib/shortest_paths_and_mst.py); Scala: [`bellmanFord`](../examples/scala/lib/ShortestPathsAndMst.scala).

---

## 3. All-Pairs Shortest Paths: The Floyd-Warshall Algorithm

To find the shortest distance between **every pair of vertices** $(i, j)$ in a graph with no negative cycles, the **Floyd-Warshall** dynamic programming algorithm runs in $\Theta(V^3)$ time and $\Theta(V^2)$ space:

```mermaid
flowchart LR
    direction LR
    subgraph Iteration["Floyd-Warshall Relaxation via Intermediate Node k"]
        I["Node i"] -->|"dist[i][k]"| K["Intermediate Node k"]
        K -->|"dist[k][j]"| J["Node j"]
        I -->|"dist[i][j] (direct)"| J
    end
```

### Dynamic Programming Recurrence

Let $D^{(k)}[i][j]$ be the shortest path from $i$ to $j$ using only intermediate vertices from the subset $\{0, 1, \dots, k\}$: $$D^{(k)}[i][j] = \min\left( D^{(k-1)}[i][j], \ D^{(k-1)}[i][k] + D^{(k-1)}[k][j] \right)$$

![Animated Bellman-Ford relaxation waves with V-th pass negative-cycle flag and Floyd-Warshall k-pivot matrix](../assets/08-bellman-ford-and-floyd-warshall-animated.svg)

_Left: Bellman-Ford completes $\|V\| - 1$ relaxation passes and detects a negative-weight cycle on the $V$-th pass when `C -> A` still improves `dist[A]`. Right: Floyd-Warshall advances intermediate pivot $k$ as the outermost loop to update $D[i][j] = \min(D[i][j], D[i][k] + D[k][j])$._

---

## 4. Minimum Spanning Trees: Cut & Cycle Properties

A **Minimum Spanning Tree (MST)** of a connected, undirected weighted graph $G = (V, E)$ is an acyclic subgraph spanning all $V$ vertices with the minimal total edge weight.

```mermaid
flowchart TD
    subgraph CutTheorem["The Cut Property"]
        Cut["Partition V into (S, V \\ S)"]
        Crossing["Light Edge: Smallest weight edge crossing the cut"]
        Cut --> Crossing
        Crossing --> InMST["Theorem: The light edge MUST belong to an MST!"]
    end
```

### 1. Kruskal's Algorithm (Edge Greedy + DSU)

1. Sort all edges $E$ in non-decreasing order of weight: $O(E \log E)$.
2. Initialize a Disjoint-Set Union (DSU) structure with $V$ singletons.
3. For each edge $(u, v, w)$:
   - If $\text{find}(u) \neq \text{find}(v)$: add $(u, v)$ to MST and call $\text{union}(u, v)$.
   - Else: discard (would create a cycle). **Complexity**: $O(E \log E) = O(E \log V)$.

<!-- algorithm: KRUSKAL_MST lib=../examples/lib/shortest-paths-and-mst.ts#kruskalMST -->

```text
KRUSKAL_MST(V, E)
1  sorted = sort E ascending by weight
2  dsu = MAKE_DSU(V)
3  mst = []; total = 0
4  for each (u, v, w) in sorted
5      // invariant: mst is a subset of some minimum spanning tree over G
6      if dsu.UNION(u, v)
7          APPEND(mst, (u, v, w))
8          total = total + w
9  return (total, mst)
```

**Complexity:** $O(E \log E)$ time ($O(E \log V)$ since $|E| \le V^2$) and $O(V + E)$ space.

**Optimizations:** DSU union-by-rank plus path compression reduces cycle checks to $O(\alpha(V))$ amortized time, and early-stopping once `length(mst) == V - 1` skips remaining heavier edges on dense connected graphs.

**Implementation:** [`shortest-paths-and-mst.ts`](../examples/lib/shortest-paths-and-mst.ts) (`kruskalMST`). Python: [`kruskal_mst`](../examples/python/lib/shortest_paths_and_mst.py); Scala: [`kruskalMST`](../examples/scala/lib/ShortestPathsAndMst.scala).

### 2. Prim's Algorithm (Vertex Cut Expansion)

Grows an MST from an arbitrary starting vertex using a Priority Queue, repeatedly adding the minimum-weight edge connecting the tree to an unvisited vertex (identical structure to Dijkstra). **Complexity**: $O((V + E) \log V)$.

---

## 5. Disjoint-Set Union (DSU / Union-Find) & The Inverse Ackermann Bound

The **Disjoint-Set Union (DSU)** data structure maintains a collection of disjoint dynamic sets supporting two operations:

- `find(u)`: Returns the representative (root) of the set containing $u$.
- `union(u, v)`: Merges the set containing $u$ with the set containing $v$.

```mermaid
flowchart TD
    subgraph PathCompression["Path Compression Optimization"]
        direction LR
        Before["Before: 4 -> 3 -> 2 -> 1 (Root)"]
        After["After find(4): 4 -> 1, 3 -> 1, 2 -> 1 (Flattened to Root)"]
        Before -->|"find(4) flattens pointers"| After
    end
```

### Two Essential Optimizations

1. **Union by Rank (or Size)**: Always attach the tree with smaller depth/size under the root of the larger tree, bounding uncompressed tree height to $O(\log n)$.
2. **Path Compression**: During `find(x)`, point every visited node directly to the root:
   ```typescript
   find(x: number): number {
     if (this.parent[x] !== x) {
       this.parent[x] = this.find(this.parent[x]!); // Flattens tree
     }
     return this.parent[x]!;
   }
   ```

![Animated Kruskal MST, Disjoint-Set Union path compression, and Prim priority-queue cut expansion](../assets/08-kruskal-prim-mst-and-dsu-animated.svg)

_Kruskal adds sorted edges while skipping cycles via DSU (whose `find(4)` path compression flattens `4 -> 3 -> 2 -> 1` directly to root `1` under Union by Rank), paired with Prim's priority-queue expansion across the cut `(S, V \ S)`._

### The Inverse Ackermann Bound: $O(\alpha(n))$

**Tarjan's Theorem (1975)**: Any sequence of $m$ operations on a DSU with $n$ elements using both path compression and union by rank runs in: $$O(m \cdot \alpha(n)) \text{ total time}$$ where $\alpha(n)$ is the **Inverse Ackermann Function**. Because Ackermann's function $A(k)$ grows at an astronomical rate ($A(4) = 2^{2^{2^{65536}}}$), its inverse $\alpha(n) \le 4$ for any input $n$ smaller than the number of atoms in the observable universe ($10^{80}$). Thus, DSU operations run in **strictly $O(1)$ amortized time** for all physical engineering purposes.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Disconnected negative-weight cycles escaping single-source Bellman-Ford**

- **Naive assumption / failure mode:** Running `bellmanFord(V, E, src)` from a single start vertex `src` to verify globally that a currency-arbitrage or billing graph contains no negative-weight cycles.
- **Mechanism and observable signal:** Because relaxations guard `dist[u] !== Infinity`, a negative cycle located in a component unreachable from `src` never relaxes; `hasNegativeCycle` returns `false` while arbitrage loops or unbounded discounts persist elsewhere in the graph.
- **Production practice and trade-off:** Add a virtual super-source with zero-weight edges to every vertex (or initialize all `dist[v] = 0` when only cycle detection is needed), paying one extra pass over $V$ vertices to detect negative cycles in every component.

**Case 2: Missing stale-entry guard degrading Dijkstra under dense relaxations**

- **Naive assumption / failure mode:** Pushing updated `(newDist, v)` tuples into a binary min-heap without checking `if (d > dist[u]) continue` when popping.
- **Mechanism and observable signal:** Every obsolete distance entry re-scans all outgoing edges of `u`; on graphs with frequent relaxations, edge inspections multiply and worst-case work inflates above $O((V + E) \log V)$ alongside unnecessary heap insertions.
- **Production practice and trade-off:** Guard pops with `if (d > dist[u]) continue` (skipping stale duplicates in $O(1)$), or switch to an indexed binary heap with true `decreaseKey` when memory pressure forbids $O(E)$ queued heap entries.

## Expert and Niche Boundary Cases

- **Negative-weight cycle reachable from source detected on the $V$-th pass — Trigger:** Including a negative-sum directed cycle such as `1 -> 2 (1), 2 -> 3 (-3), 3 -> 1 (1)` reachable from `0 -> 1 (5)` inside Bellman-Ford. **Observable signal:** After `V - 1` passes, an edge still satisfies `dist[u] + w < dist[v]`, flipping `hasNegativeCycle` to `true`. **Blast radius:** Infinite-loop shortest-path loops, unbounded arbitrage paths, or garbage distance metrics if callers ignore the flag. **Decision/containment rule:** Always check `hasNegativeCycle` before reading `dist[]`; distinguish unreachable cycles via a super-source when global cycle freedom is required. Proof: [`../examples/shortest-paths-and-mst.test.ts`](../examples/shortest-paths-and-mst.test.ts) › `"Bellman-Ford handles negative edge weights and flags negative-weight cycles"` — verifies exact distance `2` on a negative-edge acyclic graph and `hasNegativeCycle === true` on the `1 -> 2 -> 3 -> 1` negative cycle.
- **DSU equal-rank branch linking raw arguments instead of roots — Trigger:** Writing `this.parent[y] = x` instead of `this.parent[rootY] = rootX` inside the equal-rank merge branch of Disjoint-Set Union. **Observable signal:** Calling `union` on non-root nodes detaches `rootY` from `y`, so `find(rootY) !== find(x)` even though the sets were supposedly merged. **Blast radius:** Broken Kruskal MST cycle checks (phantom disconnected components or accidental cycles) and corrupted equivalence classes. **Decision/containment rule:** Always resolve `rootX = find(x)` and `rootY = find(y)` before mutating `parent` or `rank`, and never index `parent` by raw caller IDs. Proof: [`../examples/shortest-paths-and-mst.test.ts`](../examples/shortest-paths-and-mst.test.ts) › `"Kruskal's algorithm computes the Minimum Spanning Tree using DSU"` — asserts exact MST weight `6` and `3` edges on a `4`-node graph exercising DSU merges and cycle rejection.
- **Disconnected MST forests accepted silently as spanning trees — Trigger:** Calling `kruskalMST` on a disconnected graph and treating `mstEdges` as a single spanning tree without asserting `mstEdges.length === V - 1`. **Observable signal:** `kruskalMST` returns a minimum spanning _forest_ containing fewer than `V - 1` edges, leaving unreachable islands disconnected while returning a finite `totalWeight`. **Blast radius:** Partitioned network topologies or incomplete infrastructure plans misreported as connected. **Decision/containment rule:** Validate `mstEdges.length === V - 1` (for `V > 0`) at callers that require full connectivity, or explicitly name the output a forest. Proof: non-executable — the executable test asserts a connected `4`-node graph (`mstEdges.length === 3`) rather than a disconnected forest; see [§4](#1-kruskals-algorithm-edge-greedy--dsu).

## Continuity

- **Previous module:** [Module 07: Graph Foundations, Traversals & Topological Sorting](07-graph-foundations-and-traversals.md) covers unweighted BFS/DFS, 0-1 BFS, topological sorting, and SCCs.
- **Next module:** [Module 09: Recursion, Backtracking & Divide-and-Conquer](09-recursion-backtracking-and-divide-and-conquer.md) moves from polynomial graph optimization into exponential state-space search, bitmask pruning, and divide-and-conquer speedups.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 08 at stop 8 of the ordered curriculum route (weighted shortest paths, MSTs, and DSU).
- **Bounded model check:** `examples/tla/08-disjoint-set-union.tla.ts` checks `DisjointSetUnion` (`partitionMatchesModel`) on 4 elements within 3 unions (paired with `negative/08-disjoint-set-union-violates-invariant.tla.ts`).
- **Cross-track ownership:** [dsa · Module 15 §4: Informed Search: Heuristics, Greedy Best-First and A*](15-ai-search-and-adversarial-search.md#4-informed-search-heuristics-greedy-best-first-and-a) extends Dijkstra (`h = 0`) with admissible/consistent heuristics; [distributed-systems · Module 12 §4: Formal Methods: TLA+ and PlusCal](../../../architecture/distributed-systems/modules/12-verification-testing-and-fault-injection.md#4-formal-methods-tla-and-pluscal) owns formal specification methodology, while this module owns Dijkstra, Bellman-Ford, Floyd-Warshall, MSTs, and DSU.

## Interview Drill

<details><summary>1. Can Dijkstra's algorithm work if all edge weights are decreased by a constant C to eliminate negative numbers?</summary>

**No, adding or subtracting a constant across all edges changes the shortest path!** If path $P_1$ uses 1 edge of weight 10, and path $P_2$ uses 10 edges of weight 1 each, both paths initially have length 10. If we add a constant $+5$ to all edges:

- $P_1$ cost becomes $10 + 5 = 15$.
- $P_2$ cost becomes $10 + (10 \times 5) = 60$. Adding a constant penalizes paths with more edges, altering the shortest path topology. Reweighting edges safely requires **Johnson's Algorithm** (using node potentials $h(u)$ derived from Bellman-Ford).

</details>

<details><summary>2. Why does Kruskal's algorithm sort edges while Prim's algorithm does not require pre-sorting?</summary>

Kruskal's algorithm operates on the global edge set: it processes edges in globally increasing order of weight and uses DSU to prevent cycles, which requires sorting all $E$ edges upfront ($O(E \log E)$). Prim's algorithm operates locally by expanding a single connected tree: it uses a Priority Queue to dynamically extract the smallest-weight edge crossing the cut between the tree and the remaining unvisited vertices.
</details>

<details><summary>3. In Floyd-Warshall, why must the k-loop (intermediate node) be the outermost loop?</summary>

The dynamic programming definition is $D^{(k)}[i][j]$: shortest path using intermediate nodes strictly from $\{0 \dots k\}$. For $D^{(k)}[i][j]$ to be computed correctly, all subproblems $D^{(k-1)}[i][k]$ and $D^{(k-1)}[k][j]$ must have already been finalized for all pairs $(i, j)$ across the entire graph. Placing the $k$-loop inside would attempt to calculate paths through node $k$ before paths through previous intermediate nodes were known, producing incorrect lengths.
</details>

<details><summary>4. What is the difference between an admissible heuristic and a consistent heuristic in A* search?</summary>

- **Admissible**: The heuristic never overestimates the true cost to reach the goal: $h(n) \le d(n, \text{goal})$ for all $n$. Admissibility guarantees that A* tree search finds an optimal shortest path.
- **Consistent (Monotonic)**: For every node $n$ and neighbor $p$, $h(n) \le c(n, p) + h(p)$, and $h(\text{goal}) = 0$ (satisfies the triangle inequality). Consistency guarantees that when A* graph search visits a node, its shortest path is already finalized, meaning nodes never need to be re-opened in the closed set.

</details>

<details><summary>5. How can Disjoint-Set Union be used to detect cycles in an undirected graph online?</summary>

Initialize DSU with each vertex in its own set. Process each undirected edge $(u, v)$ as it arrives:

1. Check if $\text{find}(u) === \text{find}(v)$.
2. If true, both vertices already belong to the same connected component. Adding edge $(u, v)$ provides an alternate path between them, immediately creating a cycle!
3. If false, call $\text{union}(u, v)$. This detects cycles in $O(\alpha(V))$ amortized time per edge.

</details>

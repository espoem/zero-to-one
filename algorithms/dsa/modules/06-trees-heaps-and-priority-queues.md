# Module 06 — Trees, Heaps & Priority Queues

Hierarchical tree structures organize data non-linearly to support logarithmic search, insertion, and range queries. This module establishes the structural invariants of balanced search trees, $O(1)$-space Morris traversals, linear-time heap construction, and specialized range-query structures (Segment and Fenwick trees).

---

## 1. Binary Tree Traversals & The Morris $O(1)$-Space Traversal

Standard tree traversals (Pre-order, In-order, Post-order) require $O(h)$ auxiliary stack memory, which degrades to $O(n)$ space on skewed trees.

```mermaid
flowchart TD
    subgraph Tree["Binary Search Tree Traversal"]
        Root["4 (Root)"]
        L1["2"]
        R1["6"]
        L2["1"]
        L3["3"]
        R2["5"]
        R3["7"]

        Root --> L1
        Root --> R1
        L1 --> L2
        L1 --> L3
        R1 --> R2
        R1 --> R3
    end
```

### Morris In-Order Traversal (Threaded Binary Tree)

Joseph Morris (1979) introduced an algorithm to traverse a binary tree in $O(n)$ time and **strictly $O(1)$ auxiliary space** without modifying tree nodes or using recursion.

```mermaid
flowchart TD
    Start["Current = Root"] --> HasLeft{"Does Current have a left child?"}
    HasLeft -->|"No"| Visit1["Visit Current -> Current = Current.right"]
    HasLeft -->|"Yes"| FindPred["Find In-Order Predecessor (rightmost node in left subtree)"]
    FindPred --> HasThread{"Does Predecessor.right point to Current?"}
    HasThread -->|"No"| CreateThread["Create temporary thread: Pred.right = Current -> Current = Current.left"]
    HasThread -->|"Yes"| RemoveThread["Remove thread: Pred.right = null -> Visit Current -> Current = Current.right"]
    Visit1 --> CheckEnd{"Current == null?"}
    RemoveThread --> CheckEnd
    CreateThread --> HasLeft
    CheckEnd -->|"No"| HasLeft
    CheckEnd -->|"Yes"| Done["Traversal Complete (O(1) space, O(n) time)"]
```

Every edge is traversed at most three times: once to find the predecessor and create the thread, once to traverse into the left subtree, and once to find the predecessor and delete the thread. Overall time is $\Theta(n)$ with $O(1)$ memory.

<!-- algorithm: MORRIS_INORDER lib=../examples/lib/trees-and-heaps.ts#morrisInOrder -->

```text
MORRIS_INORDER(root)
1  cur = root; result = []
2  while cur != NIL
3      // invariant: every node already strictly left of cur in in-order is visited; temporary threads only point to ancestors of cur
4      if cur.left == NIL
5          APPEND(result, cur.val)
6          cur = cur.right
7      else
8          pred = cur.left
9          while pred.right != NIL and pred.right != cur
10             pred = pred.right
11         if pred.right == NIL
12             pred.right = cur
13             cur = cur.left
14         else
15             pred.right = NIL
16             APPEND(result, cur.val)
17             cur = cur.right
18 return result
```

**Complexity:** $\Theta(n)$ time and $O(1)$ auxiliary space (excluding output).

**Optimizations:** Reusing empty `pred.right` pointers eliminates the $O(h)$ recursion/explicit stack; however, temporary pointer mutations make the tree unsafe for concurrent readers unless exclusive access is guaranteed, and throwing mid-traversal leaks cycles until manually unwound.

**Implementation:** [`trees-and-heaps.ts`](../examples/lib/trees-and-heaps.ts) (`morrisInOrder`). Python: [`morris_in_order`](../examples/python/lib/trees_and_heaps.py); Scala: [`morrisInOrder`](../examples/scala/lib/TreesAndHeaps.scala).

### Lowest Common Ancestor (LCA): Parent Climbing, Binary Lifting, and Euler-Tour RMQ

The **lowest common ancestor** of nodes $u$ and $v$ in a rooted tree is the deepest node that is an ancestor of both. Three standard realizations trade preprocessing for query time:

1. **Parent climbing:** raise the deeper node until depths match, then climb both parents together. Correct by the depth invariant, but $O(h)$ per query (worst-case $O(n)$ on a skewed tree).
2. **Binary lifting:** preprocess `up[k][v]` = the $2^k$-th ancestor of $v$ in $O(n \log n)$ time/space. To query, lift $u$ and $v$ to equal depth, then for $k$ descending from $\lfloor\log_2 n\rfloor$ to $0$, move both up when `up[k][u] != up[k][v]`; their parent is the LCA. **Invariant:** after the lifting loop, the parents of $u$ and $v$ are the same node and neither $u$ nor $v$ is above the LCA; each bit of the depth difference is consumed once, giving $O(\log n)$ per query.
3. **Euler tour + RMQ:** record the Euler walk of node visits with depth; the LCA is the minimum-depth node between the first occurrences of $u$ and $v$. Sparse-table RMQ answers in $O(1)$ after $O(n \log n)$ preprocessing (or $O(n)$ with ±1 RMQ), useful when queries are online and numerous.

<!-- algorithm: BINARY_LIFTING_LCA lib=../examples/lib/sweep-line-lca-and-tree-dp.ts#BinaryLifting -->

```text
BINARY_LIFTING_LCA(root, u, v)
1  depth[root] = 0; up[0][root] = root
2  DFS from root setting depth[c] = depth[p] + 1 and up[0][c] = p
3  for k = 1 to floor(log2 n)
4      for x = 0 to n - 1
5          up[k][x] = up[k - 1][up[k - 1][x]]
6  if depth[u] < depth[v]  SWAP(u, v)
7  diff = depth[u] - depth[v]
8  for k = 0 to floor(log2 n)
9      if (diff >> k) & 1 == 1  u = up[k][u]
10 if u == v  return u
11 for k = floor(log2 n) down to 0
12     // invariant: u != v, depth[u] == depth[v], and neither u nor v is an ancestor of the other
13     if up[k][u] != up[k][v]
14         u = up[k][u]; v = up[k][v]
15 return up[0][u]
```

**Complexity:** $O(n \log n)$ preprocessing time and space; $O(\log n)$ time per LCA query.

**Optimizations:** Power-of-two jump tables reduce skewed-tree queries from $O(n)$ parent climbing to $O(\log n)$; Euler-tour + sparse-table RMQ improves queries to $O(1)$ while keeping $O(n \log n)$ preprocessing at the cost of higher constant memory and no online node insertions.

**Implementation:** [`sweep-line-lca-and-tree-dp.ts`](../examples/lib/sweep-line-lca-and-tree-dp.ts) (`BinaryLifting`). Python: [`BinaryLifting`](../examples/python/lib/sweep_line_lca_and_tree_dp.py); Scala: [`BinaryLifting`](../examples/scala/lib/SweepLineLcaAndTreeDp.scala).

The executable tests in [`examples/sweep-line-lca-and-tree-dp.test.ts`](../examples/sweep-line-lca-and-tree-dp.test.ts) compare binary lifting against parent climbing on random trees and assert the ancestor invariant for every query.

---

## 2. Self-Balancing Binary Search Trees: AVL vs Red-Black

Unbalanced BSTs degrade to $O(n)$ linked lists under sequential insertions. Self-balancing trees guarantee $O(\log n)$ height by performing **tree rotations**.

```mermaid
flowchart LR
    subgraph LeftRotation["Left Rotation around X"]
        direction LR
        X1["X"] --> A1["alpha"]
        X1 --> Y1["Y"]
        Y1 --> B1["beta"]
        Y1 --> C1["gamma"]
    end

    subgraph RightRotation["Right Rotation around Y"]
        direction LR
        Y2["Y"] --> X2["X"]
        Y2 --> C2["gamma"]
        X2 --> A2["alpha"]
        X2 --> B2["beta"]
    end

    LeftRotation <==> RightRotation
```

### AVL Trees (Strict Balance)

- **Invariant**: For every node $x$, the **Balance Factor** $\text{BF}(x) = \text{height}(\text{left}) - \text{height}(\text{right}) \in \{-1, 0, +1\}$.
- **Height Bound**: Maximum height $h < 1.44 \log_2(n + 2)$.
- **Rebalancing**: 4 rotation cases:
  1. **Left-Left (LL)**: Single Right Rotation.
  2. **Right-Right (RR)**: Single Left Rotation.
  3. **Left-Right (LR)**: Left Rotation on left child, then Right Rotation on root.
  4. **Right-Left (RL)**: Right Rotation on right child, then Left Rotation on root.
- **Use Case**: Read-heavy workloads where fast $O(\log n)$ lookup dominates over updates.

### Red-Black Trees (Relaxed Balance)

Standard in Linux kernel `rbtree`, C++ `std::map`, and Java `TreeMap`:

- **5 Axiomatic Invariants**:
  1. Every node is either **Red** or **Black**.
  2. The root is always **Black**.
  3. All leaf nodes (NIL sentinels) are **Black**.
  4. If a node is **Red**, both of its children must be **Black** (no two consecutive reds).
  5. Every simple path from any node to any of its descendant leaves contains the identical number of black nodes (**Black-Height**, $bh(x)$).
- **Height Theorem**: A red-black tree with $n$ internal nodes has height: $$h \le 2 \log_2(n + 1)$$
- **Trade-off**: Slightly taller than AVL trees, but insertions/deletions require at most **2 rotations** for insertion and **3 rotations** for deletion, making it superior for write-heavy workloads.

![Animated visualization of Morris O(1)-space threading, AVL LR double rotation, and Red-Black insertion fixup](../assets/06-morris-avl-red-black-rotations-animated.svg)

_Animation: Morris traversal threads `pred.right = cur` and clears it on return in $O(1)$ space, AVL LR double rotation straightens then lifts the middle node to restore balance factors in $\{-1, 0, +1\}$, and Red-Black insertion fixup chooses recoloring (Red uncle) or rotation (Black uncle) to preserve black-height._

---

## 3. Binary Heaps & Priority Queues

A **Binary Heap** is a complete binary tree stored compactly in a single flat array without pointers.

```mermaid
flowchart TD
    subgraph MinHeapTree["Min-Heap Structural Invariant: Parent <= Children"]
        N0["[0]: 2"]
        N1["[1]: 5"]
        N2["[2]: 3"]
        N3["[3]: 9"]
        N4["[4]: 8"]
        N5["[5]: 7"]
        N6["[6]: 4"]

        N0 --> N1
        N0 --> N2
        N1 --> N3
        N1 --> N4
        N2 --> N5
        N2 --> N6
    end
```

### Array Indexing Formulas (0-based)

For node at index $i$: $$\text{parent}(i) = \left\lfloor \frac{i - 1}{2} \right\rfloor, \quad \text{left}(i) = 2i + 1, \quad \text{right}(i) = 2i + 2$$

### Linear-Time Heapify Proof: $O(n)$ `buildHeap`

Instead of calling `push` $n$ times ($O(n \log n)$), `buildHeap` runs `siftDown` bottom-up starting from the lowest non-leaf node $\lfloor n/2 \rfloor - 1$ down to index 0:

- At height $h$, there are at most $\lceil n / 2^{h+1} \rceil$ nodes.
- A node at height $h$ can sift down at most $h$ levels. Total cost: $$\sum_{h=0}^{\lfloor \log_2 n \rfloor} \left\lceil \frac{n}{2^{h+1}} \right\rceil O(h) = O\left( n \sum_{h=0}^{\infty} \frac{h}{2^h} \right)$$ Using the geometric series $\sum_{h=0}^\infty \frac{h}{2^h} = 2$: $$\text{Total Cost} = O(2n) = O(n) \quad \text{strictly linear time!}$$

### Top-$k$ with a Bounded Heap

To keep the $k$ **largest** values of a stream, use a **min**-heap with at most $k$ values. This sounds reversed, but the only question for a new value is: is it larger than the smallest of the values that are kept? A min-heap answers it in $O(1)$.

<!-- algorithm: LARGEST_K lib=../examples/lib/trees-and-heaps.ts#largestK -->

```text
LARGEST_K(stream, k)
1  H = empty min-heap
2  for each x in stream
3      // invariant: H holds the min(k, count) largest values read so far
4      if |H| < k
5          HEAP_INSERT(H, x)
6      else if k > 0 and x > HEAP_MINIMUM(H)
7          HEAP_EXTRACT_MIN(H)
8          HEAP_INSERT(H, x)
9  return the values of H in descending order
```

**Complexity:** $O(n \log k)$ in the worst case, $O(k)$ space.

**Optimizations:** The comparison in line 6 rejects most values without a change of the heap. For values in random order, the expected number of replacements is about $k \ln(n/k)$, so the time is close to $O(n)$; the trade-off is that ascending input still causes $n - k$ replacements. One combined operation for lines 7 and 8 (`heapreplace` in Python) needs one sift instead of two.

| Situation | Choice |
| :-- | :-- |
| Stream, or data larger than memory | Bounded heap |
| Array in memory, order of the result not needed | Quickselect, $O(n)$ expected ([Module 04 §4](04-sorting-selection-and-search-invariants.md#4-linear-time-selection-quickselect--median-of-medians)); it changes the array |
| $k$ close to $n$ | Sort everything |
| Data on several machines | The top $k$ of each machine, then the top $k$ of these. This is exact only if one machine holds **all** data of a key. Counts of one key that are spread over machines can lose a winner |

**Implementation:** [`trees-and-heaps.ts`](../examples/lib/trees-and-heaps.ts) (`largestK`). Python: [`largest_k`](../examples/python/lib/trees_and_heaps.py); Scala: [`largestK`](../examples/scala/lib/TreesAndHeaps.scala).

### Merging $k$ Sorted Lists

The smallest value that is not yet in the output is always at the head of one of the lists. A heap with one head per list finds it in $O(\log k)$ instead of $k$ comparisons.

<!-- algorithm: MERGE_SORTED lib=../examples/lib/trees-and-heaps.ts#mergeSorted -->

```text
MERGE_SORTED(L, k)
1  H = empty min-heap ordered by (value, list)
2  for i = 1 to k
3      if L[i] is not empty
4          HEAP_INSERT(H, (L[i][1], i, 1))
5  out = empty list
6  while H is not empty
7      // invariant: out is sorted and holds all removed values; H holds the first remaining value of each list
8      (value, i, p) = HEAP_EXTRACT_MIN(H)
9      append value to out
10     if p < length(L[i])
11         HEAP_INSERT(H, (L[i][p + 1], i, p + 1))
12 return out
```

**Complexity:** $O(N \log k)$ for $N$ values in total, $O(k)$ space without the output.

**Optimizations:** The list number in the key makes the merge stable, and it decides which version of a key comes first when newer files have smaller numbers. Replacing the top instead of removing and inserting saves one sift. A database reads each list in blocks, so $k$ lists need $k$ buffers; this memory limits $k$, and more lists are merged in several passes.

This is the core of an external sort and of the compaction in an LSM tree ([data-systems · Module 02](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md)).

**Implementation:** [`trees-and-heaps.ts`](../examples/lib/trees-and-heaps.ts) (`mergeSorted`). Python: [`merge_sorted`](../examples/python/lib/trees_and_heaps.py); Scala: [`mergeSorted`](../examples/scala/lib/TreesAndHeaps.scala).

![Animated walkthrough of O(n) bottom-up buildHeap, Two-Heaps Streaming Median, and Indexed Priority Queue](../assets/06-binary-heap-buildheap-two-heaps-animated.svg)

_Animation: Bottom-up `buildHeap` sifts down from `floor(n/2) - 1` across tree and flat array in $O(n)$, Two-Heaps keeps `maxHeap.peek() <= minHeap.peek()` for $O(1)$ median reads, and an Indexed PQ uses `inv[id]` to locate and `siftUp` priority changes in $O(\log n)$._

---

## 4. Range Query Data Structures: Fenwick vs Segment Trees

When an algorithm must execute frequent point updates and range queries (e.g. range sum or range minimum):

```mermaid
flowchart TD
    subgraph BIT["Fenwick Tree (Binary Indexed Tree)"]
        B1["T[1] = A[1]"]
        B2["T[2] = A[1..2]"]
        B4["T[4] = A[1..4]"]
        B8["T[8] = A[1..8]"]
        B2 --> B4 --> B8
    end
```

### Fenwick Tree (Binary Indexed Tree / BIT)

- Stored as a 1-indexed array $T$ of size $n + 1$.
- Each index $i$ is responsible for the sum of elements in range $[i - \text{lowbit}(i) + 1, i]$, where: $$\text{lowbit}(i) = i \ \& \ (-i)$$
- **Point Update**: $i \leftarrow i + \text{lowbit}(i)$ (takes $O(\log n)$).
- **Prefix Sum**: $i \leftarrow i - \text{lowbit}(i)$ (takes $O(\log n)$).
- Memory: Exactly $n$ words ($O(n)$ space, zero pointer overhead).

<!-- algorithm: FENWICK_ADD lib=../examples/lib/trees-and-heaps.ts#FenwickTree -->

```text
FENWICK_ADD(T, n, idx, delta)
1  i = idx + 1
2  while i <= n
3      // invariant: every visited slot i covers idx within [i - lowbit(i) + 1, i]
4      T[i] = T[i] + delta
5      i = i + (i & -i)
```

**Complexity:** $O(\log n)$ time per update or prefix query, $O(n)$ space ($n + 1$ words).

**Optimizations:** Advancing by `lowbit(i) = i & -i` updates only the $O(\log n)$ covering intervals with zero pointers; building in $O(n)$ via `T[i + lowbit(i)] += T[i]` beats $n$ individual `add` calls ($O(n \log n)$), while trading away support for non-invertible operations like Range Minimum Query.

**Implementation:** [`trees-and-heaps.ts`](../examples/lib/trees-and-heaps.ts) (`FenwickTree`). Python: [`FenwickTree`](../examples/python/lib/trees_and_heaps.py); Scala: [`FenwickTree`](../examples/scala/lib/TreesAndHeaps.scala).

![Animated Fenwick Tree lowbit coverage map, upward point updates, and downward prefix sums](../assets/06-fenwick-bit-lowbit-animated.svg)

_Animation: Each slot `T[i]` aggregates `[i - lowbit(i) + 1, i]`, so `add(3, +5)` climbs `3 -> 4 -> 8` via `i += i & -i` and `prefixSum(7)` sums disjoint intervals `7 -> 6 -> 4 -> 0` via `i -= i & -i`._

### Segment Tree

- A full binary tree where each node represents an interval $[L, R]$.
- Can support non-invertible operations (such as **Range Minimum Query / RMQ**, which Fenwick trees cannot handle natively).
- **Lazy Propagation**: Defers range updates to child subtrees, achieving $O(\log n)$ range updates and range queries simultaneously.
- Memory: Requires $4n$ array slots.

---

## 5. Tries (Prefix Trees)

A **Trie** is an $m$-ary tree where edges are labeled with characters, enabling $O(L)$ key insertion, lookup, and prefix search (where $L$ is string length), independent of the number of keys stored.

```mermaid
flowchart TD
    Root["(Root)"] -->|'c'| C["'c'"]
    C -->|'a'| CA["'ca'"]
    CA -->|'t'| CAT["'cat' (Word End)"]
    CA -->|'r'| CAR["'car' (Word End)"]
    CAR -->|'t'| CART["'cart' (Word End)"]
```

![Animated trace of Segment Tree lazy pushDown and Trie shared-prefix traversal](../assets/06-segment-tree-lazy-and-trie-animated.svg)

_Animation: Segment Tree range updates park deferred `lazy` tags on fully covered intervals and execute `pushDown` only on partial-overlap queries, while a Trie walks shared character edges `'c' -> 'a' -> 'r' -> 't'` in $O(L)$ time independent of dictionary size._

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Morris traversal corrupting shared read-only trees on exception or concurrent read**

- **Naive assumption / failure mode:** Running $O(1)$-space Morris in-order traversal against a cached BST served concurrently to reader threads or wrapped in a visitor callback that can throw.
- **Mechanism and observable signal:** While `pred.right = cur` is installed, the tree temporarily contains a cycle; a concurrent reader enters an infinite loop or reads duplicated subtrees, and an exception escaping before `pred.right = null` leaves the cycle permanently baked into the tree structure.
- **Production practice and trade-off:** Reserve Morris traversal for single-owner offline passes with `try/finally` unwinding or copy-free generators that finish cleanly; otherwise use an explicit heap-allocated stack (`O(h)` memory) to keep the tree immutable to readers.

**Case 2: Missing lazy propagation turning Segment Tree range updates into $O(n \log n)$ stalls**

- **Naive assumption / failure mode:** Implementing range-add queries on a Segment Tree by recursing down to every leaf inside `[L, R]`, or caching `lazy` tags without pushing them down before answering partial-overlap reads.
- **Mechanism and observable signal:** Updating `[0, n - 1]` visits $2n - 1$ nodes per update instead of $O(\log n)$ (causing CPU saturation under bulk writes), whereas skipping `pushDown` returns stale child sums after an ancestor range update.
- **Production practice and trade-off:** Push lazy tags lazily to immediate children on descent and recompute the parent aggregate on unwind, trading extra constant factors and $4n$ slot overhead (versus Fenwick's $n + 1$) for $O(\log n)$ range updates on arbitrary associative operators.

## Expert and Niche Boundary Cases

- **Binary lifting handles equal-depth distinct nodes without jumping past the LCA — Trigger:** Querying `lca(u, v)` on unbalanced or random trees where `depth[u] !== depth[v]` or where one node is a direct ancestor of the other (`u === v` after equalizing depth). **Observable signal:** Returning `up[0][u]` unconditionally when `u === v` overshoots to the parent of the true LCA, while ascending instead of descending bit order fails to consume the largest non-matching power of two. **Blast radius:** Wrong ancestor paths, invalid tree-distance calculations, and broken subtree queries. **Decision/containment rule:** Return `u` immediately if `u === v` after equalizing depths, then descend `k` from `floor(log2 n)` to `0` advancing both pointers only when `up[k][u] !== up[k][v]`. Proof: [`../examples/sweep-line-lca-and-tree-dp.test.ts`](../examples/sweep-line-lca-and-tree-dp.test.ts) › `"binary lifting agrees with parent climbing on random trees and preserves the LCA ancestor invariant"` — checks exact agreement with `lcaClimb` and verifies `ancestor(u, lca) && ancestor(v, lca)` across 80 random trees.
- **Two-heap streaming median imbalance or empty-stream read — Trigger:** Rebalancing `MedianFinder` when the upper min-heap grows larger than the lower max-heap, or invoking `findMedian()` before any `addNum` call. **Observable signal:** Returning `maxHeap.peek()` on odd counts returns the wrong middle element if `minHeap.size > maxHeap.size`, while reading an empty heap returns `undefined`. **Blast radius:** Silent off-by-one latency/metric percentile corruption in streaming aggregators. **Decision/containment rule:** Keep `maxHeap.size === minHeap.size` or `maxHeap.size === minHeap.size + 1` after every insertion and guard empty reads explicitly at the caller boundary. Proof: [`../examples/trees-and-heaps.test.ts`](../examples/trees-and-heaps.test.ts) › `"MedianFinder computes running stream medians via Two Heaps"` — asserts running medians `1, 1.5, 2, 2.5, 3` across odd and even insert counts.
- **Trie prefix matches confused with full-word membership — Trigger:** Returning `node !== null` from `trie.search(word)` without checking the terminal end-of-word flag after inserting a longer word such as `apple`. **Observable signal:** `search('app')` falsely returns `true` when only `apple` was inserted, breaking dictionary validation and exact-token filters. **Blast radius:** False-positive command/route/lexicon matches whenever one valid token is a prefix of another. **Decision/containment rule:** Separate `startsWith(prefix)` (path exists) from `search(word)` (path exists and `node.isEnd === true`), updating `isEnd` only at the terminal character. Proof: [`../examples/trees-and-heaps.test.ts`](../examples/trees-and-heaps.test.ts) › `"Trie correctly inserts, searches full words, and matches prefixes"` — asserts `search(app)` is `false` while `startsWith(app)` is `true` after inserting `apple`, then `search(app)` is `true` once `app` is inserted.

## Continuity

- **Previous module:** [Module 05: Interview Pattern Catalog: Linear & Two Pointers](05-interview-patterns-linear-and-pointers.md) covers linear scans, monotonic queues, and sweep lines before introducing hierarchical trees.
- **Next module:** [Module 07: Graph Foundations, Traversals & Topological Sorting](07-graph-foundations-and-traversals.md) generalizes trees (connected acyclic graphs) to arbitrary directed and undirected networks.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 06 at stop 6 of the ordered curriculum route (trees, heaps, range queries, and tries).
- **Bounded model checks:** `examples/tla/06-fenwick-tree.tla.ts`, `06-median-finder.tla.ts`, `06-min-heap.tla.ts`, and `06-trie.tla.ts` bound-check each structure with paired seeded-bug mutants under `examples/tla/negative/`.
- **Cross-track ownership:** [data-systems · Module 02 §2: In-Place Update Engines: B-Trees, B+Trees, and B-Link Trees](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md#2-in-place-update-engines-b-trees-btrees-and-b-link-trees) owns disk-resident B+/B-link storage engines; this track owns in-memory trees, heaps, Fenwick/Segment trees, and tries.

## Interview Drill

<details><summary>1. Why does buildHeap take O(n) time while inserting n elements one-by-one takes O(n log n)?</summary>

When building a heap by inserting elements one-by-one, each insertion adds an element at the bottom (leaf level) and sifts up. Half the elements ($n/2$) reside at the leaf level and must sift up $\log n$ levels, leading to $\sum \log n = O(n \log n)$. In `buildHeap`, the algorithm processes bottom-up: half the elements ($n/2$) are leaves and sift down 0 levels; one-quarter ($n/4$) sift down 1 level; one-eighth ($n/8$) sift down 2 levels. Because the vast majority of nodes reside near the bottom and have tiny sift distances, the sum $\sum h / 2^h$ converges to a constant, yielding strictly $O(n)$ time.
</details>

<details><summary>2. How can you find the running median of a data stream in O(1) read time and O(log n) insertion time?</summary>

Use **Two Heaps**:

1. A **Max-Heap** storing the smaller half of the numbers.
2. A **Min-Heap** storing the larger half of the numbers.

- **Invariants**:
  - Max-Heap root $\le$ Min-Heap root.
  - Sizes differ by at most 1 ($\text{size}_{\text{max}} = \text{size}_{\text{min}}$ or $\text{size}_{\text{max}} = \text{size}_{\text{min}} + 1$).
- **Insertion ($O(\log n)$)**: Insert into max-heap; balance to min-heap if order invariant violated; balance sizes if size invariant violated.
- **Median ($O(1)$)**: If max-heap has more elements, median is `maxHeap.peek()`. Otherwise, median is $(\text{maxHeap.peek()} + \text{minHeap.peek()}) / 2$.

</details>

<details><summary>3. In an Indexed Priority Queue, what auxiliary structures are maintained and why?</summary>

Standard binary heaps do not support finding an arbitrary element in $O(\log n)$ time; finding an element to update its key requires an $O(n)$ linear scan. An **Indexed Priority Queue** maintains three synchronized arrays:

1. `keys`: The actual priority values.
2. `heap`: Array of indices mapping heap slots to key IDs.
3. `inv`: Inverse lookup mapping key ID to its current slot in `heap`. When nodes are swapped in the heap, `inv` is updated in $O(1)$ time. This allows `decreaseKey(id, newPriority)` to find the node's heap index in $O(1)$ time and sift up in $O(\log n)$, which is crucial for Dijkstra's shortest path algorithm.

</details>

<details><summary>4. What is the fundamental advantage of a Fenwick Tree over a Segment Tree?</summary>

A Fenwick Tree (BIT) uses **substantially less memory and exhibits faster cache performance**.

- A Fenwick tree uses an array of size $n + 1$, has zero pointers, and requires only 2–3 bitwise operations per update or query.
- A Segment tree requires $4n$ array slots (or pointer nodes) and has recursive traversal overhead. However, Fenwick trees only handle invertible associative operations (like sum, XOR). For non-invertible range operations (like Range Minimum Query) or general range updates with range queries, Segment Trees with Lazy Propagation are required.

</details>

<details><summary>5. Explain the Morris In-Order Traversal invariant and how it restores the original tree structure.</summary>

In Morris Traversal, when visiting node $X$:

1. If $X$ has a left child, find $X$'s in-order predecessor $P$ (the rightmost node in $X$'s left subtree).
2. If $P.right === null$, create a temporary back-pointer (thread) $P.right = X$, and move to $X.left$.
3. If $P.right === X$, the left subtree has already been fully visited! The algorithm clears $P.right = null$ (restoring the tree to its original state), visits $X$, and moves to $X.right$. This thread mechanism acts as a temporary return stack encoded directly within unused leaf pointers.

</details>

<details><summary>6. Why does binary lifting answer LCA queries in O(log n), and what is the invariant after the descending jump loop?</summary>

Preprocessing fills `up[k][v]` (the $2^k$-th ancestor) in $O(n \log n)$, and a query consumes each bit of the depth difference once then checks descending powers of two. After the descending loop, `u` and `v` are distinct children of the LCA, so `up[0][u] == up[0][v]` is the answer; lifting deeper first preserves the invariant that neither pointer jumps above the LCA. Parent climbing is $O(h)$ per query, while Euler-tour + RMQ trades $O(n \log n)$ (or $O(n)$) preprocessing for $O(1)$ queries.

- Ref: [modules/06-trees-heaps-and-priority-queues.md](06-trees-heaps-and-priority-queues.md#lowest-common-ancestor-lca-parent-climbing-binary-lifting-and-euler-tour-rmq), CLRS §21 / competitive-programming binary lifting references

</details>

<details><summary>7. Why does the search for the k largest values use a min-heap?</summary>

The heap contains the current candidates, and the only one that can leave is the smallest. A min-heap has it at the top, so a new value needs one comparison, and a replacement costs $O(\log k)$. A max-heap of all $n$ values also works, but it needs $O(n)$ memory and cannot process an endless stream. For an array in memory, quickselect is faster on average, if changing the array is allowed.

</details>

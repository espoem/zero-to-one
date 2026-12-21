# Module 10 — Dynamic Programming: Foundations to Advanced Dimensions

Dynamic Programming (DP) solves complex optimization problems by decomposing them into overlapping subproblems, computing each subproblem once, and caching results in a memoization table or multidimensional array. This module covers formal recurrence formulations, space optimizations, the core canonical DP archetypes, and patience sorting for $O(n \log n)$ Longest Increasing Subsequence.

---

## 1. Axiomatic Principles: Optimal Substructure & Overlapping Subproblems

For a problem to be solvable via Dynamic Programming, it must satisfy two fundamental properties:

```mermaid
flowchart TD
    subgraph Properties["Two Necessary Prerequisites for DP"]
        OS["1. Optimal Substructure: An optimal solution to the problem\ncontains within it optimal solutions to subproblems."]
        OSP["2. Overlapping Subproblems: A recursive formulation visits the\nidentical smaller subproblems repeatedly rather than generating new ones."]
    end

    OS --> DP_Engine["Dynamic Programming Formulation"]
    OSP --> DP_Engine
    DP_Engine --> TopDown["Top-Down: Recursion + Memoization"]
    DP_Engine --> BottomUp["Bottom-Up: Iteration + Tabulation"]
```

### The DAG Formulation of DP

Every dynamic programming problem can be viewed as finding a shortest or longest path in a **Directed Acyclic Graph (DAG)** of states:

- **Vertices**: Distinct parameter states (e.g. `(index, remaining_capacity)`).
- **Directed Edges**: Transitions from smaller subproblems to larger ones.
- **Topological Order**: Bottom-up tabulation simply evaluates states in the topological order of this state-space DAG.

---

## 2. The Core Canonical DP Archetypes

```mermaid
flowchart TD
    DP["Dynamic Programming Taxonomy"]
    DP --> A1D["1-D Sequences (House Robber, Coin Change)"]
    DP --> AKnap["Knapsack (0/1 vs Unbounded)"]
    DP --> A2D["2-D Grid / Strings (LCS, Edit Distance)"]
    DP --> ALIS["Longest Increasing Subsequence (Patience Sorting O(n log n))"]
    DP --> AInterval["Interval DP (Matrix Chain, Burst Balloons)"]
    DP --> ABitmask["Bitmask DP (Traveling Salesperson O(n^2 * 2^n))"]
```

### 1. 0/1 Knapsack vs Unbounded Knapsack

Given items with weights $w[i]$ and values $v[i]$, maximize total value in capacity $W$:

- **0/1 Knapsack (Each item used at most once)**: $$DP[i][w] = \max(DP[i-1][w], \ DP[i-1][w - w[i]] + v[i])$$ **1-D Space Optimization**: Iterate $w$ **in reverse** from $W$ down to $w[i]$:

<!-- algorithm: KNAPSACK_01 lib=../examples/lib/dynamic-programming.ts#knapsack01 -->

```text
KNAPSACK_01(weights, values, n, W)
1  dp = array of length W + 1 initialized to 0
2  for i = 0 to n - 1
3      for w = W down to weights[i]
4          // invariant: dp[0 : w] still holds row i-1 values, preventing item i reuse
5          dp[w] = max(dp[w], dp[w - weights[i]] + values[i])
6  return dp[W]
```

**Complexity:** $O(n \cdot W)$ pseudo-polynomial time and $O(W)$ space.

**Optimizations:** Rolling the 2D table into 1D and iterating `w` descending reduces space from $O(n W)$ to $O(W)$ with zero extra copies; the trade-off is that reconstructing the chosen item subset requires either keeping parent choice bits ($O(n W)$ bits) or running Hirschberg-style divide-and-conquer.

**Implementation:** [`dynamic-programming.ts`](../examples/lib/dynamic-programming.ts) (`knapsack01`). Python: [`knapsack01`](../examples/python/lib/dynamic_programming.py); Scala: [`knapsack01`](../examples/scala/lib/DynamicProgramming.scala).

```typescript
for (let i = 0; i < n; i++) {
  for (let w = W; w >= weights[i]!; w--) {
    dp[w] = Math.max(dp[w]!, dp[w - weights[i]!]! + values[i]!);
  }
}
```

Iterating backwards ensures $dp[w - weights[i]]$ comes from the **previous** item step $i - 1$, preventing multiple inclusions of the same item.

- **Unbounded Knapsack (Items can be reused infinitely)**: Iterate $w$ **forward** from $w[i]$ up to $W$:
  ```typescript
  for (let i = 0; i < n; i++) {
    for (let w = weights[i]!; w <= W; w++) {
      dp[w] = Math.max(dp[w]!, dp[w - weights[i]!]! + values[i]!);
    }
  }
  ```
  Iterating forward allows newly updated states at $w$ to be reused at $w + w[i]$, supporting unbounded repetition.

### 2. Tree DP (Subtree DP and Rerooting)

Tree DP applies the DAG formulation to a rooted tree: each node's state depends only on its children, so a **postorder** evaluation gives a topological order. For maximum-weight independent set (no adjacent selected), maintain `take[u] = w[u] + Σ skip[v]` and `skip[u] = Σ max(take[v], skip[v])` over children $v$. **Invariant:** after processing $u$, `take[u]` is the optimum in $u$'s subtree when $u$ is selected and `skip[u]` when $u$ is not; the recurrence considers all valid child states and excludes the invalid both-selected combination. Time is $O(n)$ (two states per node), space $O(h)$ recursion or $O(n)$ iterative. Rerooting (tree diameter, sum of distances) computes one direction then re-derives answers for every root using a second pass; see [`examples/sweep-line-lca-and-tree-dp.test.ts`](../examples/sweep-line-lca-and-tree-dp.test.ts).

![Animated 1D Knapsack array sweep comparing reverse 0/1 loop against forward Unbounded loop](../assets/10-knapsack-01-vs-unbounded-animated.svg)

_Side-by-side 1D DP sweep for item `(w=2, v=5)` and capacity `W=6`: sweeping right-to-left (`w = W..w[i]`) preserves previous-row state `DP[i-1]` for 0/1 Knapsack, while sweeping left-to-right (`w = w[i]..W`) reads newly updated `DP[i]` states to chain multiple copies in Unbounded Knapsack._

---

## 3. Longest Increasing Subsequence: $O(n^2)$ to $O(n \log n)$ via Patience Sorting

Given array $A[0 \dots n-1]$, find the length of the longest strictly increasing subsequence.

### Naive $O(n^2)$ Formulation

$$DP[i] = 1 + \max(\{ DP[j] : 0 \le j < i \land A[j] < A[i] \} \cup \{0\})$$

### The $O(n \log n)$ Patience Sorting Algorithm

Aldous and Diaconis proved that LIS corresponds to the game of **Patience Sorting**:

1. Maintain an array `tails`, where `tails[len]` stores the **smallest ending element** of all increasing subsequences of length `len + 1` found so far.
2. Invariant: `tails` is **strictly monotonically increasing**.
3. For each element $x \in A$:
   - Binary search in `tails` to find the first element $\ge x$.
   - If found at index `idx`, update `tails[idx] = x` (a smaller ending value makes extending the subsequence easier!).
   - If not found (all elements in `tails` are $< x$), append $x$: `tails.push(x)`.
4. The final length of `tails` is the exact length of the LIS! $$\text{Time Complexity} = O(n \log n), \quad \text{Space Complexity} = O(n)$$

<!-- algorithm: LENGTH_OF_LIS lib=../examples/lib/dynamic-programming.ts#lengthOfLIS -->

```text
LENGTH_OF_LIS(A, n)
1  tails = []
2  for each x in A
3      // invariant: tails is strictly increasing and tails[k] is the smallest end value of any length-(k+1) increasing subsequence seen so far
4      idx = LOWER_BOUND(tails, x)
5      if idx == length(tails)  APPEND(tails, x)
6      else                     tails[idx] = x
7  return length(tails)
```

**Complexity:** $O(n \log n)$ time and $O(n)$ auxiliary space.

**Optimizations:** Binary search on the strictly increasing `tails` array drops transition cost from $O(n)$ to $O(\log n)$; using strict `lower_bound` (`>= x`) enforces strictly increasing subsequences, whereas switching to `upper_bound` (`> x`) solves longest non-decreasing subsequence without changing space cost.

**Implementation:** [`dynamic-programming.ts`](../examples/lib/dynamic-programming.ts) (`lengthOfLIS`). Python: [`length_of_lis`](../examples/python/lib/dynamic_programming.py); Scala: [`lengthOfLIS`](../examples/scala/lib/DynamicProgramming.scala).

![Animated Patience Sorting trace for LIS showing tails piles and binary search replacement vs append](../assets/10-lis-patience-sorting-animated.svg)

_Patience Sorting on `[2, 5, 3, 7, 101, 18]`: `tails[]` remains strictly increasing so binary search locates the leftmost pile top $\ge x$ in $O(\log n)$, replacing `5 -> 3` and `101 -> 18` while yielding final LIS length `4`._

---

## 4. String Dynamic Programming: LCS & Levenshtein Edit Distance

### Longest Common Subsequence (LCS)

For strings $S_1$ and $S_2$ of lengths $m$ and $n$: $$DP[i][j] = \begin{cases} DP[i-1][j-1] + 1 & \text{if } S_1[i-1] == S_2[j-1] \\ \max(DP[i-1][j], DP[i][j-1]) & \text{if } S_1[i-1] \neq S_2[j-1] \end{cases}$$

### Levenshtein Edit Distance

Minimum operations (insert, delete, replace) to transform $S_1$ into $S_2$: $$DP[i][j] = \begin{cases} DP[i-1][j-1] & \text{if } S_1[i-1] == S_2[j-1] \\ 1 + \min\left( \begin{array}{l} DP[i-1][j] \text{ (Delete)}, \\ DP[i][j-1] \text{ (Insert)}, \\ DP[i-1][j-1] \text{ (Replace)} \end{array} \right) & \text{if } S_1[i-1] \neq S_2[j-1] \end{cases}$$

![Animated 2D DP grids for Longest Common Subsequence and Levenshtein Edit Distance with optimal traceback paths](../assets/10-lcs-and-edit-distance-animated.svg)

_Row-by-row 2D tabulation and optimal traceback for LCS (`"ACDB"` vs `"ABCD"`, diagonal `+1` match yielding `"ACD"` of length `3`) and Levenshtein Edit Distance (`"HORSE"` to `"ROS"`, combining delete, insert, and replace transitions for minimum cost `3`)._

### Word Break: Prefix DP and Trie-Accelerated Transitions

Word Break asks whether a string $s[0 \dots n-1]$ can be segmented into dictionary words. Define `dp[i]` = "prefix $s[0 \dots i-1]$ is segmentable" with base `dp[0] = true`; then `dp[i] = ∨_{0 ≤ j < i} (dp[j] ∧ s[j : i] ∈ dictionary)`. **Invariant:** after computing `dp[i]`, it is true iff there is a valid segmentation ending exactly at index $i$; the recurrence enumerates every possible final word boundary and requires a valid prefix. Naive substring hashing is $O(n^2)$ transitions (up to word-length factor for slicing); walking a **trie** ([Module 06 §5](06-trees-heaps-and-priority-queues.md#5-tries-prefix-trees)) from each reachable boundary enumerates only matching prefixes in $O(n \cdot L_{\max})$ worst-case character steps instead of testing all $j$, without changing the DP invariant.

---

## 5. Bitmask DP: The Traveling Salesperson Problem (TSP)

Given $n$ cities and distance matrix $D$, find the minimum cost to visit all cities and return to start.

- Brute Force: $O(n!)$
- **Held-Karp Bitmask DP**: $O(n^2 2^n)$ time and $O(n 2^n)$ space.

```mermaid
flowchart LR
    direction LR
    subgraph BitmaskState["State Representation: DP(mask, u)"]
        Mask["mask: Binary bitfield where bit k = 1 if city k has been visited"]
        City["u: Current city index"]
    end
```

### Recurrence

$$DP(\text{mask}, u) = \min_{v \notin \text{mask}} \left( D[u][v] + DP(\text{mask} \ | \ (1 \ll v), \ v) \right)$$ For $n = 20$: $n! \approx 2.4 \times 10^{18}$ (impossible), while $n^2 2^n \approx 400 \times 10^6$ operations (solvable in ~1 second).

<!-- algorithm: TSP_HELD_KARP lib=../examples/lib/dynamic-programming.ts#tspHeldKarp -->

```text
TSP_HELD_KARP(D, n)
1  dp = table of size 2^n x n filled with INF
2  dp[1][0] = 0
3  for mask = 1 to 2^n - 1 step 2
4      // invariant: dp[mask][u] holds the min cost path from 0 visiting exactly mask and ending at u
5      for u = 0 to n - 1 where (mask & (1 << u)) != 0
6          if dp[mask][u] == INF  continue
7          for v = 1 to n - 1 where (mask & (1 << v)) == 0
8              nextMask = mask | (1 << v)
9              dp[nextMask][v] = min(dp[nextMask][v], dp[mask][u] + D[u][v])
10 return min over u in [1, n) of (dp[2^n - 1][u] + D[u][0])
```

**Complexity:** $O(n^2 \cdot 2^n)$ time and $O(n \cdot 2^n)$ space.

**Optimizations:** Fixing start city `0` (stepping `mask` by 2 so bit `0` is always set) halves the state table immediately; storing rows in a flat `Float64Array` eliminates GC pressure on nested JS arrays, though `n` remains practically bounded near `n <= 20` by memory.

**Implementation:** [`dynamic-programming.ts`](../examples/lib/dynamic-programming.ts) (`tspHeldKarp`). Python: [`tsp_held_karp`](../examples/python/lib/dynamic_programming.py); Scala: [`tspHeldKarp`](../examples/scala/lib/DynamicProgramming.scala).

![Animated Interval DP diagonal length expansion and Held-Karp Bitmask TSP subset transitions](../assets/10-interval-dp-and-held-karp-tsp-animated.svg)

_Left: Interval DP fills upper-triangular subproblem diagonals in increasing length order `len = 2..n` across split points $k$ in $O(n^3)$ time. Right: Held-Karp Bitmask DP advances over subset masks `mask \| (1 << v)` to solve TSP in $O(n^2 2^n)$ time._

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Pseudo-polynomial knapsack OOM when capacity scales with currency precision**

- **Naive assumption / failure mode:** Treating 0/1 Knapsack as "linear" $O(n W)$ when `W` arrives as raw cents, bytes, or unquantized floating budgets (`W = 10^9`).
- **Mechanism and observable signal:** Table allocation `new Array(W + 1)` depends exponentially on the bit-length of `W`, not on `n`; memory explodes to gigabytes and CPU stalls even with only 50 items.
- **Production practice and trade-off:** Divide weights and `W` by their GCD, switch to value-indexed DP when total value is small, or use Meet-in-the-Middle when `n <= 40` (or FPTAS scaling when approximate optima suffice), trading exactness or `n` limits for bounded RAM.

**Case 2: Reusing `dp` across 0/1 and Unbounded transitions with the wrong loop direction**

- **Naive assumption / failure mode:** Copying a 1D unbounded knapsack forward loop (`for w = weight..W`) into a 0/1 constraint problem (or vice versa) without noticing the dependency direction.
- **Mechanism and observable signal:** Forward iteration reads states already updated in the current `i` step, silently packing multiple copies of the same item (`knapsack01([2], [3], 6)` jumps from `3` to `9`); reverse iteration blocks item reuse in unbounded problems.
- **Production practice and trade-off:** Document the dependency invariant directly beside the loop header and assert 0/1 vs unbounded on single-item capacity-multiple cases (`[2], [3], W = 6`).

## Expert and Niche Boundary Cases

- **0/1 vs Unbounded single-item multiple divergence — Trigger:** Running a 1D knapsack loop on a single item whose weight divides capacity (`weights = [2], values = [3], capacity = 6`). **Observable signal:** 0/1 knapsack returns `3` (one copy), whereas unbounded knapsack returns `9` (three copies); reversing the `w` loop swaps those answers silently. **Blast radius:** Over-allocated single-use budgets or under-utilized repeatable resources in allocation engines. **Decision/containment rule:** Traverse `w` downward for 0/1 and upward for unbounded, and test single-item capacity multiples explicitly. Proof: [`../examples/dynamic-programming.test.ts`](../examples/dynamic-programming.test.ts) › `"Module 10: Dynamic Programming: Foundations to Advanced Dimensions"` — executes the `0/1` vs `Unbounded` assertion `knapsack01([2], [3], 6) === 3` and `knapsackUnbounded([2], [3], 6) === 9`.
- **LIS `lower_bound` vs `upper_bound` on duplicate keys — Trigger:** Submitting an array with repeated elements such as `[7, 7, 7, 7]` or `[0, 1, 0, 3, 2, 3]` to Patience Sorting `tails` updates. **Observable signal:** Replacing on `>= x` (`lower_bound`) yields strictly increasing length `1` on `[7, 7, 7, 7]`; accidentally using `> x` (`upper_bound`) appends duplicates and returns `4`. **Blast radius:** Incorrect sequence lengths whenever ties must be excluded (or included) from monotonic trends. **Decision/containment rule:** Match the comparison operator to the problem contract (`>=` strict vs `>` non-decreasing) and cross-check randomized inputs including duplicates against the $O(n^2)$ DP oracle. Proof: [`../examples/dynamic-programming.test.ts`](../examples/dynamic-programming.test.ts) › `"Module 10: Dynamic Programming: Foundations to Advanced Dimensions"` — asserts `lengthOfLIS([7, 7, 7, 7]) === 1`, `lengthOfLIS([]) === 0`, and checks `lengthOfLIS === naiveLIS` across 100 random arrays.
- **Word Break naive substring slicing exploding on overlapping prefixes — Trigger:** Evaluating `wordBreakDp` on strings such as `catsandog` or adversarial repeated prefixes when checking `s.slice(j, i)` inside nested loops. **Observable signal:** Every index `i` allocates new substrings for all `j < i` even when no dictionary word shares that prefix, burning CPU and GC pressure on unsegmentable suffixes. **Blast radius:** Algorithmic latency spikes on regex/tokenization pipelines validating untrusted text. **Decision/containment rule:** Cap `j` lookbacks at max dictionary word length or walk a Trie from each reachable `dp[j] === true` index to stop on the first missing character transition. Proof: [`../examples/sweep-line-lca-and-tree-dp.test.ts`](../examples/sweep-line-lca-and-tree-dp.test.ts) › `"Word Break DP handles canonical and negative cases"` — asserts positive segmentations (`leetcode`, `applepenapple`), negative `catsandog`, and empty-string base case `true`.

## Continuity

- **Previous module:** [Module 09: Recursion, Backtracking & Divide-and-Conquer](09-recursion-backtracking-and-divide-and-conquer.md) covers unmemoized state-space trees and independent subproblems.
- **Next module:** [Module 11: Greedy Algorithms and Exchange Arguments](11-greedy-algorithms-and-exchange-arguments.md) examines when a single irrevocable local choice replaces an entire DP table.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 10 at stop 10 of the ordered curriculum route (dynamic programming across 1D, 2D, trees, strings, and bitmasks).
- **Cross-track ownership:** [dsa · Module 06 §5: Tries (Prefix Trees)](06-trees-heaps-and-priority-queues.md#5-tries-prefix-trees) owns trie transitions used to accelerate Word Break prefix DP; this module owns DP recurrence design, state-space DAGs, and space optimizations.

## Interview Drill

<details><summary>1. In 0/1 Knapsack, why must the 1-D array be traversed in reverse, whereas in Unbounded Knapsack it must be traversed forwards?</summary>

In 0/1 Knapsack, each item can be chosen at most once. Traversing backwards ensures that when computing $dp[w] = \max(dp[w], dp[w - \text{weight}] + \text{val})$, the term $dp[w - \text{weight}]$ has not yet been updated for the current item and represents state from the previous item. In Unbounded Knapsack, an item can be chosen multiple times. Traversing forwards means $dp[w - \text{weight}]$ has already had the current item included, allowing the algorithm to chain multiple copies of the same item into the optimal solution.
</details>

<details><summary>2. Why does the tails array in the O(n log n) LIS algorithm not necessarily represent the actual subsequence elements?</summary>

The `tails` array records the minimal tail element for each subsequence length, not the actual sequence of elements. For example, for input `[2, 5, 3, 7, 101, 18]`:

- After processing elements up to 7, `tails = [2, 3, 7]`.
- Then element 4 arrives: `tails` updates to `[2, 3, 4]`.
- Although length 3 is correct, elements in `tails` may belong to different overlapping subsequences. To reconstruct the actual subsequence, an auxiliary array of predecessor pointers must be maintained during updates.

</details>

<details><summary>3. How can you reduce the space complexity of Longest Common Subsequence from O(m * n) to O(min(m, n))?</summary>

In the recurrence $DP[i][j] = f(DP[i-1][j-1], DP[i-1][j], DP[i][j-1])$, row $i$ depends strictly on the current row $i$ and the immediately preceding row $i - 1$. Rows $i - 2, i - 3, \dots$ are never referenced again. By maintaining only two rows (`prevRow` and `currRow`), or a single row updating from right to left while preserving the top-left diagonal in a temporary variable, space drops to $O(\min(m, n))$.
</details>

<details><summary>4. What is the difference between Memoization and Tabulation?</summary>

- **Memoization (Top-Down)**: Solves the original problem by calling recursive subproblems and caching results in a map/table. It only computes subproblems that are strictly necessary to answer the query (lazy evaluation). However, it incurs function call overhead and call-stack limits.
- **Tabulation (Bottom-Up)**: Iteratively fills a table starting from base cases up to the target state in topological order. It eliminates recursive call-stack overhead and enables memory reduction (e.g. rolling variables), but computes all intermediate subproblems even if some are unneeded.

</details>

<details><summary>5. How can you determine if a problem can be solved with a Greedy algorithm rather than Dynamic Programming?</summary>

A problem can be solved greedily if it satisfies the **Greedy-Choice Property**: a globally optimal solution can be reached by making locally optimal (greedy) choices at each step without ever needing to backtrack or evaluate multiple possibilities. If a local choice narrows or invalidates the optimal choices for remaining subproblems (e.g. Coin Change with arbitrary denominations where taking the largest coin leaves an impossible or suboptimal remainder), Greedy fails and Dynamic Programming is required.
</details>

# Module 09 — Recursion, Backtracking & Divide-and-Conquer

Recursion expresses algorithmic solutions through self-similar subproblems. When combined with state-space search (Backtracking) or problem decomposition (Divide-and-Conquer), it provides optimal solutions to combinatorial explosions and divide-and-conquer reductions. The two-player form of the same state-space tree, where an opponent minimises your utility at alternate levels, is adversarial search — minimax, alpha-beta pruning and depth-limited minimax in [Module 15](15-ai-search-and-adversarial-search.md).

---

## 1. The Backtracking Framework: Universal State-Space Search

Backtracking is an exhaustive depth-first search through a conceptual **State-Space Tree**. The core architectural requirement is the symmetrical **Choose $\to$ Explore $\to$ Unchoose** invariant:

```mermaid
flowchart TD
    State["Current State (Path, Candidate Choices)"] --> BaseCheck{"Is Base Goal Reached?"}
    BaseCheck -->|"Yes"| Record["Record Deep Copy of Path in Result"]
    BaseCheck -->|"No"| Loop["Iterate over all Candidate Choices"]
    Loop --> Prune{"Is Choice Pruned by Constraints?"}
    Prune -->|"Yes (Invalid)"| Skip["Skip Choice (Pruning)"]
    Prune -->|"No (Valid)"| Choose["1. CHOOSE: Mutate state (push to Path, mark visited)"]
    Choose --> Recurse["2. EXPLORE: Call backtrack(next_index)"]
    Recurse --> Unchoose["3. UNCHOOSE: Revert state (pop from Path, unmark visited)"]
    Unchoose --> Loop
```

### Backtracking Canonical Complexity

| Combinatorial Problem | Search Tree Size | Pruning Impact |
| :-- | :-- | :-- |
| **Subsets** (Power Set) | $\Theta(2^n)$ | Fixed size $2^n$ |
| **Combinations** ($C(n, k)$) | $\Theta\left(\frac{n!}{k!(n-k)!}\right)$ | Pruning when remaining candidates $< k - \text{path.length}$ |
| **Permutations** ($n!$) | $\Theta(n!)$ | Visited array tracking |
| **N-Queens** ($N!$) | $O(N!)$ worst-case | Diagonal bitmasks prune $>99\%$ of branches |

---

## 2. Constraint Satisfaction & Pruning: N-Queens with Bitmasks

In the $N$-Queens problem, placing $N$ queens on an $N \times N$ chessboard such that no two queens attack each other requires checking columns, major diagonals, and minor diagonals.

```mermaid
flowchart LR
    direction LR
    subgraph Diagonals["Diagonal Properties on Matrix (row r, col c)"]
        Maj["Major Diagonal (\\): (r - c) is constant across diagonal"]
        Min["Minor Diagonal (/): (r + c) is constant across diagonal"]
    end
```

### The $O(1)$ Bitmask Optimization

Instead of passing sets or 2D boards through recursion, bitwise integers track occupied constraints in 1 CPU cycle:

- `cols`: Bit $c$ is set if column $c$ is occupied.
- `diag1`: Bit $(r - c + N)$ is set for major diagonals.
- `diag2`: Bit $(r + c)$ is set for minor diagonals.
- Available slots at row $r$: $$\text{available} = \sim(\text{cols} \ | \ \text{diag1} \ | \ \text{diag2}) \ \& \ ((1 \ll N) - 1)$$ This eliminates all inner validation loops, running at near-C speeds.

<!-- algorithm: TOTAL_N_QUEENS lib=../examples/lib/backtracking-and-divide-conquer.ts#totalNQueens -->

```text
TOTAL_N_QUEENS(n)
1  count = 0; full = (1 << n) - 1
2  procedure PLACE(cols, d1, d2):
3      // invariant: popcount(cols) equals the current row index; no two placed queens attack each other
4      if cols == full
5          count = count + 1; return
6      avail = ~(cols | d1 | d2) & full
7      while avail != 0
8          bit = avail & -avail
9          avail = avail & (avail - 1)
10         PLACE(cols | bit, (d1 | bit) << 1, (d2 | bit) >> 1)
11 PLACE(0, 0, 0)
12 return count
```

**Complexity:** $O(n!)$ worst-case time (dramatically pruned in practice) and $O(n)$ recursion stack space.

**Optimizations:** Tracking columns and diagonals as 32-bit bitmasks plus `bit = avail & -avail` turns conflict checks and candidate iteration into $O(1)$ bitwise instructions with zero heap allocations; shifting `d1 << 1` and `d2 >> 1` propagates diagonal attacks automatically (valid up to `n <= 31` in JS signed 32-bit ints).

**Implementation:** [`backtracking-and-divide-conquer.ts`](../examples/lib/backtracking-and-divide-conquer.ts) (`totalNQueens`). Python: [`total_n_queens`](../examples/python/lib/backtracking_and_divide_conquer.py); Scala: [`totalNQueens`](../examples/scala/lib/BacktrackingAndDivideConquer.scala).

![Animated backtracking decision tree with Choose-Explore-Prune-Unchoose cycle and N-Queens O(1) bitmask pruning](../assets/09-backtracking-and-nqueens-bitmask-animated.svg)

_Universal backtracking state-space traversal (`Choose -> Explore -> Prune -> Unchoose`) paired with 4-Queens $O(1)$ bitwise register pruning (`cols \| diag1 \| diag2`) eliminating invalid columns and diagonals at row $r = 2$ without scanning the board._

---

## 3. Divide-and-Conquer: Karatsuba Integer Multiplication

Classical grade-school multiplication of two $n$-digit numbers performs $n^2$ single-digit multiplications ($O(n^2)$). Anatoly Karatsuba (1960) discovered that 4 multiplications can be reduced to 3:

```mermaid
flowchart TD
    Split["Split x = x1*10^(n/2) + x0 and y = y1*10^(n/2) + y0"] --> Mul1["Compute z2 = x1 * y1"]
    Split --> Mul2["Compute z0 = x0 * y0"]
    Split --> Mul3["Compute z1 = (x1 + x0) * (y1 + y0) - z2 - z0"]
    Mul1 --> Recombine["Product = z2 * 10^n + z1 * 10^(n/2) + z0"]
    Mul2 --> Recombine
    Mul3 --> Recombine
```

### The Recurrence & Speedup

Standard multiplication: $T(n) = 4 T(n/2) + O(n) \implies O(n^{\log_2 4}) = O(n^2)$. Karatsuba multiplication: $$T(n) = 3 T\left(\frac{n}{2}\right) + O(n)$$ By the Master Theorem (Case 1): $$T(n) = \Theta\left(n^{\log_2 3}\right) \approx \Theta(n^{1.585})$$ For 1,024-bit numbers, $n^{1.585} \approx 56,000$ operations versus $n^2 \approx 1,048,000$ operations—a $18\times$ performance improvement.

<!-- algorithm: KARATSUBA_MULTIPLY lib=../examples/lib/backtracking-and-divide-conquer.ts#karatsubaMultiply -->

```text
KARATSUBA_MULTIPLY(x, y)
1  if x < 10 or y < 10  return x * y
2  m = floor(max(digits(x), digits(y)) / 2)
3  base = 10^m
4  x1, x0 = divmod(x, base)
5  y1, y0 = divmod(y, base)
6  z2 = KARATSUBA_MULTIPLY(x1, y1)
7  z0 = KARATSUBA_MULTIPLY(x0, y0)
8  z1 = KARATSUBA_MULTIPLY(x1 + x0, y1 + y0) - z2 - z0
9  // invariant: (x1 * base + x0) * (y1 * base + y0) == z2 * base^2 + z1 * base + z0
10 return z2 * base^2 + z1 * base + z0
```

**Complexity:** $\Theta(n^{\log_2 3}) \approx \Theta(n^{1.585})$ bit operations (versus $\Theta(n^2)$ schoolbook) and $O(n)$ recursion space across splits.

**Optimizations:** Replacing four half-size products with three eliminates one recursive branch per level; real arbitrary-precision libraries fall back to schoolbook multiplication below a tuned limb threshold (and switch to Toom-Cook / FFT above Karatsuba's crossover) to amortize split/addition overhead.

**Implementation:** [`backtracking-and-divide-conquer.ts`](../examples/lib/backtracking-and-divide-conquer.ts) (`karatsubaMultiply`). Python: [`karatsuba_multiply`](../examples/python/lib/backtracking_and_divide_conquer.py); Scala: [`karatsubaMultiply`](../examples/scala/lib/BacktrackingAndDivideConquer.scala).

---

## 4. Divide-and-Conquer: Closest Pair of Points

The **Closest Pair of Points** problem asks for the minimum Euclidean distance between any two of $n$ planar points. Brute force checks all $\binom{n}{2}$ pairs in $\Theta(n^2)$ time. Sorting by $x$-coordinate and splitting at the median gives the recurrence $T(n) = 2T(n/2) + O(n) \implies \Theta(n \log n)$: each half is solved recursively, and the combine step checks only pairs that straddle the dividing line.

Let $\delta = \min(\delta_L, \delta_R)$ be the smaller of the two halves' closest-pair distances. Any cross-half pair closer than $\delta$ must lie in the vertical strip of width $2\delta$ centered on the dividing line. **Geometric packing invariant:** in a $\delta \times 2\delta$ rectangle spanning the split, each half's points are mutually at least $\delta$ apart, so at most a constant number of points fit on each side; sorting the strip by $y$-coordinate means each point needs comparisons only against at most the next **7** strip points before the $y$-gap reaches $\delta$. The combine step is therefore $O(n)$ and the total time is $\Theta(n \log n)$.

<!-- algorithm: CLOSEST_PAIR lib=../examples/lib/backtracking-and-divide-conquer.ts#closestPairDistance -->

```text
CLOSEST_PAIR(Px, Py)
Input: Px = points sorted by x, Py = the same points sorted by y
1  if len(Px) < 2  return INF
2  if len(Px) <= 3  return min pairwise distance over Px
3  mid = floor(len(Px) / 2); mid_x = Px[mid].x
4  leftPx = Px[1 .. mid]; rightPx = Px[mid + 1 .. len(Px)]
5  leftSet = set(leftPx); leftPy, rightPy = partition Py by membership in leftSet
6  delta = min(CLOSEST_PAIR(leftPx, leftPy), CLOSEST_PAIR(rightPx, rightPy))
7  strip = [p in Py with |p.x - mid_x| < delta]  // Py is already y-sorted
8  for i = 1 to len(strip)
9      // invariant: delta is the minimum pairwise distance inside the halves and among all strip pairs examined so far
10     for j = i + 1 to min(len(strip), i + 7)
11         if strip[j].y - strip[i].y >= delta break
12         delta = min(delta, dist(strip[i], strip[j]))
13 return delta
```

**Complexity:** Sorting `Px` and `Py` once costs $\Theta(n \log n)$; each recursion partitions `Py` and filters its strip in $O(n)$, so the recurrence is $T(n) = 2T(n/2) + O(n) = \Theta(n \log n)$ time and $O(n)$ auxiliary space across the recursion levels.

**Optimizations:** Presorting by $x$ and $y$ once and partitioning the y-sorted list by membership at each recursion level avoids re-sorting the strip at every node, keeping the combine step linear; comparing only the next 7 strip points and breaking once the $y$-gap reaches $\delta$ exploits the packing bound to cap cross-half checks at a small constant, at the cost of extra $O(n)$ partitioning buffers per recursion level and care with equal coordinates when splitting by index.

**Implementation:** [`backtracking-and-divide-conquer.ts`](../examples/lib/backtracking-and-divide-conquer.ts) (`closestPairDistance`). Python: [`closest_pair_distance`](../examples/python/lib/backtracking_and_divide_conquer.py); Scala: [`closestPairDistance`](../examples/scala/lib/BacktrackingAndDivideConquer.scala). The property test in [`../examples/backtracking-and-divide-conquer.test.ts`](../examples/backtracking-and-divide-conquer.test.ts) compares the divide-and-conquer result against a brute-force $O(n^2)$ oracle on random point sets.

---

## 5. Meet-in-the-Middle: Taming Exponential Explosions

When a combinatorial decision problem has size $n = 40$, brute force explores $2^{40} \approx 1.1 \times 10^{12}$ states, which exceeds typical 1-second CPU execution limits ($10^8$ ops). The **Meet-in-the-Middle** technique splits the input into two halves of size $n/2 = 20$:

```mermaid
flowchart LR
    direction LR
    subgraph Part1["Left Half (n/2 = 20)"]
        S1["Generate all 2^20 subsets\nSize: ~10^6 elements\nCost: O(2^(n/2))"]
    end

    subgraph Part2["Right Half (n/2 = 20)"]
        S2["Generate all 2^20 subsets\nSort array: O(2^(n/2) * n)\nCost: ~10^6 elements"]
    end

    Combine["For each sum in Left: Binary Search or Two-Pointers in Right\nTotal Time: O(2^(n/2) * n)"]

    Part1 --> Combine
    Part2 --> Combine
```

### Complexity Reduction

- Brute Force: $O(2^n) = O(2^{40}) \approx 1,099,511,627,776$ operations (Time Limit Exceeded).
- Meet-in-the-Middle: $O(2^{n/2} \cdot n) = O(2^{20} \cdot 40) \approx 1,048,576 \times 40 \approx 4.2 \times 10^7$ operations (Runs in **< 50 milliseconds**).

![Animated Karatsuba 3-multiplication divide-and-conquer and Meet-in-the-Middle 2^(n/2) split and join](../assets/09-karatsuba-and-meet-in-the-middle-animated.svg)

_Left: Karatsuba reduces four half-size multiplications to three (`z2`, `z0`, `z1`) for $\Theta(n^{\log_2 3}) \approx \Theta(n^{1.585})$ multiplication. Right: Meet-in-the-Middle partitions $2^n$ subsets into two $2^{n/2}$ halves and joins them via binary search or two-pointers in $O(2^{n/2} \cdot n)$ time._

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Mutating shared state without rollback corrupting sibling backtracking branches**

- **Naive assumption / failure mode:** Recording a constraint or board cell before recursing in backtracking, then forgetting to clear it (or clearing the wrong bit) after returning from a pruned branch.
- **Mechanism and observable signal:** Sibling subtrees inherit phantom occupied columns or visited nodes from earlier failed branches; valid solutions disappear silently while the solver still terminates cleanly without throwing.
- **Production practice and trade-off:** Pass immutable scalar bitmasks by value (`cols | bit`, `(d1 | bit) << 1`) when state fits in a machine word, or wrap mutable push/mark pairs with symmetric pop/unmark in the same scope and assert solution counts against small known references (`N=1 -> 1, N=4 -> 2, N=8 -> 92`).

**Case 2: Applying Karatsuba blindly below the schoolbook crossover threshold**

- **Naive assumption / failure mode:** Running recursive Karatsuba down to single digits or small 64-bit values assuming $O(n^{1.585})$ always beats $O(n^2)$.
- **Mechanism and observable signal:** Big-integer slicing, allocation, addition, and subtraction overhead per recursive call dwarfs hardware 64-bit multiplication instructions, causing higher latency and GC churn than native multiply for small operands.
- **Production practice and trade-off:** Switch back to native/schoolbook multiplication at a threshold tuned for the target runtime (trading asymptotic elegance below the cutoff for lower wall-clock latency), and note JS engines' native `BigInt` multiply already uses hybrid algorithms.

## Expert and Niche Boundary Cases

- **Bitmask N-Queens 32-bit overflow past `N = 31` — Trigger:** Calling bitmask `totalNQueens(n)` with `n >= 32` using JS 32-bit shifts `(1 << n) - 1`. **Observable signal:** `1 << 32` wraps mod 32 to `1`, turning `full = (1 << 32) - 1` into `0` and causing immediate false base-case matches (`cols === full`). **Blast radius:** Completely wrong counts (or silently returning `1`) beyond `n = 31` (though $O(n!)$ already dominates long before `n = 31` on single CPUs). **Decision/containment rule:** Validate `1 <= n <= 31` explicitly or use `BigInt` masks if modeling larger boards symbolically. Proof: non-executable — the executable test verifies `N = 1, 4, 8` rather than `N >= 32`; see [§2](#the-o1-bitmask-optimization).
- **Meet-in-the-Middle memory cliff when `n` approaches 50 — Trigger:** Expanding `2^(n/2)` subset sums into two dense arrays as `n` grows from `40` ($2^{20} \approx 10^6$ sums each) to `50` ($2^{25} \approx 3.3 \times 10^7$ sums each). **Observable signal:** Resident memory explodes past several hundred MB per half before sorting finishes, triggering V8 heap OOM crashes long before CPU time expires. **Blast radius:** Process crash during subset-sum or knapsack splitting on mid-sized instances. **Decision/containment rule:** Cap Meet-in-the-Middle at `n <= 40` (or merge-sort iteratively in typed arrays and prune duplicates), switching to pseudo-polynomial DP or branch-and-bound when weights are small or `n > 40`. Proof: [`../examples/backtracking-and-divide-conquer.test.ts`](../examples/backtracking-and-divide-conquer.test.ts) › `"Meet-in-the-Middle solves closest subset sum in O(2^(n/2) * n) time"` — proves exact `diff === 0` at `n = 20, target = 500` inside the safe half-size budget.
- **Negative or zero-width base-case trap in Karatsuba — Trigger:** Calling Karatsuba with zero or negative `BigInt` operands if sign handling or base case `x < 10n || y < 10n` is omitted. **Observable signal:** Splitting zero or negative magnitudes without normalizing sign loops infinitely or flips sign on `z1 = (x1 + x0) * (y1 + y0) - z2 - z0`. **Blast radius:** Non-terminating recursion or sign-inverted cryptographic/arithmetic products. **Decision/containment rule:** Normalize signs up front (`neg = (x < 0n) !== (y < 0n)`), recurse strictly on non-negative magnitudes, and verify across randomized `BigInt` pairs. Proof: [`../examples/backtracking-and-divide-conquer.test.ts`](../examples/backtracking-and-divide-conquer.test.ts) › `"property test: Karatsuba multiplication is mathematically identical to BigInt *"` — verifies exact equality with native `BigInt *` across 100 randomized non-negative operands up to `10^15`.

## Continuity

- **Previous module:** [Module 08: Shortest Paths, Minimum Spanning Trees & Disjoint Sets](08-shortest-paths-mst-and-disjoint-sets.md) covers polynomial weighted graph optimization; Module 09 introduces exhaustive state-space search and divide-and-conquer reductions.
- **Next module:** [Module 10: Dynamic Programming: Foundations to Advanced Dimensions](10-dynamic-programming-foundations-to-advanced.md) memoizes overlapping subproblems when naive recursion repeats work exponentially.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 09 at stop 9 of the ordered curriculum route (backtracking, pruning, and divide-and-conquer).
- **Cross-track ownership:** [dsa · Module 15: AI Search Problems, Informed Search & Adversarial Search](15-ai-search-and-adversarial-search.md) extends state-space search trees to informed heuristics and two-player minimax/alpha-beta pruning; this module owns single-agent backtracking, bitmask pruning, Closest Pair divide-and-conquer, Karatsuba, and Meet-in-the-Middle.

## Interview Drill

<details><summary>1. In Backtracking, why is it critical to create a deep copy of the path before adding it to the final result list?</summary>

In JavaScript, arrays are reference types passed by pointer. The `path` array is mutated in-place across recursive calls (`path.push()`, `path.pop()`). If code executes `result.push(path)` without copying, every entry in `result` will hold a reference to the **exact same array object**. When the algorithm completes and unwinds to the root, `path` becomes empty (`[]`), causing `result` to contain hundreds of empty arrays `[[], [], []]`. Writing `result.push([...path])` or `result.push(path.slice())` creates an immutable snapshot of the current state.
</details>

<details><summary>2. Explain how pruning converts exponential backtracking into polynomial time on solvable Sudoku boards.</summary>

A naive $9 \times 9$ board has up to $81$ empty cells, representing $9^{81} \approx 1.9 \times 10^{77}$ combinations. Pruning checks row, column, and $3 \times 3$ box constraints before recursing. If only 1 number is valid for a cell, the branching factor drops from 9 to 1. Combined with the "Minimum Remaining Values" (MRV) heuristic (always picking the cell with the fewest legal candidates first), the search tree shrinks dramatically, allowing standard Sudoku puzzles to solve in a few hundred iterations (< 2 milliseconds).
</details>

<details><summary>3. Can Meet-in-the-Middle solve the 4-Sum problem in O(n^2) time?</summary>

**Yes.** Instead of checking all $\binom{n}{4} = O(n^4)$ quadruplets:

1. Divide the 4 numbers into two pairs: $(a + b) + (c + d) = \text{target}$.
2. Compute the sums of all $n(n - 1) / 2 = O(n^2)$ pairs of the first two numbers and store them in a hash map: `sum -> list of (i, j)`.
3. Iterate through all $O(n^2)$ pairs of the remaining two numbers $(c, d)$: query the hash map for $\text{target} - (c + d)$.
4. Total time is $O(n^2)$ time and $O(n^2)$ auxiliary space, down from $O(n^4)$.

</details>

<details><summary>4. What is the Master Theorem recurrence for the Closest Pair of Points in 2D space, and why does the strip check only compare 7 points?</summary>

Recurrence: $$T(n) = 2 T(n/2) + O(n) \implies \Theta(n \log n)$$ After finding the minimum distance $\delta = \min(\delta_L, \delta_R)$ in left and right halves, points within $\delta$ of the vertical dividing line are gathered into a strip sorted by y-coordinate. **Geometric Packing Invariant**: In a $\delta \times 2\delta$ rectangle across the dividing line, all points in the left half are at least $\delta$ apart from each other, and similarly for the right half. At most **7 points** can physically fit into this area without two points being closer than $\delta$. Thus, each point in the strip needs to be compared against at most 7 subsequent points, keeping the combine step strictly $O(n)$.
</details>

<details><summary>5. What is the difference between Divide-and-Conquer and Dynamic Programming?</summary>

- **Divide-and-Conquer** splits a problem into **independent, non-overlapping** subproblems (e.g. Merge Sort splits into disjoint left and right halves). Each subproblem is solved independently; no caching or memoization is needed.
- **Dynamic Programming** is used when subproblems **overlap heavily** (e.g. Fibonacci, shortest paths, knapsack). Solving subproblems independently would duplicate exponential work; DP caches subproblem solutions in a table to ensure each subproblem is computed exactly once.

</details>

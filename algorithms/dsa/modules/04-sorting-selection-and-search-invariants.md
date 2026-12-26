# Module 04 — Sorting, Selection & Search Invariants

Sorting and searching constitute the bedrock of computational algorithms. This module investigates the information-theoretic lower bounds of comparison sorting, the mechanics of hybrid industrial algorithms (TimSort, Introsort), linear-time selection (Quickselect), and the formulation of Binary Search as an invariant on a monotone predicate.

---

## 1. Information-Theoretic Lower Bound for Comparison Sorting

Any comparison-based sorting algorithm can be modeled as a binary **Decision Tree**, where each internal node represents a comparison $A[i] \le A[j]$ and each leaf represents a distinct permutation of the $n$ input elements.

```mermaid
flowchart TD
    N1["A[1] <= A[2]?"]
    N2["A[2] <= A[3]?"]
    N3["A[1] <= A[3]?"]
    L1["< A[1], A[2], A[3] >"]
    L2["< A[1], A[3], A[2] >"]
    L3["< A[2], A[1], A[3] >"]

    N1 -->|"Yes"| N2
    N1 -->|"No"| N3
    N2 -->|"Yes"| L1
    N2 -->|"No"| L2
    N3 -->|"Yes"| L3
```

### The Formal Proof: $\Omega(n \log n)$

1. **Number of Leaves ($L$)**: An array of $n$ distinct elements has $n!$ possible permutations. The decision tree must contain at least one leaf for every possible permutation, so: $$L \ge n!$$
2. **Tree Height ($h$)**: A binary tree of height $h$ has at most $2^h$ leaves: $$2^h \ge L \ge n! \implies h \ge \log_2(n!)$$
3. **Stirling's Approximation**: $\ln(n!) = n \ln n - n + O(\log n)$: $$h \ge \log_2(n!) = \sum_{k=1}^n \log_2 k \ge \sum_{k=n/2}^n \log_2 \frac{n}{2} = \frac{n}{2} \log_2 \frac{n}{2} = \frac{n}{2} (\log_2 n - 1) = \Omega(n \log n)$$ Thus, **no comparison-based sorting algorithm can achieve a worst-case time faster than $\Omega(n \log n)$**.

### 1.1 Elementary Sorts: Bubble and Selection Invariants (CLRS §2)

Elementary $\Theta(n^2)$ sorts are the baseline against which adaptive and divide-and-conquer sorts are measured. They also expose two different kinds of loop invariant: an **exchange invariant** for bubble sort and an **extreme-element prefix invariant** for selection sort.

<!-- algorithm: BUBBLE_SORT lib=../examples/lib/sorting-and-selection.ts#bubbleSortWithStats -->

```text
BUBBLE_SORT(A, n)
1  for i = 1 to n - 1
2      // invariant: A[n-i+2 : n] holds the i-1 largest elements in sorted order
3      swapped = false
4      for j = 1 to n - i
5          if A[j] > A[j + 1]
6              exchange A[j] with A[j + 1]
7              swapped = true
8      if not swapped
9          break
10 return A
```

**Complexity:** $O(n)$ best-case time on sorted input, $\Theta(n^2)$ average and worst-case time, and $O(1)$ auxiliary space.

**Optimizations:** The `swapped` flag exits immediately after one clean pass ($n - 1$ comparisons instead of $n(n-1)/2$), and tightening the inner limit to `n - i` skips the already-finalized suffix; it still performs one swap per inversion, making it unsuitable for large unsorted inputs.

**Implementation:** [`sorting-and-selection.ts`](../examples/lib/sorting-and-selection.ts) (`bubbleSortWithStats`). Python: [`bubble_sort_with_stats`](../examples/python/lib/sorting_and_selection.py); Scala: [`bubbleSortWithStats`](../examples/scala/lib/SortingAndSelection.scala).

**Bubble sort invariant:** immediately before the inner loop for pass $i$, the suffix $A[n-i+2 \ldots n]$ contains the $i-1$ largest elements in sorted order, and every element in $A[1 \ldots n-i+1]$ is $\le$ the first element of that suffix. After the inner loop, the maximum of the remaining prefix has moved to $A[n-i+1]$, extending the sorted suffix by one. Adjacent exchanges only swap strictly out-of-order pairs, so equal keys preserve their relative order (**stable**). If a full pass performs zero swaps, the prefix is already sorted and early exit yields $\Theta(n)$ best-case comparisons; worst-case comparisons are $\Theta(n^2)$ and swaps equal the number of inversions.

<!-- algorithm: SELECTION_SORT lib=../examples/lib/sorting-and-selection.ts#selectionSortWithStats -->

```text
SELECTION_SORT(A, n)
1  for i = 1 to n - 1
2      // invariant: A[1 : i-1] holds the i-1 smallest elements in final sorted order
3      min = i
4      for j = i + 1 to n
5          if A[j] < A[min]
6              min = j
7      if min != i
8          exchange A[i] with A[min]
9  return A
```

**Complexity:** $\Theta(n^2)$ comparisons across best, average, and worst cases; at most $n - 1$ exchanges; $O(1)$ auxiliary space.

**Optimizations:** Guarding `if min != i` avoids self-swaps (0 writes on sorted inputs, minimizing write-wear on flash-like media), at the trade-off of remaining non-adaptive ($\Theta(n^2)$ comparisons even when sorted) and unstable in place.

**Implementation:** [`sorting-and-selection.ts`](../examples/lib/sorting-and-selection.ts) (`selectionSortWithStats`). Python: [`selection_sort_with_stats`](../examples/python/lib/sorting_and_selection.py); Scala: [`selectionSortWithStats`](../examples/scala/lib/SortingAndSelection.scala).

**Selection sort invariant:** at the start of iteration $i$, the prefix $A[1 \ldots i-1]$ is sorted and contains the $i-1$ smallest elements of the original input in final position. The inner loop finds the minimum of $A[i \ldots n]$; exchanging it into $A[i]$ extends the sorted prefix by one and never changes the sorted prefix. Selection sort performs exactly $\frac{n(n-1)}{2}$ comparisons regardless of input order and at most $n-1$ exchanges, so it is attractive when writes are costly, but it is **not stable** in the standard in-place form: swapping the minimum across intervening equal keys changes their relative order.

Counterexample for stability: keys `A = [(2, a), (2, b), (1, c)]`. Iteration 1 finds `(1, c)` at index 3 and swaps it with index 1, producing `[(1, c), (2, b), (2, a)]`; the two equal keys `2` now appear in reverse order. Contrast insertion sort (Module 01), which is stable, adaptive ($\Theta(n)$ on sorted input), and shifts instead of swapping; timsort (Module 04 §3) and introsort's small-partition fallback (Module 04 §2) exploit this local adaptive behaviour.

| Algorithm | Best comparisons | Average/worst comparisons | Swaps / moves | Stable in-place form | When taught |
| :-- | :-- | :-- | :-- | :-: | :-- |
| Bubble sort | $\Theta(n)$ with early exit | $\Theta(n^2)$ | Equal to inversion count | Yes | This section |
| Selection sort | $\Theta(n^2)$ | $\Theta(n^2)$ | $\le n-1$ effective exchanges (0 on sorted input) | No | This section |
| Insertion sort | $\Theta(n)$ | $\Theta(n^2)$ | Number of shifts (equal to inversion count) | Yes | Module 01 |
| Quicksort (3-way, randomized) | $\Theta(n \log n)$ | $\Theta(n \log n)$ expected; $\Theta(n^2)$ worst case with positive probability | $O(n \log n)$ expected; $O(n^2)$ worst | No (in-place form is unstable) | Module 04 §2 |

Executable proofs in [`examples/sorting-and-selection.test.ts`](../examples/sorting-and-selection.test.ts) check sortedness against the native comparator, exact comparison and swap counts for bubble and selection sort over sorted/reversed inputs of sizes `2`, `5`, and `17`, deterministic edge cases (`[]`, one element, all-equal, duplicates), bubble swaps equal to the inversion count, selection swap bounds and exact sorted/reversed counts, the selection-sort stability counterexample, and property-based stability for bubble sort.

---

## 2. Quicksort Partitioning: Lomuto vs Hoare vs 3-Way

Quicksort's practical efficiency hinges entirely on its partitioning subroutine.

```mermaid
flowchart LR
    subgraph DNF["3-Way Partitioning (Dutch National Flag)"]
        direction LR
        Less["A[0 ... lt-1]: Elements < Pivot"]
        Equal["A[lt ... i-1]: Elements == Pivot"]
        Unseen["A[i ... gt]: Unprocessed"]
        Greater["A[gt+1 ... n-1]: Elements > Pivot"]

        Less ~~~ Equal ~~~ Unseen ~~~ Greater
    end
```

### Partitioning Comparisons

| Scheme | Invariant & Mechanics | Behavior on Duplicates | Swaps |
| :-- | :-- | :-- | :-- |
| **Lomuto** | Single index $i$; elements $< \text{pivot}$ kept at $A[\dots i]$. | **Degrades to $O(n^2)$** on arrays with all identical keys! | $\approx 3\times$ more swaps than Hoare |
| **Hoare** | Two pointers moving inward from both ends. | Yields balanced partitions on identical keys. | Minimal swaps; standard in libc |
| **3-Way (Dijkstra DNF)** | Three pointers: `lt`, `i`, `gt`. Partitions into `< pivot`, `== pivot`, `> pivot`. | **Runs in $O(n)$ linear time** when array has few unique keys! | Optimal for high-duplicate datasets |

On all-equal keys, Lomuto produces maximally unbalanced $(n - 1, 0)$ or $(0, n - 1)$ splits whether the guard is $\le p$ or $< p$, triggering $T(n) = T(n - 1) + \Theta(n) = \Theta(n^2)$ and performing redundant self-swaps on left-side elements. Hoare swaps only true inversions ($A[i] \ge p$ with $A[j] \le p$) and meets at $n/2$ on equal keys, requiring recursion on $[lo \dots j]$ and $[j + 1 \dots hi]$ without excluding index $j$.

![Lomuto versus Hoare Quicksort partitioning animated comparison](../assets/04-a-quicksort-lomuto-vs-hoare-animated.svg)

_Animated Lomuto single-scan partitioning (physical element swap, final pivot placement, and $O(n^2)$ duplicate-key hazard) contrasted with Hoare two-ended inward partitioning (~$3\times$ fewer swaps and balanced $O(n \log n)$ splits on equal keys)._

### Introsort (Introspective Sort)

Standard in modern C++ `std::sort` (complemented by Dijkstra's 3-way Dutch National Flag partition when duplicate keys dominate):

1. Begins with Quicksort (median-of-3 pivot); when 3-way partitioning is used, swapping $A[i] > p$ with $A[gt]$ decrements `gt` without advancing `i` because the swapped-in element is unseen, leaving the `== pivot` band permanently out of recursion and achieving the $O(n H)$ entropy-optimal bound.

<!-- algorithm: QUICKSORT_3WAY lib=../examples/lib/sorting-and-selection.ts#quickSort3Way -->

```text
QUICKSORT_3WAY(A, lo, hi)
1  if lo >= hi  return
2  lt = lo; i = lo + 1; gt = hi; pivot = A[lo]
3  while i <= gt
4      // invariant: A[lo : lt-1] < pivot, A[lt : i-1] == pivot, A[gt+1 : hi] > pivot
5      if A[i] < pivot
6          exchange A[lt] with A[i]; lt = lt + 1; i = i + 1
7      else if A[i] > pivot
8          exchange A[i] with A[gt]; gt = gt - 1
9      else
10         i = i + 1
11 QUICKSORT_3WAY(A, lo, lt - 1)
12 QUICKSORT_3WAY(A, gt + 1, hi)
```

**Complexity:** $O(n \log n)$ expected time ($O(n)$ when unique keys are $O(1)$), $O(n^2)$ worst case with a fixed pivot, and $O(\log n)$ expected recursion stack space.

**Optimizations:** Excluding `[lt, gt]` eliminates duplicate-key recursion altogether, and randomizing the pivot or switching to Heapsort past $2\lfloor\log_2 n\rfloor$ depth (Introsort) prevents $O(n^2)$ killer inputs, trading slightly higher constant factors on distinct-key inputs for linear duplicate handling.

**Implementation:** [`sorting-and-selection.ts`](../examples/lib/sorting-and-selection.ts) (`quickSort3Way`). Python: [`quick_sort_3_way`](../examples/python/lib/sorting_and_selection.py); Scala: [`quickSort3Way`](../examples/scala/lib/SortingAndSelection.scala). 2. Monitors recursion depth: if depth exceeds $2 \lfloor \log_2 n \rfloor$, it switches to **Heapsort**, guaranteeing $O(n \log n)$ worst-case time even on adversarial median-of-3 killer inputs. 3. For small partitions ($n \le 16$), it switches to **Insertion Sort** to maximize L1 CPU cache locality.

![Dijkstra 3-Way Dutch National Flag partitioning and Introsort hybrid guardrail animated diagram](../assets/04-b-quicksort-3way-dnf-and-introsort-animated.svg)

_Animated Dijkstra 3-Way Dutch National Flag partitioning (`lt`, `i`, `gt` splitting into `< pivot`, `== pivot` skipped from recursion, and `> pivot`) paired with Introsort's hybrid branches to Insertion Sort ($n \le 16$) and Heapsort ($2\lfloor\log_2 n\rfloor$ depth limit)._

---

## 3. Industrial Hybrid Sorting: TimSort Mechanics

Invented by Tim Peters for Python (2002) and adopted by V8 (Node.js and Chrome) in 2018 (V8 v7.0) to replace Quicksort, **TimSort** is an adaptive, stable, natural merge sort with $O(n)$ best-case and $O(n \log n)$ worst-case performance.

```mermaid
flowchart TD
    Input["Input Array"] --> Split["Identify Natural Runs (strictly ascending or strictly descending)"]
    Split --> Extend["Extend short runs with Binary Insertion Sort to minrun (32-64)"]
    Extend --> Stack["Push Run to Stack maintaining balance invariants"]
    Stack --> Merge["Merge adjacent runs using Galloping Mode"]
    Merge --> Sorted["Fully Sorted Array (Stable)"]
```

### TimSort Core Invariants

1. **`minrun` Selection**: Chosen in range $[32, 64]$ such that $n / \text{minrun}$ is close to a power of 2, ensuring perfectly balanced merges.
2. **Stack Collapse Invariants**: Maintains a stack of pending runs $(A, B, C)$ where $|A| > |B| + |C|$ and $|B| > |C|$. If either invariant is violated, adjacent runs are merged.
3. **Galloping Mode**: During merge of runs $A$ and $B$, if one run wins 7 consecutive times, TimSort switches from linear scan to exponential (galloping) binary search, copying entire chunks in $O(\log k)$ time.

![TimSort Hybrid Pipeline (Natural Runs, Stack Invariants, Galloping) & Counting Sort](../assets/04-timsort-and-counting-sort-animated.svg)

_Animated pipeline of TimSort (natural run detection, `minrun` extension, Fibonacci run-stack collapse, and Galloping Mode) paired with Counting Sort's $O(n + k)$ prefix-sum reverse-scan stable placement._

---

## 4. Linear-Time Selection: Quickselect & Median-of-Medians

Finding the $k$-th smallest element in an unsorted array of size $n$:

### Quickselect (Hoare's Selection)

Instead of recursing into both sub-arrays like Quicksort, Quickselect recurses only into the partition containing index $k$: $$T(n) = T(n/2) + O(n) = O(n) \quad \text{(Expected)}$$ Worst case: $O(n^2)$ if poor pivots are repeatedly chosen.

### Deterministic $O(n)$ Worst-Case: Median-of-Medians (BFPRT)

1. Partition $n$ elements into $\lfloor n/5 \rfloor$ groups of 5.
2. Find the median of each 5-element group via insertion sort ($O(1)$ per group $\implies O(n)$ total).
3. Recursively call BFPRT to find the median of the $\lfloor n/5 \rfloor$ medians: $x$.
4. Partition the entire array around pivot $x$.
5. **Guarantee**: At least $30\%$ of elements are strictly less than $x$, and at least $30\%$ are strictly greater than $x$.
6. Recurrence: $$T(n) \le T(n/5) + T(7n/10) + O(n)$$ Since $1/5 + 7/10 = 9/10 < 1$, the sum converges geometrically: $T(n) = O(n)$ **strictly in the worst case**.

---

## 5. Binary Search as a Monotone Predicate

Binary search is fundamentally not about finding an element in a sorted list; it is about finding the boundary of a **monotonic boolean predicate** $P(x): \mathcal{D} \to \{0, 1\}$.

```mermaid
flowchart LR
    direction LR
    subgraph SearchSpace["Monotone Predicate Domain: F F F F T T T T"]
        F1["P(0) = false"]
        F2["P(1) = false"]
        F3["P(2) = false"]
        T1["P(3) = TRUE (First True Boundary)"]
        T2["P(4) = true"]
        T3["P(5) = true"]
        F1 --> F2 --> F3 --> T1 --> T2 --> T3
    end
```

### The Universal Binary Search Invariant

To find the smallest $x \in [\text{low}, \text{high}]$ where $P(x) = \text{true}$:

```typescript
function binarySearchFirstTrue(
  low: number,
  high: number,
  predicate: (x: number) => boolean,
): number {
  let left = low;
  let right = high; // Invariant: answer is within [left, right]

  while (left < right) {
    const mid = left + Math.floor((right - left) / 2);
    if (predicate(mid)) {
      right = mid; // mid could be the first true, so keep it in range
    } else {
      left = mid + 1; // mid is false, so answer must be strictly > mid
    }
  }
  return left;
}
```

### "Binary Search on Answer"

Whenever a problem asks to minimize a maximum or maximize a minimum (e.g., _Capacity to Ship Packages Within D Days_, _Koko Eating Bananas_, _Split Array Largest Sum_), if $P(x)$ ("Is it possible with capacity $x$?") is monotonic ($P(x) \implies P(x+1)$), the problem reduces to Binary Search over the answer range $[1, \text{max-possible}]$.

### Search in a Rotated Sorted Array

Rotation cuts a sorted array and swaps the two parts: `[1, 2, 4, 5, 6]` becomes `[4, 5, 6, 1, 2]`. A ring buffer with sorted timestamps has this form. The array is not sorted, but one predicate is still monotone. For **distinct** values, $P(i) = (A[i] \le A[n])$ is false for the whole first part and true for the whole second part. The boundary is the start of the sorted order. From there, an ordinary binary search works on positions modulo $n$.

This split into two simple searches replaces the usual version with one loop and four conditions, where a wrong `<` is hard to see.

<!-- algorithm: SEARCH_ROTATED lib=../examples/lib/sorting-and-selection.ts#searchRotated -->

```text
SEARCH_ROTATED(A, n, target)
1  left = 1, right = n
2  while left < right
3      // invariant: the start of the sorted order is in A[left : right]
4      mid = floor((left + right) / 2)
5      if A[mid] > A[right]
6          left = mid + 1
7      else if A[mid] < A[right]
8          right = mid
9      else if A[right - 1] > A[right]
10         left = right
11     else right = right - 1
12 start = left
13 low = 0, high = n
14 while low < high
15     // invariant: the first `low` values of the sorted order are < target, those from `high` on are >= target
16     mid = floor((low + high) / 2)
17     if A[((start - 1 + mid) mod n) + 1] < target
18         low = mid + 1
19     else high = mid
20 if low < n and A[((start - 1 + low) mod n) + 1] == target
21     return ((start - 1 + low) mod n) + 1
22 return NOT_FOUND
```

**Duplicates remove the guarantee.** In `[1, 1, 1, 0, 1]` the predicate is true everywhere, so the boundary is invisible. When `A[mid]` equals `A[right]`, the start can be on either side, and only one element can be removed (line 11). The worst case is therefore $\Theta(n)$. No comparison algorithm can do better: in an array of equal values with one smaller value, each position must be read.

Line 9 is easy to forget. In `[1, 1, 2, 1]` the last element is itself the start of the order. Without the check, line 11 removes it, and the search continues in an order that is not sorted.

**Complexity:** $O(\log n)$ for distinct values, $\Theta(n)$ in the worst case with duplicates, $O(1)$ additional space.

**Optimizations:** If many searches use the same array, compute the start once and keep it, so each search needs only the second loop. This also removes the linear worst case from every search after the first; the trade-off is that the stored start must change together with the array.

**Implementation:** [`sorting-and-selection.ts`](../examples/lib/sorting-and-selection.ts) (`rotationStart`, `searchRotated`). Python: [`search_rotated`](../examples/python/lib/sorting_and_selection.py); Scala: [`searchRotated`](../examples/scala/lib/SortingAndSelection.scala). The property tests compare all three with a linear scan, including arrays with many duplicates.

![Quickselect Expected O(n), BFPRT Median-of-Medians & Monotone Binary Search](../assets/04-quickselect-and-bfprt-animated.svg)

_Animated comparison of Hoare Quickselect single-branch discard, BFPRT Median-of-Medians 5-element column proof ($30\%/70\%$ worst-case linear split vs groups-of-3 failure), and `binarySearchFirstTrue` over a monotone predicate domain._

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Multi-column UI sorting breaking silently under unstable in-place algorithms**

- **Naive assumption / failure mode:** Sorting records by secondary key (timestamp) and then sorting by primary key (status) using an unstable partition or swap-based sort, assuming equal primary keys retain their prior timestamp order.
- **Mechanism and observable signal:** Non-adjacent swaps move an earlier equal-key record past a later equal-key record, leaving rows visually jittering or inconsistently ordered across identical-key pages even though the primary-key comparator itself reports sorted order.
- **Production practice and trade-off:** Rely on a stable algorithm (TimSort, merge sort, or ES2019+ `Array.prototype.sort`) or include the tie-breaker explicitly in the comparator, trading TimSort's $O(n)$ temporary merge buffer (worst case $n/2$) for deterministic order preservation.

**Case 2: Non-monotonic predicate breaking "Binary Search on Answer" boundaries**

- **Naive assumption / failure mode:** Applying `binarySearchFirstTrue` to an optimization feasibility check `P(x)` that has a valley or resource interaction causing `P(x) = true` while `P(x + 1) = false`.
- **Mechanism and observable signal:** The invariant assumes all `false` values strictly precede all `true` values; discarding the left or right half after a single probe silently skips the true optimum, returning a feasible-but-suboptimal or infeasible boundary value.
- **Production practice and trade-off:** Prove $P(x) \implies P(x + 1)$ mathematically before coding, and add property tests checking `P(ans) === true && P(ans - 1) === false` on small exhaustive instances; use linear scan, ternary search (strictly unimodal), or DP when monotonicity does not hold.

## Expert and Niche Boundary Cases

- **Selection-sort stability reversal on equal keys — Trigger:** Applying standard in-place selection sort to tagged records whose equal keys span an intervening smaller minimum, such as `[(2, a), (2, b), (1, c)]`. **Observable signal:** Output order becomes `[(1, c), (2, b), (2, a)]`, reversing equal-key tags `a` and `b`. **Blast radius:** Silent ordering regressions in multi-key sort pipelines and pagination cursors. **Decision/containment rule:** Never assume in-place selection sort is stable; use bubble/insertion/TimSort or compare a tie-breaker key when stability is required. Proof: [`../examples/sorting-and-selection.test.ts`](../examples/sorting-and-selection.test.ts) › `"selection sort is unstable in-place: equal key 2 changes relative order"` — asserts `['1:c', '2:b', '2:a']` on `[(2,'a'), (2,'b'), (1,'c')]`.
- **Bubble-sort swap count equals exact inversion count — Trigger:** Using swap counts as a disorder metric or assuming bubble sort makes strictly fewer swaps than insertion shifts. **Observable signal:** On every tested permutation, bubble sort swaps match `inversionCount(keys)` exactly (`n(n-1)/2` on strictly reversed input, `0` on all-equal input). **Blast radius:** Underestimating swap-amplified write traffic on flash or transactional stores when choosing adjacent-exchange sorts over selection sort (`<= n - 1` exchanges). **Decision/containment rule:** Prefer selection sort only when write cost dwarfs comparison cost and instability is acceptable; otherwise use TimSort/insertion sort. Proof: [`../examples/sorting-and-selection.test.ts`](../examples/sorting-and-selection.test.ts) › `"property: bubble swaps equal the inversion count and selection swaps stay bounded"` — asserts `bubble.stats.swaps === inversionCount(keys)` and `selection.stats.swaps <= Math.max(0, keys.length - 1)` across 150 random arrays.
- **Groups-of-3 Median-of-Medians losing $O(n)$ worst-case bound — Trigger:** Shrinking BFPRT group size from 5 to 3 in an attempt to simplify median computation. **Observable signal:** Recurrence becomes $T(n) = T(n/3) + T(2n/3) + O(n)$ where $1/3 + 2/3 = 1$, pushing runtime from linear $O(n)$ to $\Theta(n \log n)$ via Akra-Bazzi. **Blast radius:** Worst-case latency regression on deterministic selection callers expecting strict linear guarantees. **Decision/containment rule:** Keep group size at least 5 (`1/5 + 7/10 = 9/10 < 1`) for deterministic worst-case $O(n)$, or accept randomized Quickselect when expected $O(n)$ suffices. Proof: non-executable — BFPRT is proven analytically via Akra-Bazzi and is not implemented separately from Quickselect in the test suite; see [§4](#deterministic-on-worst-case-median-of-medians-bfprt).

- **Equal values hide the boundary of a rotated array — Trigger:** Searching the rotation point with $P(i) = (A[i] \le A[n])$ in data with repeated values, such as events with the same timestamp. **Observable signal:** `[1, 1, 1, 0, 1]` reports position 0 instead of 3, and a later search misses values that exist. **Blast radius:** Rare wrong answers, because most inputs have no duplicate at the cut. **Decision/containment rule:** Remove one element when the values are equal and accept $\Theta(n)$, or store the start of the ring buffer. Proof: [`../examples/sorting-and-selection.test.ts`](../examples/sorting-and-selection.test.ts) › `"duplicates hide the boundary from a comparison with the last element"` — asserts 0 for the simple predicate and 3 for `rotationStart`.

## Continuity

- **Previous module:** [Module 03: Hashing, Hash Tables & Collision Resolution](03-hashing-and-hash-tables.md) bypassed comparison bounds with expected $O(1)$ hashing; Module 04 establishes the $\Omega(n \log n)$ comparison lower bound and monotone search.
- **Next module:** [Module 05: Interview Pattern Catalog: Linear & Two Pointers](05-interview-patterns-linear-and-pointers.md) applies sorted-order elimination, monotonic structures, and sweep-line event sorting to linear problems.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 04 at stop 4 of the ordered curriculum route (sorting, selection, and binary search on answer).
- **Cross-track ownership:** [javascript · Module 13 §6: Sorting](../../../languages/javascript/modules/13-correctness-security-pitfalls.md#6-sorting) owns ECMAScript `Array.prototype.sort` lexicographic-default and stability spec rules; this track owns comparison lower bounds, partitioning, and selection algorithms.

## Interview Drill

<details><summary>1. Why does V8's Array.prototype.sort() use TimSort rather than Quicksort?</summary>

Prior to V8 v7.0, V8 used a hybrid of Quicksort and Insertion Sort. However, Quicksort has two major flaws in production:

1. **Unstable**: Quicksort does not preserve the relative order of elements with equal keys.
2. **Worst-Case Degradation**: Adversarial or partially sorted inputs could trigger $O(n^2)$ time. TimSort is **strictly stable**, runs in $O(n)$ time on already-sorted or reverse-sorted data (common in UI tables), guarantees $O(n \log n)$ worst-case time, and leverages CPU cache locality via natural run identification.

</details>

<details><summary>2. Why does 3-way partitioning (Dutch National Flag) run in O(n) time on an array where all elements are identical?</summary>

In standard Lomuto partitioning, an array with identical elements forces all elements into one side of the partition, degrading Quicksort to $O(n^2)$. In 3-way partitioning, elements are partitioned into three contiguous regions: $< \text{pivot}$, $== \text{pivot}$, and $> \text{pivot}$. When all elements are identical, every element lands in the $== \text{pivot}$ middle region in a single linear pass ($O(n)$). The recursive subproblems for $< \text{pivot}$ and $> \text{pivot}$ are empty, terminating the algorithm immediately.
</details>

<details><summary>3. In the Median-of-Medians algorithm, why must the group size be at least 5? Why not groups of 3?</summary>

If groups of 3 are used, the recurrence becomes: $$T(n) = T(n/3) + T(2n/3) + O(n)$$ The sum of the subproblem fractions is $1/3 + 2/3 = 1$. By the Akra-Bazzi theorem, this recurrence evaluates to $O(n \log n)$, losing linear worst-case performance! With groups of 5, the recurrence is $T(n) \le T(n/5) + T(7n/10) + O(n)$. Because $1/5 + 7/10 = 9/10 < 1$, the recursion tree shrinks geometrically, guaranteeing $O(n)$ total time.
</details>

<details><summary>4. What is the difference between lower_bound and upper_bound in C++ std / algorithmic search?</summary>

- `lower_bound(target)`: Returns an iterator pointing to the **first** element that is **$\ge$ target** (equivalent to `A[i] < target` predicate boundary).
- `upper_bound(target)`: Returns an iterator pointing to the **first** element that is **strictly $>$ target** (equivalent to `A[i] <= target` predicate boundary). For array `[10, 20, 20, 20, 30]`:
- `lower_bound(20)` returns index 1.
- `upper_bound(20)` returns index 4 (pointing to 30). The range of all occurrences of 20 is `[lower_bound, upper_bound)`.

</details>

<details><summary>5. How does Counting Sort achieve O(n + k) time, and why cannot it be used for arbitrary floating-point numbers?</summary>

Counting Sort avoids comparisons by counting the occurrences of each discrete integer key in an auxiliary array of size $k$ (where $k = \text{max} - \text{min} + 1$). It computes prefix sums of the counts to determine each element's exact final index in the output array in $O(n + k)$ time. It cannot be used for arbitrary floating-point numbers because floats cannot be mapped directly to discrete, dense array indices; the range of possible floating-point values is continuous and astronomical, requiring an array of infinite or prohibitive size.
</details>

<details><summary>6. Why is in-place selection sort unstable, and why can it still be preferable when writes are expensive?</summary>

Selection sort swaps the minimum of the unsorted suffix into the prefix boundary, so an equal key can jump across another equal key and reverse their relative order — for `[(2,a),(2,b),(1,c)]` it produces `[(1,c),(2,b),(2,a)]`. It still performs exactly $n(n-1)/2$ comparisons regardless of input order and at most $n-1$ effective exchanges (zero when already sorted), which is attractive when each write is costly (for example flash memory or an external structure), but its instability means you must carry payload identity or use a stable sort when equal-key order matters.

- Ref: [modules/04-sorting-selection-and-search-invariants.md](04-sorting-selection-and-search-invariants.md#11-elementary-sorts-bubble-and-selection-invariants-clrs-2), CLRS §2

</details>

<details><summary>7. Why can a rotated sorted array with duplicates not be searched in O(log n)?</summary>

Take an array where all values are 1 except one 0. Every rotation is valid, and the 0 can be in almost any place. Each read of a 1 excludes only that one position, so an algorithm must read about $n$ positions in the worst case. With distinct values, one comparison with the last element excludes half of the positions, because it tells on which side of the cut `mid` is. In practice, name the assumption about duplicates first, and store the rotation point if the structure knows it.

</details>

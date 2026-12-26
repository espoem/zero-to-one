# Module 05 — Interview Pattern Catalog: Linear & Two Pointers

A substantial proportion of coding interviews test a set of canonical linear patterns: Two Pointers, Sliding Windows, Prefix Sums, Difference Arrays, Monotonic Stacks, and Cyclic Sorts. This module provides formal invariants, time/space proofs, and edge-case boundaries for each pattern.

---

## 1. Two Pointers: Invariant Elimination & Floyd's Cycle Detection

Two pointers reduce search spaces from $O(n^2)$ pairs to $O(n)$ linear time by exploiting sorted order or geometric monotonicity to eliminate entire rows/columns of candidate combinations.

```mermaid
flowchart LR
    direction LR
    Left["Left Pointer: i = 0 ->"]
    Right["<- Right Pointer: j = n - 1"]
    Array["Sorted Array: [ 2, 7, 11, 15, 19, 28 ]"]
    Left --> Array
    Right --> Array
```

### Opposite-Direction Pointers: Formal Elimination Invariant

In _Two Sum II_ (sorted array):

- If $A[\text{left}] + A[\text{right}] > \text{target}$: Because $A$ is sorted, $A[k] + A[\text{right}] > \text{target}$ for **all** $k \ge \text{left}$. Therefore, index `right` can **never** pair with any candidate in the current window. We eliminate `right` decrementing `right--`.
- If $A[\text{left}] + A[\text{right}] < \text{target}$: Similarly, index `left` can never pair with any candidate $\le \text{right}$. We eliminate `left` incrementing `left++`. Each step eliminates one candidate element in $O(1)$ time, guaranteeing convergence in at most $n - 1$ steps ($O(n)$ time, $O(1)$ space).

### Fast & Slow Pointers (Floyd's Tortoise & Hare)

Used for cycle detection in linked lists and finite state machines:

```mermaid
flowchart LR
    direction LR
    Head["Head (x = 0)"] -->|"Distance a"| StartCycle["Cycle Entrance"]
    StartCycle -->|"Distance b"| Meet["Meeting Point"]
    Meet -->|"Distance c"| StartCycle
```

1. `slow` advances 1 step; `fast` advances 2 steps.
2. If a cycle exists, they must meet within the cycle.
3. **Meeting Math**: Let $a$ be distance from head to cycle entrance, $L = b + c$ be cycle length. When they meet: $$\text{Dist}_{\text{slow}} = a + b$$ $$\text{Dist}_{\text{fast}} = a + b + k \cdot L$$ Since `fast` traveled twice as fast: $2(a + b) = a + b + k L \implies a + b = k L \implies a = k L - b = (k - 1) L + c$.
4. **Cycle Entrance Proof**: Resetting `slow` to `head` while keeping `fast` at `Meet` and advancing both at speed 1 guarantees they will meet at the cycle entrance after exactly $a$ steps!

---

## 2. Sliding Window: Monotonicity & The Negative Numbers Trap

The sliding window pattern maintains a contiguous range $[L, R)$ over an array or string.

```mermaid
flowchart TD
    Expand["1. Expand Right: Include A[R], update window state"] --> Check{"Window condition valid?"}
    Check -->|"Invalid"| Shrink["2. Shrink Left: Remove A[L], L++, update window state"]
    Shrink --> Check
    Check -->|"Valid"| UpdateAns["3. Record optimal answer for window [L, R]"]
    UpdateAns --> NextR["R++ (Next iteration)"]
```

### The Negative Numbers Trap

> [!CAUTION]
> **When Sliding Window Fails** The Sliding Window pattern **strictly requires monotonicity**: expanding the window ($R++$) must monotonically increase the sum/property, and shrinking the window ($L++$) must monotonically decrease it. If an array contains **negative numbers**, adding an element might decrease the sum, and removing an element might increase it! For "Subarray Sum Equals K" with negative numbers, **Sliding Window fails completely**. You must use **Prefix Sums + Hash Map**.

![Animated walkthrough of Opposite-Direction Two Pointers and Monotonic Sliding Window](../assets/05-two-pointers-and-sliding-window-animated.svg)

_Animation: Opposite-direction pointers eliminate an entire row or column per comparison in $O(n)$ on sorted `[2, 7, 11, 15, 19, 28]`, while the `[L, R)` sliding window expands `R` and shrinks `L` monotonically to keep `sum <= 10`._

---

## 3. Prefix Sums & Difference Arrays

### 1D and 2D Prefix Sums

- 1D Prefix Sum: $P[i] = \sum_{k=0}^{i-1} A[k]$. Query sum in range $[L, R]$: $$\text{Sum}(A[L \dots R]) = P[R + 1] - P[L] \quad \implies O(1) \text{ time}$$
- 2D Prefix Sum (Matrix Region Sum): $$P[r][c] = M[r-1][c-1] + P[r-1][c] + P[r][c-1] - P[r-1][c-1]$$ Query sum inside rectangle $(r_1, c_1)$ to $(r_2, c_2)$: $$\text{Sum} = P[r_2+1][c_2+1] - P[r_1][c_2+1] - P[r_2+1][c_1] + P[r_1][c_1]$$

### Difference Array: $O(1)$ Range Additions

Given an array $A$, its difference array is $D[i] = A[i] - A[i-1]$ (with $D[0] = A[0]$).

- Adding value $v$ to all elements in range $[L, R]$: $$D[L] \mathrel{+}= v$$ $$D[R + 1] \mathrel{-}= v \quad (\text{if } R + 1 < n)$$ Applying $k$ range updates takes $O(k)$ time. Computing the prefix sum of $D$ reconstructs the final modified array in a single $O(n)$ pass, reducing an $O(n \times k)$ brute force to $O(n + k)$.

![Animated walkthrough of 2D Prefix Sum inclusion-exclusion and Difference Array range updates](../assets/05-prefix-sum-and-difference-array-animated.svg)

_Animation: 2D prefix sums answer arbitrary rectangle sums in four $O(1)$ inclusion-exclusion lookups, while difference arrays record `D[L] += v` and `D[R + 1] -= v` in $O(1)$ per interval before reconstructing `A` in one $O(n)$ sweep._

---

## 4. Monotonic Stack & Monotonic Queue

A Monotonic Stack (or Queue) preserves a strictly increasing or decreasing order of elements.

```mermaid
flowchart LR
    subgraph MonoStack["Monotonic Decreasing Stack"]
        direction TB
        Top["Top: 3"]
        Mid["Mid: 5"]
        Bottom["Bottom: 9"]
        Top ~~~ Mid ~~~ Bottom
    end
    Incoming["Incoming: 7\nPops '3' to maintain order:\nNew Stack: [9, 7]"] --> MonoStack
```

### Amortized $O(n)$ Proof

Although an individual insertion may trigger a loop popping multiple elements, **every element is pushed onto the stack at most once and popped at most once**. Across all $n$ iterations, the total number of pops cannot exceed $n$. Total amortized time is strictly $O(n)$.

### Applications

1. **Next Greater Element**: Maintain monotonic decreasing stack; when $A[i] > \text{stack.top}$, $A[i]$ is the next greater element for `stack.pop()`.
2. **Largest Rectangle in Histogram**: Compute left and right bounding indices where bars are strictly shorter in $O(n)$ time.
3. **Sliding Window Maximum (Monotonic Deque)**: Store indices in a deque whose values are monotonically decreasing. The front of the deque is always the maximum element in the current window of size $k$.

![Animated trace of Monotonic Decreasing Stack and Sliding Window Maximum Deque](../assets/05-monotonic-stack-and-deque-animated.svg)

_Animation: A monotonic decreasing stack pops smaller tops to resolve Next Greater Elements in amortized $O(n)$, while an index-backed monotonic deque expires out-of-window fronts (`<= i - k`) and evicts dominated back indices to report each window maximum in $O(1)$._

---

## 5. Kadane's Algorithm & Cyclic Sort

### Kadane's Algorithm: Maximum Subarray Sum

Find the contiguous subarray with the largest sum in $O(n)$ time and $O(1)$ space:

<!-- algorithm: MAX_SUBARRAY lib=../examples/lib/interview-patterns-linear.ts#maxSubArray -->

```text
MAX_SUBARRAY(A, n)
1  curSum = A[0]
2  maxSum = A[0]
3  for i = 1 to n - 1
4      // invariant: curSum is the max subarray sum ending at i-1; maxSum is the best over A[0 : i-1]
5      curSum = max(A[i], curSum + A[i])
6      maxSum = max(maxSum, curSum)
7  return maxSum
```

**Complexity:** $\Theta(n)$ time and $O(1)$ auxiliary space.

**Optimizations:** Rolling `curSum` compresses the 1D DP array from $O(n)$ space to two scalar registers, trading away start/end index tracking unless you additionally record candidate start indices on reset (`curSum == A[i]`).

**Implementation:** [`interview-patterns-linear.ts`](../examples/lib/interview-patterns-linear.ts) (`maxSubArray`). Python: [`max_sub_array`](../examples/python/lib/interview_patterns_linear.py); Scala: [`maxSubArray`](../examples/scala/lib/InterviewPatternsLinear.scala).

```typescript
function maxSubArray(nums: number[]): number {
  let currentSum = nums[0]!;
  let maxSum = nums[0]!;

  for (let i = 1; i < nums.length; i++) {
    // Decision: extend previous subarray or start fresh from nums[i]?
    currentSum = Math.max(nums[i]!, currentSum + nums[i]!);
    maxSum = Math.max(maxSum, currentSum);
  }
  return maxSum;
}
```

### Cyclic Sort: In-Place Permutation

When an array of length $n$ contains integers strictly in the range $[1, n]$ (or $[0, n-1]$), each number $x$ has an exact designated target index $\text{target} = x - 1$. Instead of sorting in $O(n \log n)$ or allocating an auxiliary array in $O(n)$ space:

```typescript
function cyclicSort(nums: number[]): void {
  let i = 0;
  while (i < nums.length) {
    const correctIdx = nums[i]! - 1;
    if (nums[i]! > 0 && nums[i]! <= nums.length && nums[i]! !== nums[correctIdx]) {
      // Swap element to its correct home
      [nums[i], nums[correctIdx]] = [nums[correctIdx]!, nums[i]!];
    } else {
      i++;
    }
  }
}
```

**Complexity**: Each swap places at least one element into its final permanent position. The `while` loop executes at most $2n$ steps, achieving $O(n)$ time in $O(1)$ auxiliary space.

![Animated trace of Kadane's algorithm extend-vs-reset recurrence and Cyclic Sort home-index swaps](../assets/05-kadane-and-cyclic-sort-animated.svg)

_Animation: Kadane's recurrence `currentSum = max(nums[i], currentSum + nums[i])` discards negative prefixes on reset while tracking `maxSum`, and Cyclic Sort locks each `[1..n]` value into `correctIdx = nums[i] - 1` in at most $2n$ loop steps._

---

## 6. Sweep Line: Event-Order Active-Set Invariant

A **sweep line** turns an interval/geometry problem into a sorted sequence of events. It fits beside prefix sums and difference arrays because all three scan a sorted coordinate order while maintaining an aggregate incrementally.

For half-open intervals $[l, r)$ in one dimension, create two events per interval: `(l, +1, id)` and `(r, -1, id)`. Sort events by coordinate, and at equal coordinates process **closing events before opening events** so intervals that merely touch (`[0, 1)` and `[1, 2)`) do not overlap. For closed intervals, process opens before closes at ties instead.

**Invariant:** immediately after processing every event at coordinate $x$ through the point just before the next coordinate $x'$, the active set equals exactly $\{I : l \le x' < r\}$ (for half-open intervals) — the same set a brute-force scan of all intervals covering $x'$ would report. At each event the counter changes by $+1$ or $-1$; the maximum counter value observed is the maximum overlap depth.

<!-- algorithm: MAX_OVERLAP lib=../examples/lib/sweep-line-lca-and-tree-dp.ts#swipeMaxOverlap -->

```text
MAX_OVERLAP(intervals)
1  events = []
2  for each half-open interval [l, r) in intervals
3      APPEND(events, (l, +1))
4      APPEND(events, (r, -1))
5  SORT events by (coordinate ascending, delta ascending)
6  active = 0
7  peak = 0
8  for each (coordinate, delta) in events
9      active = active + delta
10     // invariant: active equals the running sum of deltas over all events processed so far (the net coverage count after this event)
11     peak = max(peak, active)
12 return peak
```

**Complexity:** $O(n \log n)$ time (sorting dominates) and $O(n)$ auxiliary space.

**Optimizations:** Sorting closing deltas (`-1`) before opening deltas (`+1`) avoids double-counting touching half-open intervals without post-filtering; replacing the scalar `active` counter with a balanced BST or hash set answers point-membership queries at $O(\log n)$ or $O(1)$ per event with higher constant memory.

**Implementation:** [`sweep-line-lca-and-tree-dp.ts`](../examples/lib/sweep-line-lca-and-tree-dp.ts) (`swipeMaxOverlap`). Python: [`swipe_max_overlap`](../examples/python/lib/sweep_line_lca_and_tree_dp.py); Scala: [`swipeMaxOverlap`](../examples/scala/lib/SweepLineLcaAndTreeDp.scala).

**Complexity:** sorting dominates at $O(n \log n)$ time and $O(n)$ space; the scan is $O(n)$ after sorting. If the problem asks for the actual covering set or the intervals spanning a query point, replace the scalar counter with a balanced tree or hash set whose membership is updated at each event; the same active-set invariant proves correctness. Sweep line generalizes to rectangle area/union, line-segment intersection, and closest-pair problems, where the active set is ordered by a second coordinate and pruned by a local neighborhood bound. The property test in [`examples/sweep-line-lca-and-tree-dp.test.ts`](../examples/sweep-line-lca-and-tree-dp.test.ts) compares the sweep result with a brute-force cover set at every event coordinate.

---

## 7. Variants: Which Step Changes

Many well-known tasks look new but change only one step of a pattern that you already know. Name the pattern first, then the changed step.

| Task | Pattern | What changes |
| :-- | :-- | :-- |
| **Container with most water** | Two pointers (§1) | Move the pointer at the **lower** line. Every other container with this line is narrower and not higher |
| **Trapped rain water** | Two pointers (§1) | Keep the highest wall from each side. The lower side alone decides how much water stands there |
| **Subarrays with exactly $k$ distinct values** | Sliding window (§2) | "Exactly $k$" is not monotone, but "at most $k$" is: count(at most $k$) − count(at most $k-1$) |
| **Subarrays with sum $k$, with negative values** | Prefix sums (§3) and a hash map | Count the earlier prefix sums that equal the current sum minus $k$; start with the sum 0 counted once |
| **Reverse a list in groups of $k$** | Linked list ([Module 02](02-linear-structures-and-memory-layout.md)) | Check first that $k$ nodes remain, reverse them, then connect both ends |
| **Search in a rotated array** | Monotone predicate ([Module 04 §5](04-sorting-selection-and-search-invariants.md#search-in-a-rotated-sorted-array)) | Search the cut first, then search with positions modulo $n$ |
| **Top $k$, merge of $k$ lists** | Heap ([Module 06 §3](06-trees-heaps-and-priority-queues.md#top-k-with-a-bounded-heap)) | The heap holds $k$ values and not all of them |
| **Diameter of a tree** | Postorder ([Module 10](10-dynamic-programming-foundations-to-advanced.md)) | Return the height to the parent, and update a separate maximum with left height + right height |
| **Serialize a tree** | Preorder traversal ([Module 06 §1](06-trees-heaps-and-priority-queues.md#1-binary-tree-traversals--the-morris-o1-space-traversal)) | Write a marker for each missing child. Without the markers, different trees give the same text |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Sliding window rate or budget tracker silently miscounting negative adjustments**

- **Naive assumption / failure mode:** Using a two-pointer `[L, R)` sliding window to locate subarrays matching a target net balance when input deltas include refunds, credits, or negative temperatures.
- **Mechanism and observable signal:** Adding a negative element shrinks the window sum while advancing `L` over a negative element raises it, breaking window monotonicity; the shrink loop exits early or overshoots valid ranges, producing systematically undercounted matches compared to a prefix-sum oracle.
- **Production practice and trade-off:** Switch to prefix-sum frequency hashing (`Map<prefixSum, count>` initialized with `{ 0: 1 }`), trading $O(n)$ extra hash-map space for exact $O(n)$ handling of arbitrary signed values and negative targets.

**Case 2: Sweep-line hotel/slot overbooking caused by processing opens before closes on half-open boundaries**

- **Naive assumption / failure mode:** Sorting booking events `[checkIn, checkOut)` by timestamp alone (or ordering `+1` before `-1` on ties) when computing peak occupancy.
- **Mechanism and observable signal:** Adjacent non-overlapping intervals such as `[0, 2)` and `[2, 4)` momentarily increment `active` to `2` at `x = 2` before decrementing back to `1`, inflating peak occupancy counts by phantom single-point overlaps and triggering spurious capacity rejections.
- **Production practice and trade-off:** Sort `(coord, delta)` with closing `-1` before opening `+1` for half-open `[l, r)` intervals (and explicitly flip tie ordering for closed `[l, r]` intervals), adding one integer comparison key to the sort with zero extra memory.

## Expert and Niche Boundary Cases

- **Touching half-open intervals at shared sweep-line coordinates — Trigger:** Two intervals `[0, 2)` and `[2, 4)` sharing boundary `x = 2` alongside `[1, 3)` during overlap depth and active-set evaluation. **Observable signal:** At `x = 2`, the active set must be `['b', 'c']` (excluding `'a'`) and peak overlap must equal `2`, never `3`. **Blast radius:** Phantom double-booking alerts, inflated capacity provisioning, or off-by-one billing overlaps. **Decision/containment rule:** Order closing events (`-1`) strictly before opening events (`+1`) at tied coordinates for half-open intervals and verify active sets against brute-force point probes at `x + 0.5`. Proof: [`../examples/sweep-line-lca-and-tree-dp.test.ts`](../examples/sweep-line-lca-and-tree-dp.test.ts) › `"sweep-line peak and active sets match brute force including touching half-open intervals"` — asserts `swipeMaxOverlap === 2`, `activeSetAt(intervals, 2)` is `['b', 'c']`, and randomized active sets match brute force.
- **Subarray-sum prefix map missing empty-prefix seed or negative targets — Trigger:** Omitting `{ 0: 1 }` from the prefix-sum map or using a sliding window when arrays contain negative elements and negative target sums (for example `[1, -1, -2, 2], k = -2`). **Observable signal:** Subarrays starting at index `0` or cancelling back to `0` are dropped, yielding fewer matches than the brute-force count (`6` for `[1, -1, 1, 1, 1, -1], k = 2`, and `2` for `[1, -1, -2, 2], k = -2`). **Blast radius:** Incorrect rolling-sum detections in anomaly, ledger, or telemetry windowing. **Decision/containment rule:** Seed the prefix map with `0 -> 1` before processing index `0` and query `prefix - k` before incrementing `prefix`. Proof: [`../examples/interview-patterns-linear.test.ts`](../examples/interview-patterns-linear.test.ts) › `"Subarray Sum Equals K correctly counts subarrays in arrays with negative numbers"` — asserts exact counts `6` and `2` on signed arrays including a negative target.
- **Cyclic-sort infinite loop on duplicate or out-of-range keys — Trigger:** Running `cyclicSort` without guarding `nums[i] !== nums[correctIdx]` and `1 <= nums[i] <= n` when duplicates or negative numbers appear. **Observable signal:** Two equal values swap endlessly (`i` never advances), hanging the thread at 100% CPU, or out-of-range writes expand the array into holey slots. **Blast radius:** Denial of service via non-termination and corrupted array layout. **Decision/containment rule:** Gate swaps strictly on `nums[i] > 0 && nums[i] <= nums.length && nums[i] !== nums[correctIdx]` so every swap permanently fixes one slot; test permutations only after range validation. Proof: non-executable — the test suite asserts valid permutation sorting (`[3, 5, 2, 1, 4]`), not adversarial duplicate/out-of-range inputs; see [§5](#cyclic-sort-in-place-permutation).

## Continuity

- **Previous module:** [Module 04: Sorting, Selection & Search Invariants](04-sorting-selection-and-search-invariants.md) provides the sorted-order and monotone-predicate foundations behind opposite pointers and sweep-line sorting.
- **Next module:** [Module 06: Trees, Heaps & Priority Queues](06-trees-heaps-and-priority-queues.md) replaces linear scans with logarithmic balanced trees, heaps, Fenwick/Segment trees, and tries.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 05 at stop 5 of the ordered curriculum route (linear interview patterns and sweep lines).
- **Cross-track ownership:** [system-design · Module 08 §2.4: Sliding Window Log](../../../architecture/system-design/modules/08-rate-limiting-load-shedding-and-resilience.md#24-sliding-window-log) owns production rate-limiting window composition; this track owns general sliding-window, prefix-sum, monotonic-structure, and sweep-line invariants.

## Interview Drill

<details><summary>1. In the "Subarray Sum Equals K" problem, why must a hash map be initialized with { 0: 1 }?</summary>

The hash map stores `prefixSum -> frequency`. The condition for a valid subarray ending at index $i$ is: $$\text{currentPrefixSum} - \text{target} = \text{previousPrefixSum}$$ If a subarray starting from index 0 itself sums to `target` (e.g. `currentPrefixSum === target`), then `currentPrefixSum - target = 0`. Initializing `{ 0: 1 }` represents an empty prefix before index 0 with sum 0, ensuring subarrays starting from the beginning of the array are counted.
</details>

<details><summary>2. Explain how to detect the start of a cycle in an array where each index points to nums[i], without modifying the array or using extra memory.</summary>

Treat the array as a functional linked list where `next(i) = nums[i]`. By the Pigeonhole Principle, if an array of size $n + 1$ contains values in range $[1, n]$, a duplicate value exists, creating a cycle.

1. Run Floyd's Tortoise and Hare: `slow = nums[slow]`, `fast = nums[nums[fast]]` until `slow === fast`.
2. Reset `slow = 0`.
3. Advance both `slow` and `fast` one step at a time: `slow = nums[slow]`, `fast = nums[fast]`.
4. The value where they collide is the cycle entrance, representing the duplicate number.

</details>

<details><summary>3. In the Sliding Window Maximum problem, why does the deque store indices rather than values?</summary>

Storing indices provides two critical capabilities:

1. **Value Lookup**: $A[\text{index}]$ retrieves the value in $O(1)$ time for monotonic comparisons.
2. **Window Expiration Check**: The algorithm must remove elements that have fallen outside the left edge of the sliding window ($L > \text{index}$). Comparing `deque.peekFront() <= i - k` allows $O(1)$ expiration of out-of-window elements. Storing values alone cannot distinguish between duplicate values or determine position relative to window boundaries.

</details>

<details><summary>4. Why does Cyclic Sort achieve O(n) running time even though it contains a while loop with swaps?</summary>

Every time a swap occurs (`swap(nums[i], nums[correctIdx])`), the element `nums[i]` is moved to its correct home index `correctIdx`. Once an element is placed in its correct position, it is never moved again. Because there are $n$ elements, there can be at most $n - 1$ swaps. The loop increments `i` when an element is already in place. The total number of loop iterations is bounded by $n \text{ (advancing i)} + (n - 1) \text{ (swaps)} \le 2n = O(n)$.
</details>

<details><summary>5. How does a Difference Array handle overlapping interval updates in O(1) per update?</summary>

A difference array records the derivative (rate of change) of the array rather than the absolute values:

- Adding $+v$ at index $L$ means all subsequent elements in the accumulated prefix sum will increase by $+v$.
- Subtracting $-v$ at index $R + 1$ cancels the $+v$ for all elements past index $R$. Because each interval update only modifies two boundary indices ($L$ and $R+1$), each update takes $O(1)$ time regardless of interval span.

</details>

<details><summary>6. What invariant does a sweep line maintain, and why does event tie order matter when intervals touch?</summary>

After processing all events at a coordinate, the active set must equal exactly the set of intervals covering the open region up to the next coordinate (or the query point), matching a brute-force check. For half-open intervals `[l, r)`, process closing (`-1`) events before opening (`+1`) events at the same coordinate so `[0, 1)` and `[1, 2)` do not count as overlapping; for closed intervals, process opens before closes. Sorting costs $O(n \log n)$ and the scan is $O(n)$; a tree-based active set gives $O(\log n)$ update per event.

- Ref: [modules/05-interview-patterns-linear-and-pointers.md](05-interview-patterns-linear-and-pointers.md#6-sweep-line-event-order-active-set-invariant), CLRS §8.1 (sorting lower bound) and computational geometry sweep-line standard

</details>

# Module 11 — Greedy Algorithms and Exchange Arguments

A **greedy algorithm** builds a solution piece-by-piece, always choosing the next option that offers the most immediate, local benefit without backtracking. While deceptively straightforward to implement, greedy algorithms are among the most difficult to prove correct. This module establishes the rigorous mathematical foundations of greedy strategies, the canonical **Exchange Argument** proof technique, classic greedy archetypes (Interval Scheduling, Huffman Coding, Jump Game, Gas Station), Matroid theory, and foundational counterexamples where greedy fails.

---

## 1. Axiomatic Principles: Greedy-Choice Property and Optimal Substructure

For a greedy algorithm to yield a mathematically optimal global solution, the problem must exhibit two essential properties:

```mermaid
flowchart TD
    subgraph Prerequisites["Greedy Prerequisites"]
        GCP["1. Greedy-Choice Property: A globally optimal solution\ncan be arrived at by making locally optimal choices\nwithout reconsidering previous decisions."]
        OS["2. Optimal Substructure: An optimal solution to the overall\nproblem contains optimal solutions to its subproblems."]
    end

    GCP --> Engine["Greedy Decision Engine"]
    OS --> Engine
    Engine -->|"Irrevocable Local Choice"| SingleSub["Single Subproblem\n(No Backtracking / No Table)"]
```

### Contrast with Dynamic Programming

| Dimension | Dynamic Programming | Greedy Algorithm |
| --- | --- | --- |
| **Choice Order** | Evaluates all valid transitions across overlapping subproblems bottom-up or top-down | Commits immediately to the single locally best choice |
| **Subproblem Dependency** | Subproblems must be solved before making a global choice | Choice is made first, reducing the problem to one smaller subproblem |
| **Backtracking / State Space** | Retains multiple potential candidate branches | Zero backtracking; choices are permanent and irrevocable |
| **Time & Space Complexity** | Typically $O(n^2)$ or pseudo-polynomial; requires memoization | Typically $O(n \log n)$ due to initial sorting, using $O(1)$ auxiliary space |

---

## 2. The Exchange Argument: Formal Proof Technique

The standard mathematical technique used to prove that a greedy algorithm produces an optimal solution is an **Exchange Argument**.

```mermaid
flowchart LR
    direction LR
    Opt["Optimal Solution O\n(Hypothetical)"] -->|"Step 1: Identify first difference"| Diff["First Divergence:\ne_O in O vs e_G in G"]
    Diff -->|"Step 2: Swap e_O with e_G"| Prime["Candidate O'\nO' = (O \\ {e_O}) U {e_G}"]
    Prime -->|"Step 3: Prove Cost(O') <= Cost(O)"| Same["O' is valid and optimal"]
    Same -->|"Step 4: Inductively repeat"| Final["G is identical to O\nTherefore G is optimal"]
```

### The 4-Step Exchange Schema

1. **Define Candidates**: Let $G = \{g_1, g_2, \dots, g_k\}$ be the solution selected by the greedy algorithm. Let $O = \{o_1, o_2, \dots, o_m\}$ be an arbitrary, hypothetical optimal solution.
2. **Find First Discrepancy**: Assume $G \neq O$. Identify the smallest index $i$ such that $g_i \neq o_i$.
3. **Construct Exchange**: Substitute $o_i$ with $g_i$ to form a new candidate solution $O' = (O \setminus \{o_i\}) \cup \{g_i\}$.
4. **Prove Invariance / Dominance**:
   - Prove that $O'$ is a feasible solution (satisfies all constraints).
   - Prove that the objective value of $O'$ is at least as good as $O$ (i.e., $\text{value}(O') \ge \text{value}(O)$ or $\text{cost}(O') \le \text{cost}(O)$).
   - By induction over the number of differences, we can transform $O$ into $G$ without degrading quality. Thus, $G$ must also be optimal.

---

## 3. Classic Greedy Archetype I: Activity Selection / Interval Scheduling

Given a set of $n$ activities with start times $s_i$ and finish times $f_i$, select the maximum-size subset of mutually non-overlapping activities.

### The Algorithm

1. Sort all activities by their **finish time** $f_i$ in ascending order: $f_1 \le f_2 \le \dots \le f_n$.
2. Greedily pick the first activity $a_1$ (earliest finish time).
3. For each subsequent activity $a_k$, include it if and only if its start time $s_k \ge f_{\text{last}}$, where $f_{\text{last}}$ is the finish time of the most recently selected activity.

### Proof via Exchange Argument

- Let $G = \{g_1, g_2, \dots, g_k\}$ be the greedy sequence sorted by finish time.
- Let $O = \{o_1, o_2, \dots, o_m\}$ be an optimal sequence sorted by finish time ($m \ge k$).
- Since $g_1$ has the earliest finish time among all available activities, $f(g_1) \le f(o_1)$.
- Replace $o_1$ with $g_1$ to create $O' = \{g_1, o_2, \dots, o_m\}$.
- Since $f(g_1) \le f(o_1) \le s(o_2)$, $g_1$ does not conflict with $o_2$. Thus $O'$ is non-overlapping and has size $m$.
- Continuing inductively for all steps $i = 2, \dots, k$, we replace $o_i$ with $g_i$. Hence $|G| = |O|$, proving greedy optimality in $O(n \log n)$ time.

<!-- algorithm: MAX_NON_OVERLAPPING_INTERVALS lib=../examples/lib/greedy-algorithms.ts#maxNonOverlappingIntervals -->

```text
MAX_NON_OVERLAPPING_INTERVALS(intervals)
1  if length(intervals) == 0  return []
2  sorted = sort intervals ascending by end time
3  selected = [sorted[0]]; lastEnd = sorted[0].end
4  for i = 1 to length(sorted) - 1
5      // invariant: selected is a feasible prefix of an optimal schedule with minimum possible finish time lastEnd
6      if sorted[i].start >= lastEnd
7          APPEND(selected, sorted[i])
8          lastEnd = sorted[i].end
9  return selected
```

**Complexity:** $O(n \log n)$ time (sorting dominates) and $O(n)$ space for the sorted copy and output.

**Optimizations:** Copying before sorting preserves caller immutability; sorting strictly by `end` (breaking ties arbitrarily) works for half-open or closed non-strict intervals (`start >= lastEnd`), and when input intervals arrive pre-sorted by finish time the scan drops to $\Theta(n)$ time and $O(1)$ extra space excluding output.

**Implementation:** [`greedy-algorithms.ts`](../examples/lib/greedy-algorithms.ts) (`maxNonOverlappingIntervals`). Python: [`max_non_overlapping_intervals`](../examples/python/lib/greedy_algorithms.py); Scala: [`maxNonOverlappingIntervals`](../examples/scala/lib/GreedyAlgorithms.scala).

```typescript
export interface Interval {
  start: number;
  end: number;
}

export function maxNonOverlappingIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) return [];
  // Sort ascending by finish time
  const sorted = [...intervals].sort((a, b) => a.end - b.end);
  const selected: Interval[] = [sorted[0]!];
  let lastEnd = sorted[0]!.end;

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.start >= lastEnd) {
      selected.push(sorted[i]!);
      lastEnd = sorted[i]!.end;
    }
  }
  return selected;
}
```

![Animated Activity Selection timeline and Exchange Argument swapping o_1 with g_1](../assets/11-greedy-exchange-activity-selection-animated.svg)

_Sorting intervals by earliest finish time $f_i$ advances `lastEnd` across `[1,3]`, `[4,7]`, and `[8,11]` while skipping conflicts; the bottom panel animates replacing an optimal choice $o_1$ with greedy $g_1$ in $O' = (O \setminus \{o_1\}) \cup \{g_1\}$ without losing feasibility or count._

---

## 4. Classic Greedy Archetype II: Huffman Coding

Huffman coding constructs an optimal prefix-free variable-length binary code for characters based on their frequencies $f(c)$.

### Principles

- **Prefix-free**: No codeword is a prefix of any other codeword (enabling unambiguous decoding without delimiter tokens).
- **Full Binary Tree**: Every non-leaf node has exactly two children. Characters with higher frequencies reside closer to the root (shorter bit lengths).

```mermaid
flowchart TD
    subgraph HuffmanTree["Huffman Merge Process (Min-Heap Priority Queue)"]
        direction TD
        PQ["Min-Priority Queue of Trees sorted by Frequency"]
        Extract["Extract two minimum weight nodes: L and R"]
        Merge["Create parent node P with weight = wt(L) + wt(R)"]
        Insert["Insert P back into Min-Priority Queue"]
        PQ --> Extract
        Extract --> Merge
        Merge --> Insert
        Insert -->|"Repeat until 1 root remains"| PQ
    end
```

### Optimality Proof (CLRS Lemma 16.2 & 16.3)

1. **Lowest Frequencies at Maximum Depth**: Let $x$ and $y$ be the two characters with the lowest frequencies in alphabet $C$. There exists an optimal prefix code for $C$ in which the codewords for $x$ and $y$ have the same length and differ only in the final bit (they are sibling leaves at maximum depth).
2. **Substructure Reduction**: Replacing $x$ and $y$ with a single composite character $z$ with frequency $f(z) = f(x) + f(y)$ reduces the alphabet size from $n$ to $n - 1$. An optimal code for alphabet $C' = (C \setminus \{x, y\}) \cup \{z\}$ translates directly into an optimal code for $C$ with total bit cost: $$B(T) = B(T') + f(x) + f(y)$$
3. By induction on $n$, the greedy tree construction is strictly optimal.

![Animated Huffman coding min-heap merges and 0/1 prefix-free binary tree](../assets/11-huffman-coding-tree-animated.svg)

_Huffman construction on `{D:5, C:9, B:12, A:45}`: the min-heap repeatedly extracts the two lowest-frequency trees, merges them into `f1 + f2`, and labels edges `0`/`1` to produce prefix-free codewords (`A=1`, `B=00`, `D=010`, `C=011`) totaling 111 bits._

---

## 5. Jump Game and Gas Station: Tracking Farthest Horizons

### Jump Game (Boundary Tracking)

Given an array `nums` where `nums[i]` is the maximum forward jump from index `i`, can you reach the last index?

- Greedy Invariant: Maintain `maxReach`, the farthest reachable index so far.
- At index `i`, if `i > maxReach`, you are trapped (return `false`).
- Update `maxReach = Math.max(maxReach, i + nums[i])`.
- If `maxReach >= n - 1`, return `true`. Time: $O(n)$, Space: $O(1)$.

### Gas Station Circuit

Given circular arrays `gas` and `cost`, find the unique starting station to complete a full circuit:

- If $\sum \text{gas}[i] < \sum \text{cost}[i]$, a complete circuit is physically impossible (return `-1`).
- Maintain running `tank = 0` and candidate `start = 0`.
- As you iterate `i` from 0 to $n-1$:
  - `tank += gas[i] - cost[i]`
  - If `tank < 0`: station `start` through `i` cannot be the start of a valid circuit (any prefix would run dry). Reset `start = i + 1` and `tank = 0`.
- If total gas $\ge$ total cost, `start` is guaranteed to be valid!

<!-- algorithm: CAN_COMPLETE_CIRCUIT lib=../examples/lib/greedy-algorithms.ts#canCompleteCircuit -->

```text
CAN_COMPLETE_CIRCUIT(gas, cost, n)
1  total = 0; tank = 0; start = 0
2  for i = 0 to n - 1
3      // invariant: no station in [0, start) can reach i without a negative tank; tank is the net fuel from start through i-1
4      diff = gas[i] - cost[i]
5      total = total + diff
6      tank = tank + diff
7      if tank < 0
8          start = i + 1
9          tank = 0
10 if total < 0  return -1
11 return start
```

**Complexity:** $\Theta(n)$ time and $O(1)$ auxiliary space.

**Optimizations:** Tracking `total` and `tank` in one pass eliminates the $O(n^2)$ brute-force simulation from every starting index and avoids cloning circular arrays; the trade-off is that it returns only the unique guaranteed starting index (not all valid starts if multiple ties exist when `total >= 0`).

**Implementation:** [`greedy-algorithms.ts`](../examples/lib/greedy-algorithms.ts) (`canCompleteCircuit`). Python: [`can_complete_circuit`](../examples/python/lib/greedy_algorithms.py); Scala: [`canCompleteCircuit`](../examples/scala/lib/GreedyAlgorithms.scala).

---

## 6. Theoretical Boundary: Matroids and When Greedy Provably Works

A **Matroid** is a combinatorial structure $(S, \mathcal{I})$ where $S$ is a finite set and $\mathcal{I}$ is a collection of subsets of $S$ (called _independent sets_) satisfying three axioms:

```mermaid
flowchart TD
    M1["1. Non-empty: The empty set is independent (null in I)"]
    M2["2. Hereditary: If B in I and A is a subset of B, then A in I"]
    M3["3. Exchange Property: If A, B in I and |A| < |B|, there exists x in B \\ A such that A U {x} in I"]
    M1 --> Matroid["Matroid (S, I)"]
    M2 --> Matroid
    M3 --> Matroid
    Matroid -->|"Rado-Edmonds Theorem"| Optimal["Greedy Algorithm guarantees\nstrictly optimal solutions for any weight function!"]
```

### Examples of Matroids

- **Graphic Matroid**: $S$ is the set of edges of graph $G$; $\mathcal{I}$ is the set of edge subsets forming forests (acyclic subgraphs). Kruskal's algorithm greedily chooses minimum-weight edges, and matroid theory proves it produces the optimal Minimum Spanning Tree.
- **Vector / Linear Matroid**: $S$ is a set of vectors; $\mathcal{I}$ is linearly independent subsets.

---

## 7. The Counterexample: Where Greedy Fails

Greedy algorithms fail whenever a locally optimal choice locks the system out of a globally optimal path.

### The Arbitrary Coin Change Counterexample

- Standard Canonical Denominations (US currency: `[25, 10, 5, 1]`): Greedy works because each coin is a near-multiple of the next.
- Arbitrary Denominations: `coins = [4, 3, 1]`, Target = `6`.
  - **Greedy approach**: Pick largest coin $\le 6$: picks `4`. Remaining target `2`. Next picks `1`, then `1`. Total = 3 coins (`4 + 1 + 1`).
  - **Optimal approach**: Pick two `3` coins: `3 + 3 = 6`. Total = 2 coins!
  - **Verdict**: Greedy fails. Must use Dynamic Programming: $DP[x] = 1 + \min_{c \in \text{coins}} DP[x - c]$.

![Animated overview of Jump Game horizon tracking, Gas Station deficit reset, Matroid axioms, and Coin Change greedy counterexample](../assets/11-jump-game-gas-station-matroid-animated.svg)

_Jump Game tracks `maxReach` in $O(1)$ space, Gas Station resets `start = i + 1` whenever `tank < 0`, Matroid axioms formalize when greedy is guaranteed optimal via Rado-Edmonds, and Coin Change (`[4, 3, 1]`, target `6`) illustrates a non-matroid failure where greedy uses 3 coins instead of DP's optimal 2._

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Sorting calendar meetings by start time or duration instead of earliest finish**

- **Naive assumption / failure mode:** Choosing the earliest-starting or shortest job first in an interval scheduler expecting maximum throughput of non-overlapping tasks.
- **Mechanism and observable signal:** One long early task blocks several short non-overlapping tasks, or a short task straddling the seam between two adjacent jobs cuts schedule cardinality in half; no error is raised, yet utilization metrics trail the earliest-finish schedule.
- **Production practice and trade-off:** Sort strictly by earliest finish time for unweighted interval maximization (proven via the exchange argument), and switch to weighted interval scheduling DP ($O(n \log n)$ with binary search on predecessor jobs) the moment jobs carry unequal values or priorities.

**Case 2: Shipping greedy coin change or discount selection on non-canonical denominations**

- **Naive assumption / failure mode:** Reusing the greedy largest-denomination-first heuristic from standard US currency when a loyalty/voucher system or region introduces arbitrary denominations such as `[4, 3, 1]`.
- **Mechanism and observable signal:** Picking the largest voucher leaves suboptimal remainders (`4 + 1 + 1 = 3` coupons instead of `3 + 3 = 2` for target `6`), and on denomination sets lacking `1` (for example `[4, 3]` for target `6`) greedy declares the target impossible even though a valid combination exists.
- **Production practice and trade-off:** Run dynamic programming whenever the denomination system lacks a matroid or canonical greedy-choice proof, trading $O(k \cdot \text{target})$ DP time/space for guaranteed optimality and completeness.

## Expert and Niche Boundary Cases

- **Arbitrary coin-change greedy counterexample vs DP optimum — Trigger:** Running greedy coin selection on non-canonical denominations `coins = [1, 3, 4]` with `target = 6`. **Observable signal:** Greedy returns `3` coins (`4 + 1 + 1`) while bottom-up DP returns `2` coins (`3 + 3`), producing `greedyResult !== dpResult`. **Blast radius:** Suboptimal payouts, excess API/transaction fees, or false unsolvability reports when no unit coin exists. **Decision/containment rule:** Treat greedy as invalid unless the denomination system is formally proven canonical; fall back to DP for arbitrary sets. Proof: [`../examples/greedy-algorithms.test.ts`](../examples/greedy-algorithms.test.ts) › `"Module 11: Greedy Algorithms and Exchange Arguments"` — asserts `coinChangeGreedy([1, 3, 4], 6) === 3`, `coinChangeDP([1, 3, 4], 6) === 2`, and `greedyResult !== dpResult`.
- **Fractional vs 0/1 knapsack value-density boundary — Trigger:** Assuming sorting by `value / weight` ratio stays optimal when items become indivisible (0/1) rather than divisible (fractional). **Observable signal:** Fractional knapsack maximizes smoothly and monotonically with capacity, whereas indivisible items leave slack capacity unfilled so a lower-ratio pair can beat the highest-ratio item. **Blast radius:** Suboptimal packing and bin-allocation revenue loss whenever item splitting is disallowed. **Decision/containment rule:** Allow ratio-greedy only when items are continuously divisible; use 0/1 DP or branch-and-bound for indivisible items. Proof: [`../examples/greedy-algorithms.test.ts`](../examples/greedy-algorithms.test.ts) › `"Module 11: Greedy Algorithms and Exchange Arguments"` — verifies fractional knapsack yields `240` on capacity `50` and stays monotonic across 100 random capacity pairs.
- **Zero-frequency or single-symbol degenerate Huffman tree — Trigger:** Constructing a Huffman prefix tree from an alphabet containing only one unique symbol (zero internal merge steps). **Observable signal:** Standard edge labeling assigns an empty 0-bit codeword unless special-cased, leaving encoded stream length `0` and making decoding ambiguous without an explicit symbol count. **Blast radius:** Corrupt compressed archives or infinite loops inside bit-reader decoders. **Decision/containment rule:** Assign a 1-bit codeword (`"0"`) and store original symbol count in the header whenever `|alphabet| === 1`, rejecting empty input explicitly. Proof: non-executable — Huffman tree construction is taught analytically via CLRS Lemmas 16.2–16.3 and is not implemented in the executable suite; see [§4](#4-classic-greedy-archetype-ii-huffman-coding).

## Continuity

- **Previous module:** [Module 10: Dynamic Programming: Foundations to Advanced Dimensions](10-dynamic-programming-foundations-to-advanced.md) solves general overlapping subproblems when irrevocable greedy choices fail.
- **Next module:** [Module 12: String Algorithms and Pattern Matching](12-string-algorithms-and-pattern-matching.md) applies amortized linear scans, automata, and suffix indexing to text processing.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 11 at stop 11 of the ordered curriculum route (greedy proofs, exchange arguments, and matroid boundaries).
- **Cross-track ownership:** [dsa · Module 08 §4: Minimum Spanning Trees: Cut & Cycle Properties](08-shortest-paths-mst-and-disjoint-sets.md#4-minimum-spanning-trees-cut--cycle-properties) applies graphic-matroid greedy selection to MSTs; this module owns the general exchange-argument schema, matroid axioms, and greedy failure boundaries.

## Interview Drill

<details><summary>1. What is an Exchange Argument and how does it prove greedy correctness?</summary>

An Exchange Argument assumes the existence of a hypothetical optimal solution $O$ that differs from greedy solution $G$. It locates the first point of divergence, replaces the optimal choice with the greedy choice, and mathematically demonstrates that the resulting solution $O'$ remains valid without worsening the objective value. Repeated applications transform $O$ into $G$, proving $G$ is also optimal.
</details>

<details><summary>2. Why does interval scheduling sort by end time rather than start time or duration?</summary>

- Sorting by start time fails on long intervals (an early start can span the entire day, blocking many short intervals).
- Sorting by shortest duration fails when an isolated short interval conflicts with two non-overlapping intervals on either side.
- Sorting by earliest finish time leaves maximum time remaining for all subsequent intervals, greedily maximizing the remaining subproblem capacity.

</details>

<details><summary>3. Can Fractional Knapsack be solved with greedy, and why does 0/1 Knapsack fail with the same strategy?</summary>

- **Fractional Knapsack**: Greedy sorting by value-to-weight ratio ($v_i / w_i$) is optimal because we can take fractional amounts of the highest density items until capacity is filled.
- **0/1 Knapsack**: Fails greedily because taking a high-density item may leave unused "slack" capacity that cannot be filled by smaller items, yielding a lower total value than combining lower-density items that pack the knapsack completely.

</details>

<details><summary>4. Why does the Gas Station problem have a unique solution whenever total gas >= total cost?</summary>

If total gas $\ge$ total cost, the cumulative net fuel across a full loop is non-negative. If we plot the running net balance along the circle, the optimal starting point is the station immediately following the global minimum of the net balance curve, ensuring the tank never dips below zero at any point in the cycle.
</details>

<details><summary>5. What are the three matroid axioms and what do they guarantee?</summary>

A matroid $(S, \mathcal{I})$ requires:

1. Non-empty: $\emptyset \in \mathcal{I}$.
2. Hereditary: Any subset of an independent set is independent.
3. Exchange: If $|A| < |B|$, there is an element $x \in B \setminus A$ such that $A \cup \{x\} \in \mathcal{I}$. The Rado-Edmonds Theorem guarantees that for any weighted matroid, the greedy algorithm will always find an independent set of maximum total weight.

</details>

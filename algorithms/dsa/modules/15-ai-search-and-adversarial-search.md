# Module 15 — AI Search Problems, Informed Search & Adversarial Search

This module adapts CS50's Introduction to Artificial Intelligence with Python, Lecture 0 (Search) into the graph-search language of this track. The lecture's durable contribution is not the maze demo; it is the formal search-problem tuple and the adversarial-search stack (minimax, alpha-beta pruning, depth-limited minimax) that the earlier modules touch only obliquely. Where CS50's _simplifications_ (for example "BFS is guaranteed optimal") collide with the exact conditions, this module states the exact conditions and gives a runnable counterexample for each one; the executable proofs live in `examples/15-ai-search-and-adversarial-search.test.ts`.

| CS50 Lecture 0 topic | Treated in this track |
| --- | --- |
| Agent, state, `Actions(s)`, `Result(s, a)`, goal test, path cost, state space | §2 of this module (new) |
| Node, frontier, explored set, solution reconstruction | §2 of this module (new); traversal mechanics in [Module 07](07-graph-foundations-and-traversals.md) |
| Depth-first and breadth-first search | [Module 07](07-graph-foundations-and-traversals.md), optimality caveats in §3 |
| Greedy best-first search, Manhattan distance | §4 of this module (new) |
| A* search, admissible and consistent heuristics | §4 of this module (formal conditions); Dijkstra relation in [Module 08](08-shortest-paths-mst-and-disjoint-sets.md) |
| Adversarial search and minimax on tic-tac-toe | §5 of this module (new) |
| Alpha-beta pruning | §6 of this module (new) |
| Depth-limited minimax and evaluation functions | §7 of this module (new) |
| Maze and 15-puzzle applications | Executable fixtures in `examples/15-ai-search-and-adversarial-search.test.ts`, state-space trees in [Module 09](09-recursion-backtracking-and-divide-and-conquer.md) |

Prerequisites are [Module 07](07-graph-foundations-and-traversals.md) (BFS/DFS over explicit graphs), [Module 08](08-shortest-paths-mst-and-disjoint-sets.md) (Dijkstra and the greedy invariant) and [Module 09](09-recursion-backtracking-and-divide-and-conquer.md) (state-space trees and backtracking). Two terminological collisions are resolved here once and for all: the **classical search agent** of §2 (an entity perceiving state through a transition model) is not the modern LLM agent of `architecture/ai-engineering`, and the **minimax** of §5 (a two-player zero-sum game value) is not the GAN minimax objective of `algorithms/ml-foundations`, which shares only the max-min saddle structure.

---

## 1. From Graph Traversal to Problem Solving

Modules 07–08 search an _explicit_ graph whose vertices and edges are given. AI search starts one level earlier: the graph is _implicit_, generated on demand by a transition model, and the engineer's job is to define that generator (the search problem) plus a frontier discipline that guarantees a solution of known quality (completeness and optimality). A navigator routing from A to B, a solver sliding tiles in the 15-puzzle, and a program choosing the next tic-tac-toe move are all instances of the same tuple with different generators.

---

## 2. The Formal Search Problem

A **search problem** is the tuple $(s_0, \text{Actions}, \text{Result}, \text{GoalTest}, \text{PathCost})$, where $s_0$ is the initial state, $\text{Actions}(s)$ returns the set of actions executable in state $s$, $\text{Result}(s, a) = s'$ is the transition model (CS50's `Result`, often written `result` in code), $\text{GoalTest}(s)$ decides whether $s$ is a goal state, and $\text{PathCost}$ assigns a non-negative number $g$ to a path (the accumulated step costs). The **state space** is the directed graph of states reachable from $s_0$; it is usually far too large to materialise (the 15-puzzle has $16!/2$ reachable configurations), so search expands it lazily. A **solution** is a sequence of actions leading from $s_0$ to a goal state; an **optimal solution** minimises path cost among all solutions.

Search maintains a **frontier** of candidate **nodes**. A node is not a state: it records the state, the parent node, the action taken from the parent, and the path cost $g$ from $s_0$ (`node.parent` chains reconstruct the solution by backtracking). The generic loop pops one node from the frontier by a discipline-specific rule, goal-tests it, marks it **explored**, and adds its children, skipping states already in the frontier or explored:

```text
frontier ← { node(s0) };  explored ← ∅
repeat:
  if frontier is empty: return "no solution"
  node ← remove(frontier)                    // discipline decides which node
  if GoalTest(node.state): return the parent-chain actions of node
  explored ← explored ∪ { node.state }
  for each action a in Actions(node.state):
    child ← node(state = Result(node.state, a), parent = node, action = a, g = node.g + step(a))
    if child.state ∉ frontier and child.state ∉ explored: add child to frontier
```

```mermaid
flowchart TD
    Init["frontier = { node(initial state) }, explored = empty set"] --> Check{"frontier empty?"}
    Check -->|"yes"| Fail["return: no solution"]
    Check -->|"no"| Pop["remove one node by frontier discipline"]
    Pop --> Goal{"goal test on node state?"}
    Goal -->|"yes"| Done["return parent-chain actions (solution)"]
    Goal -->|"no"| Expand["mark node explored, expand Actions(state)"]
    Expand --> Add["add children not in frontier or explored"]
    Add --> Check
```

Two facts in this loop carry the whole lecture. First, **the goal test runs on removal, not on generation**, because the discipline's ordering guarantee (depth, depth-first order, $f = g + h$) only speaks about popped nodes. Second, the **explored set is what separates graph search from tree search**: without it, a reversible action (slide right, then left) regenerates the parent forever, and DFS on a two-cycle never terminates — the test suite reproduces exactly that loop with `useExplored: false` capped at 50 expansions, and shows it vanish once the explored set is restored. Modules 07–08 implicitly assume graph search (a visited array over explicit vertices); §3 makes the tree-search variants and their failure modes explicit.

---

## 3. Uninformed Search: Depth-First and Breadth-First

**Depth-first search (DFS)** removes the most recently added frontier node (**stack**, last-in first-out), always expanding the deepest node in the frontier. **Breadth-first search (BFS)** removes the oldest (**queue**, first-in first-out), expanding level by level. With branching factor $b$ and solution depth $d$, tree-search BFS costs $O(b^{d+1})$ time and memory but is **optimal only when every step has the same cost** — the qualification CS50's summary omits. Counterexample (executable in the test file): $S \to A \to G$ costs $1 + 1$ while the direct edge $S \to G$ costs $5$; BFS dequeues the one-edge goal first and returns cost $5$, whereas Dijkstra (A* with $h \equiv 0$, Module 08) returns the optimum $2$. BFS is also complete on finite state spaces, and graph-search BFS still runs in $O(V + E)$ over the generated graph (Module 07).

```mermaid
flowchart LR
    subgraph Stack["DFS: frontier as stack (LIFO)"]
        direction LR
        S1["push s0"] --> S2["pop deepest node"]
        S2 --> S3["push children, repeat"]
    end
    subgraph Queue["BFS: frontier as queue (FIFO)"]
        direction LR
        Q1["enqueue s0"] --> Q2["dequeue shallowest node"]
        Q2 --> Q3["enqueue children, repeat"]
    end
```

DFS is complete on finite state spaces **with** an explored set (and on infinite spaces only if branching is finite and it never dives down an infinite path first), uses $O(bd)$ frontier memory in its iterative-stack form, and is **not optimal**: if the arbitrary child order dives down a long corridor first, it returns that corridor's solution even when a shorter sibling branch existed (Module 09's choose/explore/unchoose is the same dive with in-place state mutation instead of node allocation). Neither guarantee survives removing the explored set on cyclic state spaces, as §2 showed. CS50's Python frontier removes with list slicing (`self.frontier[:-1]`, `self.frontier[1:]`), an $O(n)$ copy per removal that silently turns BFS into $O(V^2)$ on large frontiers — the TypeScript proofs use an index head for the queue and priority frontiers keep the cheapest known $g$ per frontier state (a decrease-key replacement), which is the production shape of the same loop.

| Algorithm | Frontier | Complete? | Optimal? | Frontier memory (tree search) |
| --- | --- | --- | --- | --- |
| DFS | Stack (LIFO) | Finite state space, with explored set | No | $O(bd)$ |
| BFS | Queue (FIFO) | Finite state space | Only if all step costs are equal | $O(b^{d+1})$ |
| Greedy best-first | Priority by $h(n)$ | With explored set, finite space | No | $O(b^d)$ worst case |
| A* (graph search) | Priority by $f(n) = g(n) + h(n)$ | Finite space, admissible $h$ | Yes, admissible (tree) / consistent (graph) | $O(b^d)$ worst case |

---

## 4. Informed Search: Heuristics, Greedy Best-First and A*

An uninformed search knows only what it has expanded. An **informed** search also evaluates a heuristic $h(n)$ estimating the remaining cost from $n$ to a goal. **Greedy best-first search** always expands the node with minimal $h(n)$; A* search expands the node minimising $f(n) = g(n) + h(n)$, the cost already paid plus the estimate still to pay. CS50's maze heuristic is the **Manhattan distance** $h((x, y)) = |x - x_g| + |y - y_g|$, which counts steps ignoring walls. Walls only ever _increase_ the true remaining cost, so Manhattan distance on a unit-cost grid never overestimates: it is **admissible**, and on a grid it is also **consistent** (each step changes it by at most the step cost $1$), the two properties that matter below. The test suite proves admissibility empirically: on 200 random $4 \times 4$ mazes, A* with Manhattan $h$ matches the BFS optimum every time (or both correctly report no solution).

A* is optimal under two distinct contracts that students routinely merge. **Admissibility** ($h(n) \le h^{\ast}(n)$ for all $n$, where $h^{\ast}$ is the true remaining cost) guarantees optimality for **tree search**, where states may be revisited. **Consistency** ($h(n) \le c(n, n') + h(n')$ for every edge $n \to n'$ with step cost $c$, and $h(\text{goal}) = 0$) also guarantees that the first time graph search pops a node its $g$ is final, so no explored node ever needs reopening; this is the admissible-versus-consistent drill already in Module 08. Both contracts are load-bearing, and the test suite breaks the first one on purpose: on the weighted fixture of §3, setting $h(A) = 100$ against the true $A \to G$ cost of $1$ makes the search expand $B$ and pop the direct goal at cost $5$ before $A$ ($f = 101$) is ever touched, returning a suboptimal solution — admissibility violated, optimality gone. Greedy best-first fails differently: it ignores $g$ entirely, so a modest $h$ deep inside an expensive corridor wins over the cheap correct branch, exactly the maze behaviour CS50 warns about ("a heuristic can lead the algorithm down a slower path").

A* with $h \equiv 0$ degenerates to Dijkstra's algorithm, i.e. the same selection with estimation switched off; Module 08 owns the greedy-invariant proof and this module owns only the $f = g + h$ selection rule and its two contracts. Heuristic _quality_ (how close $h$ tracks $h^{\ast}$) trades expansions against per-node estimation cost, and an inconsistent $h$ in graph search forces either reopening explored nodes or accepting suboptimality — the standard production bug is shipping an inadmissible learned heuristic while quoting its optimality guarantee, which is precisely the failure the $h(A) = 100$ fixture reproduces in miniature.

---

## 5. Adversarial Search and Minimax

Against an opponent, the goal test is replaced by a **utility**: in tic-tac-toe, $+1$ for an X win, $-1$ for an O win, $0$ for a draw, from the maximising player's perspective. The game is formalised exactly as in §2 — $S_0$ the empty board, $\text{Players}(s)$ the side to move, $\text{Actions}(s)$ the free cells, $\text{Result}(s, a)$ the board after the move, $\text{Terminal}(s)$ whether the game has ended, $\text{Utility}(s)$ the terminal score — with $\text{Result}$ pure (the input board is never mutated, which the tests assert). **Minimax** assumes a _rational opponent_: the maximiser at its nodes picks the action maximising the eventual utility, the minimiser picks the action minimising it, each reasoning recursively about the other's replies:

```text
function minimax(s):
  if Terminal(s): return Utility(s)
  if Players(s) = MAX: return max over a in Actions(s) of minimax(Result(s, a))
  else:                return min over a in Actions(s) of minimax(Result(s, a))
```

```mermaid
flowchart LR
    Root["S0: X to move (MAX)"] --> A["child boards"]
    A --> B["O to move (MIN)"]
    B --> C["terminal: Utility in {-1, 0, +1}"]
    C --> Back["values propagate: max at MAX nodes, min at MIN nodes"]
```

The numbers explain why the lecture immediately optimises this. Tic-tac-toe has $255{,}168$ possible games — exhaustible, and the empty board's minimax value is $0$ (a draw under optimal play, asserted in the tests). Chess has on the order of $10^{29000}$ games; full minimax to a terminal state is not a slower version of the same plan, it is a different universe of computation, and §6–§7 are the two standard escapes (prune provably-irrelevant branches, and stop early with an estimate). Minimax's opponent model is also a real assumption with a production edge: maximising the worst-case utility is _maximin_; against a flawed opponent it leaves wins on the table that an exploitative model would take, and conversely it never assumes blunders that a depth-limited evaluation might hallucinate.

---

## 6. Alpha-Beta Pruning

**Alpha-beta pruning** computes the identical minimax value while skipping subtrees that cannot influence the choice. The search carries $\alpha$, the best value the maximiser can already guarantee along the current path, and $\beta$, the best the minimiser can already guarantee; once $\alpha \ge \beta$ at any node, the remaining siblings are irrelevant — the opponent at the next level already has a reply at least as good for them as anything this subtree can offer (CS50's example: a maximiser holding a $4$ need not finish evaluating a branch already containing a $3$ for the minimiser, since the minimiser takes the minimum regardless of the unexplored siblings). With perfect move ordering the node count drops from $O(b^d)$ to $O(b^{d/2})$; with poor ordering it degrades back toward plain minimax, so production engines order moves by captures and heuristics first.

The invariant is absolute: **alpha-beta must return the same value as minimax on every state** — only the work differs. The test suite asserts this exhaustively over all $5{,}000+$ reachable tic-tac-toe states (memoised minimax as ground truth) and asserts strictly fewer node visits on a branching midgame board. The implementation bugs that violate the invariant in production are precisely located: updating $\alpha/\beta$ _after_ the cutoff test instead of before it, pruning on `>` where the contract needs `>=` (equal values may be pruned for the _value_ but the chosen action among ties then depends on scan order, which is why tie-breaking must be specified separately), and carrying $\alpha/\beta$ across sibling subtrees that start a fresh bound. Note the scope boundary: like tree-search A*, alpha-beta over a _game tree_ revisits transposed positions reached by different move orders; engines memoise them in a transposition table, which is graph search (§2) applied to §5's tree.

---

## 7. Depth-Limited Minimax and Evaluation Functions

**Depth-limited minimax** runs the §5 recursion to a fixed depth $d$ and, at the horizon (or a terminal state, whichever comes first), substitutes an **evaluation function** $\text{Eval}(s)$ estimating the expected utility of $s$ — for chess, material plus piece-square terms, returning a signed score from X's perspective. The test-suite evaluation is the tic-tac-toe miniature of that idea: open lines score geometrically ($10^k$ for $k$ marks of one side with no opponent mark), terminal utilities dominate at $\pm 1000$. Two properties are proved: at depth $1$ the search already takes an immediate win (completing the top row) because the terminal value swamps every horizon estimate, and given depth at least the number of remaining moves the limited search is _exact_ — it degenerates to full minimax (values asserted scaled by the evaluation's $1000$ factor), so depth-limiting is a strict generalisation, not a different algorithm.

The cost of the horizon is that **optimality is surrendered**: depth-limited minimax plays well exactly to the extent that $\text{Eval}$ and the depth agree with the true game value, and a shallow horizon systematically misevaluates positions whose tactics resolve one ply beyond it (the horizon effect). Mixing scales is the production failure mode: if a single lucky evaluation ($+1200$) outranks a forced terminal win ($+1000$), the engine declines mate in one for a mirage, so search codes keep terminal utilities lexicographically above every heuristic estimate. Evaluation quality, not depth alone, is the ceiling — doubling depth with a naive evaluator still loses to a shallower search with quiescence-aware evaluation, which is why chess engines invest more in $\text{Eval}$ and move ordering than in raw depth.

---

## 8. Failure Modes Consolidated

- **Goal test on generation instead of removal**: harmless-looking for BFS (generated goals still arrive in nondecreasing depth) but fatal for A*/greedy, where the first _generated_ goal need not be the first _popped_ one; §2's loop goal-tests on removal for exactly this reason.
- **Missing explored set**: DFS cycles forever on any reversible action (§2 fixture); on mazes it merely wastes expansions, which is why the bug hides until the state space has cycles.
- **Frontier dedup without decrease-key**: discarding a cheaper path to a state already queued silently breaks Dijkstra/A* optimality; priority frontiers must replace the queued node when a strictly smaller $g$ arrives (§3), while CS50-style BFS/DFS keep first-discovery parents.
- **Inconsistent heuristic + closed set**: graph-search A* with an inconsistent $h$ can finalise a node at non-optimal $g$ and never reopen it; consistency, not admissibility alone, is the graph-search contract (§4).
- **Alpha-beta bound bugs**: pruning before updating $\alpha/\beta$, or `>`/`>=` confusion on ties, changes values or tie-broken actions; the exhaustive-equivalence test in §6 is the regression net.
- **Evaluation scale mixing**: horizon estimates must never outrank terminal utilities, or depth-limited search declines forced wins (§7).

---

## Sources and Adaptation

This module is an original adaptation of CS50's Introduction to Artificial Intelligence with Python, Lecture 0 (Search): [lecture notes](https://cs50.harvard.edu/ai/notes/0/), [lecture slides (PDF)](https://cdn.cs50.net/ai/2020/spring/lectures/0/lecture0.pdf) and [demonstration source](https://cdn.cs50.net/ai/2020/spring/lectures/0/src0/). Lecture text, examples and the maze fixture layout were re-derived independently; the maze fixture's 11-expansion DFS count was verified against the reference demonstration before being asserted as a regression test. Completeness/optimality conditions follow the standard treatment (Russell & Norvig, _Artificial Intelligence: A Modern Approach_) as specialised to this track's Modules 07–09.

---

## Interview Drill

<details><summary>1. CS50 defines a search problem as a five-tuple. Name the components and say which one the explored set protects.</summary>

$(s_0, \text{Actions}, \text{Result}, \text{GoalTest}, \text{PathCost})$. The explored set protects termination/completeness of graph search: without it, reversible actions (slide right, slide left) regenerate already-expanded states and DFS can loop forever on a finite state space, as the §2 two-cycle fixture shows.
</details>

<details><summary>2. "BFS always finds the optimal solution." Attack this claim.</summary>

It holds only when every step costs the same. BFS optimises the _number of edges_ (first goal dequeued is shallowest), not weighted path cost: with $S \to A \to G$ costing $1 + 1$ and a direct $S \to G$ edge costing $5$, BFS returns the cost-$5$ one-edge path while Dijkstra/A* with $h \equiv 0$ returns cost $2$. The test suite asserts both outcomes on the same fixture.
</details>

<details><summary>3. What breaks if the goal test moves from node removal to node generation?</summary>

For BFS little changes (goals are still generated in nondecreasing depth), but for A* and greedy best-first the first generated goal is not the minimum-$f$ popped node, so the search can return a goal whose $f$ was beaten by a queued alternative it never compared. The §2 loop goal-tests on removal because every discipline's guarantee is stated over removed nodes.
</details>

<details><summary>4. Admissible versus consistent heuristic: which A* variant needs which?</summary>

Admissibility ($h(n) \le h^{\ast}(n)$) suffices for tree-search A* optimality. Graph search also needs consistency ($h(n) \le c(n, n') + h(n')$ on every edge) to guarantee the first pop of a node carries optimal $g$, so explored nodes never need reopening. Overestimate once ($h(A) = 100$ against a true cost of $1$) and A* returns cost $5$ instead of $2$ on the §4 fixture.
</details>

<details><summary>5. Why is Manhattan distance admissible on a walled grid?</summary>

It counts steps as if walls did not exist, and walls can only lengthen the true shortest path, so Manhattan distance never exceeds the true remaining cost. It is also consistent because one step changes it by at most $1$, matching the unit step cost — the random-maze property test (A* = BFS optimum on 200 mazes) is the empirical check.
</details>

<details><summary>6. State the alpha-beta pruning rule and its invariant.</summary>

Carry $\alpha$ (best value MAX can already guarantee) and $\beta$ (best value MIN can already guarantee) down the path; prune a node's remaining siblings once $\alpha \ge \beta$, because the player to move next already holds a reply at least as good as anything below. Invariant: alpha-beta returns exactly the minimax value on every state — asserted exhaustively over all reachable tic-tac-toe states in the proofs; only node visits differ.
</details>

<details><summary>7. Depth-limited minimax versus full minimax: what is kept, what is surrendered?</summary>

Kept: the recursion, the max/min semantics, and exactness when the depth reaches terminal states. Surrendered: optimality guarantees — below the horizon an evaluation function estimates utility, so play quality is bounded by evaluation quality and horizon tactics (the horizon effect). Terminal utilities must outrank all evaluation estimates or the search declines forced wins.
</details>

<details><summary>8. Minimax assumes a rational opponent. When is that the wrong model?</summary>

Against a flawed or exploitative opponent, maximin leaves value unclaimed: it guarantees the worst-case utility but never plays _for_ the opponent's likely mistake. Production game/search systems separate the guaranteed-value search (minimax/alpha-beta) from opponent modelling, and keep the two layers' objectives distinct rather than baking exploitation into the prune rule, which would also break alpha-beta's value invariant.
</details>

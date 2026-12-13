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
| Maze and sliding-puzzle applications | Executable fixtures in `examples/15-ai-search-and-adversarial-search.test.ts` (CS50 `maze1.txt`-layout maze, 8-puzzle); state-space trees in [Module 09](09-recursion-backtracking-and-divide-and-conquer.md) |

Prerequisites are [Module 07](07-graph-foundations-and-traversals.md) (BFS/DFS over explicit graphs), [Module 08](08-shortest-paths-mst-and-disjoint-sets.md) (Dijkstra and the greedy invariant) and [Module 09](09-recursion-backtracking-and-divide-and-conquer.md) (state-space trees and backtracking). Two terminological collisions are resolved by definition here: the **classical search agent** of §2 (an entity perceiving state through a transition model) is not the modern LLM agent of `architecture/ai-engineering`, and the **minimax** of §5 (a two-player zero-sum game value) is not the GAN minimax objective of `algorithms/ml-foundations`, which shares only the max-min saddle structure.

---

## 1. From Graph Traversal to Problem Solving

Modules 07–08 search an _explicit_ graph whose vertices and edges are given. AI search starts one level earlier: the graph is _implicit_, generated on demand by a transition model, and the engineer's job is to define that generator (the search problem) plus a frontier discipline that guarantees a solution of known quality (completeness and optimality). A navigator routing from A to B, a solver sliding tiles in the 15-puzzle, and a program choosing the next tic-tac-toe move are all instances of the same tuple with different generators.

---

## 2. The Formal Search Problem

An **agent** is the entity that perceives the current state and chooses actions in it; in classical search the agent is the solving program itself. A **search problem** for the agent is the tuple $(s_0, \text{Actions}, \text{Result}, \text{GoalTest}, \text{PathCost})$, where $s_0$ is the initial state, $\text{Actions}(s)$ returns the set of actions executable in state $s$, $\text{Result}(s, a) = s'$ is the transition model (CS50's `Result`, often written `result` in code), $\text{GoalTest}(s)$ decides whether $s$ is a goal state, and $\text{PathCost}$ assigns a non-negative number $g$ to a path (the accumulated step costs). The **state space** is the directed graph of states reachable from $s_0$; it is usually far too large to materialise (the 15-puzzle has $16!/2$ reachable configurations), so search expands it lazily. A **solution** is a sequence of actions leading from $s_0$ to a goal state; an **optimal solution** minimises path cost among all solutions.

Search maintains a **frontier** of candidate **nodes**. A node is not a state: it records the state, the parent node, the action taken from the parent, and the path cost $g$ from $s_0$ (`node.parent` chains reconstruct the solution by backtracking). The generic loop pops one node from the frontier by a discipline-specific rule, goal-tests it, marks it **explored**, and adds its children. Loop invariant: the frontier holds exactly the generated-but-unexpanded nodes, `explored` holds exactly the expanded states, and every frontier node's parent chain is a valid path from $s_0$ whose accumulated cost is its $g$. States are identified in the frontier and explored set by a canonical encoding (`key()` in the test file), which must be injective over states: a coarse key silently merges distinct states and can prune the only solution:

```text
frontier ← { node(s0) };  explored ← ∅
repeat:
  if frontier is empty: return "no solution"
  node ← remove(frontier)                    // discipline decides which node
  if GoalTest(node.state): return the parent-chain actions of node
  explored ← explored ∪ { node.state }
  for each action a in Actions(node.state):
    child ← node(state = Result(node.state, a), parent = node, action = a, g = node.g + step(a))
    if child.state in explored: skip
    else if child.state in frontier:
      stack/queue disciplines: skip (first discovery wins)
      priority disciplines: keep the cheaper g (replace the queued node,
        or push a duplicate and skip the stale entry when popped)
    else: add child to frontier
```

Two facts in this loop carry the whole lecture. First, **the goal test runs on removal, not on generation**, because the discipline's ordering guarantee (depth, depth-first order, $f = g + h$) only speaks about popped nodes. Second, the **explored set is what separates graph search from tree search**: without it, a reversible action (slide right, then left) can regenerate ancestors indefinitely. On the test suite's two-cycle fixture DFS never reaches the goal (the cap at 50 expansions in the test is what stops the reproduction), and the same trap exists in mazes, whose moves are reversible: a regenerated parent sitting on top of the stack can bury an earlier-generated goal branch indefinitely. Modules 07–08 implicitly assume graph search (a visited array over explicit vertices); §3 makes the tree-search variants and their failure modes explicit.

---

## 3. Uninformed Search: Depth-First and Breadth-First

The frontier disciplines themselves are Module 07's: DFS removes the most recently added node (stack, deepest first), BFS the oldest (queue, shallowest first), with the same $O(V + E)$ graph-traversal invariant over the generated graph. What changes on an implicit state space is which guarantees survive, and CS50's summary omits the load-bearing qualifier on BFS: BFS is **guaranteed optimal only if all step costs are equal** (positive equal cost, goal test on dequeue). Counterexample (executable in the test file): $S \to A \to G$ costs $1 + 1$ while the direct edge $S \to G$ costs $5$; a depth-1 goal pops before any depth-2 node, so BFS returns cost $5$, whereas Dijkstra (A* with $h \equiv 0$, Module 08) returns the optimum $2$. On a particular unequal-cost instance BFS can still return the optimum by luck or topology; uniform cost is the precondition for the guarantee, not a necessity for every run.

Completeness and memory split by search variant, which summaries routinely merge. With branching factor $b$, solution depth $d$ and maximum depth $m$: **tree-search** frontier memory is $O(b^{d+1})$ for BFS, $O(bm)$ for DFS and $O(b^m)$ worst case for greedy/A*; **graph search** adds the explored set, $O(V)$ states, on top of the frontier figure. DFS is complete on finite state spaces with an explored set and not optimal (an unlucky child order dives down a long corridor and returns its solution over a shorter sibling branch; Module 09's choose/explore/unchoose is the same dive with in-place state mutation instead of node allocation). On infinite state spaces DFS completeness is **not guaranteed**: it can dive down an infinite branch and never return at all, finite branching notwithstanding. BFS remains complete on finite spaces under either variant.

Two implementation details from the CS50 demo matter at scale. Its Python frontier removes by list slicing (`self.frontier[:-1]`, `self.frontier[1:]`), an $O(n)$ copy per removal that turns BFS into $O(V^2)$ on large frontiers; the TypeScript proofs use an index head for the queue, which fixes pop cost but retains the dead prefix (a ring buffer is the production shape, see the cheatsheet gotcha in `CHEATSHEET.md`). Priority frontiers must not discard a cheaper path to an already-queued state (§2): the proofs do this by in-place replacement at toy scale, while Module 08's heap pushes a duplicate and skips the stale entry on pop, and Module 06's indexed heap does a true decrease-key.

---

## 4. Informed Search: Heuristics, Greedy Best-First and A*

An uninformed search knows only what it has expanded. An **informed** search also evaluates a heuristic $h(n)$ estimating the remaining cost from $n$ to a goal. **Greedy best-first search** always expands the node with minimal $h(n)$; A* search expands the node minimising $f(n) = g(n) + h(n)$, the cost already paid plus the estimate still to pay. CS50's maze heuristic is the **Manhattan distance** $h((x, y)) = |x - x_g| + |y - y_g|$, which counts steps ignoring walls. Walls only ever _increase_ the true remaining cost, so with four-neighbour (up/down/left/right) unit-cost moves Manhattan distance never overestimates: it is **admissible**, and each cardinal step changes it by at most the step cost $1$, so it is also **consistent**. (Unit-cost diagonal moves would break both properties.) The proof is the wall-relaxation argument; the test suite checks it exhaustively, sweeping all $2^{14}$ wall masks of a $4 \times 4$ maze and asserting A* matches the BFS optimum with every returned path replaying legally (3,828 of the masks are solvable).

The two A* contracts are owned by Module 08's drill: **admissibility** ($h(n) \le h^{\ast}(n)$ for all $n$) suffices for tree-search optimality, while **consistency** ($h(n) \le c(n, n') + h(n')$ on every edge, $h(\text{goal}) = 0$) additionally finalises graph-search nodes at first pop; admissible-but-inconsistent $h$ still works for graph search if explored nodes are reopened on cheaper rediscovery. Both contracts are load-bearing, and the test suite breaks the first one on purpose: on the weighted fixture of §3, setting $h(A) = 100$ against the true $A \to G$ cost of $1$ makes the search expand $B$ and pop the direct goal at cost $5$ before $A$ ($f = 101$) is ever expanded, returning a suboptimal solution. A second fixture separates the contracts: an admissible but inconsistent $h$ returns cost $3$ in closed-set graph search against the optimum $2.5$, and recovers $2.5$ in tree search. Greedy best-first fails differently again: it ignores $g$ entirely, so in the suite's corridor fixture the low-$h$ expensive branch (cost $10$, $h(C) = 1$) beats the cheap branch (cost $3$, $h(O) = 2$) that A* correctly prefers — the maze behaviour CS50 warns about when "it can go wrong and lead the algorithm down a slower path than it would have gone otherwise".

A* with $h \equiv 0$ degenerates to Dijkstra's algorithm, i.e. the same selection with estimation switched off (Module 08 owns the greedy-invariant proof). Heuristic _quality_ (how close $h$ tracks $h^{\ast}$) trades expansions against per-node estimation cost, and an inconsistent $h$ in closed-set graph search forces either reopening explored nodes or accepting suboptimality, as the fixture above shows.

---

## 5. Adversarial Search and Minimax

Against an opponent, the goal test is replaced by a **utility**: in tic-tac-toe, $+1$ for an X win, $-1$ for an O win, $0$ for a draw, from the maximising player's perspective. The game is formalised exactly as in §2 — $S_0$ the empty board, $\text{Players}(s)$ the side to move, $\text{Actions}(s)$ the free cells, $\text{Result}(s, a)$ the board after the move, $\text{Terminal}(s)$ whether the game has ended, $\text{Utility}(s)$ the terminal score — with $\text{Result}$ pure (the input board is never mutated, which the tests assert). **Minimax** assumes a _rational opponent_: the maximiser at its nodes picks the action maximising the eventual utility, the minimiser picks the action minimising it, each reasoning recursively about the other's replies:

```text
function minimax(s):
  if Terminal(s): return Utility(s)
  if Players(s) = MAX: return max over a in Actions(s) of minimax(Result(s, a))
  else:                return min over a in Actions(s) of minimax(Result(s, a))
```

The numbers explain why the lecture immediately optimises this. Tic-tac-toe has $255{,}168$ possible games — exhaustible, and the empty board's minimax value is $0$ (a draw under optimal play, asserted in the tests). Chess has more than $10^{29000}$ games (CS50's lower-bound figure); full minimax to a terminal state is not a slower version of the same plan, it is a different universe of computation, and §6–§7 are the two standard escapes (prune provably-irrelevant branches, and stop early with an estimate). Minimax's opponent model is also a real assumption with a production edge: maximising the worst-case utility is _maximin_; against a flawed opponent it leaves wins on the table that an exploitative model would take, and conversely it never assumes blunders that a depth-limited evaluation might hallucinate.

---

## 6. Alpha-Beta Pruning

**Alpha-beta pruning** computes the identical minimax value while skipping subtrees that cannot influence the choice. The search carries $\alpha$, the best value the maximiser can already guarantee along the current path, and $\beta$, the best the minimiser can already guarantee; once $\alpha \ge \beta$ at any node, the remaining siblings are irrelevant — the opponent at the next level already has a reply at least as good for them as anything this subtree can offer (CS50's example: a maximiser holding a $4$ need not finish evaluating a branch already containing a $3$ for the minimiser, since the minimiser takes the minimum regardless of the unexplored siblings). With perfect move ordering the node count drops from $O(b^d)$ to $O(b^{d/2})$; with poor ordering it degrades back toward plain minimax, so production engines order moves by captures and heuristics first.

The invariant needs its scope stated: a **root call with a full window** $(-\infty, +\infty)$ returns exactly the minimax value, while internal pruned calls may return fail-soft bounds (a lower or upper bound on the substate value) rather than the exact value — safe only because ancestors compare returns against their own window. The test suite asserts the root-call equivalence exhaustively over all $5{,}000+$ reachable tic-tac-toe states (memoised minimax as ground truth) and strictly fewer node visits on a branching midgame board. The bugs that actually break the root value are unsound ones: tightening a bound from a returned value that was only a bound, or treating a pruned return as exact. Lesser slips — testing the cutoff before updating $\alpha/\beta$, pruning on `>` instead of `>=`, carrying bounds across sibling subtrees — normally preserve the root value and merely lose pruning (equal values may then resolve to a different tie-broken action, which is why tie-breaking is specified separately). Note the scope boundary: like tree-search A*, alpha-beta over a _game tree_ revisits transposed positions reached by different move orders; engines memoise them in a transposition table, which is graph search (§2) applied to §5's tree — but table entries store window- and depth-dependent exact/lower/upper bounds, not bare state values, and reusing a pruned return as an exact value breaks the invariant above.

---

## 7. Depth-Limited Minimax and Evaluation Functions

**Depth-limited minimax** runs the §5 recursion to a fixed depth $d$ and, at the horizon (or a terminal state, whichever comes first), substitutes an **evaluation function** $\text{Eval}(s)$ estimating the expected utility of $s$ — for chess, material plus piece-square terms, returning a signed score from White's (MAX's) perspective. The test-suite evaluation is the tic-tac-toe miniature of that idea: open lines score geometrically ($10^k$ for $k$ marks of one side with no opponent mark), terminal utilities dominate at $\pm 1000$. Two properties are proved: at depth $1$ the search already takes an immediate win (completing the top row) because the terminal value swamps every horizon estimate, and given depth at least the number of remaining moves the limited search is _exact_ — it degenerates to full minimax (values asserted scaled by the evaluation's $1000$ factor), so depth-limiting is a strict generalisation, not a different algorithm.

The cost of the horizon is that **optimality is surrendered**: depth-limited minimax plays well exactly to the extent that $\text{Eval}$ and the depth agree with the true game value, and a shallow horizon systematically misevaluates positions whose tactics resolve beyond it (the horizon effect): the search can even prefer delaying a forced loss past the cutoff by playing intervening moves that make the horizon leaf look better. Mixing scales is the production failure mode: if a single lucky evaluation ($+1200$) outranks a forced terminal win ($+1000$), the engine declines mate in one for a mirage, so search codes keep terminal utilities lexicographically above every heuristic estimate. Evaluation quality, not depth alone, is the ceiling: a deeper search with a naive evaluator can still lose to a shallower one whose quiescence search (selective extension of unresolved captures beyond the horizon, so quiet positions are what gets evaluated) sees reliably, which is why chess engines invest in $\text{Eval}$, quiescence and move ordering rather than raw depth alone. The outcome always depends on both evaluator and depth together.

---

---

## Sources and Adaptation

This module is an original adaptation of CS50's Introduction to Artificial Intelligence with Python, Lecture 0 (Search): [lecture notes](https://cs50.harvard.edu/ai/notes/0/), [lecture slides (PDF)](https://cdn.cs50.net/ai/2020/spring/lectures/0/lecture0.pdf) and [demonstration source](https://cdn.cs50.net/ai/2020/spring/lectures/0/src0/). Lecture text, examples and the maze fixture layout were re-derived independently; the maze fixture's 11-expansion DFS count was verified against the reference demonstration before being asserted as a regression test. Completeness/optimality conditions follow the standard treatment (Russell & Norvig, _Artificial Intelligence: A Modern Approach_) as specialised to this track's Modules 07–09.

---

## Interview Drill

<details><summary>1. CS50 defines a search problem as a five-tuple. Name the components and say which one the explored set protects.</summary>

$(s_0, \text{Actions}, \text{Result}, \text{GoalTest}, \text{PathCost})$. The explored set protects termination/completeness of graph search: without it, reversible actions (slide right, slide left) regenerate already-expanded states and DFS can loop forever on a finite state space, as the §2 two-cycle fixture shows.
</details>

<details><summary>2. "BFS always finds the optimal solution." Attack this claim.</summary>

The guarantee holds only if every step costs the same (and the goal test runs on dequeue). BFS optimises the _number of edges_ (first goal dequeued is shallowest), not weighted path cost: with $S \to A \to G$ costing $1 + 1$ and a direct $S \to G$ edge costing $5$, BFS returns the cost-$5$ one-edge path while Dijkstra/A* with $h \equiv 0$ returns cost $2$. The test suite asserts both outcomes on the same fixture.
</details>

<details><summary>3. What breaks if the goal test moves from node removal to node generation?</summary>

For BFS little changes (goals are still generated in nondecreasing depth). For A* it is fatal: a generated goal with $f = 5$ can be returned while a queued node with $f = 2$ might still lead to a cheaper goal, and generation order says nothing about $f$. Greedy best-first is the exception: under the standard $h(\text{goal}) = 0$ and $h \ge 0$, a generated goal has minimum possible $h$, so it would pop next anyway (ties aside) — generation testing adds nothing to greedy's inherent suboptimality. The §2 loop goal-tests on removal because every discipline's guarantee is stated over removed nodes.
</details>

<details><summary>4. Admissible but inconsistent heuristic: what breaks in closed-set graph A*?</summary>

Admissibility ($h(n) \le h^{\ast}(n)$) protects tree search, which revisits states. Closed-set graph search additionally needs each node's first pop to carry optimal $g$; consistency ($h(n) \le c(n, n') + h(n')$ on every edge) guarantees that, and without it (and without reopening) admissibility alone is not enough. The §4 fixture: optimum $2.5$ via $S \to A \to B \to G$, $h$ admissible everywhere but inconsistent on $A \to B$; graph A* closes $B$ at $g = 2$ and returns cost $3$, while tree search (or reopening on the cheaper rediscovery) returns $2.5$. Overestimating instead ($h(A) = 100$) breaks even tree search, returning cost $5$ against the optimum $2$ on the weighted fixture.
</details>

<details><summary>5. Why is Manhattan distance admissible on a walled grid?</summary>

It counts steps as if walls did not exist, and walls can only lengthen the true shortest path, so with four-neighbour unit moves Manhattan distance never exceeds the true remaining cost. It is also consistent because one cardinal step changes it by at most $1$, matching the unit step cost (diagonal unit moves would break both properties). The proof is this wall-relaxation argument; the exhaustive sweep over all $2^{14}$ wall masks (A* = BFS optimum, paths replayed) is the empirical check.
</details>

<details><summary>6. State the alpha-beta pruning rule and its invariant.</summary>

Carry $\alpha$ (best value MAX can already guarantee) and $\beta$ (best value MIN can already guarantee) down the path; prune a node's remaining siblings once $\alpha \ge \beta$, because the player to move next already holds a reply at least as good as anything below. Invariant (scoped): a root call with a full window $(-\infty, +\infty)$ returns exactly the minimax value — asserted exhaustively over all reachable tic-tac-toe states in the proofs; internal pruned calls may return fail-soft bounds instead, and only node visits differ at the root.
</details>

<details><summary>7. Depth-limited minimax versus full minimax: what is kept, what is surrendered?</summary>

Kept: the recursion, the max/min semantics, and exactness when the depth reaches terminal states. Surrendered: optimality guarantees — below the horizon an evaluation function estimates utility, so play quality is bounded by evaluation quality and horizon tactics (the horizon effect). Terminal utilities must outrank all evaluation estimates or the search declines forced wins.
</details>

<details><summary>8. Minimax assumes a rational opponent. When is that the wrong model?</summary>

Against a flawed or exploitative opponent, maximin leaves value unclaimed: it guarantees the worst-case utility but never plays _for_ the opponent's likely mistake. Production game/search systems separate the guaranteed-value search (minimax/alpha-beta) from opponent modelling, and keep the two layers' objectives distinct rather than baking exploitation into the prune rule, which would also break alpha-beta's value invariant.
</details>

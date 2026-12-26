# Data Structures & Algorithms: Computational Mechanics to Staff Engineering

A mathematically grounded, production-verified curriculum in algorithm design, computational complexity, and runtime data structures. Every theoretical concept is accompanied by formal proofs, invariant definitions, and deterministic, executable implementations in the primary trio: TypeScript 7.1.2 (Node.js 26 + `fast-check`), Python 3.15.3 via `uv` (Hypothesis), and Scala 3.10.1 (MUnit + `munit-scalacheck`).

> Verified against Node 26.12.1, TypeScript 7.1.2, Python 3.15.3, uv 0.13.9, Hypothesis 6.177.1, OpenJDK 25.0.5 LTS, Scala 3.10.1, MUnit 1.3.6, munit-scalacheck 1.3.1 on 2026-12-21

---

## 1. Syllabus & Curriculum Structure

The curriculum is structured as a continuous progressive narrative spanning 15 in-depth modules:

```mermaid
flowchart TD
    subgraph Foundations["1. Theoretical & Linear Foundations"]
        M01["01. Models of Computation & Asymptotics"]
        M02["02. Linear Structures & Memory Layout"]
        M03["03. Hashing & Hash Tables"]
        M04["04. Sorting, Selection & Search Invariants"]
        M01 --> M02 --> M03 --> M04
    end

    subgraph CorePatterns["2. Patterns, Trees & Graphs"]
        M05["05. Interview Pattern Catalog (Linear & Pointers)"]
        M06["06. Trees, Heaps & Priority Queues"]
        M07["07. Graph Foundations & Traversals"]
        M08["08. Shortest Paths, MST & Disjoint Sets"]
        M04 --> M05 --> M06 --> M07 --> M08
    end

    subgraph AdvancedParadigms["3. Paradigms & Advanced Structures"]
        M09["09. Recursion, Backtracking & Divide-and-Conquer"]
        M10["10. Dynamic Programming: Foundations to Advanced"]
        M11["11. Greedy Algorithms & Exchange Arguments"]
        M12["12. String Algorithms & Pattern Matching"]
        M13["13. Probabilistic Structures, Caches & Randomization"]
        M14["14. Parallel Algorithms, Concurrency & Interview Execution"]
        M15["15. AI Search Problems, Informed & Adversarial Search"]
        M08 --> M09 --> M10 --> M11 --> M12 --> M13 --> M14 --> M15
    end
```

### Module Directory

1. [Module 01: Models of Computation & Asymptotic Analysis](modules/01-models-of-computation-and-asymptotics.md): Word-RAM model, Master Theorem, Akra-Bazzi, Amortized Potential Method ($\Phi(D) = 2S - C$), binary search invariants.
2. [Module 02: Linear Data Structures & Memory Layout](modules/02-linear-structures-and-memory-layout.md): Contiguous memory vs pointers, V8 elements kinds, circular ring-buffer Deque, sentinel doubly linked list, bitwise Word-RAM primitives.
3. [Module 03: Hashing, Hash Tables & Rolling Hash](modules/03-hashing-and-hash-tables.md): Separate chaining vs open addressing, Robin Hood hashing with DIB, HashDoS, Carter-Wegman universal hashing, Rabin-Karp.
4. [Module 04: Sorting, Selection & Search Invariants](modules/04-sorting-selection-and-search-invariants.md): $\Omega(n \log n)$ decision tree proof, Quicksort (Lomuto, Hoare, 3-way Dijkstra DNF), TimSort, Quickselect $O(n)$, Binary search on answer, search in a rotated array.
5. [Module 05: Interview Pattern Catalog (Linear & Pointers)](modules/05-interview-patterns-linear-and-pointers.md): Two pointers opposite/fast-slow, sliding window monotonicity vs negative numbers trap, monotonic stack/queue, prefix sums, Kadane, cyclic sort.
6. [Module 06: Trees, Balanced BSTs & Priority Queues](modules/06-trees-heaps-and-priority-queues.md): Morris in-order traversal $O(1)$ space, AVL vs Red-Black 5 invariants, Binary Heap $O(n)$ `buildHeap` proof, top-$k$ with a bounded heap, merge of $k$ sorted lists, Two-heaps median, Fenwick tree, Tries.
7. [Module 07: Graph Foundations & Traversals](modules/07-graph-foundations-and-traversals.md): Adjacency representations, stack-safe iterative BFS/DFS, edge classification, Kahn's algorithm, Tarjan's SCC, 0-1 BFS, Bipartite coloring.
8. [Module 08: Shortest Paths, MST & Disjoint-Set Union](modules/08-shortest-paths-mst-and-disjoint-sets.md): Dijkstra greedy invariant, Bellman-Ford negative cycle detection, Floyd-Warshall, Kruskal's MST, Prim's MST, DSU with path compression + rank ($O(\alpha(n))$ bound).
9. [Module 09: Recursion, Backtracking & Divide-and-Conquer](modules/09-recursion-backtracking-and-divide-and-conquer.md): State-space tree template choose-explore-unchoose, N-Queens $O(1)$ bitmask pruning, Closest Pair divide-and-conquer $\Theta(n \log n)$, Karatsuba multiplication $O(n^{1.585})$, Meet-in-the-Middle $O(2^{n/2} \cdot n)$.
10. [Module 10: Dynamic Programming: Foundations to Advanced Dimensions](modules/10-dynamic-programming-foundations-to-advanced.md): Optimal substructure, overlapping subproblems DAG, 0/1 vs unbounded knapsack, LIS via Patience Sorting $O(n \log n)$, LCS & Edit Distance, TSP Bitmask DP $O(n^2 2^n)$.
11. [Module 11: Greedy Algorithms & Exchange Arguments](modules/11-greedy-algorithms-and-exchange-arguments.md): Greedy-choice property, formal exchange argument proof schema, Interval scheduling, Huffman coding proof, Jump Game, Gas Station, Matroid theory & Rado-Edmonds, Coin change counterexample.
12. [Module 12: String Algorithms & Pattern Matching](modules/12-string-algorithms-and-pattern-matching.md): KMP prefix function $\pi$, Z-algorithm, Aho-Corasick multi-pattern automaton, Suffix Array & Kasai's $O(n)$ LCP, Manacher's linear $O(n)$ palindrome algorithm.
13. [Module 13: Probabilistic Data Structures, Caches & Randomization](modules/13-probabilistic-data-structures-and-randomized-algorithms.md): Bloom filter error derivation ($p \approx (1 - e^{-kn/m})^k$), Count-Min Sketch Markov bounds, HyperLogLog harmonic mean, $O(1)$ LRU & LFU caches, Consistent Hash Ring & Jump Consistent Hash, Reservoir sampling.
14. [Module 14: Parallel Algorithms, Concurrency & Interview Execution](modules/14-parallel-algorithms-concurrency-and-interview-execution.md): PRAM model, Work-Span analysis ($T_1 / T_\infty$), Brent's Theorem, mutex vs counting semaphore, lost-update races, Coffman deadlock conditions and wait-for cycles, Lock-free Treiber stack & MS-Queue, CAS mechanics & ABA avoidance, UMPIRE interview framework, TS $\leftrightarrow$ Python matrix.
15. [Module 15: AI Search Problems, Informed & Adversarial Search](modules/15-ai-search-and-adversarial-search.md): CS50 AI Lecture 0 adapted — formal search-problem tuple (agent, `Actions`/`Result`, goal test, path cost), node/frontier/explored-set loop, uninformed vs informed search (greedy best-first, Manhattan distance, A* admissibility/consistency contracts), adversarial search (minimax, alpha-beta pruning, depth-limited minimax with evaluation functions), each optimality claim paired with a runnable counterexample.

### Prerequisites

- Working knowledge of basic programming constructs (variables, control flow, functions, recursion).
- Comfort with elementary mathematical notation (summations, logarithms, induction proofs).
- Terminal environment with Node.js 26 and `npm` installed.

### Out of Scope

- **Theoretical Complexity Reductions & NP-Completeness Proofs**: Turing machine reductions, Cook-Levin theorem, and formal language automata belong to academic theoretical computer science.
- **Hardware-Specific Microarchitecture Tuning**: SIMD vectorization intrinsics, cache hierarchy hardware design, and CPU branch predictor implementations belong to systems architecture.
- **Database Engine Internals**: B+ Trees as page-storage layouts on disk, WAL logging, and MVCC are owned by `architecture/data-systems` and `technologies/postgres`.
- **Distributed Consensus Protocols**: Paxos, Raft, and distributed transaction 2PC are owned by `architecture/distributed-systems`.

---

## 2. Certifications & Exams

This track provides preparation for premier academic examinations and experienced-engineer technical interview loops:

| Examination / Program | Vendor / Institution | Target Level / Format | Syllabus Reference |
| --- | --- | --- | --- |
| **MIT 6.1210 (formerly 6.006)** | MIT EECS / CSAIL | Academic Midterm & Final (Written proofs & algorithm design) | [MIT 6.1210 Introduction to Algorithms](https://toc.csail.mit.edu/node/1802) |
| **MIT 6.1220J (formerly 6.046)** | MIT EECS / Mathematics | Advanced Undergraduate / Graduate (Advanced amortized analysis, parallel algorithms, NP-completeness) | [MIT 6.1220J Design and Analysis of Algorithms](https://toc.csail.mit.edu/node/1803) |
| **FAANG L5/Staff DSA Loop** | Google, Meta, Apple, Amazon | 45–60 min Live Technical Rounds (UMPIRE problem-solving, edge cases, invariants, Big-$O$ proofs) | [DSA Interview Question Bank & Mock Exam](exams/interview.md) |

- **Coverage Matrix**: Complete domain breakdown in [`exams/README.md`](exams/README.md).
- **Question Bank**: 80 original scenario questions with exhaustive distractor explanations and difficulty ratings in [`exams/interview.md`](exams/interview.md).
- **Timed Mock Exam**: 90-minute timed 4-problem examination with detailed scoring keys in [`exams/interview.md#part-2-timed-mock-examination-90-minutes`](exams/interview.md#part-2-timed-mock-examination-90-minutes).

---

## 3. Fast Reference & Glossaries

- **[STUDY-PATH.md](STUDY-PATH.md)**: Ordered curriculum route, per-module mastery ladder linking every Study Cases and Expert section, job-to-be-done routes, and cross-track ownership boundaries.
- **[CHEATSHEET.md](CHEATSHEET.md)**: High-density lookup table for Master Theorem cases, data structure operation costs, bitwise formulas, and the TypeScript $\leftrightarrow$ Python live coding translation table.
- **[GLOSSARY.md](GLOSSARY.md)**: Bilingual English ↔ Czech algorithmic terminology index anchored in canonical literature.

---

## 4. Runnable Instructions & Verification

All executable proofs ship in all three primary languages: the TypeScript baseline runs natively under Node.js 26 (`node:test` + `fast-check`), the Python implementations live in [`examples/python/`](examples/python/) (Python 3.15.3 via `uv` + Hypothesis), and the Scala 3 implementations live in [`examples/scala/`](examples/scala/) (Scala 3.10.1 + MUnit + `munit-scalacheck`). The library modules stay free of test registration so the test suites and bounded TLA-ts specs import the same implementations:

```bash
# Enter track directory and install pinned toolchain/dependencies
cd algorithms/dsa
mise install && mise exec -- npm ci

# Run TypeScript, Python, Scala, and TLA-ts suites
mise exec -- npm test

# Run one language at a time
mise exec -- npm run test:ts
mise exec -- npm run test:py
mise exec -- npm run test:scala
mise exec -- npm run test:tla

# Run strict type checks for TypeScript, Python (mypy), and Scala
mise exec -- npm run typecheck

# Verify all Mermaid diagrams parse across Mermaid 11 & 12
node ../../tools/mermaid-check/check.mjs .
```

Lint and format checks run against the shared root configs plus per-language tools: `npm run lint` and `npm run fmt:check` (`npm run fmt` applies the formatting).

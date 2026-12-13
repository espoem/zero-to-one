import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

// ---------------------------------------------------------------------------
// Part A: the formal search problem (agent, state, Actions, Result, goal
// test, path cost) solved over a frontier of nodes, CS50 AI Lecture 0 style.
// A node stores its state, the parent node, the action that produced it and
// the path cost g from the initial state. `explored` holds expanded states.
// ---------------------------------------------------------------------------

export interface SearchEdge<S> {
  action: string;
  to: S;
  cost: number;
}

export interface SearchProblem<S> {
  initial: S;
  actions: (state: S) => SearchEdge<S>[];
  isGoal: (state: S) => boolean;
  key: (state: S) => string;
}

export interface SearchOutcome<S> {
  actions: string[];
  states: S[];
  cost: number;
  expansions: number;
}

export type FrontierStrategy = 'dfs' | 'bfs' | 'greedy' | 'astar';

interface SearchNode<S> {
  state: S;
  parent: SearchNode<S> | null;
  action: string | null;
  g: number;
}

export function search<S>(
  problem: SearchProblem<S>,
  strategy: FrontierStrategy,
  heuristic: (state: S) => number = () => 0,
  options: { useExplored?: boolean; maxExpansions?: number } = {},
): SearchOutcome<S> | null {
  const useExplored = options.useExplored ?? true;
  const maxExpansions = options.maxExpansions ?? Number.POSITIVE_INFINITY;
  const score = (node: SearchNode<S>): number => {
    if (strategy === 'greedy') return heuristic(node.state);
    if (strategy === 'astar') return node.g + heuristic(node.state);
    return 0;
  };

  const start: SearchNode<S> = { state: problem.initial, parent: null, action: null, g: 0 };
  const frontier: SearchNode<S>[] = [start];
  const inFrontier = new Set([problem.key(problem.initial)]);
  const explored = new Set<string>();
  let head = 0; // FIFO read index for BFS: popping the front never shifts the array.
  let expansions = 0;

  while (head < frontier.length) {
    if (expansions >= maxExpansions) return null;

    let node: SearchNode<S>;
    if (strategy === 'dfs') {
      node = frontier.pop()!;
      inFrontier.delete(problem.key(node.state));
    } else if (strategy === 'bfs') {
      node = frontier[head++]!;
      inFrontier.delete(problem.key(node.state));
    } else {
      // Greedy best-first and A* remove the minimum-score node; small graphs
      // scan linearly, production code uses a binary heap (Module 06/08).
      let best = head;
      for (let i = head + 1; i < frontier.length; i++) {
        if (score(frontier[i]!) < score(frontier[best]!)) best = i;
      }
      node = frontier[best]!;
      frontier.splice(best, 1);
      inFrontier.delete(problem.key(node.state));
    }
    expansions++;

    if (problem.isGoal(node.state)) {
      const actions: string[] = [];
      const states: S[] = [];
      for (let cur: SearchNode<S> | null = node; cur !== null; cur = cur.parent) {
        if (cur.action !== null) actions.push(cur.action);
        states.push(cur.state);
      }
      actions.reverse();
      states.reverse();
      return { actions, states, cost: node.g, expansions };
    }

    explored.add(problem.key(node.state));
    for (const edge of problem.actions(node.state)) {
      const childKey = problem.key(edge.to);
      if (useExplored && explored.has(childKey)) continue;
      const childG = node.g + edge.cost;
      const existing =
        strategy === 'greedy' || strategy === 'astar'
          ? frontier.slice(head).find((n) => problem.key(n.state) === childKey)
          : undefined;
      if (existing !== undefined) {
        // Priority frontiers keep the cheapest known path to each frontier
        // state: a strictly cheaper g replaces the queued node (decrease-key).
        if (childG < existing.g) {
          existing.parent = node;
          existing.action = edge.action;
          existing.g = childG;
        }
        continue;
      }
      if (inFrontier.has(childKey)) continue;
      frontier.push({
        state: edge.to,
        parent: node,
        action: edge.action,
        g: childG,
      });
      inFrontier.add(childKey);
    }
  }
  return null;
}

// Weighted graph fixture: S -> A -> G costs 1 + 1, S -> G direct costs 5,
// S -> B -> G costs 1 + 10. Optimal solution is S-A-G with cost 2.
function weightedProblem(): SearchProblem<string> {
  const edges = new Map<string, SearchEdge<string>[]>([
    [
      'S',
      [
        { action: 'S>A', to: 'A', cost: 1 },
        { action: 'S>B', to: 'B', cost: 1 },
        { action: 'S>G', to: 'G', cost: 5 },
      ],
    ],
    ['A', [{ action: 'A>G', to: 'G', cost: 1 }]],
    ['B', [{ action: 'B>G', to: 'G', cost: 10 }]],
    ['G', []],
  ]);
  return {
    initial: 'S',
    actions: (s) => edges.get(s) ?? [],
    isGoal: (s) => s === 'G',
    key: (s) => s,
  };
}

// Grid maze over [row, col] states, unit step cost. Neighbour order matches
// the CS50 maze demo (up, down, left, right), which DFS expands in reverse.
export type Cell = readonly [number, number];

export function mazeProblem(rows: string[]): SearchProblem<Cell> {
  let start: Cell = [0, 0];
  let goal: Cell = [0, 0];
  const walls = new Set<string>();
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === 'A') start = [r, c];
      else if (row[c] === 'B') goal = [r, c];
      else if (row[c] === '#') walls.add(`${r},${c}`);
    }
  });
  const height = rows.length;
  const width = Math.max(...rows.map((r) => r.length));
  return {
    initial: start,
    actions: ([r, c]) => {
      const candidates: [string, Cell][] = [
        ['up', [r - 1, c]],
        ['down', [r + 1, c]],
        ['left', [r, c - 1]],
        ['right', [r, c + 1]],
      ];
      return candidates
        .filter(
          ([_, [nr, nc]]) =>
            nr >= 0 && nr < height && nc >= 0 && nc < width && !walls.has(`${nr},${nc}`),
        )
        .map(([action, to]) => ({ action, to, cost: 1 }));
    },
    isGoal: ([r, c]) => [r, c][0] === goal[0] && [r, c][1] === goal[1],
    key: ([r, c]) => `${r},${c}`,
  };
}

export function manhattan(a: Cell, b: Cell): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

// ---------------------------------------------------------------------------
// Part B: adversarial search on tic-tac-toe (X maximises, O minimises).
// Players(s), Actions(s), Result(s, a), Terminal(s), Utility(s) in {-1,0,1}.
// ---------------------------------------------------------------------------

export type Player = 'X' | 'O';
export type Board = readonly (Player | '')[];

export const EMPTY_BOARD: Board = ['', '', '', '', '', '', '', '', ''];

const LINES: [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function winner(board: Board): Player | null {
  for (const [a, b, c] of LINES) {
    const first = board[a];
    if (first !== '' && first !== undefined && first === board[b] && first === board[c])
      return first;
  }
  return null;
}

export function players(board: Board): Player {
  const xCount = board.filter((cell) => cell === 'X').length;
  const oCount = board.filter((cell) => cell === 'O').length;
  return xCount === oCount ? 'X' : 'O';
}

export function actions(board: Board): number[] {
  if (winner(board) !== null) return [];
  return board.flatMap((cell, i) => (cell === '' ? [i] : []));
}

export function result(board: Board, action: number): Board {
  const next = [...board] as (Player | '')[];
  next[action] = players(board);
  return next;
}

export function terminal(board: Board): boolean {
  return winner(board) !== null || board.every((cell) => cell !== '');
}

export function utility(board: Board): number {
  const w = winner(board);
  return w === 'X' ? 1 : w === 'O' ? -1 : 0;
}

const boardKey = (board: Board): string => board.map((c) => c || '.').join('');

export interface MinimaxOutcome {
  value: number;
  action: number | null;
}

// Plain minimax: Max-Value picks the action maximising Min-Value(Result(s,a)).
export function minimax(board: Board, stats?: { nodes: number }): MinimaxOutcome {
  if (stats) stats.nodes++;
  if (terminal(board)) return { value: utility(board), action: null };
  const maximize = players(board) === 'X';
  let bestValue = maximize ? -Infinity : Infinity;
  let bestAction: number | null = null;
  for (const action of actions(board)) {
    const { value } = minimax(result(board, action), stats);
    if (maximize ? value > bestValue : value < bestValue) {
      bestValue = value;
      bestAction = action;
    }
  }
  return { value: bestValue, action: bestAction };
}

// Alpha-beta pruning: identical value to minimax, skips subtrees that cannot
// influence the max/min choice once alpha >= beta.
export function alphaBeta(
  board: Board,
  alpha = -Infinity,
  beta = Infinity,
  stats?: { nodes: number },
): MinimaxOutcome {
  if (stats) stats.nodes++;
  if (terminal(board)) return { value: utility(board), action: null };
  const maximize = players(board) === 'X';
  let bestValue = maximize ? -Infinity : Infinity;
  let bestAction: number | null = null;
  for (const action of actions(board)) {
    const { value } = alphaBeta(result(board, action), alpha, beta, stats);
    if (maximize ? value > bestValue : value < bestValue) {
      bestValue = value;
      bestAction = action;
    }
    if (maximize) alpha = Math.max(alpha, bestValue);
    else beta = Math.min(beta, bestValue);
    if (alpha >= beta) break;
  }
  return { value: bestValue, action: bestAction };
}

// Exact values for every reachable state, minimax with memoisation.
export function reachableValues(): Map<string, { board: Board; value: number }> {
  const values = new Map<string, { board: Board; value: number }>();
  const solve = (board: Board): number => {
    const key = boardKey(board);
    const hit = values.get(key);
    if (hit) return hit.value;
    let value: number;
    if (terminal(board)) {
      value = utility(board);
    } else {
      const childValues = actions(board).map((a) => solve(result(board, a)));
      value = players(board) === 'X' ? Math.max(...childValues) : Math.min(...childValues);
    }
    values.set(key, { board, value });
    return value;
  };
  solve(EMPTY_BOARD);
  return values;
}

// Evaluation function for the depth horizon: open lines score geometrically
// (10 per extra mark of one side), terminal states dominate at +-1000.
export function evaluate(board: Board): number {
  if (terminal(board)) return utility(board) * 1000;
  let score = 0;
  for (const line of LINES) {
    const cells = line.map((i) => board[i]);
    const xs = cells.filter((c) => c === 'X').length;
    const os = cells.filter((c) => c === 'O').length;
    if (xs > 0 && os > 0) continue;
    if (xs > 0) score += 10 ** xs;
    if (os > 0) score -= 10 ** os;
  }
  return score;
}

export function depthLimitedMinimax(
  board: Board,
  depth: number,
  evaluateFn: (board: Board) => number,
): MinimaxOutcome {
  if (terminal(board) || depth === 0) {
    return { value: evaluateFn(board), action: null };
  }
  const maximize = players(board) === 'X';
  let bestValue = maximize ? -Infinity : Infinity;
  let bestAction: number | null = null;
  for (const action of actions(board)) {
    const { value } = depthLimitedMinimax(result(board, action), depth - 1, evaluateFn);
    if (maximize ? value > bestValue : value < bestValue) {
      bestValue = value;
      bestAction = action;
    }
  }
  return { value: bestValue, action: bestAction };
}

// ---------------------------------------------------------------------------

describe('Module 15: AI Search Problems — uninformed and informed search', () => {
  it('BFS returns a suboptimal path when edge costs are not uniform (counterexample)', () => {
    const problem = weightedProblem();
    // Queue order is by depth: the direct S->G edge is dequeued before the
    // two-step S->A->G path can finish, so BFS cost 5 beats nothing.
    const bfs = search(problem, 'bfs');
    assert.deepEqual(bfs?.actions, ['S>G']);
    assert.equal(bfs?.cost, 5);
    // A* with h = 0 is Dijkstra and recovers the optimum (Module 08).
    const dijkstra = search(problem, 'astar');
    assert.deepEqual(dijkstra?.actions, ['S>A', 'A>G']);
    assert.equal(dijkstra?.cost, 2);
  });

  it('inadmissible heuristic breaks A* optimality; admissible heuristic restores it', () => {
    const problem = weightedProblem();
    // h(A) = 100 overestimates the true A->G cost of 1, so A (f = 101) is
    // never expanded before a goal node is popped: A* settles for cost 5.
    const overestimating = (s: string): number => (s === 'A' ? 100 : s === 'B' ? 0 : 0);
    const bad = search(problem, 'astar', overestimating);
    assert.deepEqual(bad?.actions, ['S>G']);
    assert.equal(bad?.cost, 5);

    const greedy = search(problem, 'greedy', overestimating);
    assert.equal(greedy?.cost, 5); // Greedy chases h only, g is ignored.

    const admissible = (s: string): number => ({ S: 2, A: 1, B: 10, G: 0 })[s] ?? 0;
    const good = search(problem, 'astar', admissible);
    assert.deepEqual(good?.actions, ['S>A', 'A>G']);
    assert.equal(good?.cost, 2);
  });

  it('DFS without an explored set cycles forever on a cyclic state space', () => {
    const cyclic: SearchProblem<string> = {
      initial: 'A',
      actions: (s) =>
        s === 'A'
          ? [{ action: 'A>B', to: 'B', cost: 1 }]
          : s === 'B'
            ? // Stack order: B>A is pushed last, so DFS dives back to A endless times.
              [
                { action: 'B>G', to: 'G', cost: 1 },
                { action: 'B>A', to: 'A', cost: 1 },
              ]
            : [],
      isGoal: (s) => s === 'G',
      key: (s) => s,
    };
    assert.equal(
      search(cyclic, 'dfs', () => 0, { useExplored: false, maxExpansions: 50 }),
      null,
    );
    const solved = search(cyclic, 'dfs');
    assert.deepEqual(solved?.actions, ['A>B', 'B>G']);
  });

  it('maze: all strategies find a path, A*/BFS agree on the optimal length, unsolvable maze returns null', () => {
    // Layout modelled on the CS50 maze demo fixture (A start, B goal).
    const rows = ['#####B#', '##### #', '####  #', '#### ##', '     ##', 'A######'];
    const problem = mazeProblem(rows);
    const goal: Cell = [0, 5];
    const toGoal = (s: Cell): number => manhattan(s, goal);

    const bfs = search(problem, 'bfs');
    assert.ok(bfs !== null);
    // DFS over the stack frontier expands nodes in the CS50 demo order:
    // 11 expansions reproduce the reference run's states-explored count.
    const dfs = search(problem, 'dfs');
    assert.equal(dfs?.expansions, 11);
    const astar = search(problem, 'astar', toGoal);
    assert.equal(astar?.cost, bfs.cost);
    assert.ok(dfs !== null && dfs.cost >= bfs.cost);

    // Manhattan distance is admissible on a unit-cost grid (walls only add cost).
    assert.equal(manhattan([0, 0], [2, 3]), 5);
    for (const state of bfs.states) assert.ok(toGoal(state) <= bfs.cost);

    const sealed = mazeProblem(['A#B', '###', '   ']);
    assert.equal(search(sealed, 'bfs'), null);
    assert.equal(
      search(sealed, 'astar', (s) => manhattan(s, [0, 2])),
      null,
    );
  });

  it('property: A* with Manhattan heuristic matches BFS optimum on random 4x4 mazes', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 2 ** 14 - 1 }), (mask) => {
        // 14 free interior cells; a set bit is a wall. Start (0,0), goal (3,3).
        let bit = 0;
        const grid: string[][] = Array.from({ length: 4 }, () => Array(4).fill(' '));
        grid[0]![0] = 'A';
        grid[3]![3] = 'B';
        for (let r = 0; r < 4; r++) {
          for (let c = 0; c < 4; c++) {
            if ((r === 0 && c === 0) || (r === 3 && c === 3)) continue;
            if ((mask >> bit++) & 1) grid[r]![c] = '#';
          }
        }
        const problem = mazeProblem(grid.map((row) => row.join('')));
        const toGoal = (s: Cell): number => manhattan(s, [3, 3]);
        const bfs = search(problem, 'bfs');
        const astar = search(problem, 'astar', toGoal);
        if (bfs === null) assert.equal(astar, null);
        else assert.equal(astar?.cost, bfs.cost);
      }),
      { numRuns: 200 },
    );
  });
});

describe('Module 15: Adversarial Search — minimax, alpha-beta, depth-limited', () => {
  it('formal game model: Players/Actions/Result/Terminal/Utility on tic-tac-toe', () => {
    assert.equal(players(EMPTY_BOARD), 'X');
    assert.deepEqual(actions(EMPTY_BOARD), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    const afterX = result(EMPTY_BOARD, 4);
    assert.equal(afterX[4], 'X');
    assert.equal(EMPTY_BOARD[4], ''); // Result is pure: the input board is unchanged.
    assert.equal(players(afterX), 'O');

    const xWins: Board = ['X', 'X', 'X', 'O', 'O', '', '', '', ''];
    assert.equal(terminal(xWins), true);
    assert.equal(utility(xWins), 1);
    assert.deepEqual(actions(xWins), []);
    const drawer: Board = ['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X'];
    assert.equal(terminal(drawer), true);
    assert.equal(utility(drawer), 0);
  });

  it('alpha-beta returns the minimax value on every reachable state and visits fewer nodes', () => {
    const values = reachableValues();
    assert.ok(values.size > 5000); // the full reachable state space
    for (const { board, value } of values.values()) {
      if (!terminal(board)) assert.equal(alphaBeta(board).value, value);
    }
    // Empty board is a draw under optimal play from both sides.
    assert.equal(values.get(boardKey(EMPTY_BOARD))?.value, 0);

    // On a branching midgame board, pruning must cut nodes, never change the value.
    const midgame: Board = ['X', '', '', '', 'O', '', '', '', ''];
    const plainStats = { nodes: 0 };
    const prunedStats = { nodes: 0 };
    const plain = minimax(midgame, plainStats);
    const pruned = alphaBeta(midgame, -Infinity, Infinity, prunedStats);
    assert.equal(pruned.value, plain.value);
    assert.ok(prunedStats.nodes < plainStats.nodes);
  });

  it('depth-limited minimax: horizon evaluation, immediate win, and exactness at full depth', () => {
    // Depth 0 is exactly the evaluation function.
    const midgame: Board = ['X', '', '', '', 'O', '', '', '', ''];
    assert.equal(depthLimitedMinimax(midgame, 0, evaluate).value, evaluate(midgame));

    // X to move wins at once by completing the top row; the terminal
    // utility (+1000 in evaluate) dominates every horizon estimate.
    const winning: Board = ['X', 'X', '', 'O', 'O', '', '', '', ''];
    assert.equal(depthLimitedMinimax(winning, 1, evaluate).action, 2);
    assert.equal(minimax(winning).action, 2);

    // Given enough depth to reach terminal states, depth-limited minimax is
    // exact: the horizon estimate is never consulted on a non-terminal board,
    // and terminal utilities reach the root scaled by evaluate's factor 1000.
    const values = reachableValues();
    for (const { board, value } of values.values()) {
      const empties = board.filter((c) => c === '').length;
      if (empties <= 3 && !terminal(board)) {
        assert.equal(depthLimitedMinimax(board, empties, evaluate).value, value * 1000);
      }
    }
  });
});

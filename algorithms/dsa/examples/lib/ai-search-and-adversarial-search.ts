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
  // Contract: `key` must be injective over states (a canonical encoding such
  // as the state itself or "r,c"). A coarse key silently merges distinct
  // states in the frontier/explored sets and can prune the only solution.
  key: (state: S) => string;
}

export interface SearchOutcome<S> {
  actions: string[];
  states: S[];
  cost: number;
  expansions: number;
}

export type FrontierStrategy = 'dfs' | 'bfs' | 'greedy' | 'astar';

export interface SearchNode<S> {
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

    // maxExpansions bounds expansions of non-goal nodes (a safety cap for
    // the non-termination fixture); reaching a goal is never capped away.
    // A capped search returns null, indistinguishable from "no solution".
    if (expansions > maxExpansions) return null;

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
export function weightedProblem(): SearchProblem<string> {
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
  // Precondition: a rectangular grid with exactly one 'A' (start) and one
  // 'B' (goal). Malformed input throws instead of fabricating geometry.
  const width = rows[0]?.length ?? 0;
  if (rows.some((row) => row.length !== width))
    throw new Error('maze rows must all have equal length');
  let start: Cell | null = null;
  let goal: Cell | null = null;
  const walls = new Set<string>();
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === 'A') {
        if (start !== null) throw new Error('maze must have exactly one start point');
        start = [r, c];
      } else if (row[c] === 'B') {
        if (goal !== null) throw new Error('maze must have exactly one goal');
        goal = [r, c];
      } else if (row[c] === '#') walls.add(`${r},${c}`);
    }
  });
  if (start === null) throw new Error('maze must have exactly one start point');
  if (goal === null) throw new Error('maze must have exactly one goal');
  const startCell: Cell = start;
  const goalCell: Cell = goal;
  const height = rows.length;
  return {
    initial: startCell,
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
    isGoal: ([r, c]) => r === goalCell[0] && c === goalCell[1],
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

export const LINES: [number, number, number][] = [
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
  // Precondition: a legal board reachable under alternating play with X first.
  const xCount = board.filter((cell) => cell === 'X').length;
  const oCount = board.filter((cell) => cell === 'O').length;
  if (xCount === oCount) return 'X';
  if (xCount === oCount + 1) return 'O';
  throw new Error('illegal board: mark counts unreachable in alternating play');
}

export function actions(board: Board): number[] {
  if (winner(board) !== null) return [];
  return board.flatMap((cell, i) => (cell === '' ? [i] : []));
}

export function result(board: Board, action: number): Board {
  // Precondition: `action` is a legal move in `actions(board)` (in range, empty cell).
  if (board[action] === undefined) throw new RangeError(`action ${action} is off the board`);
  if (board[action] !== '') throw new Error(`cell ${action} is already occupied`);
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

export const boardKey = (board: Board): string => board.map((c) => c || '.').join('');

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
  if (terminal(board) || depth <= 0) {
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

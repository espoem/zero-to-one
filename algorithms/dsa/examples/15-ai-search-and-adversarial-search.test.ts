import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  search,
  weightedProblem,
  mazeProblem,
  manhattan,
  EMPTY_BOARD,
  players,
  actions,
  result,
  terminal,
  utility,
  boardKey,
  minimax,
  alphaBeta,
  reachableValues,
  evaluate,
  depthLimitedMinimax,
} from './lib/15-ai-search-and-adversarial-search.ts';
import type {
  SearchEdge,
  SearchProblem,
  Cell,
  Board,
} from './lib/15-ai-search-and-adversarial-search.ts';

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

  it('DFS without an explored set cycles on a cyclic state space (capped proof)', () => {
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

  it('admissible but inconsistent heuristic: closed-set graph A* is suboptimal, tree search is not', () => {
    // S->A(1), S->B(2), A->B(0.5), B->G(1); optimum S-A-B-G costs 2.5.
    // h is admissible everywhere (h* = {S:2.5, A:1.5, B:1, G:0}) but
    // inconsistent on A->B: h(A)=1.5 > 0.5 + h(B)=0.5. Graph search pops
    // B (f=2) before A (f=2.5) and closes it at g=2, discarding g=1.5.
    const edges = new Map<string, SearchEdge<string>[]>([
      [
        'S',
        [
          { action: 'S>A', to: 'A', cost: 1 },
          { action: 'S>B', to: 'B', cost: 2 },
        ],
      ],
      ['A', [{ action: 'A>B', to: 'B', cost: 0.5 }]],
      ['B', [{ action: 'B>G', to: 'G', cost: 1 }]],
      ['G', []],
    ]);
    const problem: SearchProblem<string> = {
      initial: 'S',
      actions: (s) => edges.get(s) ?? [],
      isGoal: (s) => s === 'G',
      key: (s) => s,
    };
    const h = (s: string): number => ({ S: 2.5, A: 1.5, B: 0, G: 0 })[s] ?? 0;
    const graph = search(problem, 'astar', h);
    assert.deepEqual(graph?.actions, ['S>B', 'B>G']);
    assert.equal(graph?.cost, 3);
    const tree = search(problem, 'astar', h, { useExplored: false });
    assert.deepEqual(tree?.actions, ['S>A', 'A>B', 'B>G']);
    assert.equal(tree?.cost, 2.5);
  });

  it('greedy best-first chases a low-h expensive corridor; A* does not', () => {
    // Cheap branch S->O->G costs 3, expensive corridor S->C->G costs 10.
    // h(C)=1 < h(O)=2 lures greedy down the corridor; A* compares g+h.
    const edges = new Map<string, SearchEdge<string>[]>([
      [
        'S',
        [
          { action: 'S>C', to: 'C', cost: 2 },
          { action: 'S>O', to: 'O', cost: 1 },
        ],
      ],
      ['C', [{ action: 'C>G', to: 'G', cost: 8 }]],
      ['O', [{ action: 'O>G', to: 'G', cost: 2 }]],
      ['G', []],
    ]);
    const problem: SearchProblem<string> = {
      initial: 'S',
      actions: (s) => edges.get(s) ?? [],
      isGoal: (s) => s === 'G',
      key: (s) => s,
    };
    const h = (s: string): number => ({ S: 3, C: 1, O: 2, G: 0 })[s] ?? 0;
    const greedy = search(problem, 'greedy', h);
    assert.deepEqual(greedy?.actions, ['S>C', 'C>G']);
    assert.equal(greedy?.cost, 10);
    const astar = search(problem, 'astar', h);
    assert.deepEqual(astar?.actions, ['S>O', 'O>G']);
    assert.equal(astar?.cost, 3);
  });

  it('mazeProblem rejects malformed mazes instead of fabricating geometry', () => {
    assert.throws(() => mazeProblem(['A', '##B']), /equal length/);
    assert.throws(() => mazeProblem(['A#', '##']), /exactly one goal/);
    assert.throws(() => mazeProblem(['ABA', '###']), /exactly one start/);
  });

  it('exhaustive sweep: A* with Manhattan heuristic matches BFS optimum on every 4x4 maze', () => {
    // All 2^14 wall masks over the 14 non-terminal cells (start (0,0),
    // goal (3,3)); 3,828 of them are solvable. Every solvable result's
    // state chain is validated step by step, not just its cost compared.
    for (let mask = 0; mask < 2 ** 14; mask++) {
      let bit = 0;
      const grid: string[][] = Array.from({ length: 4 }, () => Array(4).fill(' '));
      const walls = new Set<string>();
      grid[0]![0] = 'A';
      grid[3]![3] = 'B';
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 4; c++) {
          if ((r === 0 && c === 0) || (r === 3 && c === 3)) continue;
          if ((mask >> bit++) & 1) {
            grid[r]![c] = '#';
            walls.add(`${r},${c}`);
          }
        }
      }
      const problem = mazeProblem(grid.map((row) => row.join('')));
      const toGoal = (s: Cell): number => manhattan(s, [3, 3]);
      const bfs = search(problem, 'bfs');
      const astar = search(problem, 'astar', toGoal);
      if (bfs === null) {
        assert.equal(astar, null);
        continue;
      }
      assert.equal(astar?.cost, bfs.cost);
      assert.deepEqual(astar?.states[0], [0, 0]);
      assert.deepEqual(astar?.states[astar.states.length - 1], [3, 3]);
      assert.equal(astar?.cost, astar?.states.length - 1);
      for (let i = 1; i < astar!.states.length; i++) {
        assert.equal(manhattan(astar!.states[i - 1]!, astar!.states[i]!), 1);
        assert.equal(walls.has(problem.key(astar!.states[i]!)), false);
      }
    }
  });

  it('sliding puzzle: BFS and A* (tile Manhattan) agree on the optimum and the path replays', () => {
    const goalState = '12345678_';
    const swap = (s: string, i: number, j: number): string => {
      const cells = [...s];
      [cells[i], cells[j]] = [cells[j]!, cells[i]!];
      return cells.join('');
    };
    const blankMoves: Record<string, number> = { left: -1, right: 1, up: -3, down: 3 };
    // Scramble by blank moves from the goal: solvable by construction.
    let start = goalState;
    for (const move of ['left', 'up', 'left', 'down', 'right', 'up']) {
      const blank = start.indexOf('_');
      start = swap(start, blank, blank + blankMoves[move]!);
    }
    const sliding: SearchProblem<string> = {
      initial: start,
      actions: (s) => {
        const blank = s.indexOf('_');
        const r = Math.floor(blank / 3);
        const c = blank % 3;
        const moves: [string, number][] = [];
        if (c > 0) moves.push(['left', blank - 1]);
        if (c < 2) moves.push(['right', blank + 1]);
        if (r > 0) moves.push(['up', blank - 3]);
        if (r < 2) moves.push(['down', blank + 3]);
        return moves.map(([action, j]) => ({ action, to: swap(s, blank, j), cost: 1 }));
      },
      isGoal: (s) => s === goalState,
      key: (s) => s,
    };
    const tileHeuristic = (s: string): number => {
      let total = 0;
      for (let i = 0; i < 9; i++) {
        const tile = s[i]!;
        if (tile === '_') continue;
        const goalIndex = goalState.indexOf(tile);
        total += manhattan([Math.floor(i / 3), i % 3], [Math.floor(goalIndex / 3), goalIndex % 3]);
      }
      return total;
    };
    const bfs = search(sliding, 'bfs');
    const astar = search(sliding, 'astar', tileHeuristic);
    assert.ok(bfs !== null && astar !== null);
    assert.equal(astar.cost, bfs.cost);
    assert.ok(bfs.cost <= 6);
    assert.equal(astar.states[0], start);
    assert.equal(astar.states[astar.states.length - 1], goalState);
    for (let i = 1; i < astar.states.length; i++) {
      const diffs: number = [...astar.states[i]!].filter(
        (ch: string, k: number) => ch !== astar.states[i - 1]![k],
      ).length;
      assert.equal(diffs, 2); // one blank swap changes exactly two cells
    }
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

    // Illegal inputs are rejected instead of silently corrupting the model.
    assert.throws(() => players(['O', '', '', '', '', '', '', '', '']), /unreachable/);
    assert.throws(() => result(afterX, 4), /already occupied/);
    assert.throws(() => result(EMPTY_BOARD, 9), RangeError);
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
      if (empties <= 6 && !terminal(board)) {
        assert.equal(depthLimitedMinimax(board, empties, evaluate).value, value * 1000);
      }
    }
  });
});

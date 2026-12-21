"""Tests for Module 15 Python equivalents."""

import math
from collections.abc import Sequence
from typing import cast

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.ai_search_and_adversarial_search import (
    EMPTY_BOARD,
    Board,
    Cell,
    FrontierStrategy,
    SearchEdge,
    SearchProblem,
    SearchStats,
    actions,
    alpha_beta,
    board_key,
    depth_limited_minimax,
    evaluate,
    manhattan,
    maze_problem,
    minimax,
    players,
    reachable_values,
    result,
    search,
    terminal,
    utility,
    weighted_problem,
    winner,
)


def _problem_from_edges(edges: dict[str, list[SearchEdge[str]]]) -> SearchProblem[str]:
    def problem_actions(state: str) -> Sequence[SearchEdge[str]]:
        return edges.get(state, [])

    def is_goal(state: str) -> bool:
        return state == "G"

    def key(state: str) -> str:
        return state

    return SearchProblem(initial="S", actions=problem_actions, is_goal=is_goal, key=key)


def _cyclic_problem() -> SearchProblem[str]:
    def cyclic_actions(state: str) -> list[SearchEdge[str]]:
        if state == "A":
            return [SearchEdge(action="A>B", to="B", cost=1)]
        if state == "B":
            return [
                SearchEdge(action="B>G", to="G", cost=1),
                SearchEdge(action="B>A", to="A", cost=1),
            ]
        return []

    def is_goal(state: str) -> bool:
        return state == "G"

    def key(state: str) -> str:
        return state

    return SearchProblem(initial="A", actions=cyclic_actions, is_goal=is_goal, key=key)


def _to_bottom_right(cell: Cell) -> float:
    return float(manhattan(cell, (3, 3)))


def test_bfs_suboptimal_when_edge_costs_are_not_uniform() -> None:
    problem = weighted_problem()
    bfs = search(problem, "bfs")
    assert bfs is not None
    assert bfs.actions == ["S>G"]
    assert bfs.cost == 5
    assert bfs.expansions == 4

    dijkstra = search(problem, "astar")
    assert dijkstra is not None
    assert dijkstra.actions == ["S>A", "A>G"]
    assert dijkstra.cost == 2


def test_inadmissible_and_admissible_heuristics() -> None:
    problem = weighted_problem()

    def overestimating(state: str) -> float:
        if state == "A":
            return 100.0
        return 0.0

    bad = search(problem, "astar", overestimating)
    assert bad is not None
    assert bad.actions == ["S>G"]
    assert bad.cost == 5

    greedy = search(problem, "greedy", overestimating)
    assert greedy is not None
    assert greedy.cost == 5

    admissible_values: dict[str, float] = {"S": 2, "A": 1, "B": 10, "G": 0}

    def admissible(state: str) -> float:
        return admissible_values.get(state, 0.0)

    good = search(problem, "astar", admissible)
    assert good is not None
    assert good.actions == ["S>A", "A>G"]
    assert good.cost == 2


def test_dfs_without_explored_cycles_on_cyclic_space() -> None:
    cyclic = _cyclic_problem()
    capped = search(cyclic, "dfs", lambda _: 0.0, use_explored=False, max_expansions=50)
    assert capped is None
    solved = search(cyclic, "dfs")
    assert solved is not None
    assert solved.actions == ["A>B", "B>G"]
    assert solved.states == ["A", "B", "G"]


def test_maze_strategies_and_validation() -> None:
    rows = ["#####B#", "##### #", "####  #", "#### ##", "     ##", "A######"]
    problem = maze_problem(rows)
    goal: Cell = (0, 5)

    def to_goal(state: Cell) -> float:
        return float(manhattan(state, goal))

    bfs = search(problem, "bfs")
    assert bfs is not None
    dfs = search(problem, "dfs")
    assert dfs is not None
    assert dfs.expansions == 11
    astar = search(problem, "astar", to_goal)
    assert astar is not None
    assert astar.cost == bfs.cost
    assert dfs.cost >= bfs.cost
    assert manhattan((0, 0), (2, 3)) == 5
    for state in bfs.states:
        assert to_goal(state) <= bfs.cost

    sealed = maze_problem(["A#B", "###", "   "])
    assert search(sealed, "bfs") is None
    assert search(sealed, "astar", lambda state: float(manhattan(state, (0, 2)))) is None

    with pytest.raises(ValueError, match="equal length"):
        maze_problem(["A", "##B"])
    with pytest.raises(ValueError, match="exactly one goal"):
        maze_problem(["A#", "##"])
    with pytest.raises(ValueError, match="exactly one start"):
        maze_problem(["ABA", "###"])
    with pytest.raises(ValueError, match="exactly one goal"):
        maze_problem(["AC", "##"])


def test_inconsistent_heuristic_graph_vs_tree_astar() -> None:
    edges: dict[str, list[SearchEdge[str]]] = {
        "S": [
            SearchEdge(action="S>A", to="A", cost=1),
            SearchEdge(action="S>B", to="B", cost=2),
        ],
        "A": [SearchEdge(action="A>B", to="B", cost=0.5)],
        "B": [SearchEdge(action="B>G", to="G", cost=1)],
        "G": [],
    }
    problem = _problem_from_edges(edges)
    h_values: dict[str, float] = {"S": 2.5, "A": 1.5, "B": 0, "G": 0}

    def h(state: str) -> float:
        return h_values.get(state, 0.0)

    graph = search(problem, "astar", h)
    assert graph is not None
    assert graph.actions == ["S>B", "B>G"]
    assert graph.cost == 3
    tree = search(problem, "astar", h, use_explored=False)
    assert tree is not None
    assert tree.actions == ["S>A", "A>B", "B>G"]
    assert tree.cost == 2.5


def test_greedy_chases_low_heuristic_corridor() -> None:
    edges: dict[str, list[SearchEdge[str]]] = {
        "S": [
            SearchEdge(action="S>C", to="C", cost=2),
            SearchEdge(action="S>O", to="O", cost=1),
        ],
        "C": [SearchEdge(action="C>G", to="G", cost=8)],
        "O": [SearchEdge(action="O>G", to="G", cost=2)],
        "G": [],
    }
    problem = _problem_from_edges(edges)
    h_values: dict[str, float] = {"S": 3, "C": 1, "O": 2, "G": 0}

    def h(state: str) -> float:
        return h_values.get(state, 0.0)

    greedy = search(problem, "greedy", h)
    assert greedy is not None
    assert greedy.actions == ["S>C", "C>G"]
    assert greedy.cost == 10
    astar = search(problem, "astar", h)
    assert astar is not None
    assert astar.actions == ["S>O", "O>G"]
    assert astar.cost == 3


def test_exhaustive_4x4_maze_astar_matches_bfs_optimum() -> None:
    for mask in range(1 << 14):
        grid = [[" " for _ in range(4)] for _ in range(4)]
        grid[0][0] = "A"
        grid[3][3] = "B"
        walls: set[tuple[int, int]] = set()
        bit = 0
        for r in range(4):
            for c in range(4):
                if (r == 0 and c == 0) or (r == 3 and c == 3):
                    continue
                if (mask >> bit) & 1:
                    grid[r][c] = "#"
                    walls.add((r, c))
                bit += 1
        problem = maze_problem(["".join(row) for row in grid])
        bfs = search(problem, "bfs")
        astar = search(problem, "astar", _to_bottom_right)
        if bfs is None:
            assert astar is None
            continue
        assert astar is not None
        assert astar.cost == bfs.cost
        assert astar.states[0] == (0, 0)
        assert astar.states[-1] == (3, 3)
        assert astar.cost == len(astar.states) - 1
        for i in range(1, len(astar.states)):
            assert manhattan(astar.states[i - 1], astar.states[i]) == 1
            assert astar.states[i] not in walls


def _swap_chars(s: str, i: int, j: int) -> str:
    cells = list(s)
    cells[i], cells[j] = cells[j], cells[i]
    return "".join(cells)


def _sliding_puzzle_problem(start: str, goal_state: str) -> SearchProblem[str]:
    def puzzle_actions(state: str) -> list[SearchEdge[str]]:
        blank = state.index("_")
        row, col = divmod(blank, 3)
        moves: list[tuple[str, int]] = []
        if col > 0:
            moves.append(("left", blank - 1))
        if col < 2:
            moves.append(("right", blank + 1))
        if row > 0:
            moves.append(("up", blank - 3))
        if row < 2:
            moves.append(("down", blank + 3))
        return [
            SearchEdge(
                action=action,
                to=_swap_chars(state, blank, target),
                cost=1,
            )
            for action, target in moves
        ]

    def is_goal(state: str) -> bool:
        return state == goal_state

    def key(state: str) -> str:
        return state

    return SearchProblem(initial=start, actions=puzzle_actions, is_goal=is_goal, key=key)


def _tile_heuristic(state: str, goal_state: str) -> float:
    total = 0
    for i, tile in enumerate(state):
        if tile == "_":
            continue
        goal_index = goal_state.index(tile)
        total += manhattan((i // 3, i % 3), (goal_index // 3, goal_index % 3))
    return float(total)


def test_sliding_puzzle_bfs_and_astar_agree_and_path_replays() -> None:
    goal_state = "12345678_"
    start = goal_state
    deltas: dict[str, int] = {"left": -1, "right": 1, "up": -3, "down": 3}
    for move in ["left", "up", "left", "down", "right", "up"]:
        blank = start.index("_")
        start = _swap_chars(start, blank, blank + deltas[move])

    sliding = _sliding_puzzle_problem(start, goal_state)

    def tile_heuristic(state: str) -> float:
        return _tile_heuristic(state, goal_state)

    bfs = search(sliding, "bfs")
    astar = search(sliding, "astar", tile_heuristic)
    assert bfs is not None
    assert astar is not None
    assert astar.cost == bfs.cost
    assert bfs.cost <= 6
    assert astar.states[0] == start
    assert astar.states[-1] == goal_state
    for i in range(1, len(astar.states)):
        diffs = sum(
            1
            for ch, prev_ch in zip(astar.states[i], astar.states[i - 1], strict=True)
            if ch != prev_ch
        )
        assert diffs == 2


@given(
    st.lists(
        st.tuples(
            st.integers(min_value=0, max_value=3),
            st.integers(min_value=0, max_value=3),
            st.integers(min_value=0, max_value=5),
        ),
        max_size=10,
    )
)
@settings(max_examples=80, derandomize=True)
def test_search_astar_matches_bellman_ford_property(
    edge_specs: list[tuple[int, int, int]],
) -> None:
    adjacency: dict[int, list[SearchEdge[int]]] = {node: [] for node in range(4)}
    edge_lookup: dict[str, tuple[int, SearchEdge[int]]] = {}
    for idx, (src, dst, cost) in enumerate(edge_specs):
        action = f"{src}>{dst}#{idx}"
        edge = SearchEdge(action=action, to=dst, cost=float(cost))
        adjacency[src].append(edge)
        edge_lookup[action] = (src, edge)

    def problem_actions(state: int) -> list[SearchEdge[int]]:
        return adjacency.get(state, [])

    def is_goal(state: int) -> bool:
        return state == 3

    def key(state: int) -> str:
        return str(state)

    problem = SearchProblem(initial=0, actions=problem_actions, is_goal=is_goal, key=key)
    outcome = search(problem, "astar")
    dist: list[float] = [math.inf, math.inf, math.inf, math.inf]
    dist[0] = 0.0
    for _ in range(3):
        changed = False
        for src, dst, cost in edge_specs:
            candidate = dist[src] + cost
            if candidate < dist[dst]:
                dist[dst] = candidate
                changed = True
        if not changed:
            break
    if math.isinf(dist[3]):
        assert outcome is None
        return
    assert outcome is not None
    assert outcome.cost == dist[3]
    assert len(outcome.states) == len(outcome.actions) + 1
    assert outcome.states[0] == 0
    assert outcome.states[-1] == 3
    current = 0
    total = 0.0
    for idx, action in enumerate(outcome.actions):
        src, edge = edge_lookup[action]
        assert src == current
        assert outcome.states[idx + 1] == edge.to
        current = edge.to
        total += edge.cost
    assert current == 3
    assert total == outcome.cost


def test_search_rejects_unknown_strategy_and_caps_expansions() -> None:
    problem = weighted_problem()
    bogus = cast(FrontierStrategy, "unknown")
    with pytest.raises(ValueError, match="unknown frontier strategy"):
        search(problem, bogus)
    assert search(problem, "bfs", max_expansions=0) is None

    def no_actions(state: str) -> list[SearchEdge[str]]:
        return []

    root_goal = SearchProblem(
        initial="G",
        actions=no_actions,
        is_goal=lambda state: state == "G",
        key=lambda state: state,
    )
    solved = search(root_goal, "bfs", max_expansions=0)
    assert solved is not None
    assert solved.actions == []
    assert solved.cost == 0
    assert solved.expansions == 1


def test_formal_game_model_and_illegal_inputs() -> None:
    assert players(EMPTY_BOARD) == "X"
    assert actions(EMPTY_BOARD) == [0, 1, 2, 3, 4, 5, 6, 7, 8]
    after_x = result(EMPTY_BOARD, 4)
    assert after_x[4] == "X"
    assert EMPTY_BOARD[4] == ""
    assert players(after_x) == "O"

    x_wins: Board = ("X", "X", "X", "O", "O", "", "", "", "")
    assert terminal(x_wins) is True
    assert utility(x_wins) == 1
    assert winner(x_wins) == "X"
    assert actions(x_wins) == []
    drawer: Board = ("X", "O", "X", "X", "O", "O", "O", "X", "X")
    assert terminal(drawer) is True
    assert utility(drawer) == 0
    assert board_key(EMPTY_BOARD) == "........."
    assert board_key(x_wins) == "XXXOO...."

    illegal: Board = ("O", "", "", "", "", "", "", "", "")
    with pytest.raises(ValueError, match="unreachable"):
        players(illegal)
    with pytest.raises(ValueError, match="already occupied"):
        result(after_x, 4)
    with pytest.raises(IndexError, match="off the board"):
        result(EMPTY_BOARD, 9)
    with pytest.raises(IndexError, match="off the board"):
        result(EMPTY_BOARD, -1)


def test_alpha_beta_equals_minimax_exhaustively_and_prunes() -> None:
    values = reachable_values()
    assert len(values) > 5000
    for entry in values.values():
        if not terminal(entry.board):
            assert alpha_beta(entry.board).value == entry.value
    assert values[board_key(EMPTY_BOARD)].value == 0

    midgame: Board = ("X", "", "", "", "O", "", "", "", "")
    plain_stats = SearchStats()
    pruned_stats = SearchStats()
    plain = minimax(midgame, plain_stats)
    pruned = alpha_beta(midgame, -math.inf, math.inf, pruned_stats)
    assert pruned.value == plain.value
    assert pruned_stats.nodes < plain_stats.nodes
    assert pruned_stats.nodes > 0


def test_depth_limited_minimax_horizon_immediate_win_and_exactness() -> None:
    midgame: Board = ("X", "", "", "", "O", "", "", "", "")
    assert depth_limited_minimax(midgame, 0, evaluate).value == evaluate(midgame)

    winning: Board = ("X", "X", "", "O", "O", "", "", "", "")
    assert depth_limited_minimax(winning, 1, evaluate).action == 2
    assert minimax(winning).action == 2

    values = reachable_values()
    for entry in values.values():
        empties = sum(1 for cell in entry.board if cell == "")
        if empties <= 6 and not terminal(entry.board):
            outcome = depth_limited_minimax(entry.board, empties, evaluate)
            assert outcome.value == entry.value * 1000


def test_depth_limited_minimax_uses_evaluation_function() -> None:
    midgame: Board = ("X", "", "", "", "O", "", "", "", "")

    def constant_eval(_: Board) -> float:
        return 42.5

    horizon = depth_limited_minimax(midgame, 1, constant_eval)
    assert horizon.value == 42.5
    assert horizon.action in actions(midgame)
    assert depth_limited_minimax(midgame, -1, evaluate).value == evaluate(midgame)

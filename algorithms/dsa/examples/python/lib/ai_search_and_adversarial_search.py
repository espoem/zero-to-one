"""Module 15: AI search and adversarial search Python equivalents.

Mirrors ``examples/lib/ai-search-and-adversarial-search.ts``: the formal
search problem with DFS/BFS/greedy/A* frontier disciplines, weighted and maze
fixtures, and tic-tac-toe minimax/alpha-beta/depth-limited search.
"""

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Literal

type FrontierStrategy = Literal["dfs", "bfs", "greedy", "astar"]
type Cell = tuple[int, int]
type Player = Literal["X", "O"]
type CellMark = Player | Literal[""]
type Board = Sequence[CellMark]


@dataclass(frozen=True, slots=True)
class SearchEdge[S]:
    action: str
    to: S
    cost: float


@dataclass(frozen=True, slots=True)
class SearchProblem[S]:
    initial: S
    actions: Callable[[S], Sequence[SearchEdge[S]]]
    is_goal: Callable[[S], bool]
    key: Callable[[S], str]


@dataclass(frozen=True, slots=True)
class SearchOutcome[S]:
    actions: list[str]
    states: list[S]
    cost: float
    expansions: int


@dataclass(slots=True)
class _SearchNode[S]:
    state: S
    parent: _SearchNode[S] | None
    action: str | None
    g: float


def search[S](
    problem: SearchProblem[S],
    strategy: FrontierStrategy,
    heuristic: Callable[[S], float] | None = None,
    *,
    use_explored: bool = True,
    max_expansions: float = math.inf,
) -> SearchOutcome[S] | None:
    """Run graph/tree search over an implicit search problem."""
    if strategy not in ("dfs", "bfs", "greedy", "astar"):
        raise ValueError(f"unknown frontier strategy: {strategy}")
    h = (lambda _: 0.0) if heuristic is None else heuristic

    def score(node: _SearchNode[S]) -> float:
        if strategy == "greedy":
            return float(h(node.state))
        if strategy == "astar":
            return node.g + float(h(node.state))
        return 0.0

    start: _SearchNode[S] = _SearchNode(state=problem.initial, parent=None, action=None, g=0.0)
    frontier: list[_SearchNode[S]] = [start]
    in_frontier: set[str] = {problem.key(problem.initial)}
    explored: set[str] = set()
    head = 0
    expansions = 0

    while head < len(frontier):
        node: _SearchNode[S]
        if strategy == "dfs":
            node = frontier.pop()
            in_frontier.discard(problem.key(node.state))
        elif strategy == "bfs":
            node = frontier[head]
            head += 1
            in_frontier.discard(problem.key(node.state))
        else:
            best = head
            best_score = score(frontier[best])
            for i in range(head + 1, len(frontier)):
                candidate_score = score(frontier[i])
                if candidate_score < best_score:
                    best = i
                    best_score = candidate_score
            node = frontier.pop(best)
            in_frontier.discard(problem.key(node.state))
        expansions += 1

        if problem.is_goal(node.state):
            actions: list[str] = []
            states: list[S] = []
            current: _SearchNode[S] | None = node
            while current is not None:
                if current.action is not None:
                    actions.append(current.action)
                states.append(current.state)
                current = current.parent
            actions.reverse()
            states.reverse()
            return SearchOutcome(actions=actions, states=states, cost=node.g, expansions=expansions)

        if expansions > max_expansions:
            return None

        explored.add(problem.key(node.state))
        for edge in problem.actions(node.state):
            child_key = problem.key(edge.to)
            if use_explored and child_key in explored:
                continue
            child_g = node.g + edge.cost
            existing: _SearchNode[S] | None = None
            if strategy in ("greedy", "astar"):
                for i in range(head, len(frontier)):
                    if problem.key(frontier[i].state) == child_key:
                        existing = frontier[i]
                        break
            if existing is not None:
                if child_g < existing.g:
                    existing.parent = node
                    existing.action = edge.action
                    existing.g = child_g
                continue
            if child_key in in_frontier:
                continue
            frontier.append(_SearchNode(state=edge.to, parent=node, action=edge.action, g=child_g))
            in_frontier.add(child_key)
    return None


def weighted_problem() -> SearchProblem[str]:
    """Weighted fixture: S-A-G costs 2, S-G costs 5, S-B-G costs 11."""
    edges: dict[str, list[SearchEdge[str]]] = {
        "S": [
            SearchEdge(action="S>A", to="A", cost=1),
            SearchEdge(action="S>B", to="B", cost=1),
            SearchEdge(action="S>G", to="G", cost=5),
        ],
        "A": [SearchEdge(action="A>G", to="G", cost=1)],
        "B": [SearchEdge(action="B>G", to="G", cost=10)],
        "G": [],
    }
    return SearchProblem(
        initial="S",
        actions=lambda state: edges.get(state, []),
        is_goal=lambda state: state == "G",
        key=lambda state: state,
    )


def maze_problem(rows: Sequence[str]) -> SearchProblem[Cell]:
    """Build a unit-cost grid maze problem from 'A', 'B', '#', and space rows."""
    width = len(rows[0]) if rows else 0
    if any(len(row) != width for row in rows):
        raise ValueError("maze rows must all have equal length")

    start: Cell | None = None
    goal: Cell | None = None
    walls: set[Cell] = set()
    for r, row in enumerate(rows):
        for c, ch in enumerate(row):
            if ch == "A":
                if start is not None:
                    raise ValueError("maze must have exactly one start point")
                start = (r, c)
            elif ch == "B":
                if goal is not None:
                    raise ValueError("maze must have exactly one goal")
                goal = (r, c)
            elif ch == "#":
                walls.add((r, c))
    if start is None:
        raise ValueError("maze must have exactly one start point")
    if goal is None:
        raise ValueError("maze must have exactly one goal")

    start_cell = start
    goal_cell = goal
    height = len(rows)

    def actions(cell: Cell) -> list[SearchEdge[Cell]]:
        r, c = cell
        candidates: list[tuple[str, Cell]] = [
            ("up", (r - 1, c)),
            ("down", (r + 1, c)),
            ("left", (r, c - 1)),
            ("right", (r, c + 1)),
        ]
        return [
            SearchEdge(action=action, to=to, cost=1)
            for action, to in candidates
            if 0 <= to[0] < height and 0 <= to[1] < width and to not in walls
        ]

    return SearchProblem(
        initial=start_cell,
        actions=actions,
        is_goal=lambda cell: cell[0] == goal_cell[0] and cell[1] == goal_cell[1],
        key=lambda cell: f"{cell[0]},{cell[1]}",
    )


def manhattan(a: Cell, b: Cell) -> int:
    """Manhattan distance between two grid cells."""
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


EMPTY_BOARD: tuple[CellMark, ...] = ("", "", "", "", "", "", "", "", "")

LINES: tuple[tuple[int, int, int], ...] = (
    (0, 1, 2),
    (3, 4, 5),
    (6, 7, 8),
    (0, 3, 6),
    (1, 4, 7),
    (2, 5, 8),
    (0, 4, 8),
    (2, 4, 6),
)


def winner(board: Board) -> Player | None:
    """Return the winning player, or None if no line is complete."""
    for a, b, c in LINES:
        first = board[a]
        if first != "" and first == board[b] and first == board[c]:
            if first == "X" or first == "O":
                return first
    return None


def players(board: Board) -> Player:
    """Return the player to move; reject unreachable alternating-play counts."""
    x_count = sum(1 for cell in board if cell == "X")
    o_count = sum(1 for cell in board if cell == "O")
    if x_count == o_count:
        return "X"
    if x_count == o_count + 1:
        return "O"
    raise ValueError("illegal board: mark counts unreachable in alternating play")


def actions(board: Board) -> list[int]:
    """Return legal move indices (empty cells of a non-terminal board)."""
    if winner(board) is not None:
        return []
    return [i for i, cell in enumerate(board) if cell == ""]


def result(board: Board, action: int) -> Board:
    """Return a new board with the mover's mark placed at ``action``."""
    if action < 0 or action >= len(board):
        raise IndexError(f"action {action} is off the board")
    if board[action] != "":
        raise ValueError(f"cell {action} is already occupied")
    next_board: list[CellMark] = list(board)
    next_board[action] = players(board)
    return tuple(next_board)


def terminal(board: Board) -> bool:
    """Return whether the game has ended by win or full board."""
    return winner(board) is not None or all(cell != "" for cell in board)


def utility(board: Board) -> int:
    """Terminal utility from X's perspective: +1, -1, or 0."""
    w = winner(board)
    if w == "X":
        return 1
    if w == "O":
        return -1
    return 0


def board_key(board: Board) -> str:
    """Canonical string encoding of a board."""
    return "".join(cell if cell != "" else "." for cell in board)


@dataclass(frozen=True, slots=True)
class MinimaxOutcome:
    value: float
    action: int | None


@dataclass(slots=True)
class SearchStats:
    nodes: int = 0


def minimax(board: Board, stats: SearchStats | None = None) -> MinimaxOutcome:
    """Plain minimax with X maximising and O minimising."""
    if stats is not None:
        stats.nodes += 1
    if terminal(board):
        return MinimaxOutcome(value=float(utility(board)), action=None)

    maximize = players(board) == "X"
    best_value = -math.inf if maximize else math.inf
    best_action: int | None = None
    for action in actions(board):
        value = minimax(result(board, action), stats).value
        if maximize:
            if value > best_value:
                best_value = value
                best_action = action
        elif value < best_value:
            best_value = value
            best_action = action
    return MinimaxOutcome(value=best_value, action=best_action)


def alpha_beta(
    board: Board,
    alpha: float = -math.inf,
    beta: float = math.inf,
    stats: SearchStats | None = None,
) -> MinimaxOutcome:
    """Alpha-beta pruning; a full-window root call equals minimax's value."""
    if stats is not None:
        stats.nodes += 1
    if terminal(board):
        return MinimaxOutcome(value=float(utility(board)), action=None)

    maximize = players(board) == "X"
    best_value = -math.inf if maximize else math.inf
    best_action: int | None = None
    for action in actions(board):
        value = alpha_beta(result(board, action), alpha, beta, stats).value
        if maximize:
            if value > best_value:
                best_value = value
                best_action = action
            alpha = max(alpha, best_value)
        else:
            if value < best_value:
                best_value = value
                best_action = action
            beta = min(beta, best_value)
        if alpha >= beta:
            break
    return MinimaxOutcome(value=best_value, action=best_action)


@dataclass(frozen=True, slots=True)
class ReachableValue:
    board: Board
    value: float


def reachable_values() -> dict[str, ReachableValue]:
    """Memoised exact minimax values for every reachable tic-tac-toe state."""
    values: dict[str, ReachableValue] = {}

    def solve(board: Board) -> float:
        key = board_key(board)
        hit = values.get(key)
        if hit is not None:
            return hit.value
        if terminal(board):
            value = float(utility(board))
        else:
            child_values = [solve(result(board, act)) for act in actions(board)]
            value = max(child_values) if players(board) == "X" else min(child_values)
        values[key] = ReachableValue(board=board, value=value)
        return value

    solve(EMPTY_BOARD)
    return values


def evaluate(board: Board) -> float:
    """Geometric open-line evaluation, terminal utilities scaled to +-1000."""
    if terminal(board):
        return float(utility(board) * 1000)
    score = 0.0
    for line in LINES:
        cells = [board[i] for i in line]
        xs = sum(1 for cell in cells if cell == "X")
        os = sum(1 for cell in cells if cell == "O")
        if xs > 0 and os > 0:
            continue
        if xs > 0:
            score += float(10**xs)
        if os > 0:
            score -= float(10**os)
    return score


def depth_limited_minimax(
    board: Board,
    depth: int,
    evaluate_fn: Callable[[Board], float],
) -> MinimaxOutcome:
    """Minimax truncated at ``depth`` with an evaluation function at the horizon."""
    if terminal(board) or depth <= 0:
        return MinimaxOutcome(value=evaluate_fn(board), action=None)

    maximize = players(board) == "X"
    best_value = -math.inf if maximize else math.inf
    best_action: int | None = None
    for action in actions(board):
        value = depth_limited_minimax(result(board, action), depth - 1, evaluate_fn).value
        if maximize:
            if value > best_value:
                best_value = value
                best_action = action
        elif value < best_value:
            best_value = value
            best_action = action
    return MinimaxOutcome(value=best_value, action=best_action)

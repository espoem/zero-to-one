"""Module 09: backtracking and divide-and-conquer Python equivalents.

Mirrors ``examples/lib/backtracking-and-divide-conquer.ts`` for the
N-Queens bitmask solver, Karatsuba integer multiplication, and the closest
pair of points divide-and-conquer algorithm.
"""

import math
from collections.abc import Sequence

Point = tuple[float, float]


def total_n_queens(n: int) -> int:
    """Return the number of distinct solutions to the n-queens puzzle."""
    count = 0
    done = (1 << n) - 1

    def backtrack(cols: int, diag1: int, diag2: int) -> None:
        nonlocal count
        if cols == done:
            count += 1
            return

        available = done & ~(cols | diag1 | diag2)

        while available > 0:
            bit = available & -available
            available -= bit
            backtrack(cols | bit, (diag1 | bit) << 1, (diag2 | bit) >> 1)

    backtrack(0, 0, 0)
    return count


def karatsuba_multiply(x: int, y: int) -> int:
    """Multiply two integers using Karatsuba decomposition.

    The ``x < 10 or y < 10`` base case also catches every negative operand,
    matching the TypeScript implementation's branch order and returning the
    exact product for negative inputs.
    """
    if x < 10 or y < 10:
        return x * y

    str_x = str(x)
    str_y = str(y)
    n = max(len(str_x), len(str_y))
    m = n // 2
    base = int(10**m)

    x1, x0 = divmod(x, base)
    y1, y0 = divmod(y, base)

    z2 = karatsuba_multiply(x1, y1)
    z0 = karatsuba_multiply(x0, y0)
    z1 = karatsuba_multiply(x1 + x0, y1 + y0) - z2 - z0

    return z2 * base * base + z1 * base + z0


def closest_pair_distance(points: Sequence[Point]) -> float:
    """Return the minimum Euclidean distance among all point pairs.

    Duplicate points yield distance 0. Fewer than two points yield
    ``math.inf`` (the TypeScript ``Infinity`` sentinel).
    """
    if len(points) < 2:
        return math.inf

    points_by_x = sorted(((float(x), float(y)) for x, y in points))
    points_by_y = sorted(points_by_x, key=lambda point: (point[1], point[0]))

    def distance(a: Point, b: Point) -> float:
        return math.hypot(a[0] - b[0], a[1] - b[1])

    def solve(px: list[Point], py: list[Point]) -> float:
        size = len(px)
        if size <= 3:
            best = math.inf
            for i in range(size):
                for j in range(i + 1, size):
                    best = min(best, distance(px[i], px[j]))
            return best

        mid = size // 2
        mid_x = px[mid][0]
        left_px = px[:mid]
        right_px = px[mid:]
        # TypeScript's Set compares tuple references, not values; id() keeps
        # duplicate-coordinate tuples split exactly where px split them.
        left_ids = {id(point) for point in left_px}
        left_py: list[Point] = []
        right_py: list[Point] = []
        for point in py:
            if id(point) in left_ids:
                left_py.append(point)
            else:
                right_py.append(point)

        delta = min(solve(left_px, left_py), solve(right_px, right_py))
        # py is already y-sorted, so filtering preserves strip y-order.
        strip = [point for point in py if abs(point[0] - mid_x) < delta]
        for i in range(len(strip)):
            limit = min(len(strip), i + 8)
            for j in range(i + 1, limit):
                if strip[j][1] - strip[i][1] >= delta:
                    break
                delta = min(delta, distance(strip[i], strip[j]))
        return delta

    return solve(points_by_x, points_by_y)

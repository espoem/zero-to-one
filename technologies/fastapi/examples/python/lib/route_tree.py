"""The search for a route in a tree of routers."""

from dataclasses import dataclass, field
from typing import Literal

type Pattern = tuple[str, ...]
"""The parts of a path. A part in braces, like `{id}`, fits any text."""


@dataclass(frozen=True)
class Route:
    method: str
    path: Pattern


@dataclass(frozen=True)
class Router:
    prefix: Pattern = ()
    children: tuple[Route | Router, ...] = field(default=())


type Found = tuple[Route, Literal[200, 405]] | None


def fits(pattern: Pattern, path: Pattern) -> bool:
    return len(pattern) <= len(path) and all(
        part == given or part.startswith("{") for part, given in zip(pattern, path)
    )


def find_route(router: Router, method: str, path: Pattern) -> Found:
    """Finds the first route that fits, in the order of the code."""
    if not fits(router.prefix, path):
        return None
    rest = path[len(router.prefix) :]
    partial: Found = None
    for child in router.children:
        if isinstance(child, Router):
            found = find_route(child, method, rest)
            if found and found[1] == 200:
                return found
            partial = partial or found
        elif len(child.path) == len(rest) and fits(child.path, rest):
            if child.method == method:
                return child, 200
            partial = partial or (child, 405)
    return partial

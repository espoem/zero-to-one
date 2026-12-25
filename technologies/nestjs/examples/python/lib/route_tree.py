"""A tree of routes that finds the most specific one."""

from dataclasses import dataclass, field

type _Route = tuple[str, list[str]]
"""The handler and the names of its own parameters: `/:id` and `/:room/times` share a node."""


@dataclass
class _Node:
    literals: dict[str, _Node] = field(default_factory=dict)
    parameter: _Node | None = None
    wildcard: _Route | None = None
    route: _Route | None = None


def _segments(path: str) -> list[str]:
    return [segment for segment in path.split("/") if segment]


def _match(route: _Route | None, values: list[str]) -> tuple[str, dict[str, str]] | None:
    if route is None:
        return None
    handler, names = route
    return handler, dict(zip(names, values, strict=True))


class RouteTree:
    """A fixed word wins over `:name`, and `:name` wins over `*`."""

    def __init__(self) -> None:
        self._root = _Node()

    def add(self, pattern: str, handler: str) -> None:
        node = self._root
        names: list[str] = []
        for segment in _segments(pattern):
            if segment == "*":
                node.wildcard = (handler, [*names, "*"])
                return
            if segment.startswith(":"):
                names.append(segment[1:])
                if node.parameter is None:
                    node.parameter = _Node()
                node = node.parameter
            else:
                node = node.literals.setdefault(segment, _Node())
        node.route = (handler, names)

    def find(self, path: str) -> tuple[str, dict[str, str]] | None:
        return self._find(self._root, _segments(path), [])

    def _find(
        self, node: _Node, path: list[str], values: list[str]
    ) -> tuple[str, dict[str, str]] | None:
        if not path:
            return _match(node.route, values)
        segment, rest = path[0], path[1:]
        if segment in node.literals:
            found = self._find(node.literals[segment], rest, values)
            if found:
                return found
        if node.parameter:
            found = self._find(node.parameter, rest, [*values, segment])
            if found:
                return found
        return _match(node.wildcard, [*values, "/".join(path)])

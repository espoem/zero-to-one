from dataclasses import dataclass, field


@dataclass(frozen=True, slots=True)
class Match[V]:
    """A stored path that is a prefix of a query, together with its value."""

    path: str
    value: V


@dataclass(slots=True)
class _Node[V]:
    value: V | None = None
    children: dict[int, _Node[V]] = field(default_factory=dict)


class PathTree[V]:
    """Values stored at byte paths. Finds all stored paths that are a prefix of a query."""

    def __init__(self) -> None:
        self._root: _Node[V] = _Node()

    def set(self, path: str, value: V) -> None:
        """Stores `value` at the UTF-8 byte path of `path`."""
        node = self._root
        for byte in path.encode():
            child = node.children.get(byte)
            if child is None:
                child = _Node()
                node.children[byte] = child
            node = child
        node.value = value

    def prefixes(self, query: str) -> list[Match[V]]:
        """The stored paths that are a prefix of `query`, from the longest to the shortest."""
        data = query.encode()
        found: list[Match[V]] = []
        node: _Node[V] | None = self._root
        length = 0
        # invariant: node is reached by the first length bytes of the query,
        # and found holds every shorter stored prefix, longest first
        while node is not None:
            if node.value is not None:
                found.insert(0, Match(data[:length].decode(), node.value))
            if length == len(data):
                break
            node = node.children.get(data[length])
            length += 1
        return found

    def longest_prefix(self, query: str) -> Match[V] | None:
        """The longest stored path that is a prefix of `query`, or None if none matches."""
        matches = self.prefixes(query)
        return matches[0] if matches else None

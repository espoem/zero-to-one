"""Entities that disappear with a deleted one (PRUNE_ON_DELETE)."""

from collections.abc import Collection, Iterable

type Edge = tuple[str, str]


def _reachable(edges: Collection[Edge], start: Iterable[str]) -> set[str]:
    found = set(start)
    waiting = list(found)
    while waiting:
        name = waiting.pop()
        fresh = {target for source, target in edges if source == name} - found
        found |= fresh
        waiting += fresh
    return found


def prune_on_delete(edges: Collection[Edge], provider: str, removed: str) -> set[str]:
    """Return the entities without another way from a provider."""
    if (provider, removed) not in edges:
        return set()
    rest = set(edges) - {(provider, removed)}
    roots = {target for source, target in rest if source.startswith("provider:")}
    return _reachable(rest, {removed}) - _reachable(rest, roots)

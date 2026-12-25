"""Merge bases and bisection on a commit graph (MERGE_BASES, BISECT)."""

from collections.abc import Callable, Mapping, Sequence

type CommitGraph = Mapping[str, Sequence[str]]


def ancestors(graph: CommitGraph, commit: str) -> set[str]:
    """Return the commit itself and everything that its parents reach."""
    seen: set[str] = set()
    pending = [commit]
    while pending:
        current = pending.pop()
        if current not in seen:
            seen.add(current)
            pending.extend(graph.get(current, ()))
    return seen


def merge_bases(graph: CommitGraph, left: str, right: str) -> list[str]:
    """Return the common ancestors that no other common ancestor has as an ancestor."""
    common = ancestors(graph, left) & ancestors(graph, right)
    covered = {
        older
        for commit in common
        for parent in graph.get(commit, ())
        for older in ancestors(graph, parent)
    }
    return sorted(common - covered)


def bisect(
    graph: CommitGraph, good: str, bad: str, is_bad: Callable[[str], bool]
) -> tuple[str, int]:
    """Return the first bad commit and the number of tests that were needed."""
    suspects = ancestors(graph, bad) - ancestors(graph, good)
    tests = 0
    while len(suspects) > 1:

        def balance(commit: str) -> int:
            below = len(ancestors(graph, commit) & suspects)
            return min(below, len(suspects) - below)

        middle = max(sorted(suspects), key=balance)
        tests += 1
        below = ancestors(graph, middle)
        suspects = suspects & below if is_bad(middle) else suspects - below
    return next(iter(suspects), bad), tests

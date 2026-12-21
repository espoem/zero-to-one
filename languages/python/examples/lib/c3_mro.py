"""C3 linearization (Kim Barrett et al.) for Module 04.

The merge is deterministic and raises ``InconsistentMROError`` when no
linearization satisfies local precedence and monotonicity.
"""

from __future__ import annotations


class InconsistentMROError(TypeError):
    """Raised when no consistent C3 linearization exists."""


def c3_merge(sequences: list[list[str]]) -> list[str]:
    """Merge C3 parent linearizations with the direct base list."""
    result: list[str] = []
    pending = [list(sequence) for sequence in sequences if sequence]

    while pending:
        candidate: str | None = None
        for sequence in pending:
            head = sequence[0]
            if all(head not in other[1:] for other in pending):
                candidate = head
                break
        if candidate is None:
            raise InconsistentMROError("Cannot create a consistent method resolution order (MRO)")

        result.append(candidate)
        pending = [[item for item in sequence if item != candidate] for sequence in pending]
        pending = [sequence for sequence in pending if sequence]

    return result


def c3_linearize(
    name: str,
    bases: dict[str, tuple[str, ...]],
    _visiting: frozenset[str] = frozenset(),
    _memo: dict[str, list[str]] | None = None,
) -> list[str]:
    """Return the C3 MRO of ``name`` using the ``bases`` adjacency table."""
    if name == "object":
        return ["object"]
    memo = {} if _memo is None else _memo
    if name in memo:
        return list(memo[name])
    if name in _visiting:
        raise InconsistentMROError(f"Circular base hierarchy involving {name!r}")

    parents = bases.get(name, ("object",))
    visiting = _visiting | {name}
    parent_linears = [c3_linearize(parent, bases, visiting, memo) for parent in parents]
    merged = c3_merge([*parent_linears, list(parents)])
    result = [name, *merged]
    memo[name] = list(result)
    return result

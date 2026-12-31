"""Normal forms from functional dependencies (ATTRIBUTE_CLOSURE, BCNF_DECOMPOSE, SYNTHESIZE_3NF).

All results list attributes in the order in which the relation declares them. Lists of
attribute sets have a fixed order too, so every language returns the same value.
"""

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from itertools import chain, combinations
from typing import Literal

Attributes = tuple[str, ...]
NormalForm = Literal["1NF", "2NF", "3NF", "BCNF"]


@dataclass(frozen=True, slots=True)
class Dependency:
    """`left -> right`: two rows that agree on `left` also agree on `right`."""

    left: Attributes
    right: Attributes


def _check(
    attributes: Sequence[str], dependencies: Sequence[Dependency], others: Sequence[str] = ()
) -> None:
    if not attributes:
        raise ValueError("the relation has no attributes")
    known = set(attributes)
    if len(known) < len(attributes):
        raise ValueError("attribute names must be unique")
    if any(not d.left or not d.right for d in dependencies):
        raise ValueError("a dependency needs attributes on both sides")
    for name in chain(*(d.left + d.right for d in dependencies), others):
        if name not in known:
            raise ValueError(f"unknown attribute: {name}")


def _subsets(items: Sequence[str]) -> Iterable[Attributes]:
    """All subsets, smallest first, and by position within one size."""
    return chain.from_iterable(combinations(items, size) for size in range(len(items) + 1))


def _closure_of(dependencies: Sequence[Dependency], start: Iterable[str]) -> set[str]:
    closure = set(start)
    waiting = list(dependencies)
    while ready := [d for d in waiting if closure.issuperset(d.left)]:
        for dependency in ready:
            closure.update(dependency.right)
        waiting = [d for d in waiting if d not in ready]
    return closure


def _is_superkey(
    attributes: Sequence[str], dependencies: Sequence[Dependency], subset: Iterable[str]
) -> bool:
    return _closure_of(dependencies, subset).issuperset(attributes)


def attribute_closure(
    attributes: Sequence[str], dependencies: Sequence[Dependency], start: Sequence[str]
) -> Attributes:
    """X+: every attribute that follows from `start`."""
    _check(attributes, dependencies, start)
    closure = _closure_of(dependencies, start)
    return tuple(name for name in attributes if name in closure)


def candidate_keys(
    attributes: Sequence[str], dependencies: Sequence[Dependency]
) -> list[Attributes]:
    """All minimal sets whose closure is the whole relation. Exponential in the worst case."""
    _check(attributes, dependencies)
    determined = {name for d in dependencies for name in d.right}
    keys: list[Attributes] = []
    # An attribute on no right side follows from nothing else, so every key has it.
    for extra in _subsets([name for name in attributes if name in determined]):
        subset = tuple(name for name in attributes if name not in determined or name in extra)
        if any(set(key) <= set(subset) for key in keys):
            continue
        if _is_superkey(attributes, dependencies, subset):
            keys.append(subset)
    return keys


def highest_normal_form(
    attributes: Sequence[str], dependencies: Sequence[Dependency]
) -> NormalForm:
    """The highest normal form up to BCNF. The values are taken to be atomic (1NF)."""
    keys = candidate_keys(attributes, dependencies)
    prime = {name for key in keys for name in key}
    # For the whole relation it is enough to test the listed dependencies.
    violations = [
        d
        for d in dependencies
        if not set(d.right) <= set(d.left) and not _is_superkey(attributes, dependencies, d.left)
    ]
    if not violations:
        return "BCNF"
    if all(set(d.right) <= prime.union(d.left) for d in violations):
        return "3NF"
    partial = any(
        not _closure_of(dependencies, part) <= prime
        for key in keys
        for part in _subsets(key)
        if len(part) < len(key)
    )
    return "1NF" if partial else "2NF"


def _without_contained(parts: list[Attributes]) -> list[Attributes]:
    return [
        part
        for i, part in enumerate(parts)
        if not any(
            i != j and set(part) <= set(other) and (len(part) < len(other) or j < i)
            for j, other in enumerate(parts)
        )
    ]


def decompose_bcnf(
    attributes: Sequence[str], dependencies: Sequence[Dependency]
) -> list[Attributes]:
    """Split until each part is in BCNF. Lossless; it can lose dependencies."""
    _check(attributes, dependencies)

    def split(part: Attributes) -> list[Attributes]:
        for left in _subsets(part):
            # The closure under all of F, cut to the part, covers the projected dependencies.
            closure = _closure_of(dependencies, left)
            determined = tuple(name for name in part if name in closure)
            if len(left) < len(determined) < len(part):
                rest = tuple(name for name in part if name in left or name not in closure)
                return split(determined) + split(rest)
        return [part]

    return _without_contained(split(tuple(attributes)))


def _minimal_cover(
    attributes: Sequence[str], dependencies: Sequence[Dependency]
) -> list[tuple[Attributes, str]]:
    """An equivalent set with single right sides and nothing that can be removed."""
    position = {name: index for index, name in enumerate(attributes)}

    def order(unit: tuple[Attributes, str]) -> tuple[int, list[int], int]:
        left, right = unit
        return len(left), [position[name] for name in left], position[right]

    def implies(units: list[tuple[Attributes, str]], left: Attributes, right: str) -> bool:
        return right in _closure_of([Dependency(x, (a,)) for x, a in units], left)

    cover = sorted(
        (
            (tuple(sorted(set(d.left), key=position.__getitem__)), name)
            for d in dependencies
            for name in d.right
            if name not in d.left
        ),
        key=order,
    )
    for index, (left, right) in enumerate(cover):
        for name in left:
            smaller = tuple(other for other in cover[index][0] if other != name)
            if implies(cover, smaller, right):
                cover[index] = (smaller, right)
    cover.sort(key=order)
    index = 0
    while index < len(cover):
        others = cover[:index] + cover[index + 1 :]
        if implies(others, *cover[index]):
            cover = others
        else:
            index += 1
    return cover


def synthesize_3nf(
    attributes: Sequence[str], dependencies: Sequence[Dependency]
) -> list[Attributes]:
    """3NF synthesis. Lossless and keeps every dependency."""
    _check(attributes, dependencies)
    groups: dict[Attributes, set[str]] = {}
    for left, right in _minimal_cover(attributes, dependencies):
        groups.setdefault(left, set(left)).add(right)
    parts = [tuple(name for name in attributes if name in group) for group in groups.values()]
    if not any(_is_superkey(attributes, dependencies, part) for part in parts):
        parts.append(candidate_keys(attributes, dependencies)[0])
    return _without_contained(parts)

"""Finds the module whose provider another module receives."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass


@dataclass(frozen=True)
class ModuleShape:
    provides: Sequence[str] = ()
    exports: Sequence[str] = ()
    """Tokens of own providers and names of imported modules that are passed on."""
    imports: Sequence[str] = ()


def find_owner(modules: Mapping[str, ModuleShape], start: str, token: str) -> str | None:
    if token in modules[start].provides:
        return start
    seen: set[str] = set()

    def search(user: ModuleShape, is_start: bool) -> str | None:
        for name in user.imports:
            # Behind the first step, only modules that are passed on are visible.
            if name in seen or not (is_start or name in user.exports):
                continue
            seen.add(name)
            other = modules[name]
            if token in other.provides and token in other.exports:
                return name
            owner = search(other, is_start=False)
            if owner is not None:
                return owner
        return None

    return search(modules[start], is_start=True)

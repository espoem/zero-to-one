"""How long the object of each class lives in a container."""

from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from enum import IntEnum


class Lifetime(IntEnum):
    """From the longest life to the shortest."""

    SHARED = 0
    PER_GROUP = 1
    PER_REQUEST = 2


@dataclass(frozen=True)
class Definition:
    needs: Sequence[str] = ()
    declared: Lifetime | None = None


def lifetimes(definitions: Mapping[str, Definition]) -> dict[str, Lifetime]:
    """Without a declared lifetime, a class takes the shortest of its needs."""
    result = {name: d.declared or Lifetime.SHARED for name, d in definitions.items()}
    users: defaultdict[str, list[str]] = defaultdict(list)
    for name, definition in definitions.items():
        for need in definition.needs:
            users[need].append(name)
    changed = [name for name, lifetime in result.items() if lifetime]
    while changed:
        name = changed.pop()
        for user in users[name]:
            if definitions[user].declared is None and result[user] < result[name]:
                result[user] = result[name]
                changed.append(user)
    return result

"""Rights through roles."""

from collections.abc import Mapping, Sequence
from typing import NamedTuple


class Privilege(NamedTuple):
    """An empty name means every database or every collection."""

    db: str
    collection: str
    actions: frozenset[str]

    def covers(self, action: str, db: str, collection: str) -> bool:
        """Is the action allowed in this place?"""
        return (
            self.db in ("", db) and self.collection in ("", collection) and action in self.actions
        )


class Role(NamedTuple):
    """Own privileges and the names of other roles."""

    privileges: Sequence[Privilege] = ()
    inherits: Sequence[str] = ()


def allowed(
    roles: Mapping[str, Role], granted: Sequence[str], action: str, db: str, collection: str
) -> bool:
    """One role that allows the action is enough. No role can take a right away."""
    waiting = list(granted)
    seen: set[str] = set()
    while waiting:
        # invariant: no role in seen allows the action
        name = waiting.pop()
        if name in seen:
            continue
        role = roles.get(name, Role())
        if any(privilege.covers(action, db, collection) for privilege in role.privileges):
            return True
        seen.add(name)
        waiting.extend(role.inherits)
    return False

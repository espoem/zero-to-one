from collections.abc import Sequence
from dataclasses import dataclass
from enum import Enum, auto


class Missing(Enum):
    VALUE = auto()


MISSING = Missing.VALUE


@dataclass(frozen=True, slots=True)
class QuotaRule:
    """`None` is the default entity; `MISSING` means that the rule does not name this level."""

    bytes_per_second: float
    user: str | None | Missing = MISSING
    client_id: str | None | Missing = MISSING


def quota_for(rules: Sequence[QuotaRule], user: str, client_id: str) -> QuotaRule | None:
    """Finds the rule for a connection. The first level that has a rule wins."""
    levels: list[tuple[str | None | Missing, str | None | Missing]] = [
        (user, client_id),
        (user, None),
        (user, MISSING),
        (None, client_id),
        (None, None),
        (None, MISSING),
        (MISSING, client_id),
        (MISSING, None),
    ]
    for level_user, level_client_id in levels:
        for candidate in rules:
            if candidate.user == level_user and candidate.client_id == level_client_id:
                return candidate
    return None

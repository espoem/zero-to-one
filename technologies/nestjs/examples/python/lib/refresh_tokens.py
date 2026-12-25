"""Refresh tokens that work once."""

from dataclasses import dataclass, replace
from typing import Literal

type RefreshResult = Literal["renewed", "refused", "reuse"]


@dataclass(frozen=True)
class TokenFamily:
    """All refresh tokens that come from one sign-in. They are numbered 1, 2, 3, …"""

    current: int = 1
    """The number of the only token that still works."""
    revoked: bool = False


def refresh(family: TokenFamily, token: int) -> tuple[TokenFamily, RefreshResult]:
    """Each token works once. A second use means that two parties have it, so the family ends."""
    if family.revoked or token > family.current:
        return family, "refused"
    if token < family.current:
        return replace(family, revoked=True), "reuse"
    return replace(family, current=token + 1), "renewed"

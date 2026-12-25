"""One sign-in of one user. Each refresh token of the session has a number."""

from dataclasses import dataclass, replace


@dataclass(frozen=True)
class Session:
    replaced_at: float
    """When the newest token replaced the one before."""
    newest: int = 1
    revoked: bool = False


def refresh(session: Session, used: int, now: float, grace: float) -> tuple[Session, int | None]:
    """Exchanges the refresh token with this number for the next one, or returns `None`.

    The token before the newest works for `grace` more seconds, because an answer can get lost.
    Every older use ends the session.
    """
    if session.revoked:
        return session, None
    if used == session.newest:
        return replace(session, newest=used + 1, replaced_at=now), used + 1
    if used == session.newest - 1 and now - session.replaced_at <= grace:
        return session, session.newest
    return replace(session, revoked=True), None

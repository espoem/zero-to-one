import math
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class Login:
    principal: str
    # Time of the successful login.
    at: float
    # End of a token. A password has no end.
    credential_ends: float | None = None


class SaslSession:
    """One connection of a client that logged in with SASL, as the broker sees it."""

    def __init__(self, login: Login, max_age: float) -> None:
        """`max_age` is `connections.max.reauth.ms`.

        With 0, a password login never has to be repeated.
        """
        self._user = login.principal
        self._max_age = max_age
        self._ends = self._end_of(login)
        self._open = True

    @property
    def principal(self) -> str:
        return self._user

    def request(self, now: float) -> bool:
        """A normal request. The broker closes the connection when the session is over."""
        if now > self._ends:
            self._open = False
        return self._open

    def login_again(self, login: Login) -> bool:
        """A successful new login on the same connection."""
        if login.principal != self._user:
            self._open = False
        if self._open:
            self._ends = self._end_of(login)
        return self._open

    def login_failed(self) -> None:
        """The broker closes the connection after a failed login."""
        self._open = False

    def _end_of(self, login: Login) -> float:
        credential_ends = math.inf if login.credential_ends is None else login.credential_ends
        limit = login.at + self._max_age if self._max_age > 0 else math.inf
        return min(credential_ends, limit)

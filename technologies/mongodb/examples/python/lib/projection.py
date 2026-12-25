"""Keeps a copy of a collection up to date by following its changes."""

from collections.abc import Mapping, Sequence
from typing import NamedTuple


class Change(NamedTuple):
    """The new value of a key, or None after a delete."""

    key: str
    value: int | None


class Projection:
    """The process can crash at any time. Only the copy and the token survive."""

    def __init__(self) -> None:
        self.documents: dict[str, int] = {}
        self._token: int | None = None
        self.crash()

    def crash(self) -> None:
        """The process starts again from the stored token."""
        self.begin(self._token or 0)

    @property
    def has_token(self) -> bool:
        """False until a first copy was finished and saved. A crash before this means: begin again."""
        return self._token is not None

    def is_current(self, log: Sequence[Change]) -> bool:
        """True if all changes of the log are in the copy."""
        return self._applied == len(log)

    def begin(self, end: int) -> None:
        """Notes the end of the log before the documents are read. Only `save` stores it."""
        self._position = self._applied = end
        self._pending: Change | None = None

    def load(self, documents: Mapping[str, int]) -> None:
        """Stores the documents that were read after `begin`."""
        self.documents = dict(documents)

    def receive(self, log: Sequence[Change]) -> None:
        if self._pending is None and self._position < len(log):
            self._pending = log[self._position]
            self._position += 1

    def apply(self) -> None:
        """Sets the new value. The same change can be applied again without harm."""
        if self._pending is None:
            return
        key, value = self._pending
        if value is None:
            self.documents.pop(key, None)
        else:
            self.documents[key] = value
        self._pending = None
        self._applied = self._position

    def save(self) -> None:
        """Remembers how far the copy is. Only changes that are already in the copy count."""
        # invariant: every change before the token is in the copy
        self._token = self._applied

"""An index that finds equal values and does not show them."""

import hmac
from collections import Counter
from collections.abc import Iterable


def _hmac(key: bytes, text: str) -> bytes:
    return hmac.digest(key, text.encode(), "sha256")


def tokens_of(key: bytes, value: str, partitions: int) -> list[bytes]:
    """Runs in the program. The tokens say nothing about the value."""
    return [_hmac(key, f"{n}/{value}") for n in range(partitions)]


class TagIndex:
    """Runs on the server, which never sees the key or a value."""

    def __init__(self) -> None:
        self._counters: Counter[bytes] = Counter()
        self._ids: dict[bytes, str] = {}

    def add(self, id_: str, token: bytes) -> None:
        """Each entry gets another tag, also when the token is the same."""
        counter = _hmac(token, "counter")
        self._counters[counter] += 1
        self._ids[_hmac(token, str(self._counters[counter]))] = id_

    def find(self, tokens: Iterable[bytes]) -> list[str]:
        """Calculates the tags of all entries again, one after the other."""
        return [
            self._ids[_hmac(token, str(n))]
            for token in tokens
            for n in range(1, self._counters[_hmac(token, "counter")] + 1)
        ]

    @property
    def stolen(self) -> list[bytes]:
        """What a thief sees who copies the index."""
        return list(self._ids)

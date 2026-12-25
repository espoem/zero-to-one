from dataclasses import dataclass
from typing import NamedTuple


@dataclass(frozen=True, slots=True)
class ReplyError:
    """An error that the server sent as a reply. The connection stays usable."""

    message: str


@dataclass(frozen=True, slots=True)
class Push:
    """A message that the server sends without a request, for example from Pub/Sub."""

    items: list[Reply]


type Reply = (
    str
    | int
    | float
    | bool
    | None
    | ReplyError
    | Push
    | list[Reply]
    | set[Reply]
    | dict[Reply, Reply]
)


class Found(NamedTuple):
    value: Reply
    next: int


def encode_command(*words: str) -> bytes:
    """Writes a command as an array of bulk strings. Lengths count bytes, not characters."""
    encoded = [word.encode() for word in words]
    return b"*%d\r\n" % len(words) + b"".join(b"$%d\r\n%s\r\n" % (len(w), w) for w in encoded)


def parse_reply(data: bytes, start: int = 0) -> Found | None:
    """Reads one reply at `start`. Returns None if the bytes end before the reply does."""
    line_end = data.find(b"\r\n", start)
    if line_end == -1:
        return None
    kind, line, body = data[start : start + 1], data[start + 1 : line_end].decode(), line_end + 2
    match kind:
        case b"+":
            return Found(line, body)
        case b"-":
            return Found(ReplyError(line), body)
        case b":":
            return Found(int(line), body)
        case b",":
            return Found(float(line), body)
        case b"#":
            return Found(line == "t", body)
        case b"_":
            return Found(None, body)
        case b"$":
            length = int(line)
            if length == -1:
                return Found(None, body)
            if len(data) < body + length + 2:
                return None
            return Found(data[body : body + length].decode(), body + length + 2)
        case b"*" | b"~" | b">" | b"%":
            if line == "-1":
                return Found(None, body)
            return _parse_items(data, kind, int(line), body)
        case _:
            raise ValueError(f"protocol error: unknown type {kind!r}")


def _parse_items(data: bytes, kind: bytes, count: int, body: int) -> Found | None:
    values: list[Reply] = []
    position = body
    # invariant: values holds every complete item between body and position
    while len(values) < (count * 2 if kind == b"%" else count):
        item = parse_reply(data, position)
        if item is None:
            return None
        values.append(item.value)
        position = item.next
    match kind:
        case b"~":
            return Found(set(values), position)
        case b">":
            return Found(Push(values), position)
        case b"%":
            return Found(dict(zip(values[::2], values[1::2], strict=True)), position)
        case _:
            return Found(values, position)


class ReplyReader:
    """Turns the pieces that a socket delivers into whole replies."""

    def __init__(self) -> None:
        self._rest = b""

    def push(self, piece: bytes) -> list[Reply]:
        data = self._rest + piece
        replies: list[Reply] = []
        while data and (found := parse_reply(data)) is not None:
            replies.append(found.value)
            data = data[found.next :]
        self._rest = data
        return replies

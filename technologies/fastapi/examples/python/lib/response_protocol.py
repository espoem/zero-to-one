"""The order of messages in an ASGI response."""

from dataclasses import dataclass, replace
from typing import Literal


@dataclass(frozen=True)
class Start:
    length: int | None = None
    """The value of `content-length`, or `None` without this header."""


@dataclass(frozen=True)
class Body:
    size: int
    more: bool


@dataclass(frozen=True)
class ResponseState:
    """What a server remembers about one response."""

    phase: Literal["waiting", "started", "complete"] = "waiting"
    left: int | None = None
    """The bytes that `content-length` still promises."""


class ProtocolError(Exception):
    pass


def accept(state: ResponseState, message: Start | Body) -> ResponseState:
    """Checks one message of the application and returns the next state."""
    match state.phase, message:
        case "complete", _:
            raise ProtocolError("the response is already complete")
        case "waiting", Start(length):
            return ResponseState("started", length)
        case "waiting", Body():
            raise ProtocolError("the start is missing")
        case "started", Body(size, more):
            left = None if state.left is None else state.left - size
            if left is not None and left < 0:
                raise ProtocolError("more bytes than promised")
            if more:
                return replace(state, left=left)
            if left:
                raise ProtocolError("fewer bytes than promised")
            return ResponseState("complete", left)
        case _:
            raise ProtocolError("the response has already started")


def after_failure(state: ResponseState) -> Literal["send 500", "close connection", "nothing"]:
    """What the server can still do for the client after the application has failed."""
    match state.phase:
        case "waiting":
            return "send 500"
        case "started":
            return "close connection"
        case "complete":
            return "nothing"

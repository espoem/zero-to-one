"""What a server does when it has to stop."""

from dataclasses import dataclass, replace
from typing import Literal

type ServerEvent = Literal["signal", "delay over", "request starts", "request ends"]


@dataclass(frozen=True)
class ServerState:
    ready: bool = True
    """The answer to the readiness check. Routers send new requests only to ready servers."""
    listening: bool = True
    active: int = 0
    database: bool = True


def next_server_state(state: ServerState, event: ServerEvent) -> ServerState:
    """The event "delay over" comes when all routers have seen that the server is not ready."""
    match event:
        case "signal":
            state = replace(state, ready=False)
        case "delay over" if not state.ready:
            state = replace(state, listening=False)
        case "request starts" if state.listening:
            state = replace(state, active=state.active + 1)
        case "request ends" if state.active > 0:
            state = replace(state, active=state.active - 1)
    # The last request closes the door behind it.
    if not state.listening and state.active == 0:
        state = replace(state, database=False)
    return state

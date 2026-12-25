"""Counts the work of a process, so that it can stop without cutting anything."""

from typing import Literal, NamedTuple


class Gate(NamedTuple):
    state: Literal["open", "draining", "closed"] = "open"
    active: int = 0


def enter(gate: Gate) -> Gate | None:
    """New work begins. `None` means that the process is about to stop."""
    if gate.state != "open":
        return None
    return gate._replace(active=gate.active + 1)


def leave(gate: Gate) -> Gate:
    """Some work has ended. The last one closes a gate that is draining."""
    active = gate.active - 1
    return Gate("closed" if gate.state == "draining" and active == 0 else gate.state, active)


def stop(gate: Gate) -> Gate:
    """The process has to stop. It closes at once if nothing is running."""
    if gate.state != "open":
        return gate
    return gate._replace(state="closed" if gate.active == 0 else "draining")

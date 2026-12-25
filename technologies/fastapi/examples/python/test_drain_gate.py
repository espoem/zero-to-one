"""Tests for the gate."""

from hypothesis import given
from hypothesis import strategies as st

from lib.drain_gate import Gate, enter, leave, stop


@given(st.lists(st.sampled_from(["enter", "leave", "stop"])))
def test_the_gate_closes_exactly_when_it_has_to_stop_and_nothing_is_running(
    steps: list[str],
) -> None:
    gate, running, stopped = Gate(), 0, False
    for step in steps:
        if step == "enter":
            after = enter(gate)
            assert (after is None) == stopped
            running += after is not None
            gate = after or gate
        elif step == "leave" and running:
            running -= 1
            gate = leave(gate)
        elif step == "stop":
            stopped = True
            gate = stop(gate)
        assert gate.active == running
        assert (gate.state == "closed") == (stopped and running == 0)

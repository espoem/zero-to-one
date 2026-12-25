"""Tests for the limiter."""

from hypothesis import given
from hypothesis import strategies as st

from lib.limiter import Limiter


@given(st.integers(1, 4), st.lists(st.none() | st.integers(0, 9), max_size=40))
def test_tasks_start_in_order_and_no_place_stays_free_while_a_task_waits(
    limit: int, steps: list[int | None]
) -> None:
    state = Limiter(limit)
    arrived = 0
    for step in steps:
        present = state.active + state.waiting
        if step is None:
            arrived += 1
            state = state.enter(arrived)
        elif present:
            state = state.leave(present[step % len(present)])

        assert len(state.active) <= limit
        assert not state.waiting or len(state.active) == limit
        assert max(state.active, default=0) < min(state.waiting, default=arrived + 1)


def test_a_task_that_gives_up_does_not_take_a_place_from_the_next_one() -> None:
    state = Limiter(1).enter(1).enter(2).enter(3).leave(2)
    assert (state.active, state.waiting) == ((1,), (3,))
    assert state.leave(1).active == (3,)

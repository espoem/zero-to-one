"""Tests for the end of a server."""

from functools import reduce

from hypothesis import given
from hypothesis import strategies as st

from lib.shutdown import ServerEvent, ServerState, next_server_state

EVENTS: st.SearchStrategy[list[ServerEvent]] = st.lists(
    st.sampled_from(("signal", "delay over", "request starts", "request ends")), max_size=30
)


@given(EVENTS)
def test_no_order_of_events_takes_the_database_away_from_a_request(
    events: list[ServerEvent],
) -> None:
    state = ServerState()
    for event in events:
        state = next_server_state(state, event)
        assert state.database or (state.active == 0 and not state.listening)


@given(EVENTS)
def test_after_signal_delay_and_the_last_request_everything_is_closed(
    events: list[ServerEvent],
) -> None:
    busy = reduce(next_server_state, events, ServerState())
    last: list[ServerEvent] = ["request ends"] * busy.active
    state = reduce(next_server_state, ["signal", "delay over", *last], busy)
    assert state == ServerState(ready=False, listening=False, active=0, database=False)

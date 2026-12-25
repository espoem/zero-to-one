"""Tests for the order of messages in a response."""

from functools import reduce

from hypothesis import given
from hypothesis import strategies as st

from lib.response_protocol import (
    Body,
    ProtocolError,
    ResponseState,
    Start,
    accept,
    after_failure,
)

starts = st.builds(Start, st.none() | st.integers(0, 4))
bodies = st.builds(Body, st.integers(0, 3), st.booleans())


def is_complete(messages: list[Start | Body]) -> bool:
    """The rule in one sentence: a start, then bodies, the last one without `more`."""
    match messages:
        case [Start(length), *rest, Body(size, False)]:
            sizes = [body.size for body in rest if isinstance(body, Body) and body.more]
            return len(sizes) == len(rest) and length in (None, sum(sizes) + size)
    return False


@given(st.lists(starts | bodies, max_size=6))
def test_a_response_is_complete_exactly_if_its_messages_follow_the_protocol(
    messages: list[Start | Body],
) -> None:
    try:
        complete = reduce(accept, messages, ResponseState()).phase == "complete"
    except ProtocolError:
        complete = False
    assert complete == is_complete(messages)


def test_only_an_application_that_fails_before_the_start_gets_an_error_page() -> None:
    started = accept(ResponseState(), Start())
    assert after_failure(ResponseState()) == "send 500"
    assert after_failure(started) == "close connection"
    assert after_failure(accept(started, Body(0, more=False))) == "nothing"

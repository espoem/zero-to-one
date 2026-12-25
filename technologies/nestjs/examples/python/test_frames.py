"""Tests for the message format."""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.frames import frame, read_frames


@given(st.lists(st.text()), st.lists(st.integers(0, 200)))
def test_messages_survive_any_cut_of_the_stream(sent: list[str], cuts: list[int]) -> None:
    stream = "".join(map(frame, sent))
    received: list[str] = []
    rest = ""
    start = 0
    for end in [*sorted(min(cut, len(stream)) for cut in cuts), len(stream)]:
        messages, rest = read_frames(rest + stream[start:end], 1_000)
        received += messages
        start = end
    assert received == sent
    assert rest == ""


def test_the_length_counts_utf16_units() -> None:
    assert frame("é") == "1#é"
    assert frame("🏠") == "2#🏠"


@pytest.mark.parametrize("buffer", ["GET / HTTP/1.1", "#", "101"])
def test_a_wrong_length_is_an_error(buffer: str) -> None:
    with pytest.raises(ValueError, match="length|too long"):
        read_frames(buffer, 100)

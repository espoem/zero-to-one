"""Tests for the release."""

from hypothesis import given
from hypothesis import strategies as st

from lib.rollout import Fleet, next_step


def release(size: int, extra: int, *, broken: bool) -> Fleet:
    old, starting, ready = size, 0, 0
    while True:
        assert old + ready >= size, "too few processes answer"
        assert old + starting + ready <= size + extra, "too many processes run"
        match next_step(Fleet(old, starting, ready), size, extra):
            case "start new":
                starting += 1
            case "stop old":
                old -= 1
            case "wait" if starting and not broken:
                starting, ready = starting - 1, ready + 1
            case _:
                return Fleet(old, starting, ready)


@given(st.integers(1, 8), st.integers(1, 4))
def test_a_good_version_replaces_all_processes(size: int, extra: int) -> None:
    assert release(size, extra, broken=False) == Fleet(0, 0, size)


@given(st.integers(1, 8), st.integers(1, 4))
def test_a_version_that_never_gets_ready_stops_the_release(size: int, extra: int) -> None:
    assert release(size, extra, broken=True) == Fleet(size, min(size, extra), 0)

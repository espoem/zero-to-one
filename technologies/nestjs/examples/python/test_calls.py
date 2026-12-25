"""Tests for the open calls."""

from collections import Counter

from hypothesis import given
from hypothesis import strategies as st

from lib.calls import Calls


def test_an_answer_after_the_timeout_is_ignored() -> None:
    calls = Calls()
    call = calls.begin()
    assert calls.finish(call)
    assert not calls.finish(call)


def test_an_old_answer_does_not_end_a_new_call() -> None:
    calls = Calls()
    old = calls.begin()
    assert calls.disconnect() == {old}
    calls.begin()
    assert not calls.finish(old)


@given(st.lists(st.one_of(st.just("call"), st.just("disconnect"), st.integers(0, 20))))
def test_each_call_ends_exactly_once(actions: list[str | int]) -> None:
    calls = Calls()
    ends: Counter[int] = Counter()
    for action in [*actions, "disconnect"]:
        if action == "call":
            calls.begin()
        elif action == "disconnect":
            ends.update(calls.disconnect())
        elif calls.finish(int(action)):
            ends[int(action)] += 1
    assert ends == Counter(range(1, calls.last_id + 1))

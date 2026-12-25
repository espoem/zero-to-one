from dataclasses import dataclass
from typing import Literal

from hypothesis import given
from hypothesis import strategies as st

from lib.keyed_retry import KeyedEvent, KeyedRetry

Key = Literal["a", "b"]
Kind = Literal["receive", "retry", "resume", "skip"]


def _event(key: str, sequence: int) -> KeyedEvent:
    return KeyedEvent(key=key, sequence=sequence)


def test_later_events_of_a_failed_key_wait_other_keys_pass() -> None:
    retry = KeyedRetry(3)
    assert retry.admit(_event("a", 1)) is True
    retry.failed(_event("a", 1))
    assert retry.admit(_event("a", 2)) is False
    assert retry.admit(_event("b", 1)) is True
    assert retry.due("a") == _event("a", 1)
    retry.retried("a", True)
    assert retry.due("a") == _event("a", 2)
    retry.retried("a", True)
    assert retry.admit(_event("a", 3)) is True, "the key is free again"


def test_after_the_last_attempt_the_key_stops_until_a_person_skips_the_event() -> None:
    retry = KeyedRetry(2)
    retry.failed(_event("a", 1))
    retry.admit(_event("a", 2))
    retry.retried("a", False)
    assert retry.due("a") is None
    assert retry.waiting_for("a") == 2
    assert retry.skip("a") == _event("a", 1)
    assert retry.due("a") == _event("a", 2)


def test_after_a_repair_the_stopped_event_is_tried_again_before_the_later_ones() -> None:
    retry = KeyedRetry(1)
    retry.failed(_event("a", 1))
    retry.admit(_event("a", 2))
    assert retry.due("a") is None
    retry.resume("a")
    assert retry.due("a") == _event("a", 1)


@dataclass(frozen=True, slots=True)
class _Step:
    kind: Kind
    key: Key
    succeeds: bool


def _receive(key: Key, succeeds: bool) -> _Step:
    return _Step(kind="receive", key=key, succeeds=succeeds)


def _retry(key: Key, succeeds: bool) -> _Step:
    return _Step(kind="retry", key=key, succeeds=succeeds)


def _skip(key: Key) -> _Step:
    return _Step(kind="skip", key=key, succeeds=True)


def _resume(key: Key) -> _Step:
    return _Step(kind="resume", key=key, succeeds=True)


_KEYS: tuple[Key, ...] = ("a", "b")
_keys: st.SearchStrategy[Key] = st.sampled_from(_KEYS)
step_strategy: st.SearchStrategy[_Step] = st.one_of(
    st.builds(_receive, _keys, st.booleans()),
    st.builds(_retry, _keys, st.booleans()),
    st.builds(_resume, _keys),
    st.builds(_skip, _keys),
)


@given(st.lists(step_strategy, max_size=60))
def test_every_key_keeps_its_order_and_no_event_is_lost_whatever_fails(
    steps: list[_Step],
) -> None:
    retry = KeyedRetry(3)
    received: dict[Key, int] = {"a": 0, "b": 0}
    # Everything that left the retry, in the order in which it left: handled or given up.
    left: dict[Key, list[int]] = {"a": [], "b": []}
    for step in steps:
        if step.kind == "receive":
            received[step.key] += 1
            next_event = _event(step.key, received[step.key])
            if not retry.admit(next_event):
                continue
            if step.succeeds:
                left[step.key].append(next_event.sequence)
            else:
                retry.failed(next_event)
        elif step.kind == "retry":
            due = retry.due(step.key)
            if due is None:
                continue
            if step.succeeds:
                left[step.key].append(due.sequence)
            retry.retried(step.key, step.succeeds)
        elif step.kind == "resume":
            retry.resume(step.key)
        else:
            skipped = retry.skip(step.key)
            if skipped is not None:
                left[step.key].append(skipped.sequence)
    for key in _KEYS:
        expected = list(range(1, len(left[key]) + 1))
        assert left[key] == expected
        assert len(left[key]) + retry.waiting_for(key) == received[key]

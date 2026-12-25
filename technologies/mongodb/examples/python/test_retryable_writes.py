"""Tests for repeated writes."""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.retryable_writes import WriteServer


def test_a_repeated_write_returns_the_first_result_and_changes_nothing() -> None:
    server = WriteServer()
    assert server.increment("a", 1, 10) == 10
    assert server.increment("a", 1, 10) == 10
    assert server.counter == 10


def test_a_write_that_arrives_after_a_newer_one_of_the_same_session_is_refused() -> None:
    server = WriteServer()
    server.increment("a", 2, 1)
    with pytest.raises(ValueError, match="TransactionTooOld"):
        server.increment("a", 1, 1)


def test_a_program_that_repeats_a_write_with_a_new_number_counts_twice() -> None:
    server = WriteServer()
    server.increment("a", 1, 10)
    server.increment("a", 2, 10)
    assert server.counter == 20


@given(st.lists(st.tuples(st.sampled_from("ab"), st.integers(), st.integers(1, 3))))
def test_lost_replies_do_not_change_the_total(steps: list[tuple[str, int, int]]) -> None:
    server = WriteServer()
    numbers = {"a": 0, "b": 0}
    for session, amount, copies in steps:
        numbers[session] += 1
        for _ in range(copies):
            server.increment(session, numbers[session], amount)
    assert server.counter == sum(amount for _, amount, _ in steps)

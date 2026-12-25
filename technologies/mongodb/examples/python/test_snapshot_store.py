"""Tests for transactions with snapshot isolation."""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.snapshot_store import SnapshotStore, WriteConflictError


def store_with(**values: int) -> SnapshotStore:
    store = SnapshotStore()
    store.begin("setup")
    for key, value in values.items():
        store.write("setup", key, value)
    store.commit("setup")
    return store


def read(store: SnapshotStore, name: str, key: str) -> int:
    value = store.read(name, key)
    assert value is not None
    return value


def test_a_transaction_does_not_see_what_others_commit_after_its_start() -> None:
    store = store_with(a=1)
    store.begin("reader")
    store.begin("writer")
    store.write("writer", "a", 2)
    store.commit("writer")
    assert store.read("reader", "a") == 1


def test_the_second_writer_is_aborted_also_after_the_first_one_has_committed() -> None:
    store = store_with(a=1)
    for name in ("first", "second", "third"):
        store.begin(name)
    store.write("first", "a", 2)
    with pytest.raises(WriteConflictError):
        store.write("second", "a", 3)
    store.commit("first")
    with pytest.raises(WriteConflictError):
        store.write("third", "a", 4)
    assert not store.is_open("third")


def test_two_transactions_that_write_different_values_can_break_a_rule_together() -> None:
    store = store_with(ada=1, bob=1)
    for name, other in (("ada", "bob"), ("bob", "ada")):
        store.begin(name)
        assert store.read(name, other) == 1
    for name in ("ada", "bob"):
        store.write(name, name, 0)
    for name in ("ada", "bob"):
        store.commit(name)
    assert store.committed("ada") == store.committed("bob") == 0


ACCOUNTS = st.sampled_from("abc")
STEPS = st.tuples(
    st.sampled_from(["t1", "t2", "t3"]),
    ACCOUNTS,
    ACCOUNTS,
    st.sampled_from(["commit", "abort", "none"]),
)


@given(st.lists(STEPS))
def test_money_is_neither_lost_nor_created_by_any_mixture_of_transfers(
    steps: list[tuple[str, str, str, str]],
) -> None:
    store = store_with(a=10, b=10, c=10)
    for name, source, target, end in steps:
        if not store.is_open(name):
            store.begin(name)
        try:
            store.write(name, source, read(store, name, source) - 1)
            store.write(name, target, read(store, name, target) + 1)
        except WriteConflictError:
            continue
        if end == "commit":
            store.commit(name)
        elif end == "abort":
            store.abort(name)
    assert sum(store.committed(key) or 0 for key in "abc") == 30

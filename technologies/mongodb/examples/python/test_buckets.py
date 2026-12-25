"""Tests for lists that are split into several documents."""

from hypothesis import given
from hypothesis import strategies as st

from lib.buckets import BucketStore


def test_a_full_bucket_stays_as_it_is_and_the_next_item_opens_a_new_one() -> None:
    store = BucketStore[int](2)
    for review in (1, 2, 3):
        store.append("shoe", review)
    assert [bucket.items for bucket in store.buckets_of("shoe")] == [(1, 2), (3,)]


def test_the_newest_items_can_come_from_two_buckets() -> None:
    store = BucketStore[int](2)
    for review in (1, 2, 3):
        store.append("shoe", review)
    assert store.newest("shoe", 2) == [3, 2]


@given(st.integers(1, 5), st.lists(st.tuples(st.sampled_from("ab"), st.integers())))
def test_no_item_is_lost_and_no_bucket_is_above_the_limit(
    limit: int, entries: list[tuple[str, int]]
) -> None:
    store = BucketStore[int](limit)
    for key, item in entries:
        store.append(key, item)
    for key in "ab":
        buckets = store.buckets_of(key)
        assert [i for b in buckets for i in b.items] == [i for k, i in entries if k == key]
        assert all(b.count == len(b.items) <= limit for b in buckets)
        assert all(b.count == limit for b in buckets[:-1])

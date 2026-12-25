from dataclasses import dataclass

from hypothesis import given
from hypothesis import strategies as st

from lib.leased_cache import Hit, LeasedCache, Load, Wait


def test_of_many_readers_only_one_loads_and_the_others_wait_for_the_value() -> None:
    cache = LeasedCache[str]()
    assert [cache.get("product") for _ in range(50)] == [Load(1)] + [Wait()] * 49
    assert cache.store("product", 1, "shoe")
    assert cache.get("product") == Hit("shoe")


def test_a_value_that_was_read_before_a_change_is_not_stored_after_it() -> None:
    cache = LeasedCache[str]()
    reader = cache.get("price")
    assert isinstance(reader, Load)
    old = "10"
    cache.remove("price")  # The price changes to 12 now.
    assert not cache.store("price", reader.lease, old)
    assert isinstance(cache.get("price"), Load)


def test_a_slow_reader_with_a_lost_lease_does_not_overwrite_the_value_of_the_next_one() -> None:
    cache = LeasedCache[str]()
    cache.get("k")
    cache.remove("k")  # The first lease has run out.
    cache.get("k")
    assert not cache.store("k", 1, "late")
    assert cache.store("k", 2, "right")
    assert not cache.store("k", 1, "late")
    assert cache.get("k") == Hit("right")


@dataclass(slots=True)
class Reader:
    lease: int | None = None
    value: int | None = None


kinds = st.sampled_from(["look", "read", "store", "change", "remove", "timeout"])


@given(st.lists(st.tuples(kinds, st.integers(0, 2)), max_size=60))
def test_without_an_open_change_the_cache_holds_the_present_value_or_nothing(
    steps: list[tuple[str, int]],
) -> None:
    cache = LeasedCache[int]()
    database = 0
    change_open = False
    readers = [Reader(), Reader(), Reader()]
    for kind, index in steps:
        reader = readers[index]
        if kind == "look":
            found = cache.get("k")
            if isinstance(found, Load):
                readers[index] = Reader(lease=found.lease)
        elif kind == "read" and reader.lease is not None:
            reader.value = database
        elif kind == "store" and reader.lease is not None and reader.value is not None:
            cache.store("k", reader.lease, reader.value)
            readers[index] = Reader()
        elif kind == "change":
            database += 1
            change_open = True
        elif kind in ("remove", "timeout"):
            cache.remove("k")
            change_open = change_open and kind == "timeout"
        assert change_open or cache.peek("k") in (None, database)

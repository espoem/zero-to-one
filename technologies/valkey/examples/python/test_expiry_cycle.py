from hypothesis import given
from hypothesis import strategies as st

from lib.expiry_cycle import CycleResult, ExpiringKeys


def test_an_expired_key_is_invisible_at_once_but_it_can_stay_in_memory() -> None:
    keys = ExpiringKeys()
    keys.set("a", 10)
    keys.set("b", 10)
    assert keys.has("a", 10)
    assert not keys.has("a", 11)
    assert keys.stored == 1, "nobody asked for b"
    keys.cycle(11)
    assert keys.stored == 0


def filled(expired_percent: int) -> ExpiringKeys:
    keys = ExpiringKeys()
    for i in range(1000):
        keys.set(f"k{i}", 1 if i % 100 < expired_percent else 1000)
    return keys


def test_the_cycle_stops_early_if_few_keys_are_expired_and_works_on_if_many_are() -> None:
    assert filled(5).cycle(5) == CycleResult(rounds=2, expired=5, hit_limit=False)
    assert filled(100).cycle(5) == CycleResult(rounds=16, expired=320, hit_limit=True)


@given(st.lists(st.integers(0, 100), max_size=200), st.integers(0, 100))
def test_cycles_remove_exactly_the_expired_keys_in_the_end(times: list[int], now: int) -> None:
    keys = ExpiringKeys()
    for index, time in enumerate(times):
        keys.set(f"k{index}", time)
    for _ in range(20):
        keys.cycle(now, acceptable_stale=-1)
    assert keys.stored == sum(time >= now for time in times)

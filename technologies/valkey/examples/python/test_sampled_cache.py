import math

from hypothesis import given
from hypothesis import strategies as st

from lib.sampled_cache import (
    NEW_KEY_FREQUENCY,
    EvictionPool,
    Policy,
    Random,
    SampledCache,
    decay_frequency,
    touch_frequency,
)


def numbers(seed: int) -> Random:
    """Always the same numbers, so that the tests do not depend on luck."""
    state = seed

    def following() -> float:
        nonlocal state
        state = state * 48_271 % 2_147_483_647
        return state / 2_147_483_647

    return following


class Clock:
    def __init__(self) -> None:
        self.time = 0.0

    def __call__(self) -> float:
        return self.time


@given(st.lists(st.integers(0, 50), max_size=60))
def test_the_pool_keeps_the_best_candidates_and_gives_the_best_one_first(scores: list[int]) -> None:
    pool = EvictionPool(16)
    for index, score in enumerate(scores):
        pool.offer(f"{index}:{score}", score)
    taken: list[int] = []
    while (key := pool.take(lambda _: True)) is not None:
        taken.append(int(key.split(":")[1]))
    assert taken == sorted(scores, reverse=True)[:16]


def test_the_pool_skips_keys_that_were_deleted_in_the_meantime() -> None:
    pool = EvictionPool()
    pool.offer("gone", 100)
    pool.offer("here", 50)
    assert pool.take(lambda key: key == "here") == "here"


operations = st.lists(
    st.tuples(st.sampled_from(["get", "set", "delete"]), st.sampled_from("abcdef"), st.integers()),
    max_size=80,
)


@given(operations, st.sampled_from(["lru", "lfu"]), st.integers(1, 1_000_000))
def test_the_cache_never_exceeds_its_capacity_and_returns_what_was_stored(
    steps: list[tuple[str, str, int]], policy: Policy, seed: int
) -> None:
    clock = Clock()
    cache = SampledCache[int](4, numbers(seed), clock, policy)
    model: dict[str, int] = {}
    for kind, key, value in steps:
        clock.time += 1
        if kind == "set":
            evicted = cache.set(key, value)
            if evicted is not None:
                del model[evicted]
            model[key] = value
        elif kind == "delete":
            assert cache.delete(key) == (model.pop(key, None) is not None)
        else:
            assert cache.get(key) == model.get(key)
        assert len(cache) == len(model) <= 4


def precision(samples: int) -> float:
    """Share of the evicted keys that belong to the older half."""
    clock = Clock()
    cache = SampledCache[int](1000, numbers(7), clock, samples=samples)
    for i in range(1000):
        clock.time = i
        cache.set(f"old-{i}", i)
    right = 0
    for i in range(500):
        clock.time += 1
        age, number = (cache.set(f"new-{i}", i) or "none-0").split("-")
        right += age == "old" and int(number) < 500
    return right / 500


def test_a_few_samples_come_close_to_exact_lru_and_more_samples_come_closer() -> None:
    one, five, ten = precision(1), precision(5), precision(10)
    assert one < five < ten
    assert five > 0.8
    assert ten > 0.9


def test_a_key_in_the_pool_can_be_evicted_although_it_was_just_read() -> None:
    clock = Clock()
    # The first round samples only "a" and "b". The second one samples only "c".
    picks = [0, 0.4]
    cache = SampledCache[int](3, lambda: picks.pop(0) if picks else 0.9, clock, samples=2)
    cache.set("a", 1)
    clock.time = 1
    cache.set("b", 2)
    clock.time = 100
    cache.set("c", 3)
    assert cache.set("d", 4) == "a"
    clock.time = 101
    assert cache.get("b") == 2
    assert cache.set("e", 5) == "b"


def survivors(policy: Policy) -> int:
    """How many of ten popular keys survive when 1000 other keys are read once."""
    clock = Clock()
    cache = SampledCache[int](100, numbers(11), clock, policy)
    popular = [f"popular-{i}" for i in range(10)]
    for turn in range(200):
        for key in popular:
            if cache.get(key) is None:
                cache.set(key, turn)
    for i in range(1000):
        clock.time += 0.01
        cache.set(f"export-{i}", i)
    return sum(key in cache for key in popular)


def test_one_long_scan_empties_an_lru_cache_but_lfu_keeps_the_popular_keys() -> None:
    assert survivors("lru") == 0
    assert survivors("lfu") >= 9


def test_the_frequency_counter_grows_with_the_square_root_of_the_accesses() -> None:
    random = numbers(3)

    def average(accesses: int) -> float:
        total = 0
        for _ in range(20):
            counter = NEW_KEY_FREQUENCY
            for _ in range(accesses):
                counter = touch_frequency(counter, random)
            total += counter
        return total / 20

    # A step from b to b + 1 above the start takes 10b + 1 accesses, so b steps take about 5b².
    for accesses in (100, 1000, 10_000):
        assert abs(average(accesses) - NEW_KEY_FREQUENCY - math.sqrt(accesses / 5)) < 2
    assert touch_frequency(255, lambda: 0) == 255


def test_an_unused_key_loses_one_point_per_minute_and_never_falls_below_zero() -> None:
    assert decay_frequency(18, 0.9) == 18
    assert decay_frequency(18, 5) == 13
    assert decay_frequency(18, 100) == 0
    assert decay_frequency(18, 100, 0) == 18

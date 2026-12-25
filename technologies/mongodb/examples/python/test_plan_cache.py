"""Tests for the cache of query plans."""

from hypothesis import given
from hypothesis import strategies as st

from lib.plan_cache import PlanCache, Run

FEW_OPEN = {"state": 100, "customer": 20_000}
MANY_DONE = {"state": 19_900, "customer": 20}


def test_a_plan_is_used_from_the_cache_only_after_a_second_query_has_confirmed_it() -> None:
    cache = PlanCache()
    assert [cache.run("q", FEW_OPEN).how for _ in range(3)] == ["planned", "planned", "cached"]


def test_a_plan_that_needs_ten_times_more_steps_than_expected_is_replaced() -> None:
    cache = PlanCache()
    for _ in range(2):
        cache.run("q", FEW_OPEN)
    assert cache.run("q", MANY_DONE) == Run("customer", "replanned", 10 * 100 + 2 * 20)
    assert cache.run("q", MANY_DONE).how == "cached"


def test_a_cached_plan_may_stay_although_another_plan_would_be_nine_times_faster() -> None:
    cache = PlanCache()
    for _ in range(2):
        cache.run("q", {"a": 100, "b": 500})
    assert cache.run("q", {"a": 900, "b": 100}) == Run("a", "cached", 900)


def test_after_one_unusually_cheap_query_some_more_queries_are_planned_again() -> None:
    cache = PlanCache()
    cache.run("q", {"a": 10, "b": 900})
    how = [cache.run("q", {"a": 100, "b": 900}).how for _ in range(6)]
    assert how == [*["planned"] * 5, "cached"]


@given(st.lists(st.tuples(st.integers(1, 500), st.integers(1, 500)), min_size=1))
def test_no_query_needs_more_than_the_limit_of_the_cached_plan_and_one_new_race(
    queries: list[tuple[int, int]],
) -> None:
    cache = PlanCache()
    for a, b in queries:
        before = cache.entry("q")
        limit = 10 * before.works if before and before.active else 0
        assert cache.run("q", {"a": a, "b": b}).steps <= limit + 2 * min(a, b)

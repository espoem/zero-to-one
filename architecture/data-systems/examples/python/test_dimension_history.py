"""Tests for the history of a dimension (RECORD_CHANGE)."""

from hypothesis import given
from hypothesis import strategies as st

from lib.dimension_history import (
    DimensionVersion,
    merge_equal_versions,
    record_change,
    version_at,
)

Change = tuple[str, int]
CHANGES = st.lists(
    st.tuples(st.sampled_from(["Brno", "Praha", "Plzen"]), st.integers(0, 20)),
    unique_by=lambda change: change[1],
    max_size=8,
)


def record(changes: list[Change]) -> list[DimensionVersion]:
    history: list[DimensionVersion] = []
    for value, at in changes:
        history = record_change(history, value, at)
    return history


def test_late_change_goes_between_its_neighbours() -> None:
    assert record([("Brno", 1), ("Praha", 9), ("Plzen", 5)]) == [
        DimensionVersion("Brno", 1, 5),
        DimensionVersion("Plzen", 5, 9),
        DimensionVersion("Praha", 9, None),
    ]


def test_second_change_with_the_same_time_is_a_correction() -> None:
    assert record([("Brno", 1), ("Praha", 5), ("Plzen", 5)]) == [
        DimensionVersion("Brno", 1, 5),
        DimensionVersion("Plzen", 5, None),
    ]


def test_dropping_repeated_values_gives_a_wrong_answer_after_a_late_change() -> None:
    facts = [("Brno", 1), ("Brno", 5), ("Praha", 3)]
    drops_repeats: list[DimensionVersion] = []
    for value, at in facts:
        drops_repeats = merge_equal_versions(record_change(drops_repeats, value, at))
    right, wrong = version_at(record(facts), 6), version_at(drops_repeats, 6)
    assert right is not None and right.value == "Brno"
    assert wrong is not None and wrong.value == "Praha"


@given(CHANGES.flatmap(lambda changes: st.tuples(st.just(changes), st.permutations(changes))))
def test_order_of_arrival_does_not_change_the_history(
    orders: tuple[list[Change], list[Change]],
) -> None:
    assert record(orders[0]) == record(orders[1])


@given(CHANGES, st.integers(0, 22))
def test_every_time_gives_the_last_change_before_it(changes: list[Change], at: int) -> None:
    known = sorted((change for change in changes if change[1] <= at), key=lambda change: change[1])
    expected = known[-1][0] if known else None
    history = record(changes)
    for versions in (history, merge_equal_versions(history)):
        found = version_at(versions, at)
        assert (found.value if found else None) == expected

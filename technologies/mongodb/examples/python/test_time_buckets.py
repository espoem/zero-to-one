"""Tests for the buckets of a time series collection."""

from hypothesis import given
from hypothesis import strategies as st

from lib.time_buckets import Measurement, pack

HOUR = 3600
DOUBLE = {"value": "double"}


def test_a_bucket_holds_at_most_1000_measurements() -> None:
    values = [Measurement("a", n, DOUBLE) for n in range(2500)]
    assert [bucket.count for bucket in pack(values, HOUR)] == [1000, 1000, 500]


def test_a_source_that_is_always_different_makes_one_bucket_for_each_measurement() -> None:
    assert len(pack([Measurement(f"a{n}", n, DOUBLE) for n in range(100)], HOUR)) == 100


def test_null_closes_the_bucket_but_a_missing_field_does_not() -> None:
    null = {"value": "null"}
    changing = [Measurement("a", n, null if n % 2 else DOUBLE) for n in range(100)]
    missing = [Measurement("a", n, {} if n % 2 else DOUBLE) for n in range(100)]
    assert len(pack(changing, HOUR)) == 100
    assert len(pack(missing, HOUR)) == 1


def test_an_old_measurement_does_not_fit_into_the_open_bucket() -> None:
    assert len(pack([Measurement("a", 7200, DOUBLE), Measurement("a", 0, DOUBLE)], HOUR)) == 2


MEASUREMENTS = st.builds(
    Measurement,
    st.sampled_from("abc"),
    st.integers(0, 10_000),
    st.dictionaries(st.just("value"), st.sampled_from(["double", "null"])),
)


@given(st.lists(MEASUREMENTS))
def test_every_measurement_is_in_one_bucket(measurements: list[Measurement]) -> None:
    assert sum(bucket.count for bucket in pack(measurements, HOUR)) == len(measurements)

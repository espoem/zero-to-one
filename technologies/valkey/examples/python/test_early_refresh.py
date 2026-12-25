import math

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.early_refresh import refresh_early


@given(st.integers(0, 1000), st.floats(0, 0.999))
def test_an_expired_value_is_always_refreshed(late: int, random: float) -> None:
    assert refresh_early(100 + late, 100, 5, lambda: random)


@pytest.mark.parametrize("left", [0, 1, 2, 10])
def test_a_refresh_is_rarer_the_more_time_is_left(left: int) -> None:
    numbers = iter([i / 10_000 for i in range(10_000)])
    refreshed = sum(refresh_early(0, left, 2, lambda: next(numbers)) for _ in range(10_000))
    # With d as the load time, the chance with r left is e^(-r / d).
    assert refreshed / 10_000 == pytest.approx(math.exp(-left / 2), abs=0.001)

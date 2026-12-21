"""Tests for interview patterns linear markers."""

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.interview_patterns_linear import max_sub_array, maxSubArray


def test_max_sub_array_deterministic_edges_and_empty_rejection() -> None:
    assert maxSubArray is max_sub_array
    assert max_sub_array([-2, 1, -3, 4, -1, 2, 1, -5, 4]) == 6
    assert max_sub_array([-3, -1, -2]) == -1
    assert max_sub_array([5]) == 5
    assert max_sub_array([0, 0, 0]) == 0
    assert max_sub_array([1, -1, 1, -1]) == 1
    assert max_sub_array([0.5, -0.25, 0.5]) == 0.75
    with pytest.raises(ValueError, match="non-empty"):
        max_sub_array([])


@settings(deadline=None, max_examples=120, database=None)
@given(st.lists(st.integers(min_value=-50, max_value=50), min_size=1, max_size=30))
def test_max_sub_array_property_matches_brute_force(nums: list[int]) -> None:
    snapshot = list(nums)
    brute = nums[0]
    for start in range(len(nums)):
        total = 0
        for end in range(start, len(nums)):
            total += nums[end]
            brute = max(brute, total)
    assert max_sub_array(nums) == brute
    assert nums == snapshot

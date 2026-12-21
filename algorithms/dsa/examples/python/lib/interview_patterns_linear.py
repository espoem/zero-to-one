"""Modules 04-06 markers: elementary/3-way sorting, Kadane, sweep-line overlap,
Morris traversal, binary lifting, and Fenwick tree."""

from collections.abc import Sequence


def max_sub_array(nums: Sequence[float]) -> float:
    """Kadane's O(n)/O(1) maximum contiguous subarray sum for a non-empty array."""
    if not nums:
        raise ValueError("max_sub_array requires a non-empty array")
    current_sum = nums[0]
    max_sum = nums[0]
    for i in range(1, len(nums)):
        current_sum = max(nums[i], current_sum + nums[i])
        max_sum = max(max_sum, current_sum)
    return max_sum


maxSubArray = max_sub_array

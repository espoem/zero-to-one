"""Tests for shrinking-array copy-count policies."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.shrinking_array import ShrinkingArray


def test_half_shrink_threshold_thrashes_while_quarter_stays_amortized() -> None:
    def run(shrink_at: float) -> tuple[int, int]:
        values = ShrinkingArray(shrink_at)
        for _ in range(1024):
            values.push()
        values.push()
        start = values.copies
        ops = 2000
        for i in range(ops):
            if i % 2 == 0:
                values.pop()
            else:
                values.push()
        return values.copies - start, ops

    extra_naive, ops_naive = run(0.5)
    assert extra_naive > ops_naive * 500
    extra_quarter, _ = run(0.25)
    assert extra_quarter == 0


@settings(max_examples=120, deadline=None, database=None)
@given(st.lists(st.booleans(), max_size=400))
def test_quarter_shrink_policy_copies_at_most_three_n(ops: list[bool]) -> None:
    values = ShrinkingArray(0.25)
    n = 0
    for push in ops:
        if push or values.size == 0:
            values.push()
        else:
            values.pop()
        n += 1
    assert values.copies <= 3 * n

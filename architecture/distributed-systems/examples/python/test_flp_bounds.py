"""Tests for Module 01 algorithm markers: FLOODSET and BENOR."""

from __future__ import annotations

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.flp_bounds import (
    BenOrResult,
    Crash,
    all_crash_patterns,
    ben_or,
    flood_set_agrees,
)


def test_floodset_chain_of_partial_crashes_needs_third_round() -> None:
    chain = [
        Crash(proc=0, round=1, reaches=0b0010),  # p0 tells only p1, then crashes
        Crash(proc=1, round=2, reaches=0b0100),  # p1 tells only p2, then crashes
    ]
    assert flood_set_agrees([0, 1, 1, 1], 2, chain) is False
    assert flood_set_agrees([0, 1, 1, 1], 3, chain) is True


def test_floodset_f1_n4_exhaustive_one_round_violates_two_rounds_hold() -> None:
    vectors = [[(m >> i) & 1 for i in range(4)] for m in range(1 << 4)]
    patterns_1 = all_crash_patterns(4, 1, 1)
    assert any(not flood_set_agrees(v, 1, c) for c in patterns_1 for v in vectors)
    patterns_2 = all_crash_patterns(4, 1, 2)
    assert all(flood_set_agrees(v, 2, c) for c in patterns_2 for v in vectors)


def test_floodset_f2_n3_exhaustive_three_rounds_hold() -> None:
    vectors = [[(m >> i) & 1 for i in range(3)] for m in range(1 << 3)]
    patterns = all_crash_patterns(3, 2, 3)
    assert patterns and all(flood_set_agrees(v, 3, c) for c in patterns for v in vectors)


def test_floodset_edges() -> None:
    assert flood_set_agrees([], 0, []) is True
    assert flood_set_agrees([0, 1], 0, []) is False
    assert flood_set_agrees([0, 1], 1, []) is True
    # A duplicate crash entry for the same process is overwritten by the last one.
    crashes = [
        Crash(proc=0, round=1, reaches=0),
        Crash(proc=0, round=2, reaches=0),
    ]
    assert flood_set_agrees([0, 1], 1, crashes) is True


@given(
    raw_inputs=st.lists(st.integers(0, 2), min_size=1, max_size=5),
    raw_crashes=st.lists(
        st.tuples(st.integers(0, 4), st.integers(1, 4), st.integers(0, 31)),
        max_size=5,
    ),
)
@settings(max_examples=80, deadline=None)
def test_floodset_property_f_plus_1_rounds_always_agree(
    raw_inputs: list[int], raw_crashes: list[tuple[int, int, int]]
) -> None:
    n = len(raw_inputs)
    crash_map: dict[int, Crash] = {}
    for proc, round_no, reaches in raw_crashes:
        helper = proc % n
        crash_map[helper] = Crash(helper, round_no, reaches % (1 << n))
    crashes = list(crash_map.values())
    f = len(crashes)
    rounds = max([f + 1, *(c.round for c in crashes)])
    assert flood_set_agrees(raw_inputs, rounds, crashes) is True


def test_benor_agreement_and_termination_seeded() -> None:
    for seed in range(1, 101):
        r = ben_or([0, 1, 0, 1, 1], 2, {3, 4}, seed)
        assert isinstance(r, BenOrResult)
        assert len(r.decisions) == 3, f"seed {seed}"
        assert len(set(r.decisions.values())) == 1, f"seed {seed}"


def test_benor_validity_unanimous_decides_in_one_round() -> None:
    for seed in range(1, 31):
        for v in (0, 1):
            r = ben_or([v, v, v, v, v], 2, set(), seed)
            assert set(r.decisions.values()) == {v}
            assert r.rounds == 1


def test_benor_split_inputs_need_more_than_one_round_some_seed() -> None:
    rounds = [ben_or([0, 1, 0, 1, 1], 2, set(), seed).rounds for seed in range(1, 201)]
    assert max(rounds) > 1


def test_benor_negative_insufficient_nodes_never_decides() -> None:
    # n = 3 <= 2f with f = 2 breaks the n > 2f assumption: threshold f + 1
    # cannot be met by an (n - f) = 1 sized sample.
    r = ben_or([0, 1, 0], 2, set(), 7, max_rounds=20)
    assert r.rounds == 20
    assert r.decisions == {}


def test_benor_empty_alive_set_edge() -> None:
    r = ben_or([0, 1], 1, {0, 1}, 3)
    assert r.decisions == {}
    assert r.rounds == 1


@settings(max_examples=100, deadline=None)
@given(
    seed=st.integers(1, 10_000),
    inputs=st.lists(st.integers(0, 1), min_size=5, max_size=5),
    crash_mask=st.integers(0, 31),
)
def test_benor_property_agreement_validity_termination(
    seed: int, inputs: list[int], crash_mask: int
) -> None:
    candidates = [i for i in range(5) if (crash_mask >> i) & 1]
    crashed = set(candidates[:2])
    r = ben_or(inputs, 2, crashed, seed, max_rounds=500)
    alive = [p for p in range(5) if p not in crashed]
    assert set(r.decisions) == set(alive)
    assert len(set(r.decisions.values())) <= 1
    assert set(r.decisions.values()) <= set(inputs)
    assert 1 <= r.rounds <= 500


@pytest.mark.parametrize("n", [1, 2])
def test_all_crash_patterns_shape(n: int) -> None:
    patterns = all_crash_patterns(n, 1, 1)
    assert patterns[0] == []
    assert len(patterns) == 1 + n * 1 * (1 << n)

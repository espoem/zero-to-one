"""Cross-language parity tests for the seeded mulberry32 PRNG."""

import pytest

from lib.prng import Prng


def test_prng_matches_typescript_sequence_for_seed_42() -> None:
    prng = Prng(42)
    assert [prng.next(), prng.next(), prng.next()] == [
        0.6011037519201636,
        0.44829055899754167,
        0.8524657934904099,
    ]
    bounded = Prng(42)
    assert bounded.int(-5, 5) == 1
    assert bounded.int(0, 100) == 45


def test_prng_pick_shuffle_and_empty_guard() -> None:
    assert Prng(1).shuffle([1, 2, 3, 4, 5]) == [5, 3, 2, 1, 4]
    with pytest.raises(ValueError, match="empty"):
        Prng(1).pick([])

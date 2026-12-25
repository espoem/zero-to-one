from hypothesis import given
from hypothesis import strategies as st

from lib.bloom_filter import BloomFilter


def names(prefix: str, count: int) -> list[str]:
    return [f"{prefix}-{i}" for i in range(count)]


@given(st.lists(st.text(), max_size=50), st.integers(1, 200))
def test_a_bloom_filter_never_forgets_an_added_item(items: list[str], bits: int) -> None:
    bloom = BloomFilter(bits, 3)
    for item in items:
        bloom.add(item)
    assert all(item in bloom for item in items)


def test_a_filter_for_one_percent_errors_needs_less_than_ten_bits_per_item() -> None:
    bloom = BloomFilter.sized_for(10_000, 0.01)
    assert (bloom.bits, bloom.hashes) == (95_851, 7)
    for item in names("in", 10_000):
        bloom.add(item)
    assert 50 < sum(item in bloom for item in names("out", 10_000)) < 150


def test_a_filter_with_too_many_items_says_yes_to_almost_everything() -> None:
    bloom = BloomFilter.sized_for(1000, 0.01)
    for item in names("in", 10_000):
        bloom.add(item)
    assert sum(item in bloom for item in names("out", 1000)) > 990

from hypothesis import given
from hypothesis import strategies as st

from lib.sparse_index import IndexEntry, sparse_index_lookup

_INDEXES: st.SearchStrategy[list[IndexEntry]] = st.lists(
    st.integers(min_value=0, max_value=500), max_size=20, unique=True
).map(
    lambda offsets: [IndexEntry(offset=offset, position=offset * 100) for offset in sorted(offsets)]
)


@given(_INDEXES, st.integers(min_value=0, max_value=600))
def test_sparse_index_lookup_returns_the_closest_entry_at_or_before_the_target(
    index: list[IndexEntry], target: int
) -> None:
    oracle = next(
        (entry for entry in reversed(index) if entry.offset <= target),
        IndexEntry(offset=0, position=0),
    )
    assert sparse_index_lookup(index, 0, target) == oracle


def test_sparse_index_lookup_falls_back_to_the_base_offset() -> None:
    assert sparse_index_lookup([], 42, 10) == IndexEntry(offset=42, position=0)
    entries = [IndexEntry(offset=10, position=100), IndexEntry(offset=20, position=200)]
    assert sparse_index_lookup(entries, 5, 9) == IndexEntry(offset=5, position=0)
    assert sparse_index_lookup(entries, 5, 10) == entries[0]
    assert sparse_index_lookup(entries, 5, 25) == entries[1]

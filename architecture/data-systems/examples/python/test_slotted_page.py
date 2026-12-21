"""Tests for SlottedPage (SLOTTED_PAGE_COMPACT)."""

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.slotted_page import SlottedPage


def test_insert_get_delete_and_compact_consolidates_space() -> None:
    page = SlottedPage()
    assert page.item_count == 0
    assert page.free_space == SlottedPage.PAGE_SIZE - SlottedPage.HEADER_SIZE

    t0 = b"Alice in Wonderland"
    t1 = b"Distributed Data Systems"
    t2 = b"Database Internals"
    assert page.insert(t0) == 0
    assert page.insert(t1) == 1
    assert page.insert(t2) == 2
    assert page.item_count == 3
    assert page.get(0) == t0
    assert page.get(1) == t1
    assert page.get(2) == t2

    free_before = page.free_space
    assert page.delete(1) is True
    assert page.get(1) is None
    assert page.delete(1) is False
    assert page.free_space == free_before

    page.compact()
    assert page.free_space == free_before + len(t1)
    assert page.get(0) == t0
    assert page.get(1) is None
    assert page.get(2) == t2


def test_page_full_exact_fit_and_out_of_range_edges() -> None:
    page = SlottedPage()
    biggest = bytes([7]) * (SlottedPage.PAGE_SIZE - SlottedPage.HEADER_SIZE - 4)
    assert page.insert(biggest) == 0
    assert page.free_space == 0
    assert page.insert(b"") is None

    assert page.delete(0) is True
    assert page.get(0) is None
    assert page.insert(b"x") is None
    page.compact()
    assert page.get(0) is None
    assert page.insert(b"x") == 1
    assert page.get(1) == b"x"
    assert page.get(-1) is None
    assert page.get(99) is None
    assert page.delete(-1) is False
    assert page.delete(99) is False


def test_rejects_wrong_size_buffer() -> None:
    try:
        SlottedPage(bytearray(100))
    except ValueError as exc:
        assert "8192" in str(exc)
    else:
        raise AssertionError("expected ValueError for wrong buffer size")


@settings(max_examples=100)
@given(
    st.lists(
        st.tuples(st.binary(min_size=0, max_size=300), st.booleans()),
        min_size=0,
        max_size=20,
    )
)
def test_property_compaction_preserves_live_tuples(
    items: list[tuple[bytes, bool]],
) -> None:
    page = SlottedPage()
    inserted: list[tuple[int, bytes, bool]] = []
    for payload, deleted in items:
        slot = page.insert(payload)
        assert slot == len(inserted)
        inserted.append((slot, payload, deleted))

    for slot, _, deleted in inserted:
        if deleted:
            assert page.delete(slot) is True
            assert page.delete(slot) is False

    page.compact()
    live_bytes = 0
    for slot, payload, deleted in inserted:
        if deleted:
            assert page.get(slot) is None
        else:
            assert page.get(slot) == payload
            live_bytes += len(payload)

    expected_free = (
        SlottedPage.PAGE_SIZE
        - (SlottedPage.HEADER_SIZE + len(inserted) * SlottedPage.ITEM_POINTER_SIZE)
        - live_bytes
    )
    assert page.free_space == expected_free

    page.compact()
    assert page.free_space == expected_free
    for slot, payload, deleted in inserted:
        assert page.get(slot) == (None if deleted else payload)

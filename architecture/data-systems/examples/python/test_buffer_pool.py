"""Tests for BufferPoolManager and CLOCK eviction (CLOCK_EVICT)."""

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.buffer_pool import PAGE_BYTES, BufferPoolManager, Frame


def test_fetch_pin_and_unpin_lifecycle() -> None:
    bpm = BufferPoolManager(3)
    f1 = bpm.fetch_page(1)
    assert isinstance(f1, Frame)
    assert f1.page_id == 1
    assert f1.pin_count == 1
    f2 = bpm.fetch_page(2)
    assert f2.page_id == 2
    assert f2.pin_count == 1

    f1_again = bpm.fetch_page(1)
    assert f1_again.frame_id == f1.frame_id
    assert f1_again.pin_count == 2
    bpm.unpin_page(1, False)
    bpm.unpin_page(1, False)
    bpm.unpin_page(1, False)
    assert f1.pin_count == 0
    bpm.unpin_page(999, True)


def test_clock_second_chance_and_exhaustion() -> None:
    bpm = BufferPoolManager(2)
    bpm.fetch_page(10)
    bpm.unpin_page(10, False)
    bpm.fetch_page(20)
    bpm.unpin_page(20, False)
    bpm.fetch_page(30)
    assert bpm.page_table.keys() == {20, 30}
    assert bpm.page_table[30] == 0
    assert bpm.frames[0].pin_count == 1
    bpm.unpin_page(30, False)

    bpm.fetch_page(40)
    assert len(bpm.page_table) == 2
    assert 40 in bpm.page_table
    assert bpm.page_table.keys() == {30, 40}
    assert bpm.frames[0].page_id == 30
    assert bpm.frames[1].page_id == 40

    pinned = BufferPoolManager(2)
    pinned.fetch_page(1)
    pinned.fetch_page(2)
    try:
        pinned.fetch_page(3)
    except RuntimeError as exc:
        assert "pinned" in str(exc)
    else:
        raise AssertionError("expected exhaustion error when all frames are pinned")
    pinned.unpin_page(1, False)
    evicted = pinned.fetch_page(3)
    assert evicted.page_id == 3
    assert 1 not in pinned.page_table


def test_wal_invariant_and_dirty_eviction_flush() -> None:
    bpm = BufferPoolManager(2)
    frame = bpm.fetch_page(100)
    frame.data[0] = 42
    frame.page_lsn = 500
    bpm.unpin_page(100, True)

    bpm.flushed_lsn = 400
    try:
        bpm.flush_page(100)
    except RuntimeError as exc:
        assert "WAL Invariant Violation" in str(exc)
        assert "Cannot flush dirty page before WAL" in str(exc)
    else:
        raise AssertionError("expected WAL invariant violation")
    assert frame.is_dirty is True

    bpm.flushed_lsn = 500
    bpm.flush_page(100)
    assert frame.is_dirty is False
    assert bpm.disk_storage[100][0] == 42
    assert len(bpm.disk_storage[100]) == PAGE_BYTES

    frame.data[0] = 99
    bpm.unpin_page(100, True)
    bpm.flushed_lsn = 500
    bpm.fetch_page(200)
    bpm.unpin_page(200, False)
    bpm.flush_page(999)


@settings(max_examples=80)
@given(
    pool_size=st.integers(min_value=2, max_value=4),
    operations=st.lists(
        st.tuples(
            st.sampled_from(["fetch", "unpin", "flush"]),
            st.integers(min_value=0, max_value=5),
            st.booleans(),
        ),
        min_size=0,
        max_size=50,
    ),
)
def test_property_random_operations_preserve_pool_invariants(
    pool_size: int,
    operations: list[tuple[str, int, bool]],
) -> None:
    bpm = BufferPoolManager(pool_size)
    bpm.flushed_lsn = 10_000

    for action, page_id, flag in operations:
        if action == "fetch":
            try:
                frame = bpm.fetch_page(page_id)
            except RuntimeError:
                assert all(frame.pin_count > 0 for frame in bpm.frames)
            else:
                assert frame.page_id == page_id
                assert frame.pin_count >= 1
                assert bpm.page_table[page_id] == frame.frame_id
        elif action == "unpin":
            bpm.unpin_page(page_id, flag)
        else:
            frame_id = bpm.page_table.get(page_id)
            before_lsn = bpm.frames[frame_id].page_lsn if frame_id is not None else None
            if frame_id is not None and before_lsn is not None and bpm.flushed_lsn < before_lsn:
                try:
                    bpm.flush_page(page_id)
                except RuntimeError:
                    pass
                else:
                    raise AssertionError("expected WAL invariant violation")
            else:
                bpm.flush_page(page_id)
                if frame_id is not None:
                    frame = bpm.frames[frame_id]
                    assert frame.is_dirty is False
                    assert bpm.disk_storage[page_id] == bytes(frame.data)

        mapped_pages: dict[int, int] = {}
        for frame in bpm.frames:
            assert frame.pin_count >= 0
            assert frame.usage_bit in (0, 1)
            if frame.page_id is not None:
                assert frame.page_id not in mapped_pages
                mapped_pages[frame.page_id] = frame.frame_id
        assert mapped_pages == bpm.page_table
        assert len(bpm.page_table) <= pool_size

"""Tests for Module 10 algorithm marker: LOG_READ_UP_TO_HW."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.log_partition import LogPartition, MessageRecord, hash_partition_key


def test_log_partition_high_watermark_isolation() -> None:
    partition = LogPartition()
    assert partition.append("k1", "msg0") == 0
    assert partition.append("k1", "msg1") == 1
    assert partition.append("k1", "msg2") == 2
    assert partition.append("k1", "msg3") == 3
    assert partition.leo == 4

    partition.advance_high_watermark(2)
    consumed = partition.read_consumer(0)
    assert consumed == [
        MessageRecord(0, "k1", "msg0"),
        MessageRecord(1, "k1", "msg1"),
    ]
    assert partition.read_consumer(1) == [MessageRecord(1, "k1", "msg1")]
    assert partition.read_consumer(2) == []
    assert partition.read_consumer(5) == []

    partition.advance_high_watermark(4)
    assert partition.read_consumer(2) == [
        MessageRecord(2, "k1", "msg2"),
        MessageRecord(3, "k1", "msg3"),
    ]


def test_log_partition_edges_and_negative_cases() -> None:
    partition = LogPartition()
    assert partition.leo == 0
    assert partition.high_watermark == 0
    assert partition.read_consumer(0) == []

    off = partition.append("k", "p")
    assert off == 0
    # High watermark advanced beyond LEO is clamped to LEO.
    partition.advance_high_watermark(99)
    assert partition.high_watermark == 1
    assert partition.read_consumer(0) == [MessageRecord(0, "k", "p")]

    # Records appended after HW are invisible until HW advances.
    partition.append("k", "q")
    assert partition.leo == 2
    assert partition.read_consumer(0) == [MessageRecord(0, "k", "p")]
    partition.advance_high_watermark(1)
    assert partition.read_consumer(1) == []
    partition.advance_high_watermark(2)
    assert partition.read_consumer(1) == [MessageRecord(1, "k", "q")]

    # Baseline allows lowering HW below its previous value.
    partition.advance_high_watermark(1)
    assert partition.high_watermark == 1
    assert partition.read_consumer(1) == []


def test_hash_partition_key_edges() -> None:
    assert hash_partition_key("", 10) == 0
    assert hash_partition_key("a", 10) == 7  # 97 % 10
    assert hash_partition_key("ab", 100) == (97 * 31 + 98) % 100
    assert hash_partition_key("user_order_99882", 4) != hash_partition_key("user_order_99882", 6)
    # Non-BMP characters hash by UTF-16 code units like JavaScript charCodeAt.
    emoji = "😀"
    expected = (0xD83D * 31 + 0xDE00) % 97
    assert hash_partition_key(emoji, 97) == expected


@given(
    raw_ops=st.lists(
        st.tuples(st.integers(0, 2), st.integers(0, 6), st.integers(0, 12)),
        max_size=30,
    )
)
@settings(max_examples=120, deadline=None)
def test_log_partition_property_matches_model(
    raw_ops: list[tuple[int, int, int]],
) -> None:
    partition = LogPartition()
    model: list[MessageRecord] = []
    hw = 0
    for kind, a, b in raw_ops:
        if kind == 0:
            offset = partition.append(f"k{a}", f"p{b}")
            assert offset == len(model)
            model.append(MessageRecord(offset, f"k{a}", f"p{b}"))
        elif kind == 1:
            partition.advance_high_watermark(a)
            hw = min(a, len(model))
        else:
            from_offset = b - 4
            got = partition.read_consumer(from_offset)
            expected = [] if from_offset >= hw else model[from_offset:hw]
            assert got == expected
            assert all(r.offset < hw for r in got)
        assert partition.leo == len(model)
        assert partition.high_watermark == hw


@given(
    key=st.text(max_size=20),
    num_partitions=st.integers(1, 50),
)
@settings(max_examples=150, deadline=None)
def test_hash_partition_key_property(key: str, num_partitions: int) -> None:
    units = key.encode("utf-16-le")
    hash_val = 0
    for i in range(0, len(units), 2):
        unit = int.from_bytes(units[i : i + 2], "little")
        hash_val = (hash_val * 31 + unit) & 0xFFFFFFFF
    result = hash_partition_key(key, num_partitions)
    assert result == hash_val % num_partitions
    assert 0 <= result < num_partitions
    assert hash_partition_key(key, num_partitions) == result

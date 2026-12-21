"""Tests for StreamTableEngine (LOG_COMPACT)."""

import string

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.stream_table_duality import StreamTableEngine


def test_materialize_table_folds_updates_and_tombstones() -> None:
    engine = StreamTableEngine()
    first = engine.append("user:1", "Alice v1", timestamp=100)
    engine.append("user:2", "Bob v1", timestamp=101)
    engine.append("user:1", "Alice v2", timestamp=102)
    engine.append("user:3", "Charlie v1", timestamp=103)
    tombstone = engine.append("user:2", None, timestamp=104)
    assert first.offset == 0
    assert tombstone.offset == 4

    table = engine.materialize_table()
    assert table == {"user:1": "Alice v2", "user:3": "Charlie v1"}
    assert "user:2" not in table


def test_compaction_preserves_table_and_drops_tombstones() -> None:
    engine = StreamTableEngine()
    engine.append("k1", "val1_a", timestamp=1)
    engine.append("k2", "val2_a", timestamp=2)
    engine.append("k3", "val3_a", timestamp=3)
    engine.append("k1", "val1_b", timestamp=4)
    engine.append("k2", "val2_b", timestamp=5)
    engine.append("k1", "val1_c", timestamp=6)
    engine.append("k3", None, timestamp=7)
    engine.append("k1", "val1_d", timestamp=8)
    engine.append("k4", "val4_a", timestamp=9)
    engine.append("k2", "val2_c", timestamp=10)

    raw_table = engine.materialize_table()
    compacted = engine.compact_log()
    assert [event.key for event in compacted] == ["k1", "k4", "k2"]
    assert [event.offset for event in compacted] == [7, 8, 9]
    assert [event.offset for event in compacted] == sorted(event.offset for event in compacted)
    assert [event.timestamp for event in compacted] == [8, 9, 10]

    rebuilt: dict[str, str] = {}
    for event in compacted:
        assert event.value is not None
        rebuilt[event.key] = event.value
    assert rebuilt == raw_table


def test_empty_log_and_latest_event_shadows_older_tombstone() -> None:
    engine = StreamTableEngine()
    assert engine.materialize_table() == {}
    assert engine.compact_log() == []

    event = engine.append("key", "revived", timestamp=42)
    assert event.offset == 0
    assert engine.compact_log() == [event]
    assert engine.materialize_table() == {"key": "revived"}


@settings(max_examples=120)
@given(
    events=st.lists(
        st.tuples(
            st.text(alphabet="abcd", min_size=1, max_size=3),
            st.one_of(st.none(), st.text(alphabet=string.ascii_uppercase, max_size=5)),
            st.integers(min_value=0, max_value=1000),
        ),
        min_size=0,
        max_size=60,
    )
)
def test_property_compacted_log_rebuilds_identical_table(
    events: list[tuple[str, str | None, int]],
) -> None:
    engine = StreamTableEngine()
    expected_latest: dict[str, tuple[int, str | None]] = {}
    for index, (key, value, timestamp) in enumerate(events):
        event = engine.append(key, value, timestamp=timestamp)
        assert event.offset == index
        assert event.timestamp == timestamp
        expected_latest[key] = (event.offset, value)

    raw_table = engine.materialize_table()
    compacted = engine.compact_log()

    assert [event.offset for event in compacted] == sorted(event.offset for event in compacted)
    assert len({event.key for event in compacted}) == len(compacted)
    assert all(event.value is not None for event in compacted)

    expected_compact = {
        key: (offset, value)
        for key, (offset, value) in expected_latest.items()
        if value is not None
    }
    assert {event.key: (event.offset, event.value) for event in compacted} == expected_compact

    rebuilt: dict[str, str] = {}
    for event in compacted:
        assert event.value is not None
        rebuilt[event.key] = event.value
    assert rebuilt == raw_table

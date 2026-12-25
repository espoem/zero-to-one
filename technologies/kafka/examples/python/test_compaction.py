from hypothesis import given
from hypothesis import strategies as st

from lib.compaction import CleaningOptions, KeyedRecord, compact_log

_KEYED: st.SearchStrategy[list[KeyedRecord]] = st.lists(
    st.builds(
        KeyedRecord,
        offset=st.just(0),
        key=st.sampled_from(["a", "b", "c"]),
        value=st.one_of(st.text(max_size=3), st.none()),
    ),
    max_size=20,
).map(
    lambda items: [
        KeyedRecord(offset=offset, key=item.key, value=item.value)
        for offset, item in enumerate(items)
    ]
)


def _final_state(records: list[KeyedRecord]) -> dict[str, str]:
    table: dict[str, str] = {}
    for record in records:
        if record.value is None:
            table.pop(record.key, None)
        else:
            table[record.key] = record.value
    return dict(sorted(table.items()))


@given(_KEYED, st.integers(min_value=0, max_value=20))
def test_compaction_preserves_the_final_state_the_order_and_the_active_segment(
    records: list[KeyedRecord], active_base_offset: int
) -> None:
    options = CleaningOptions(active_base_offset=active_base_offset, now=0, delete_retention_ms=10)
    once = compact_log(records, options)
    later = compact_log(
        once,
        CleaningOptions(active_base_offset=active_base_offset, now=10, delete_retention_ms=10),
    )
    for result in (once, later):
        assert _final_state(result) == _final_state(records)
        offsets = [record.offset for record in result]
        assert offsets == sorted(offsets)
        assert [r for r in result if r.offset >= active_base_offset] == [
            r for r in records if r.offset >= active_base_offset
        ]


def test_a_tombstone_survives_until_its_delete_horizon_and_then_disappears() -> None:
    records = [
        KeyedRecord(offset=0, key="a", value="1"),
        KeyedRecord(offset=1, key="a", value=None),
    ]

    def clean(input_records: list[KeyedRecord], now: int) -> list[KeyedRecord]:
        return compact_log(
            input_records,
            CleaningOptions(active_base_offset=2, now=now, delete_retention_ms=100),
        )

    first = clean(records, 1000)
    assert first == [KeyedRecord(offset=1, key="a", value=None, delete_horizon=1100)]
    assert len(clean(first, 1099)) == 1
    assert len(clean(first, 1100)) == 0

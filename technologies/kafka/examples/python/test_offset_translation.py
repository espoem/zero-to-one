from hypothesis import given
from hypothesis import strategies as st

from lib.offset_translation import OffsetSync, translate_offset


def test_the_translated_position_is_just_after_the_last_known_pair() -> None:
    syncs = [
        OffsetSync(source=0, target=0),
        OffsetSync(source=100, target=90),
    ]
    assert translate_offset(syncs, 100) == 90
    assert translate_offset(syncs, 180) == 91, "up to 79 records are read again"
    assert translate_offset(syncs[1:], 50) is None


# true: the record was copied; false: it was left out, for example a transaction marker.
@given(
    copied=st.lists(st.booleans(), min_size=1, max_size=60),
    committed=st.integers(min_value=0, max_value=60),
    every=st.integers(min_value=1, max_value=10),
)
def test_after_a_move_no_record_is_skipped_whatever_the_mirror_left_out(
    copied: list[bool],
    committed: int,
    every: int,
) -> None:
    target_of: dict[int, int] = {}
    for source, kept in enumerate(copied):
        if kept:
            target_of[source] = len(target_of)
    syncs = [
        OffsetSync(source=source, target=target)
        for index, (source, target) in enumerate(target_of.items())
        if index % every == 0
    ]
    position = translate_offset(syncs, committed)
    if position is None:
        return
    for source, target in target_of.items():
        if source >= committed:
            assert target >= position, f"record {source} is skipped"

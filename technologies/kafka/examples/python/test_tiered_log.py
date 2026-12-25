from collections.abc import Callable

from hypothesis import given
from hypothesis import strategies as st

from lib.tiered_log import TieredLog


def test_a_local_segment_stays_until_its_remote_copy_is_complete() -> None:
    log = TieredLog()
    log.roll(100)
    log.stable(100)
    log.start_copy()
    assert log.start_copy() is None, "one copy at a time"
    assert log.expire_local() is False, "the copy still runs"
    log.finish_copy()
    assert log.expire_local() is True
    assert log.source(50) == "remote"


def test_an_open_transaction_keeps_a_segment_on_the_local_disk() -> None:
    log = TieredLog()
    log.roll(100)
    log.stable(99)
    assert log.start_copy() is None
    assert log.expire_local() is False


def _roll(records: int) -> Callable[[TieredLog], None]:
    return lambda log: log.roll(records)


def _stable(offset: int) -> Callable[[TieredLog], None]:
    return lambda log: log.stable(offset)


def _start_copy(log: TieredLog) -> None:
    log.start_copy()


def _finish_copy(log: TieredLog) -> None:
    log.finish_copy()


def _expire_local(log: TieredLog) -> None:
    log.expire_local()


step_strategy: st.SearchStrategy[Callable[[TieredLog], None]] = st.one_of(
    st.integers(min_value=1, max_value=5).map(_roll),
    st.integers(min_value=0, max_value=50).map(_stable),
    st.just(_start_copy),
    st.just(_finish_copy),
    st.just(_expire_local),
)


@given(st.lists(step_strategy, max_size=40))
def test_every_offset_can_be_read_after_any_order_of_steps(
    steps: list[Callable[[TieredLog], None]],
) -> None:
    log = TieredLog()
    for run in steps:
        run(log)
        for offset in range(log.end):
            assert log.source(offset) != "nowhere"

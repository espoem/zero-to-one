import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.transactional_log import ReadResult, TransactionalLog


def _steps_strategy() -> st.SearchStrategy[list[tuple[str, int]]]:
    return st.lists(
        st.tuples(
            st.one_of(
                [st.just("append")]
                + [st.just("send") for _ in range(2)]
                + [st.just(action) for action in ("commit", "abort", "restart", "read")]
            ),
            st.sampled_from([1, 2]),
        ),
        max_size=60,
    )


def test_a_transaction_becomes_visible_as_a_whole_when_its_commit_marker_is_written() -> None:
    log = TransactionalLog()
    epoch = log.init(1)
    log.append_in_transaction(1, epoch, "a")
    log.append_in_transaction(1, epoch, "b")
    assert log.read_committed(0) == ReadResult(values=[], position=0)
    log.end(1, epoch, "commit")
    assert log.read_committed(0) == ReadResult(values=["a", "b"], position=3)


def test_aborted_records_stay_in_the_log_and_only_read_committed_skips_them() -> None:
    log = TransactionalLog()
    epoch = log.init(1)
    log.append_in_transaction(1, epoch, "a")
    log.end(1, epoch, "abort")
    log.append("b")
    assert log.read_uncommitted(0).values == ["a", "b"]
    assert log.read_committed(0) == ReadResult(values=["b"], position=3)


def test_an_open_transaction_holds_back_every_later_record_of_the_partition() -> None:
    log = TransactionalLog()
    epoch = log.init(1)
    log.append("before")
    log.append_in_transaction(1, epoch, "open")
    log.append("after")
    assert log.read_committed(0) == ReadResult(values=["before"], position=1)
    log.end(1, epoch, "abort")
    assert log.read_committed(1).values == ["after"]


def test_a_new_instance_aborts_the_open_transaction_and_fences_the_old_one() -> None:
    log = TransactionalLog()
    old = log.init(1)
    log.append_in_transaction(1, old, "a")
    current = log.init(1)
    with pytest.raises(ValueError, match="producer 1 is fenced"):
        log.append_in_transaction(1, old, "b")
    with pytest.raises(ValueError, match="producer 1 is fenced"):
        log.end(1, old, "commit")
    log.append_in_transaction(1, current, "c")
    log.end(1, current, "commit")
    assert log.read_committed(0).values == ["c"]


@given(_steps_strategy())
def test_a_read_committed_reader_gets_each_committed_record_exactly_once_and_in_order(
    steps: list[tuple[str, int]],
) -> None:
    log = TransactionalLog()
    epochs = {id: log.init(id) for id in (1, 2)}
    pending: dict[int, list[int]] = {1: [], 2: []}
    committed: list[int] = []
    seen: list[str] = []
    position = 0

    def read() -> None:
        nonlocal position
        result = log.read_committed(position)
        seen.extend(result.values)
        position = result.position

    for index, (action, id) in enumerate(steps):
        own = pending[id]
        if action == "append":
            log.append(str(index))
            committed.append(index)
        elif action == "send":
            log.append_in_transaction(id, epochs[id], str(index))
            own.append(index)
        elif action == "read":
            read()
        elif action == "restart":
            epochs[id] = log.init(id)
            own.clear()
        elif action == "commit" and own:
            log.end(id, epochs[id], "commit")
            committed.extend(own)
            own.clear()
        elif action == "abort" and own:
            log.end(id, epochs[id], "abort")
            own.clear()
    for id in (1, 2):
        log.init(id)
    read()
    assert seen == [str(index) for index in sorted(committed)]

from typing import Literal

from hypothesis import given
from hypothesis import strategies as st

from lib.counting_task import CountingTask

type Action = Literal["process", "commit", "restart"]
_ACTIONS: tuple[Action, ...] = ("process", "process", "commit", "restart")


def test_a_restart_neither_loses_nor_repeats_a_count() -> None:
    task = CountingTask(["Brno", "Praha", "Brno"])
    task.process()
    task.commit()
    task.process()
    task.process()
    assert task.count("Brno") == 2
    task.restart()
    assert task.offset == 1
    assert task.count("Brno") == 1
    while task.process():
        pass
    assert task.count("Brno") == 2
    assert task.count("Praha") == 1


@given(st.lists(st.sampled_from(("a", "b"))), st.lists(st.sampled_from(_ACTIONS)))
def test_the_state_always_matches_the_records_before_the_current_offset(
    records: list[str],
    actions: list[Action],
) -> None:
    task = CountingTask(records)
    for name in actions:
        if name == "process":
            task.process()
        elif name == "commit":
            task.commit()
        else:
            task.restart()
        done = records[: task.offset]
        for key in ("a", "b"):
            assert task.count(key) == done.count(key)

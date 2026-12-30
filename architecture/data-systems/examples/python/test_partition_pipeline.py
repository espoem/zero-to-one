"""Tests for the runs of a partitioned pipeline (RUN_PARTITION, BACKFILL)."""

from itertools import cycle

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.partition_pipeline import (
    Backfill,
    PartitionStore,
    PipelineTask,
    Rows,
    execute_run,
    order_tasks,
    run_backfill,
)


def passes(rows: Rows) -> bool:
    return all("bad" not in row for row in rows)


def step(name: str, *upstream: str) -> PipelineTask:
    return PipelineTask(name, upstream, lambda _, rows: [f"{row}>{name}" for row in rows])


ORDERS = PipelineTask("orders", (), lambda day, _: [f"{day}:a", f"{day}:b"])


def is_runnable(tasks: list[PipelineTask]) -> bool:
    """Reachability by brute force: a graph has a cycle if a task reaches itself."""
    upstream_of = {task.name: task.upstream for task in tasks}

    def reaches(source: str, target: str, depth: int) -> bool:
        return depth <= len(tasks) and any(
            name == target or reaches(name, target, depth + 1) for name in upstream_of[source]
        )

    return not any(reaches(task.name, task.name, 0) for task in tasks)


@st.composite
def graphs(draw: st.DrawFn) -> list[PipelineTask]:
    names = [f"t{index}" for index in range(draw(st.integers(1, 5)))]
    edges = st.lists(st.sampled_from(names), unique=True)
    return [step(name, *draw(edges)) for name in names]


def test_second_run_replaces_the_partition_and_changes_nothing() -> None:
    store = PartitionStore()
    execute_run(store, [ORDERS], passes, 1)
    execute_run(store, [ORDERS], passes, 1)
    assert store.read(1) == ("1:a", "1:b")


def test_failed_audit_leaves_the_published_partition_visible() -> None:
    store = PartitionStore()
    execute_run(store, [ORDERS], passes, 1)
    broken = PipelineTask("orders", (), lambda _, __: ["bad"])
    assert execute_run(store, [broken], passes, 1) == "audit-failed"
    assert store.read(1) == ("1:a", "1:b")


def test_staged_output_is_not_readable() -> None:
    store = PartitionStore()
    store.stage(1, ["1:a"])
    assert store.read(1) is None
    assert not store.publish(1, lambda _: False)
    assert store.read(1) is None


def test_retry_repeats_a_failed_computation_and_stops_after_the_last_attempt() -> None:
    failures = [1, 2]

    def flaky(_: int, __: Rows) -> list[str]:
        if failures:
            failures.pop()
            raise OSError("source is away")
        return ["a"]

    store = PartitionStore()
    tasks = [PipelineTask("orders", (), flaky)]
    assert execute_run(store, tasks, passes, 1, attempts=2) == "failed"
    assert store.read(1) is None
    assert execute_run(store, tasks, passes, 1, attempts=1) == "published"


@pytest.mark.parametrize("tasks", [[step("a", "b"), step("b", "a")], [step("a", "gone")]])
def test_cycle_and_unknown_upstream_task_are_refused(tasks: list[PipelineTask]) -> None:
    with pytest.raises(ValueError):
        order_tasks(tasks)


def test_repeated_task_name_is_refused() -> None:
    with pytest.raises(ValueError, match="unique"):
        order_tasks([step("a"), step("a")])


@pytest.mark.parametrize("attempts", [0, -1])
def test_run_with_fewer_than_one_attempt_is_refused(attempts: int) -> None:
    with pytest.raises(ValueError):
        execute_run(PartitionStore(), [ORDERS], passes, 1, attempts)


def test_pick_of_an_interval_that_is_not_running_is_refused() -> None:
    store = PartitionStore()
    backfill = Backfill(store, 1, 3, 2)
    with pytest.raises(ValueError, match="not running"):
        run_backfill(store, [ORDERS], passes, backfill, lambda _: 9)
    assert backfill.running() == ()


def test_error_releases_all_running_intervals() -> None:
    def broken(_: Rows) -> bool:
        raise OSError("audit is away")

    store = PartitionStore()
    with pytest.raises(OSError, match="audit is away"):
        run_backfill(store, [ORDERS], broken, Backfill(store, 1, 3, 2))
    assert [store.claim(1), store.claim(2)] == [True, True]


def test_backfill_skips_an_interval_that_another_run_holds() -> None:
    store = PartitionStore()
    store.claim(2)
    results = run_backfill(store, [ORDERS], passes, Backfill(store, 1, 4, 2))
    assert list(results) == [1, 3]
    assert store.read(2) is None


def test_list_of_running_intervals_is_a_copy() -> None:
    backfill = Backfill(PartitionStore(), 1, 3, 2)
    backfill.start()
    before = backfill.running()
    backfill.start()
    assert before == (1,)


def test_backfill_holds_at_most_its_limit_and_can_take_the_newest_first() -> None:
    backfill = Backfill(PartitionStore(), 1, 5, 2, newest_first=True)
    assert [backfill.start(), backfill.start(), backfill.start()] == [4, 3, None]
    backfill.finish(4)
    assert backfill.start() == 2


def test_two_backfills_never_run_the_same_interval_at_the_same_time() -> None:
    store = PartitionStore()
    first, second = Backfill(store, 1, 3, 1), Backfill(store, 1, 3, 1)
    assert [first.start(), second.start()] == [1, 2]


@given(graphs())
def test_graph_is_ordered_if_and_only_if_no_task_reaches_itself(tasks: list[PipelineTask]) -> None:
    if not is_runnable(tasks):
        with pytest.raises(ValueError):
            order_tasks(tasks)
        return
    done: set[str] = set()
    for task in order_tasks(tasks):
        assert done.issuperset(task.upstream)
        done.add(task.name)
    assert len(done) == len(tasks)


@given(
    days=st.integers(0, 6),
    limit=st.integers(1, 4),
    newest_first=st.booleans(),
    choices=st.lists(st.integers(0, 3), min_size=6, max_size=6),
    bad_days=st.sets(st.integers(0, 5)),
    old_days=st.sets(st.integers(0, 5)),
)
def test_two_backfills_in_any_order_give_the_state_of_one_run_per_interval(
    days: int,
    limit: int,
    newest_first: bool,
    choices: list[int],
    bad_days: set[int],
    old_days: set[int],
) -> None:
    load = PipelineTask("load", (), lambda day, _: ["bad" if day in bad_days else f"{day}"])
    tasks = [load, step("clean", "load")]
    store = PartitionStore()
    for day in old_days:
        store.stage(day, ["old"])
        store.publish(day, passes)
    turns = cycle(choices)

    def pick(running: tuple[int, ...]) -> int:
        assert len(running) <= limit
        return running[next(turns) % len(running)]

    for _ in range(2):
        run_backfill(store, tasks, passes, Backfill(store, 0, days, limit, newest_first), pick)
        for day in range(days):
            kept = ("old",) if day in old_days else None
            assert store.read(day) == (kept if day in bad_days else (f"{day}>clean",))

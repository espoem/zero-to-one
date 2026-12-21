"""Tests for queues and min stack markers."""

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.queues_and_min_stack import HeadIndexQueue


def test_head_index_queue_fifo_edge_cases_and_compaction() -> None:
    q: HeadIndexQueue[int] = HeadIndexQueue()
    assert q.length == 0
    assert len(q) == 0
    assert q.dequeue() is None
    q.enqueue(1)
    q.enqueue(2)
    assert q.length == 2
    assert q.dequeue() == 1
    assert q.dequeue() == 2
    assert q.dequeue() is None
    assert q.length == 0
    q.enqueue(3)
    assert q.dequeue() == 3

    q = HeadIndexQueue()
    for i in range(64):
        q.enqueue(i)
    for i in range(31):
        assert q.dequeue() == i
    assert q.moved == 0
    assert q.length == 33
    assert q.dequeue() == 31
    assert q.moved == 32
    assert q.length == 32
    assert [q.dequeue() for _ in range(32)] == list(range(32, 64))
    assert q.length == 0
    assert q.dequeue() is None


@settings(deadline=None, max_examples=120, database=None)
@given(st.lists(st.one_of(st.none(), st.integers()), max_size=600))
def test_head_index_queue_property_matches_model_and_bounds_copies(ops: list[int | None]) -> None:
    q: HeadIndexQueue[int] = HeadIndexQueue()
    model: list[int] = []
    dequeues = 0
    for op in ops:
        if op is None:
            dequeues += 1
            expected = model.pop(0) if model else None
            assert q.dequeue() == expected
        else:
            q.enqueue(op)
            model.append(op)
        assert q.length == len(model)
    assert q.moved <= dequeues

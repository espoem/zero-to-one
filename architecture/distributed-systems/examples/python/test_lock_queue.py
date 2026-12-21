"""Tests for Module 08 algorithm marker: FAIR_LOCK_ACQUIRE_RELEASE."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.lock_queue import AcquireResult, DistributedLockQueue


def test_lock_queue_fifo_single_wakeup() -> None:
    lock = DistributedLockQueue()
    l1 = lock.acquire("client_1")
    assert l1 == AcquireResult(True, 1)
    assert lock.current_holder == "client_1"

    l2 = lock.acquire("client_2")
    assert l2 == AcquireResult(False, 2)
    l3 = lock.acquire("client_3")
    assert l3 == AcquireResult(False, 3)

    woken: list[str] = []
    assert lock.watch_predecessor("client_2", lambda: woken.append("client_2")) is True
    assert lock.watch_predecessor("client_3", lambda: woken.append("client_3")) is True

    assert lock.release("client_1") is True
    assert woken == ["client_2"]
    assert lock.current_holder == "client_2"

    assert lock.release("client_2") is True
    assert woken == ["client_2", "client_3"]
    assert lock.current_holder == "client_3"

    assert lock.release("client_3") is True
    assert lock.current_holder is None
    assert lock.release("client_3") is False


def test_lock_queue_negative_and_edge_cases() -> None:
    lock = DistributedLockQueue()
    woken: list[str] = []
    assert lock.release("nobody") is False
    assert lock.current_holder is None
    assert lock.watch_predecessor("nobody", lambda: woken.append("x")) is False

    a = lock.acquire("a")
    assert a.seq == 1
    b = lock.acquire("b")
    assert b.seq == 2
    # Head cannot watch a predecessor, unknown client cannot watch.
    assert lock.watch_predecessor("a", lambda: woken.append("x")) is False
    assert lock.watch_predecessor("ghost", lambda: woken.append("x")) is False
    # Wrong releaser rejected even though queue non-empty.
    assert lock.release("b") is False
    assert lock.current_holder == "a"

    # Reacquire by current holder while at head returns immediate and queues duplicate.
    a2 = lock.acquire("a")
    assert a2 == AcquireResult(True, 3)
    assert lock.watch_predecessor("b", lambda: woken.append("b")) is True
    # Queue is [a, b, a]; b watches its predecessor a (queue[0]).
    assert lock.release("a") is True
    assert woken == ["b"]
    assert lock.current_holder == "b"
    assert lock.release("a") is False
    assert lock.release("b") is True
    assert lock.current_holder == "a"  # second "a" entry is now head
    assert lock.release("a") is True
    assert lock.current_holder is None
    assert lock.release("a") is False


def test_lock_queue_watch_overwrite_and_missing_predecessor() -> None:
    lock = DistributedLockQueue()
    lock.acquire("a")
    lock.acquire("b")
    lock.acquire("c")
    woken: list[str] = []
    assert lock.watch_predecessor("c", lambda: woken.append("first")) is True
    assert lock.watch_predecessor("c", lambda: woken.append("second")) is True
    assert lock.release("a") is True
    assert woken == []  # a wakes b if registered; no callback on b
    assert lock.release("b") is True
    assert woken == ["second"]  # overwritten callback only


@given(
    ops=st.lists(
        st.tuples(st.sampled_from(["acquire", "release"]), st.integers(0, 3)),
        max_size=40,
    )
)
@settings(max_examples=120, deadline=None)
def test_lock_queue_property_fifo_sequence(
    ops: list[tuple[str, int]],
) -> None:
    lock = DistributedLockQueue()
    model: list[str] = []
    seq = 0
    for kind, client_idx in ops:
        client = f"c{client_idx}"
        if kind == "acquire":
            seq += 1
            res = lock.acquire(client)
            model.append(client)
            assert res == AcquireResult(model[0] == client, seq)
            assert lock.current_holder == model[0]
        else:
            expected = bool(model) and model[0] == client
            assert lock.release(client) is expected
            if expected:
                model.pop(0)
            assert lock.current_holder == (model[0] if model else None)


@given(
    watch_flags=st.lists(st.booleans(), min_size=4, max_size=4),
    wrong_release_idx=st.integers(1, 4),
)
@settings(max_examples=50, deadline=None)
def test_lock_queue_property_only_successor_woken(
    watch_flags: list[bool], wrong_release_idx: int
) -> None:
    lock = DistributedLockQueue()
    clients = [f"c{i}" for i in range(5)]
    for c in clients:
        lock.acquire(c)
    woken: list[str] = []
    for i in range(1, 5):
        if watch_flags[i - 1]:
            current = clients[i]

            def callback(target: str = current) -> None:
                woken.append(target)

            assert lock.watch_predecessor(current, callback) is True

    wrong = clients[wrong_release_idx]
    assert lock.release(wrong) is False
    assert woken == []
    assert lock.current_holder == "c0"

    expected: list[str] = []
    for i in range(4):
        if watch_flags[i]:
            expected.append(clients[i + 1])
        assert lock.release(clients[i]) is True
        assert woken == expected
        assert lock.current_holder == clients[i + 1]
    assert lock.release("c4") is True
    assert lock.current_holder is None

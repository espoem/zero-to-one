"""Tests for Module 04 algorithm marker: WGL_CHECK."""

from __future__ import annotations

from itertools import permutations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.linearizability_checker import (
    Operation,
    OpType,
    RegisterModel,
    StepResult,
    check_linearizability,
)


def _bruteforce(history: list[Operation], initial_val: int) -> bool:
    """Independent oracle: try every permutation respecting real-time precedence."""
    for perm in permutations(history):
        valid_real_time = True
        for i in range(len(perm)):
            for j in range(i + 1, len(perm)):
                # perm[j] completed before perm[i] started => order is illegal.
                if perm[j].res < perm[i].inv:
                    valid_real_time = False
                    break
            if not valid_real_time:
                break
        if not valid_real_time:
            continue
        state = initial_val
        valid = True
        for op in perm:
            step = RegisterModel.step(state, op)
            if not step.valid:
                valid = False
                break
            state = step.next_state
        if valid:
            return True
    return False


def test_wgl_valid_concurrent_history() -> None:
    history = [
        Operation(1, "write", 100, 1, 10),
        Operation(2, "read", 100, 5, 15),
        Operation(3, "read", 100, 12, 20),
    ]
    assert check_linearizability(history, 0) is True


def test_wgl_rejects_stale_read_after_completed_write() -> None:
    history = [
        Operation(1, "write", 100, 1, 10),
        Operation(2, "read", 0, 12, 18),
    ]
    assert check_linearizability(history, 0) is False


def test_wgl_rejects_new_then_old_anomaly() -> None:
    history = [
        Operation(1, "write", 1, 1, 20),
        Operation(2, "read", 1, 5, 10),
        Operation(3, "read", 0, 12, 15),
    ]
    assert check_linearizability(history, 0) is False


def test_wgl_edges_and_negative_cases() -> None:
    assert check_linearizability([], 0) is True
    assert check_linearizability([], 7) is True
    assert (
        check_linearizability(
            [Operation(1, "write", -5, 0, 1), Operation(2, "write", 9, 2, 3)], 100
        )
        is True
    )
    assert check_linearizability([Operation(1, "read", 0, 1, 2)], 0) is True
    assert check_linearizability([Operation(1, "read", 0, 1, 2)], 1) is False
    assert (
        check_linearizability([Operation(1, "write", 3, 1, 4), Operation(2, "read", 3, 4, 5)], 0)
        is True
    )
    # Touching invocation/response endpoints are treated as concurrent (<=).
    assert (
        check_linearizability([Operation(1, "write", 1, 1, 10), Operation(2, "read", 0, 10, 20)], 0)
        is True
    )
    # Two writes with same invocation order remain linearizable either way.
    assert (
        check_linearizability([Operation(1, "write", 1, 1, 10), Operation(2, "write", 2, 1, 10)], 0)
        is True
    )
    # Invalid operation type is rejected by the model step.
    bad = Operation(1, "read", 0, 1, 2)
    object.__setattr__(bad, "type", "invalid")
    assert RegisterModel.step(0, bad) == StepResult(valid=False, next_state=0)
    assert RegisterModel.step(5, Operation(1, "read", 5, 0, 1)) == StepResult(True, 5)


@given(
    initial=st.integers(-1, 2),
    raw_ops=st.lists(
        st.tuples(st.booleans(), st.integers(-1, 2), st.integers(0, 8), st.integers(0, 4)),
        max_size=5,
    ),
)
@settings(max_examples=120, deadline=None)
def test_wgl_property_matches_bruteforce_oracle(
    initial: int, raw_ops: list[tuple[bool, int, int, int]]
) -> None:
    history: list[Operation] = []
    for idx, (is_write, val, inv, dur) in enumerate(raw_ops, start=1):
        op_type: OpType = "write" if is_write else "read"
        history.append(Operation(idx, op_type, val, inv, inv + dur))
    assert check_linearizability(history, initial) == _bruteforce(history, initial)


@given(
    writes=st.lists(st.integers(-3, 3), max_size=5),
    reads=st.lists(st.integers(-3, 3), max_size=5),
)
@settings(max_examples=80, deadline=None)
def test_wgl_property_sequential_histories_always_linearizable(
    writes: list[int], reads: list[int]
) -> None:
    history: list[Operation] = []
    state = 0
    t = 0
    op_id = 1
    if writes:
        for w in writes:
            history.append(Operation(op_id, "write", w, t, t + 1))
            op_id += 1
            t += 2
            state = w
    for r in reads:
        history.append(Operation(op_id, "read", r, t, t + 1))
        op_id += 1
        t += 2
    expected = all(r == state for r in reads)
    assert check_linearizability(history, 0) is expected

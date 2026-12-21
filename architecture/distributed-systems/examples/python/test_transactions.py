"""Tests for Module 09 algorithm markers: TWO_PHASE_COMMIT and SAGA_EXECUTE."""

from __future__ import annotations

from dataclasses import dataclass

import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.transactions import (
    ParticipantState,
    SagaOrchestrator,
    SagaResult,
    SagaStep,
    TwoPhaseParticipant,
)


def _state(participant: TwoPhaseParticipant) -> str:
    return participant.state


def test_two_phase_commit_happy_commit() -> None:
    p1 = TwoPhaseParticipant()
    p2 = TwoPhaseParticipant()
    assert _state(p1) == "INIT"
    assert p1.prepare("account_A", True) is True
    assert p2.prepare("account_B", True) is True
    assert _state(p1) == "PREPARED"
    assert _state(p2) == "PREPARED"
    assert p1.held_lock == "account_A"
    assert p2.held_lock == "account_B"
    p1.commit()
    p2.commit()
    assert _state(p1) == "COMMITTED"
    assert _state(p2) == "COMMITTED"
    assert p1.held_lock is None
    assert p2.held_lock is None


def test_two_phase_commit_crash_during_prepared_holds_locks() -> None:
    p1 = TwoPhaseParticipant()
    p2 = TwoPhaseParticipant()
    assert p1.prepare("row_100") is True
    assert p2.prepare("row_200") is True
    # Coordinator crash: participants stay PREPARED with locks held.
    assert _state(p1) == "PREPARED"
    assert _state(p2) == "PREPARED"
    assert p1.held_lock == "row_100"
    assert p2.held_lock == "row_200"


def test_two_phase_commit_abort_path_and_negative_cases() -> None:
    p1 = TwoPhaseParticipant()
    p2 = TwoPhaseParticipant()
    assert p1.prepare("r1") is True
    assert p2.prepare("r2", can_commit=False) is False
    assert _state(p2) == "ABORTED"
    assert p2.held_lock is None
    p1.abort()
    assert _state(p1) == "ABORTED"
    assert p1.held_lock is None

    unprepared = TwoPhaseParticipant()
    with pytest.raises(RuntimeError, match="Cannot commit un-prepared participant"):
        unprepared.commit()
    with pytest.raises(RuntimeError):
        p1.commit()  # aborted participant cannot commit
    p3 = TwoPhaseParticipant()
    p3.prepare("lock")
    p3.commit()
    with pytest.raises(RuntimeError):
        p3.commit()  # double commit rejected

    # Quirk of baseline: a failed prepare does not clear a previously held lock.
    quirk = TwoPhaseParticipant()
    assert quirk.prepare("resource") is True
    assert quirk.prepare("other", can_commit=False) is False
    assert _state(quirk) == "ABORTED"
    assert quirk.held_lock == "resource"
    quirk.abort()
    assert quirk.held_lock is None


@dataclass
class OrderContext:
    order_created: bool = False
    payment_charged: int = 0
    inventory_reserved: bool = False


def test_saga_rolls_back_applied_prefix_in_reverse_order() -> None:
    ctx = OrderContext()
    compensation_order: list[str] = []

    def forward_order(c: OrderContext) -> bool:
        c.order_created = True
        return True

    def forward_payment(c: OrderContext) -> bool:
        c.payment_charged = 100
        return True

    def forward_inventory(_c: OrderContext) -> bool:
        return False

    def comp_order(c: OrderContext) -> None:
        compensation_order.append("order")
        c.order_created = False

    def comp_payment(c: OrderContext) -> None:
        compensation_order.append("payment")
        c.payment_charged = 0

    steps = [
        SagaStep("CreateOrder", forward_order, comp_order),
        SagaStep("ChargePayment", forward_payment, comp_payment),
        SagaStep("ReserveInventory", forward_inventory, lambda _c: None),
    ]
    saga = SagaOrchestrator[OrderContext]()
    res = saga.execute(ctx, steps)
    assert res == SagaResult(success=False, rolled_back=True)
    assert compensation_order == ["payment", "order"]
    assert ctx.order_created is False
    assert ctx.payment_charged == 0


def test_saga_edges() -> None:
    def make_steps(flags: list[bool]) -> list[SagaStep[list[str]]]:
        steps: list[SagaStep[list[str]]] = []
        for i, ok in enumerate(flags):

            def forward(state: list[str], idx: int = i, ok_flag: bool = ok) -> bool:
                state.append(f"f{idx}")
                return ok_flag

            def comp(state: list[str], idx: int = i) -> None:
                state.append(f"c{idx}")

            steps.append(SagaStep(f"s{i}", forward, comp))
        return steps

    # Empty step list succeeds without rollback.
    state: list[str] = []
    saga = SagaOrchestrator[list[str]]()
    assert saga.execute(state, []) == SagaResult(True, False)
    assert state == []

    # Failure on the first step triggers no compensation callbacks.
    saga1 = SagaOrchestrator[list[str]]()
    assert saga1.execute(state, make_steps([False, True])) == SagaResult(False, True)
    assert state == ["f0"]

    # Failure on last step compensates all previous steps in reverse.
    state2: list[str] = []
    saga2 = SagaOrchestrator[list[str]]()
    assert saga2.execute(state2, make_steps([True, True, False])) == SagaResult(False, True)
    assert state2 == ["f0", "f1", "f2", "c1", "c0"]

    # Successful execution applies all forward steps and no compensations.
    state3: list[str] = []
    saga3 = SagaOrchestrator[list[str]]()
    assert saga3.execute(state3, make_steps([True, True])) == SagaResult(True, False)
    assert state3 == ["f0", "f1"]

    # Baseline quirk: executed steps persist on the orchestrator instance, so a
    # later failure compensates steps from the earlier successful call too.
    state4: list[str] = []
    persistence = SagaOrchestrator[list[str]]()
    assert persistence.execute(state4, make_steps([True])) == SagaResult(True, False)
    assert persistence.execute(state4, make_steps([False])) == SagaResult(False, True)
    assert state4 == ["f0", "f0", "c0"]


@given(
    ops=st.lists(
        st.tuples(
            st.sampled_from(["prepare", "commit", "abort"]),
            st.booleans(),
            st.sampled_from(["r1", "r2", "r3"]),
        ),
        max_size=25,
    )
)
@settings(max_examples=120, deadline=None)
def test_2pc_participant_state_machine_property(
    ops: list[tuple[str, bool, str]],
) -> None:
    participant = TwoPhaseParticipant()
    model_state: ParticipantState = "INIT"
    model_lock: str | None = None
    for kind, can_commit, resource in ops:
        if kind == "prepare":
            got = participant.prepare(resource, can_commit)
            if can_commit:
                assert got is True
                model_state = "PREPARED"
                model_lock = resource
            else:
                assert got is False
                model_state = "ABORTED"
        elif kind == "commit":
            if model_state != "PREPARED":
                with pytest.raises(RuntimeError):
                    participant.commit()
            else:
                participant.commit()
                model_state = "COMMITTED"
                model_lock = None
        else:
            participant.abort()
            model_state = "ABORTED"
            model_lock = None
        assert _state(participant) == model_state
        assert participant.held_lock == model_lock


@given(flags=st.lists(st.booleans(), max_size=10))
@settings(max_examples=120, deadline=None)
def test_saga_property_compensates_exact_prefix_reverse(
    flags: list[bool],
) -> None:
    log: list[str] = []
    steps: list[SagaStep[list[str]]] = []
    for i, ok_flag in enumerate(flags):

        def forward(state: list[str], idx: int = i, ok: bool = ok_flag) -> bool:
            state.append(f"f{idx}")
            return ok

        def comp(state: list[str], idx: int = i) -> None:
            state.append(f"c{idx}")

        steps.append(SagaStep(f"s{i}", forward, comp))

    saga = SagaOrchestrator[list[str]]()
    result = saga.execute(log, steps)

    expected: list[str] = []
    first_failure: int | None = None
    for i, ok_flag in enumerate(flags):
        expected.append(f"f{i}")
        if not ok_flag:
            first_failure = i
            break
    if first_failure is not None:
        for i in range(first_failure - 1, -1, -1):
            expected.append(f"c{i}")
        assert result == SagaResult(False, True)
    else:
        assert result == SagaResult(True, False)
    assert log == expected

"""Tests for the outbox."""

from hypothesis import given
from hypothesis import strategies as st

from lib.outbox import Consumer, OutboxRow, claim, consume, settle

ACCIDENTS = st.sampled_from(("crash before delivery", "crash after delivery", "refused"))


@given(st.lists(st.lists(ACCIDENTS, max_size=6), max_size=5))
def test_with_any_accidents_each_message_has_exactly_one_effect(plans: list[list[str]]) -> None:
    consumer = Consumer()
    now = 0
    for message, plan in enumerate(plans):
        row = OutboxRow()
        for accident in plan:
            mine = claim(row, now, 3)
            assert mine is not None
            row = mine
            if accident == "crash after delivery":
                consumer = consume(consumer, message)
            if accident == "refused":
                row = settle(row, mine.token, delivered=False)
            else:
                assert claim(row, now + 2, 3) is None
                now += 3  # the lease ends
        last = claim(row, now, 3)
        assert last is not None
        consumer = consume(consumer, message)
        assert settle(last, last.token, delivered=True).state == "done"
    assert consumer.effects == len(plans)


def test_a_late_report_changes_nothing() -> None:
    first = claim(OutboxRow(), 0, 3)
    assert first is not None
    second = claim(first, 3, 3)
    assert second is not None
    assert settle(second, first.token, delivered=False) == second

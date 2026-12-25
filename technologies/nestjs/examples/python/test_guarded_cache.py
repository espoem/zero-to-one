"""Tests for the guarded cache."""

from hypothesis import given
from hypothesis import strategies as st

from lib.guarded_cache import Slot

ACTIONS = st.lists(st.sampled_from(("look", "store", "fail", "change")), max_size=60)


def test_a_load_that_began_before_a_change_does_not_store_the_old_value() -> None:
    slot, _ = Slot().look()
    assert slot.invalidate().store(slot.version, 1).value is None


@given(ACTIONS)
def test_after_a_change_the_cache_never_shows_an_older_value(actions: list[str]) -> None:
    database = 1
    slot = Slot()
    loads: list[tuple[int, int]] = []
    for action in actions:
        if action == "look":
            slot, answer = slot.look()
            if answer == "load":
                loads.append((slot.version, database))
        elif action == "change":
            database += 1
            slot = slot.invalidate()
        elif loads:
            version, value = loads.pop(0)
            slot = slot.store(version, value if action == "store" else None)
        assert slot.value in (None, database)
        assert sum(version == slot.version for version, _ in loads) <= 1

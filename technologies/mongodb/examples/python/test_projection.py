"""Tests for a copy that follows the changes of a collection."""

from collections.abc import Sequence

from hypothesis import given
from hypothesis import strategies as st

from lib.projection import Change, Projection


def replay(log: Sequence[Change]) -> dict[str, int]:
    """The state of the collection after the changes."""
    return {key: value for key, value in dict(log).items() if value is not None}


def catch_up(projection: Projection, log: Sequence[Change]) -> None:
    while not projection.is_current(log):
        projection.receive(log)
        projection.apply()


def test_a_crash_before_the_token_repeats_the_change_without_harm() -> None:
    log = [Change("a", 1), Change("a", 2)]
    projection = Projection()
    catch_up(projection, log)
    projection.crash()
    assert not projection.is_current(log)
    catch_up(projection, log)
    assert projection.documents == {"a": 2}


def test_the_token_never_counts_a_change_that_is_only_received() -> None:
    log = [Change("a", 1)]
    projection = Projection()
    projection.receive(log)
    projection.save()
    projection.crash()
    catch_up(projection, log)
    assert projection.documents == {"a": 1}


def test_changes_during_the_first_load_are_not_lost() -> None:
    log = [Change("a", 1)]
    projection = Projection()
    projection.begin(len(log))
    read = replay(log)
    log.append(Change("b", 2))
    projection.load(read)
    catch_up(projection, log)
    assert projection.documents == {"a": 1, "b": 2}


def test_a_crash_during_the_first_copy_means_that_it_must_begin_again() -> None:
    log = [Change("a", 1)]
    projection = Projection()
    projection.begin(len(log))
    projection.crash()
    assert not projection.has_token
    projection.begin(len(log))
    projection.load(replay(log))
    projection.save()
    projection.crash()
    assert projection.has_token
    assert projection.documents == {"a": 1}


CHANGES = st.builds(Change, st.sampled_from("abc"), st.none() | st.integers(0, 9))
STEPS = CHANGES | st.sampled_from(["receive", "apply", "save", "crash"])


@given(st.lists(STEPS))
def test_after_all_changes_the_copy_equals_the_collection(steps: list[Change | str]) -> None:
    log: list[Change] = []
    projection = Projection()
    for step in steps:
        match step:
            case Change():
                log.append(step)
            case "receive":
                projection.receive(log)
            case "apply":
                projection.apply()
            case "save":
                projection.save()
            case "crash":
                projection.crash()
    catch_up(projection, log)
    assert projection.documents == replay(log)

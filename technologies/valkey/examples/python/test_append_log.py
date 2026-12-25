from hypothesis import given
from hypothesis import strategies as st

from lib.append_log import AppendLog


def test_a_power_failure_loses_what_was_not_synced() -> None:
    log = AppendLog()
    log.add("n", 1)
    log.sync()
    log.add("n", 1)
    log.crash()
    assert log.get("n") == 1


def test_changes_during_a_rewrite_are_kept_and_the_log_is_short() -> None:
    log = AppendLog()
    for _ in range(100):
        log.add("n", 1)
    log.start_rewrite()
    log.add("n", 1)
    log.sync()
    log.finish_rewrite()
    assert log.entries == 1
    log.crash()
    assert log.get("n") == 101


@given(st.lists(st.sampled_from(["add", "sync", "start", "finish", "crash"]), max_size=60))
def test_after_a_crash_the_log_has_exactly_the_synced_changes(steps: list[str]) -> None:
    log = AppendLog()
    synced = 0
    for kind in steps:
        match kind:
            case "add":
                log.add("n", 1)
            case "sync":
                log.sync()
                synced = log.get("n")
            case "start":
                log.start_rewrite()
                synced = log.get("n")
            case "finish":
                log.finish_rewrite()
            case _:
                log.crash()
                assert log.get("n") == synced

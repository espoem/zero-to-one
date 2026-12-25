"""Tests for the upgrade of a replica set."""

from lib.rolling_upgrade import RollingUpgrade


def upgraded(count: int) -> RollingUpgrade:
    set_ = RollingUpgrade(3, 8)
    for id_ in range(count):
        assert set_.stop(id_)
        assert set_.start(id_, 9)
    return set_


def test_a_second_member_cannot_stop_while_the_first_one_is_down() -> None:
    set_ = RollingUpgrade(3, 8)
    assert set_.stop(0)
    assert not set_.stop(1)


def test_the_new_format_must_wait_for_the_last_member() -> None:
    assert not upgraded(2).set_format(9)
    assert upgraded(3).set_format(9)


def test_a_stopped_member_with_the_old_version_also_blocks_the_new_format() -> None:
    set_ = upgraded(2)
    assert set_.stop(2)
    assert not set_.set_format(9)


def test_the_way_back_is_open_until_the_format_changes() -> None:
    set_ = upgraded(3)
    assert set_.stop(0)
    assert set_.start(0, 8)
    set_ = upgraded(3)
    assert set_.set_format(9)
    assert set_.stop(0)
    assert not set_.start(0, 8)

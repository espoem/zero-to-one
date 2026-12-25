"""Tests for the batches of a rolling update, also against real Ansible."""

import json

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.ansible_lab import AnsibleLab
from lib.rolling_update import batch_stops, rolling_batches, rolling_update
from test_08_execution import ROLLOUT, updated

hosts = st.integers(1, 30).map(lambda count: [f"web{index}" for index in range(1, count + 1)])
sizes = st.lists(
    st.integers(1, 12) | st.integers(1, 100).map(lambda share: f"{share}%"), max_size=4
)


@given(hosts, sizes)
def test_the_batches_hold_each_host_once_and_in_order(
    all_hosts: list[str], serial: list[int | str]
) -> None:
    batches = rolling_batches(all_hosts, serial)
    assert [host for batch in batches for host in batch] == all_hosts
    assert all(batches)


@given(hosts, sizes, st.integers(0, 100), st.data())
def test_after_a_bad_batch_no_later_host_is_changed(
    all_hosts: list[str], serial: list[int | str], limit: int, data: st.DataObject
) -> None:
    bad = data.draw(st.sets(st.sampled_from(all_hosts)))
    batches = rolling_batches(all_hosts, serial)
    changed = rolling_update(batches, limit, bad)
    for batch, following in zip(batches, batches[1:], strict=False):
        if batch_stops(len(bad & set(batch)), len(batch), limit):
            assert not set(following) & set(changed)
            break
    else:
        assert changed == all_hosts


@pytest.mark.parametrize(
    ("serial", "limit", "bad", "count"),
    [
        ([2], 50, ["web2", "web3"], 6),
        ([2], 100, ["web1", "web2"], 4),
        ([1, "50%"], 0, [], 7),
        ([1, 2, 3], 20, ["web1"], 6),
        ([3], 33, ["web4"], 9),
    ],
)
def test_the_algorithm_changes_the_same_hosts_as_ansible(
    lab: AnsibleLab, serial: list[int | str], limit: int, bad: list[str], count: int
) -> None:
    names = [f"web{index}" for index in range(1, count + 1)]
    lab.hosts(*names)
    lab.play(ROLLOUT.format(serial=json.dumps(serial), limit=limit), "-e", json.dumps({"bad": bad}))
    assert updated(lab) == rolling_update(rolling_batches(names, serial), limit, bad)

from hypothesis import given
from hypothesis import strategies as st

from lib.replication import ReplicatedLog


def pair(backlog: int = 10) -> tuple[ReplicatedLog, ReplicatedLog]:
    primary = ReplicatedLog("h1", backlog)
    replica = ReplicatedLog("none", backlog)
    assert replica.sync_from(primary) == "full"
    return primary, replica


def test_a_short_interruption_needs_only_the_missing_part() -> None:
    primary, replica = pair(3)
    for value in "abc":
        primary.write(value)
    assert replica.sync_from(primary) == "partial"
    for value in "defg":
        primary.write(value)
    assert replica.sync_from(primary) == "full", "the backlog holds only three"
    assert replica.data == primary.data


def test_a_failover_loses_writes_that_the_replica_has_not_received() -> None:
    old, replica = pair()
    old.write("sent")
    replica.sync_from(old)
    old.write("confirmed, but not sent")
    replica.promote("h2")
    assert replica.data == ["sent"]
    assert old.sync_from(replica) == "full", "the old primary knows more than the new one"
    assert old.data == ["sent"]


def test_after_a_failover_the_other_replicas_do_not_need_a_full_copy() -> None:
    old, first = pair()
    second = ReplicatedLog("none", 10)
    second.sync_from(old)
    old.write("a")
    first.sync_from(old)
    first.promote("h2")
    first.write("b")
    assert second.sync_from(first) == "partial"
    assert second.data == ["a", "b"]


steps = st.lists(
    st.tuples(
        st.sampled_from(["write", "sync", "promote"]), st.integers(0, 2), st.integers(0, 2)
    ).filter(lambda step: step[1] != step[2]),
    max_size=40,
)


@given(steps, st.integers(0, 4))
def test_after_a_sync_both_servers_have_the_same_data_whatever_happened_before(
    actions: list[tuple[str, int, int]], backlog: int
) -> None:
    nodes = [ReplicatedLog("h0", backlog) for _ in range(3)]
    for i, (kind, node, other) in enumerate(actions, start=1):
        server, source = nodes[node], nodes[other]
        if kind == "sync":
            server.sync_from(source)
            assert server.data == source.data
        else:
            # Only a primary accepts writes, and each new primary starts a new history.
            server.promote(f"h{i}")
            if kind == "write":
                server.write(f"w{i}")

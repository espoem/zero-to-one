"""Tests for QuorumCluster and read repair (QUORUM_READ_REPAIR)."""

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.replication_quorum import QuorumCluster, ReplicaNode


def test_write_and_read_quorum_overlap_observes_latest() -> None:
    cluster = QuorumCluster(5)
    assert cluster.write_quorum("x", "v1", 1, 5) is True
    assert cluster.write_quorum("x", "v2", 2, 3, [0, 1, 2]) is True

    result = cluster.read_quorum("x", 3, [2, 3, 4])
    assert result is not None
    assert result.value == "v2"
    assert result.version == 2
    assert all(cluster.nodes[i].read("x") is not None for i in range(5))
    assert cluster.nodes[3].read("x") == result
    assert cluster.nodes[4].read("x") == result


def test_read_repair_and_stale_reads_without_quorum_overlap() -> None:
    cluster = QuorumCluster(3)
    cluster.write_quorum("counter", "initial", 1, 3)
    cluster.write_quorum("counter", "updated", 2, 2, [0, 1])

    stale = cluster.nodes[2].read("counter")
    assert stale is not None and stale.version == 1
    repaired = cluster.read_quorum("counter", 2, [1, 2], True)
    assert repaired is not None
    assert repaired.value == "updated"
    latest = cluster.nodes[2].read("counter")
    assert latest is not None and latest.version == 2 and latest.value == "updated"

    cluster3 = QuorumCluster(5)
    cluster3.write_quorum("stock", "v1", 1, 5)
    cluster3.write_quorum("stock", "v2", 2, 2, [0, 1])
    stale_read = cluster3.read_quorum("stock", 2, [3, 4], False)
    assert stale_read is not None
    assert stale_read.value == "v1"
    assert stale_read.version == 1

    cluster3.write_quorum("stock", "v2", 2, 2, [0, 1])
    no_repair = cluster3.read_quorum("stock", 2, [0, 3], False)
    assert no_repair is not None and no_repair.version == 2
    node3 = cluster3.nodes[3].read("stock")
    assert node3 is not None and node3.version == 1


def test_quorum_failures_older_writes_and_missing_keys() -> None:
    cluster = QuorumCluster(3)
    assert cluster.write_quorum("k", "v1", 2, 2, [0, 1]) is True
    assert cluster.write_quorum("k", "old", 1, 2, [0, 1]) is False
    assert cluster.write_quorum("k", "v2", 2, 1, [0]) is True
    first = cluster.nodes[0].read("k")
    assert first is not None and first.value == "v2" and first.version == 2

    assert cluster.write_quorum("q", "x", 1, 3, [0, 1]) is False
    try:
        cluster.read_quorum("q", 2, [0])
    except RuntimeError as exc:
        assert "Read quorum failed" in str(exc)
        assert "required 2" in str(exc)
    else:
        raise AssertionError("expected read quorum failure")

    assert cluster.nodes[0].write("k", "equal", 2) is True
    assert cluster.read_quorum("missing", 2, [0, 1]) is None

    node = ReplicaNode(9)
    assert node.read("k") is None


@settings(max_examples=80)
@given(
    n=st.integers(min_value=3, max_value=5),
    w=st.integers(min_value=1, max_value=5),
    r=st.integers(min_value=1, max_value=5),
    targets=st.sets(st.integers(min_value=0, max_value=4), min_size=1, max_size=5),
    read_nodes=st.sets(st.integers(min_value=0, max_value=4), min_size=1, max_size=5),
)
def test_property_overlapping_quorums_return_highest_version(
    n: int,
    w: int,
    r: int,
    targets: set[int],
    read_nodes: set[int],
) -> None:
    valid_targets = sorted(node for node in targets if node < n)
    valid_reads = sorted(node for node in read_nodes if node < n)
    if w > n or r > n or w + r <= n:
        return
    if len(valid_targets) < w or len(valid_reads) < r:
        return

    cluster = QuorumCluster(n)
    latest_version = 0
    for version in range(1, 5):
        chosen_targets = valid_targets[: w + (version % (len(valid_targets) - w + 1))]
        assert cluster.write_quorum("key", f"v{version}", version, w, chosen_targets)
        latest_version = version

    read_set = valid_reads[:r]
    result = cluster.read_quorum("key", r, read_set, True)
    assert result is not None
    assert result.version == latest_version
    assert result.value == f"v{latest_version}"
    for node_id in read_set:
        record = cluster.nodes[node_id].read("key")
        assert record is not None
        assert record.version == latest_version
        assert record.value == f"v{latest_version}"

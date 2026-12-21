"""Tests for Module 11 algorithm marker: OR_SET_MERGE (and G-Counter)."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.crdts import GCounter, ORSet


def _counter_from_counts(counts: dict[str, int]) -> GCounter:
    c = GCounter("placeholder")
    for node, total in counts.items():
        c.node_id = node
        c.inc(total)
    return c


def _snapshot(s: ORSet[str]) -> tuple[dict[str, frozenset[str]], frozenset[str]]:
    return (
        {k: frozenset(v) for k, v in s.add_set.items()},
        frozenset(s.tombstone_set),
    )


def test_gcounter_merge_commutative_idempotent() -> None:
    n1 = GCounter("node1")
    n2 = GCounter("node2")
    n1.inc(5)
    n2.inc(3)
    m1 = GCounter.merge(n1, n2)
    m2 = GCounter.merge(n2, n1)
    assert m1.value() == 8
    assert m2.value() == 8
    assert m1.counts == m2.counts == {"node1": 5, "node2": 3}
    m_idem = GCounter.merge(m1, m1)
    assert m_idem.value() == 8
    assert m_idem.node_id == "merged"
    # Same node id merges by maximum, not sum.
    a = GCounter("same")
    b = GCounter("same")
    a.inc(5)
    b.inc(3)
    assert GCounter.merge(a, b).value() == 5


def test_orset_add_wins_concurrent_add_remove() -> None:
    s1: ORSet[str] = ORSet()
    s2: ORSet[str] = ORSet()
    s1.add("apple", "tag_1")
    s2.merge(s1)
    assert s2.has("apple") is True
    s1.remove("apple")
    s2.add("apple", "tag_2")
    s1.merge(s2)
    s2.merge(s1)
    assert s1.has("apple") is True
    assert s2.has("apple") is True


def test_orset_edges_and_negative_cases() -> None:
    s: ORSet[str] = ORSet()
    assert s.has("missing") is False
    s.remove("missing")  # no-op
    s.add("x", "t1")
    s.add("x", "t1")  # duplicate tag idempotent
    assert s.add_set["x"] == {"t1"}
    s.remove("x")
    assert s.has("x") is False
    assert s.tombstone_set == {"t1"}
    # Re-adding an already tombstoned tag does not resurrect the element.
    s.add("x", "t1")
    assert s.has("x") is False
    # A fresh tag does resurrect it (add-wins).
    s.add("x", "t2")
    assert s.has("x") is True
    s.remove("x")
    assert s.has("x") is False

    # Merge propagates tombstones and merges add tags; source is untouched.
    a: ORSet[str] = ORSet()
    b: ORSet[str] = ORSet()
    a.add("y", "t1")
    b.add("y", "t2")
    b.remove("y")  # tombstones only b's observed tag t2
    a.merge(b)
    assert a.has("y") is True  # t1 survives
    assert a.tombstone_set == {"t2"}
    assert b.add_set["y"] == {"t2"}
    assert b.tombstone_set == {"t2"}
    b.merge(a)
    assert b.has("y") is True
    # Global tag tombstone semantics: removing tag shared by another element.
    g: ORSet[str] = ORSet()
    g.add("one", "shared")
    g.add("two", "shared")
    g.remove("one")
    assert g.has("one") is False
    assert g.has("two") is False


@given(
    a_counts=st.dictionaries(
        st.sampled_from(["A", "B", "C", "D"]), st.integers(0, 100), max_size=4
    ),
    b_counts=st.dictionaries(
        st.sampled_from(["A", "B", "C", "D"]), st.integers(0, 100), max_size=4
    ),
    c_counts=st.dictionaries(
        st.sampled_from(["A", "B", "C", "D"]), st.integers(0, 100), max_size=4
    ),
)
@settings(max_examples=120, deadline=None)
def test_gcounter_property_commutative_associative_idempotent(
    a_counts: dict[str, int],
    b_counts: dict[str, int],
    c_counts: dict[str, int],
) -> None:
    a = _counter_from_counts(a_counts)
    b = _counter_from_counts(b_counts)
    c = _counter_from_counts(c_counts)
    ab = GCounter.merge(a, b)
    ba = GCounter.merge(b, a)
    assert ab.counts == ba.counts
    assert GCounter.merge(ab, c).counts == GCounter.merge(a, GCounter.merge(b, c)).counts
    assert GCounter.merge(a, a).counts == a.counts
    all_nodes = set(a_counts) | set(b_counts)
    expected = sum(max(a.counts.get(node, 0), b.counts.get(node, 0)) for node in all_nodes)
    assert ab.value() == expected


def _build_replica(replica: str, ops: list[tuple[int, str, int]]) -> ORSet[str]:
    s: ORSet[str] = ORSet()
    for idx, (kind, elem, _tag_seed) in enumerate(ops):
        tag = f"{replica}-t{idx}"
        if kind == 0:
            s.add(elem, tag)
        else:
            s.remove(elem)
    return s


@given(
    ops_by_replica=st.lists(
        st.lists(
            st.tuples(st.integers(0, 1), st.sampled_from(["a", "b", "c"]), st.integers(0, 5)),
            max_size=12,
        ),
        min_size=3,
        max_size=3,
    )
)
@settings(max_examples=120, deadline=None)
def test_orset_property_merge_commutative_associative_idempotent_and_converges(
    ops_by_replica: list[list[tuple[int, str, int]]],
) -> None:
    ops_r0, ops_r1, ops_r2 = ops_by_replica

    def fresh() -> ORSet[str]:
        return _build_replica("a", ops_r0)

    a = fresh()
    b = _build_replica("b", ops_r1)
    c = _build_replica("c", ops_r2)

    union_add: dict[str, set[str]] = {}
    union_tomb: set[str] = set()
    for replica in (a, b, c):
        for elem, tags in replica.add_set.items():
            union_add.setdefault(elem, set()).update(tags)
        union_tomb.update(replica.tombstone_set)
    expected = (
        {k: frozenset(v) for k, v in union_add.items()},
        frozenset(union_tomb),
    )

    ab = fresh()
    ab.merge(b)
    ba = _build_replica("b", ops_r1)
    ba.merge(fresh())
    assert _snapshot(ab) == _snapshot(ba)

    left = fresh()
    left.merge(b)
    left.merge(c)
    right = fresh()
    bc = _build_replica("b", ops_r1)
    bc.merge(c)
    right.merge(bc)
    assert _snapshot(left) == _snapshot(right) == expected

    idem = fresh()
    idem.merge(fresh())
    assert _snapshot(idem) == _snapshot(fresh())

    converged = fresh()
    converged.merge(b)
    converged.merge(c)
    assert _snapshot(converged) == expected
    for elem in ["a", "b", "c"]:
        tags = union_add.get(elem, set())
        assert converged.has(elem) == any(t not in union_tomb for t in tags)

"""Tests for merge bases and bisection."""

from hypothesis import assume, given
from hypothesis import strategies as st

from lib.commit_graph import ancestors, bisect, merge_bases

Graph = dict[str, list[str]]


@st.composite
def graphs(draw: st.DrawFn) -> Graph:
    graph: Graph = {"c0": []}
    for index in range(1, draw(st.integers(1, 12))):
        older = st.integers(0, index - 1).map(lambda number: f"c{number}")
        graph[f"c{index}"] = draw(st.lists(older, min_size=1, max_size=2, unique=True))
    return graph


def test_two_branches_that_merged_each_other_have_two_merge_bases() -> None:
    graph = {"o": [], "a": ["o"], "b": ["o"], "x": ["a", "b"], "y": ["b", "a"]}
    assert merge_bases(graph, "x", "y") == ["a", "b"]


@given(graphs(), st.data())
def test_merge_bases_match_the_definition(graph: Graph, data: st.DataObject) -> None:
    left, right = (data.draw(st.sampled_from(sorted(graph))) for _ in range(2))
    common = ancestors(graph, left) & ancestors(graph, right)
    best = [c for c in common if not any(c in ancestors(graph, o) for o in common - {c})]
    assert merge_bases(graph, left, right) == sorted(best)


@given(graphs(), st.data())
def test_bisect_finds_the_commit_that_introduced_an_error(
    graph: Graph, data: st.DataObject
) -> None:
    bad = f"c{len(graph) - 1}"
    suspects = sorted(ancestors(graph, bad) - {"c0"})
    assume(suspects)
    culprit = data.draw(st.sampled_from(suspects))
    found, _ = bisect(graph, "c0", bad, lambda commit: culprit in ancestors(graph, commit))
    assert found == culprit


def test_bisect_needs_four_tests_for_a_line_of_16_commits() -> None:
    graph = {f"c{index}": [f"c{index - 1}"] if index else [] for index in range(17)}
    assert bisect(graph, "c0", "c16", lambda commit: int(commit[1:]) >= 11) == ("c11", 4)

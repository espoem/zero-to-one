"""Tests for the order in which a container creates objects."""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.creation_order import creation_order

ROWS = st.lists(st.lists(st.integers(0, 9), max_size=3), max_size=10)


@given(ROWS)
def test_every_class_comes_after_the_classes_that_it_needs(rows: list[list[int]]) -> None:
    graph = {f"C{i}": [f"C{n}" for n in row if n < i] for i, row in enumerate(rows)}
    order = creation_order(dict(reversed(graph.items())))
    assert sorted(order) == sorted(graph)
    for name, needs in graph.items():
        assert all(order.index(need) < order.index(name) for need in needs)


def test_a_circle_is_reported_with_its_path() -> None:
    graph = {"App": ["Orders"], "Orders": ["Payments"], "Payments": ["Orders"]}
    with pytest.raises(ValueError, match="circular: Orders -> Payments -> Orders$"):
        creation_order(graph)


def test_an_unregistered_class_is_reported_with_the_way_to_it() -> None:
    with pytest.raises(ValueError, match="unknown: App -> Mail$"):
        creation_order({"App": ["Mail"]})

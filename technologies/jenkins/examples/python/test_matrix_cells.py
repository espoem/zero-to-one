"""Tests for the cells of a build matrix."""

from math import prod

from hypothesis import given
from hypothesis import strategies as st

from lib.matrix_cells import AxisRule, matrix_cells

AXES = {"OS": ["linux", "mac", "windows"], "JDK": ["21", "25"]}


@given(st.lists(st.integers(1, 4), min_size=1, max_size=4))
def test_the_number_of_cells_is_the_product_of_the_axes(sizes: list[int]) -> None:
    axes = {f"A{index}": [f"v{i}" for i in range(size)] for index, size in enumerate(sizes)}
    assert len(matrix_cells(axes)) == prod(sizes)


def test_an_exclude_removes_only_cells_that_match_all_of_its_axes() -> None:
    cells = matrix_cells(AXES, [[AxisRule("OS", ("mac",)), AxisRule("JDK", ("21",))]])
    assert len(cells) == 5
    assert {"OS": "mac", "JDK": "25"} in cells


def test_negated_values_exclude_everything_else() -> None:
    cells = matrix_cells(AXES, [[AxisRule("OS", ("linux",), negated=True)]])
    assert {cell["OS"] for cell in cells} == {"linux"}

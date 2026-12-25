"""Cells of a build matrix (MATRIX_CELLS)."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from itertools import product

type Axes = Mapping[str, Sequence[str]]


@dataclass(frozen=True)
class AxisRule:
    """The axis must have one of the values, or with `negated` none of them."""

    axis: str
    values: tuple[str, ...]
    negated: bool = False

    def matches(self, cell: Mapping[str, str]) -> bool:
        return (cell[self.axis] in self.values) != self.negated


def matrix_cells(axes: Axes, excludes: Sequence[Sequence[AxisRule]] = ()) -> list[dict[str, str]]:
    """Return each combination of the axes that no exclude matches completely."""
    cells = (dict(zip(axes, values, strict=True)) for values in product(*axes.values()))
    return [
        cell for cell in cells if not any(all(r.matches(cell) for r in rules) for rules in excludes)
    ]

"""History of a slowly changing dimension, type 2 (RECORD_CHANGE)."""

from collections.abc import Sequence
from dataclasses import dataclass, replace


@dataclass(frozen=True, slots=True)
class DimensionVersion:
    """One value, valid from `valid_from` up to but not including `valid_to`."""

    value: str
    valid_from: int
    valid_to: int | None


def record_change(
    history: Sequence[DimensionVersion], value: str, at: int
) -> list[DimensionVersion]:
    """Record that `value` is true from `at` until the next known version.

    Changes may arrive in any order. A second change with the same time replaces the first.
    """
    later = [version for version in history if version.valid_from > at]
    earlier = [
        replace(version, valid_to=at)
        if version.valid_to is None or version.valid_to > at
        else version
        for version in history
        if version.valid_from < at
    ]
    end = later[0].valid_from if later else None
    return [*earlier, DimensionVersion(value, at, end), *later]


def version_at(history: Sequence[DimensionVersion], at: int) -> DimensionVersion | None:
    """Return the version that was valid at a time, or None before the first one."""
    for version in history:
        if version.valid_from <= at and (version.valid_to is None or at < version.valid_to):
            return version
    return None


def merge_equal_versions(history: Sequence[DimensionVersion]) -> list[DimensionVersion]:
    """Join neighbours with the same value. Use the result for reading only."""
    merged: list[DimensionVersion] = []
    for version in history:
        if merged and merged[-1].value == version.value:
            merged[-1] = replace(merged[-1], valid_to=version.valid_to)
        else:
            merged.append(version)
    return merged

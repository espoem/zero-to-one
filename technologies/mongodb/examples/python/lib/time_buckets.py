"""Puts measurements into buckets, as a time series collection does."""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from typing import NamedTuple

MAX_COUNT = 1000


class Measurement(NamedTuple):
    """The source, the time in seconds, and the type of each field."""

    meta: str
    time: int
    types: Mapping[str, str]


@dataclass
class TimeBucket:
    """Measurements of one source from one period."""

    meta: str
    start: int
    types: dict[str, str] = field(default_factory=dict)
    count: int = 0

    def fits(self, measurement: Measurement, span: int) -> bool:
        same_types = all(
            self.types.get(name, kind) == kind for name, kind in measurement.types.items()
        )
        in_time = self.start <= measurement.time < self.start + span
        return same_types and in_time and self.count < MAX_COUNT


def pack(measurements: Iterable[Measurement], span: int, rounding: int = 60) -> list[TimeBucket]:
    """Returns all buckets. The span is in seconds."""
    closed: list[TimeBucket] = []
    current: dict[str, TimeBucket] = {}
    for measurement in measurements:
        # invariant: each source has at most one open bucket, and all counts add up
        bucket = current.get(measurement.meta)
        if bucket is None or not bucket.fits(measurement, span):
            if bucket is not None:
                closed.append(bucket)
            bucket = TimeBucket(measurement.meta, measurement.time // rounding * rounding)
            current[measurement.meta] = bucket
        bucket.types.update(measurement.types)
        bucket.count += 1
    return [*closed, *current.values()]

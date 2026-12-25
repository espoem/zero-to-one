from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

LagState = Literal["ok", "behind", "stuck"]


@dataclass(frozen=True, slots=True)
class LagSample:
    """One look at a partition of a group."""

    at: float
    # The committed offset of the group.
    committed: int
    # The end of the log.
    end: int


def lag_state(samples: Sequence[LagSample]) -> LagState:
    """Judges a partition by its movement, not by the size of the lag.

    Samples are ordered by time. A single sample shows no movement and counts as `ok`.
    """
    if len(samples) < 2:
        return "ok"
    first = samples[0]
    last = samples[-1]
    if any(sample.committed >= sample.end for sample in samples):
        return "ok"
    if last.committed == first.committed:
        return "stuck"
    lags = [sample.end - sample.committed for sample in samples]
    ever_growing = all(lags[index] > lags[index - 1] for index in range(1, len(lags)))
    return "behind" if ever_growing else "ok"


def lag_in_time(samples: Sequence[LagSample]) -> float | None:
    """How old is the oldest record that waits?

    Looks for the time when the log ended where the group is now. Returns `None` if the samples
    do not reach back far enough.
    """
    if not samples:
        return None
    last = samples[-1]
    if last.committed >= last.end:
        return 0
    for index in range(len(samples) - 1, 0, -1):
        newer = samples[index]
        older = samples[index - 1]
        if older.end <= last.committed < newer.end:
            share = (last.committed - older.end) / (newer.end - older.end)
            return last.at - (older.at + share * (newer.at - older.at))
    return None

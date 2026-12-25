from collections.abc import Sequence
from dataclasses import dataclass


@dataclass(frozen=True, slots=True)
class OffsetSync:
    """The same record has the offset `source` in one cluster and `target` in the other."""

    source: int
    target: int


def translate_offset(syncs: Sequence[OffsetSync], committed: int) -> int | None:
    """Finds a position in the copy for a group that has committed `committed` in the original.

    Returns `None` if the group stands before everything that was copied.
    """
    for sync in reversed(syncs):
        if sync.source <= committed:
            # Between two known pairs we cannot know how many records were dropped, so we go back.
            return sync.target if committed == sync.source else sync.target + 1
    return None

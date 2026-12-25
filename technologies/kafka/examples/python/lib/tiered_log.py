from dataclasses import dataclass
from typing import Literal

Copy = Literal["none", "running", "finished"]
Source = Literal["local", "remote", "nowhere"]


@dataclass(frozen=True, slots=True)
class Segment:
    start: int
    # The first offset after the segment.
    end: int


@dataclass(slots=True)
class _Tracked:
    start: int
    end: int
    local: bool = True
    remote: Copy = "none"


class TieredLog:
    """One partition whose closed segments move to remote storage."""

    def __init__(self) -> None:
        self._segments: list[_Tracked] = []
        self._stable_end = 0

    def roll(self, records: int) -> None:
        """Closes the active segment, so that it can be copied."""
        start = self._segments[-1].end if self._segments else 0
        self._segments.append(_Tracked(start=start, end=start + records))

    def stable(self, offset: int) -> None:
        """Every record before `offset` is committed and belongs to no open transaction."""
        self._stable_end = max(self._stable_end, offset)

    def start_copy(self) -> Segment | None:
        """Starts the copy of the oldest segment that is not remote yet."""
        next_segment = next(
            (segment for segment in self._segments if segment.remote != "finished"),
            None,
        )
        if next_segment is None or next_segment.remote == "running":
            return None
        if next_segment.end > self._stable_end:
            return None
        next_segment.remote = "running"
        return Segment(start=next_segment.start, end=next_segment.end)

    def finish_copy(self) -> None:
        running = next(
            (segment for segment in self._segments if segment.remote == "running"),
            None,
        )
        if running is not None:
            running.remote = "finished"

    def expire_local(self) -> bool:
        """The local retention time has passed for the oldest local segment."""
        oldest = next((segment for segment in self._segments if segment.local), None)
        if oldest is None or oldest.remote != "finished":
            return False
        oldest.local = False
        return True

    def source(self, offset: int) -> Source:
        """Where a consumer gets this offset from."""
        segment = next(
            (s for s in self._segments if s.start <= offset < s.end),
            None,
        )
        if segment is None:
            return "nowhere"
        if segment.local:
            return "local"
        return "remote" if segment.remote == "finished" else "nowhere"

    @property
    def end(self) -> int:
        return self._segments[-1].end if self._segments else 0

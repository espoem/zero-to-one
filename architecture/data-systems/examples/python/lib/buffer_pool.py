"""Buffer pool manager with CLOCK replacement (architecture/data-systems Module 04)."""

from __future__ import annotations

from dataclasses import dataclass, field

PAGE_BYTES = 4096


@dataclass
class Frame:
    frame_id: int
    page_id: int | None = None
    data: bytearray = field(default_factory=lambda: bytearray(PAGE_BYTES))
    pin_count: int = 0
    is_dirty: bool = False
    usage_bit: int = 0
    page_lsn: int = 0


class BufferPoolManager:
    """Fixed-frame buffer pool enforcing the WAL flush invariant."""

    def __init__(self, pool_size: int = 4) -> None:
        self.pool_size = pool_size
        self.frames: list[Frame] = [Frame(frame_id=i) for i in range(pool_size)]
        self.page_table: dict[int, int] = {}
        self.clock_hand = 0
        self.flushed_lsn = 0
        self.disk_storage: dict[int, bytes] = {}

    def fetch_page(self, page_id: int) -> Frame:
        if page_id in self.page_table:
            frame_id = self.page_table[page_id]
            frame = self.frames[frame_id]
            frame.pin_count += 1
            frame.usage_bit = 1
            return frame

        victim = self._find_victim_frame()
        if victim is None:
            raise RuntimeError("All buffer frames are currently pinned! Buffer pool exhausted.")

        if victim.is_dirty and victim.page_id is not None:
            self.flush_page(victim.page_id)

        if victim.page_id is not None:
            del self.page_table[victim.page_id]

        disk_data = self.disk_storage.get(page_id, bytes(PAGE_BYTES))
        victim.data[:] = disk_data
        victim.page_id = page_id
        victim.pin_count = 1
        victim.is_dirty = False
        victim.usage_bit = 1
        victim.page_lsn = 0

        self.page_table[page_id] = victim.frame_id
        return victim

    def unpin_page(self, page_id: int, is_dirty: bool) -> None:
        frame_id = self.page_table.get(page_id)
        if frame_id is None:
            return
        frame = self.frames[frame_id]
        if frame.pin_count > 0:
            frame.pin_count -= 1
        if is_dirty:
            frame.is_dirty = True

    def flush_page(self, page_id: int) -> None:
        frame_id = self.page_table.get(page_id)
        if frame_id is None:
            return
        frame = self.frames[frame_id]
        if self.flushed_lsn < frame.page_lsn:
            raise RuntimeError(
                f"WAL Invariant Violation: flushedLsn ({self.flushed_lsn}) "
                f"< pageLsn ({frame.page_lsn}). Cannot flush dirty page before WAL!"
            )
        self.disk_storage[page_id] = bytes(frame.data)
        frame.is_dirty = False

    def _find_victim_frame(self) -> Frame | None:
        for _ in range(self.pool_size * 2):
            frame = self.frames[self.clock_hand]
            self.clock_hand = (self.clock_hand + 1) % self.pool_size
            if frame.pin_count == 0:
                if frame.usage_bit == 0:
                    return frame
                frame.usage_bit = 0
        return None

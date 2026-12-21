"""Slotted page storage layout (architecture/data-systems Module 02)."""

from __future__ import annotations

import struct
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Buffer


class SlottedPage:
    """Fixed-size 8 KiB slotted page using an indirection array of slot pointers."""

    PAGE_SIZE = 8192
    HEADER_SIZE = 16
    ITEM_POINTER_SIZE = 4

    def __init__(self, buffer: bytearray | None = None) -> None:
        if buffer is not None:
            if len(buffer) != self.PAGE_SIZE:
                raise ValueError("Buffer must be 8192 bytes")
            self.buffer = buffer
        else:
            self.buffer = bytearray(self.PAGE_SIZE)
            self.page_lsn = 0
            self.lower_offset = self.HEADER_SIZE
            self.upper_offset = self.PAGE_SIZE
            self.item_count = 0

    @property
    def page_lsn(self) -> int:
        return int(struct.unpack_from("<Q", self.buffer, 0)[0])

    @page_lsn.setter
    def page_lsn(self, value: int) -> None:
        struct.pack_into("<Q", self.buffer, 0, value)

    @property
    def lower_offset(self) -> int:
        return int(struct.unpack_from("<H", self.buffer, 8)[0])

    @lower_offset.setter
    def lower_offset(self, value: int) -> None:
        struct.pack_into("<H", self.buffer, 8, value)

    @property
    def upper_offset(self) -> int:
        return int(struct.unpack_from("<H", self.buffer, 10)[0])

    @upper_offset.setter
    def upper_offset(self, value: int) -> None:
        struct.pack_into("<H", self.buffer, 10, value)

    @property
    def item_count(self) -> int:
        return int(struct.unpack_from("<H", self.buffer, 12)[0])

    @item_count.setter
    def item_count(self, value: int) -> None:
        struct.pack_into("<H", self.buffer, 12, value)

    @property
    def free_space(self) -> int:
        return self.upper_offset - self.lower_offset

    def insert(self, data: Buffer) -> int | None:
        payload = bytes(data)
        needed = self.ITEM_POINTER_SIZE + len(payload)
        if self.free_space < needed:
            return None

        new_upper = self.upper_offset - len(payload)
        self.buffer[new_upper : new_upper + len(payload)] = payload

        slot_index = self.item_count
        pointer_offset = self.HEADER_SIZE + slot_index * self.ITEM_POINTER_SIZE
        struct.pack_into("<H", self.buffer, pointer_offset, new_upper)
        struct.pack_into("<H", self.buffer, pointer_offset + 2, len(payload))

        self.upper_offset = new_upper
        self.lower_offset = pointer_offset + self.ITEM_POINTER_SIZE
        self.item_count = slot_index + 1
        return slot_index

    def get(self, slot_index: int) -> bytes | None:
        if slot_index < 0 or slot_index >= self.item_count:
            return None
        pointer_offset = self.HEADER_SIZE + slot_index * self.ITEM_POINTER_SIZE
        offset = int(struct.unpack_from("<H", self.buffer, pointer_offset)[0])
        length = int(struct.unpack_from("<H", self.buffer, pointer_offset + 2)[0])
        if offset == 0 and length == 0:
            return None
        return bytes(self.buffer[offset : offset + length])

    def delete(self, slot_index: int) -> bool:
        if slot_index < 0 or slot_index >= self.item_count:
            return False
        pointer_offset = self.HEADER_SIZE + slot_index * self.ITEM_POINTER_SIZE
        offset = int(struct.unpack_from("<H", self.buffer, pointer_offset)[0])
        length = int(struct.unpack_from("<H", self.buffer, pointer_offset + 2)[0])
        if offset == 0 and length == 0:
            return False
        struct.pack_into("<H", self.buffer, pointer_offset, 0)
        struct.pack_into("<H", self.buffer, pointer_offset + 2, 0)
        return True

    def compact(self) -> None:
        active: list[tuple[int, bytes]] = []
        for slot in range(self.item_count):
            data = self.get(slot)
            if data is not None:
                active.append((slot, data))

        current_upper = self.PAGE_SIZE
        for slot, data in active:
            current_upper -= len(data)
            self.buffer[current_upper : current_upper + len(data)] = data
            pointer_offset = self.HEADER_SIZE + slot * self.ITEM_POINTER_SIZE
            struct.pack_into("<H", self.buffer, pointer_offset, current_upper)
            struct.pack_into("<H", self.buffer, pointer_offset + 2, len(data))

        self.upper_offset = current_upper

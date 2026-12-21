"""Module 10: log partition high-watermark reads and key hashing.

Port of ``examples/lib/log-partition.ts`` for the distributed-systems track.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class MessageRecord:
    offset: int
    key: str
    payload: str


class LogPartition:
    """Append-only log with a consumer-visible high watermark."""

    def __init__(self) -> None:
        self.records: list[MessageRecord] = []
        self.high_watermark = 0  # HW

    def append(self, key: str, payload: str) -> int:
        offset = len(self.records)
        self.records.append(MessageRecord(offset=offset, key=key, payload=payload))
        return offset

    def advance_high_watermark(self, new_hw: int) -> None:
        self.high_watermark = min(new_hw, len(self.records))

    def read_consumer(self, from_offset: int) -> list[MessageRecord]:
        """Consumer reads strictly below the high watermark."""
        safe_end = self.high_watermark
        if from_offset >= safe_end:
            return []
        return list(self.records[from_offset:safe_end])

    @property
    def leo(self) -> int:
        return len(self.records)


def hash_partition_key(key: str, num_partitions: int) -> int:
    """Murmur-style hash mapping partition keys to shard indices.

    Iterates UTF-16 code units to match JavaScript ``charCodeAt`` exactly.
    """
    hash_val = 0
    data = key.encode("utf-16-le")
    for i in range(0, len(data), 2):
        unit = int.from_bytes(data[i : i + 2], "little")
        hash_val = (hash_val * 31 + unit) & 0xFFFFFFFF
    return hash_val % num_partitions

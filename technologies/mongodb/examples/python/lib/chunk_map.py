"""Says which shard owns which keys."""

from bisect import bisect_right
from dataclasses import dataclass, replace


@dataclass(frozen=True)
class Chunk:
    """A range of keys. It starts at `start` and ends before the next chunk."""

    start: int
    shard: int


@dataclass(frozen=True)
class ChunkMap:
    """Keys start at 0. Each change gives a new map with a new version."""

    chunks: tuple[Chunk, ...]
    version: int = 1

    def index_of(self, key: int) -> int:
        """The position of the last chunk that starts at or before the key."""
        return bisect_right(self.chunks, key, key=lambda chunk: chunk.start) - 1

    def shard_of(self, key: int) -> int:
        return self.chunks[self.index_of(key)].shard

    def shards_of(self, low: int, high: int) -> list[int]:
        """The shards that a query for the keys from `low` to `high` must ask."""
        chunks = self.chunks[self.index_of(low) : self.index_of(high) + 1]
        return list(dict.fromkeys(chunk.shard for chunk in chunks))

    def split(self, at: int) -> "ChunkMap":
        index = self.index_of(at)
        chunk = self.chunks[index]
        if chunk.start == at:
            return self
        new = (chunk, Chunk(at, chunk.shard))
        chunks = self.chunks[:index] + new + self.chunks[index + 1 :]
        return ChunkMap(chunks, self.version + 1)

    def move(self, key: int, shard: int) -> "ChunkMap":
        """Gives the chunk that contains the key to another shard."""
        index = self.index_of(key)
        moved = (replace(self.chunks[index], shard=shard),)
        chunks = self.chunks[:index] + moved + self.chunks[index + 1 :]
        return ChunkMap(chunks, self.version + 1)

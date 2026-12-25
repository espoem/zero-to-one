"""A collection on several shards. A chunk can move while the router works with an old map."""

from typing import NamedTuple

from lib.chunk_map import Chunk, ChunkMap


class Move(NamedTuple):
    """A chunk that is on its way to another shard."""

    key: int
    target: int


class ShardedCollection:
    """Finds every document exactly once, also during a move."""

    def __init__(self, shards: int) -> None:
        self._map = ChunkMap((Chunk(0, 0),))
        self._known = self._map
        self._shards: list[set[int]] = [set() for _ in range(shards)]
        self._moving: Move | None = None

    def stored(self, shard: int) -> set[int]:
        """The keys that a shard has on its disk, also those that it no longer owns."""
        return self._shards[shard]

    def insert(self, key: int) -> None:
        self._refresh()
        self._shards[self._known.shard_of(key)].add(key)

    def find(self, low: int, high: int) -> list[int]:
        self._refresh()
        return sorted(
            key
            for shard in self._known.shards_of(low, high)
            for key in self._shards[shard]
            if self._map.shard_of(key) == shard and low <= key <= high
        )

    def split(self, at: int) -> None:
        self._map = self._map.split(at)

    def start_move(self, key: int, target: int) -> None:
        """Copies the documents of a chunk. The old shard still answers and takes writes."""
        if self._moving is None and self._map.shard_of(key) != target:
            self._moving = Move(key, target)
            self._copy(self._moving)

    def finish_move(self) -> None:
        """Copies the last changes and changes the owner. Writes wait during this short step."""
        if self._moving is not None:
            self._copy(self._moving)
            self._map = self._map.move(*self._moving)
            self._moving = None

    def remove_orphans(self) -> None:
        """Deletes the documents that a shard has but does not own. Runs after the move."""
        for shard, keys in enumerate(self._shards):
            if self._moving is None or shard != self._moving.target:
                keys -= {key for key in keys if self._map.shard_of(key) != shard}

    def _refresh(self) -> None:
        """A shard refuses a request with an old map. The router then loads the new one."""
        if self._known.version != self._map.version:
            self._known = self._map

    def _copy(self, move: Move) -> None:
        chunk = self._map.index_of(move.key)
        source = self._shards[self._map.shard_of(move.key)]
        self._shards[move.target] |= {key for key in source if self._map.index_of(key) == chunk}

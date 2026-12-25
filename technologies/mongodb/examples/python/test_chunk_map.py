"""Tests for the map of chunks and for moves between shards."""

from hypothesis import given
from hypothesis import strategies as st

from lib.chunk_map import Chunk, ChunkMap
from lib.chunk_move import ShardedCollection

MAP = ChunkMap((Chunk(0, 0), Chunk(10, 1), Chunk(20, 0), Chunk(30, 2)))


def test_a_query_with_the_shard_key_asks_one_shard() -> None:
    assert MAP.shards_of(12, 12) == [1]
    assert MAP.shards_of(5, 25) == [0, 1]
    assert MAP.shards_of(0, 99) == [0, 1, 2]


def test_growing_keys_all_go_to_the_last_chunk() -> None:
    assert {MAP.shard_of(key) for key in range(100, 110)} == {2}


def test_a_chunk_with_one_key_cannot_be_divided() -> None:
    small = MAP.split(11).split(12)
    assert small.split(11) is small


def test_a_move_changes_the_owner_of_one_chunk() -> None:
    moved = MAP.split(15).move(15, 2)
    assert [moved.shard_of(key) for key in (14, 15, 19, 20)] == [1, 2, 2, 0]
    assert moved.version == 3


def test_after_a_move_the_old_shard_still_stores_the_documents() -> None:
    orders = ShardedCollection(2)
    for key in (1, 2, 3):
        orders.insert(key)
    orders.split(2)
    orders.start_move(2, 1)
    orders.finish_move()
    assert orders.stored(0) == {1, 2, 3}
    assert orders.find(0, 9) == [1, 2, 3]
    orders.remove_orphans()
    assert orders.stored(0) == {1}


KEYS = st.integers(0, 9)
STEPS = st.tuples(
    st.sampled_from(["insert", "split", "start", "finish", "clean"]), KEYS, st.integers(0, 2)
)


@given(st.lists(STEPS))
def test_every_document_is_found_exactly_once_at_any_moment(
    steps: list[tuple[str, int, int]],
) -> None:
    orders = ShardedCollection(3)
    inserted: set[int] = set()
    moving = False
    for action, key, target in steps:
        match action:
            case "insert":
                orders.insert(key)
                inserted.add(key)
            case "split" if not moving:
                orders.split(key)
            case "start":
                orders.start_move(key, target)
                moving = True
            case "finish":
                orders.finish_move()
                moving = False
            case "clean":
                orders.remove_orphans()
        assert orders.find(0, 9) == sorted(inserted)

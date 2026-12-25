from hypothesis import given
from hypothesis import strategies as st

from lib.stream import Delivery, Stream


def stream_with(count: int, *groups: str) -> Stream:
    stream = Stream()
    for group in groups:
        stream.create_group(group)
    for i in range(1, count + 1):
        stream.add(f"job-{i}")
    return stream


def ids(deliveries: list[Delivery]) -> list[int]:
    return [delivery.id for delivery in deliveries]


def test_consumers_of_one_group_share_the_entries_and_each_group_gets_all_of_them() -> None:
    stream = stream_with(3, "mail", "stats")
    assert ids(stream.read_new("mail", "a", 0, 2)) == [1, 2]
    assert ids(stream.read_new("mail", "b", 0, 2)) == [3]
    assert ids(stream.read_new("stats", "c", 0, 9)) == [1, 2, 3]


def test_an_entry_of_a_dead_consumer_goes_to_another_one_after_the_idle_time() -> None:
    stream = stream_with(1, "mail")
    stream.read_new("mail", "a", 0, 1)
    assert stream.claim("mail", "b", 999, 1000, 1) == []
    assert stream.claim("mail", "b", 1000, 1000, 1) == [Delivery(1, "job-1", 2)]


def test_a_slow_consumer_and_its_successor_both_handle_the_entry() -> None:
    stream = stream_with(1, "mail")
    handled = stream.read_new("mail", "slow", 0, 1) + stream.claim("mail", "fast", 60, 60, 1)
    assert len(handled) == 2
    assert stream.acknowledge("mail", 1)
    assert not stream.acknowledge("mail", 1), "the second confirmation has no effect"


def test_an_entry_is_deleted_when_the_last_group_has_confirmed_it() -> None:
    stream = stream_with(1, "mail", "stats")
    stream.read_new("mail", "a", 0, 1)
    assert not stream.acknowledge_and_delete("mail", 1), "stats has not read it"
    stream.read_new("stats", "b", 0, 1)
    assert stream.acknowledge_and_delete("stats", 1)
    assert 1 not in stream


def test_trimming_removes_entries_that_somebody_still_has_to_handle() -> None:
    stream = stream_with(3, "mail")
    stream.read_new("mail", "a", 0, 1)
    stream.trim(1)
    assert stream.claim("mail", "b", 10, 0, 9) == [], "entry 1 is lost"
    assert ids(stream.read_new("mail", "b", 10, 9)) == [3], "entry 2 was never delivered"


steps = st.lists(
    st.tuples(st.sampled_from(["read", "claim", "finish", "crash"]), st.sampled_from("ab")),
    max_size=60,
)


@given(steps)
def test_without_trimming_no_entry_is_lost_whatever_consumers_do(
    actions: list[tuple[str, str]],
) -> None:
    stream = stream_with(5, "mail")
    held: dict[str, list[int]] = {"a": [], "b": []}
    handled: set[int] = set()
    for now, (kind, consumer) in enumerate(actions):
        mine = held[consumer]
        if kind == "read":
            mine += ids(stream.read_new("mail", consumer, now, 2))
        elif kind == "claim":
            mine += ids(stream.claim("mail", consumer, now, 5, 2))
        elif kind == "crash":
            mine.clear()
        elif mine:
            entry = mine.pop(0)
            handled.add(entry)
            stream.acknowledge_and_delete("mail", entry)
        assert all(
            entry in handled or (entry in stream and stream.is_needed_by("mail", entry))
            for entry in range(1, 6)
        )

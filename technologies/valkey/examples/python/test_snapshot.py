from hypothesis import given
from hypothesis import strategies as st

from lib.snapshot import SnapshotStore


def test_a_snapshot_shows_one_moment_although_clients_go_on_writing() -> None:
    store = SnapshotStore()
    store.set("a", "1")
    store.set("b", "1")
    store.start_snapshot()
    assert store.save_next(), "a is saved, b is not"
    for key in "abc":
        store.set(key, "2")
    assert store.snapshot == {"a": "1", "b": "1"}
    assert store.get("b") == "2"


steps = st.lists(
    st.tuples(
        st.sampled_from(["set", "delete", "save"]),
        st.sampled_from("abcd"),
        st.sampled_from("0123456789"),
    )
)


def run(store: SnapshotStore, actions: list[tuple[str, str, str]]) -> None:
    for kind, key, value in actions:
        if kind == "set":
            store.set(key, value)
        elif kind == "delete":
            store.delete(key)
        else:
            store.save_next()


@given(steps, steps)
def test_a_snapshot_equals_the_state_at_its_start_for_any_order_of_steps(
    before: list[tuple[str, str, str]], during: list[tuple[str, str, str]]
) -> None:
    store = SnapshotStore()
    run(store, before)
    expected = {key: value for key in "abcd" if (value := store.get(key)) is not None}
    store.start_snapshot()
    run(store, during)
    while store.save_next():
        pass
    assert store.snapshot == expected

from hypothesis import given
from hypothesis import strategies as st

from lib.transaction_store import (
    Compare,
    Condition,
    Exists,
    Failure,
    IncrBy,
    Set,
    Transaction,
    TransactionStore,
)


def test_a_failed_command_does_not_undo_the_others() -> None:
    store = TransactionStore()
    store.run(Set("name", "Ada"))
    replies = Transaction(store).exec([IncrBy("a", 1), IncrBy("name", 1), IncrBy("b", 1)])
    assert replies == ["1", Failure("ERR value is not an integer"), "1"]
    assert store.get("a") == "1"


def test_a_change_of_a_watched_key_cancels_the_whole_transaction() -> None:
    store = TransactionStore()
    store.run(Set("stock", "1"))
    first, second = Transaction(store), Transaction(store)
    first.watch("stock")
    second.watch("stock")
    assert first.exec([IncrBy("stock", -1)]) == ["0"]
    assert second.exec([IncrBy("stock", -1), Set("order", "2")]) is None
    assert store.get("stock") == "0"
    assert store.get("order") is None


def test_ifeq_does_not_see_a_change_that_was_undone_watch_does() -> None:
    store = TransactionStore()
    store.run(Set("state", "open"))
    watching, comparing = Transaction(store), Transaction(store)
    watching.watch("state")
    store.run(Set("state", "closed"))
    store.run(Set("state", "open"))
    assert watching.exec([Set("seen", "w")]) is None
    assert comparing.exec([Set("seen", "c")], [Compare("IFEQ", "state", "open")]) == ["OK"]


def test_all_conditions_have_to_hold() -> None:
    store = TransactionStore()
    store.run(Set("a", "1"))

    def runs(*conditions: Condition) -> bool:
        return Transaction(store).exec([IncrBy("n", 1)], conditions) is not None

    assert runs(Exists("XX", "a"), Exists("NX", "b"))
    assert not runs(Exists("XX", "a"), Exists("NX", "a"))
    assert runs(Compare("IFNE", "b", "1")), "a missing key is different"
    assert not runs(Compare("IFEQ", "b", ""))


@given(st.lists(st.tuples(st.integers(0, 2), st.sampled_from(["read", "write"])), max_size=40))
def test_transfers_with_watch_in_any_order_lose_no_money(steps: list[tuple[int, str]]) -> None:
    store = TransactionStore()
    store.run(Set("a", "5"))
    store.run(Set("b", "5"))
    seen: dict[int, tuple[Transaction, int, int]] = {}

    def balance(key: str) -> int:
        return int(store.get(key) or 0)

    for client, kind in steps:
        if kind == "read":
            transaction = Transaction(store)
            transaction.watch("a")
            transaction.watch("b")
            seen[client] = (transaction, balance("a"), balance("b"))
        elif client in seen:
            transaction, a, b = seen.pop(client)
            if a > 0:
                transaction.exec([Set("a", str(a - 1)), Set("b", str(b + 1))])
        assert balance("a") + balance("b") == 10
        assert balance("a") >= 0

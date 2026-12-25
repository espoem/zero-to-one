from lib.fenced_lock import FencedLock, FencedResource


def test_a_holder_that_was_asleep_cannot_overwrite_its_successor() -> None:
    lock = FencedLock()
    file = FencedResource[str]()
    assert lock.acquire(0, 10) == 1
    assert lock.acquire(5, 10) is None, "the lock is taken"
    # The first holder sleeps until 20. Its lock has expired at 10.
    assert lock.acquire(12, 10) == 2
    assert file.write(2, "new")
    assert not file.write(1, "old")
    assert file.value == "new"


def test_a_late_release_does_not_free_the_lock_of_somebody_else() -> None:
    lock = FencedLock()
    lock.acquire(0, 10)
    lock.acquire(12, 10)
    assert not lock.release(1, 13)
    assert lock.acquire(14, 10) is None, "the second holder still has it"
    assert lock.release(2, 15)
    assert lock.acquire(15, 10) == 3

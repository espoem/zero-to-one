package valkeytrack

import munit.FunSuite

class FencedLockSuite extends FunSuite:
  test("a holder that was asleep cannot overwrite its successor"):
    val lock = FencedLock()
    val file = FencedResource[String]()
    assertEquals(lock.acquire(0, 10), Some(1))
    assertEquals(lock.acquire(5, 10), None, "the lock is taken")
    // The first holder sleeps until 20. Its lock has expired at 10.
    assertEquals(lock.acquire(12, 10), Some(2))
    assert(file.write(2, "new"))
    assert(!file.write(1, "old"))
    assertEquals(file.value, Some("new"))

  test("a late release does not free the lock of somebody else"):
    val lock = FencedLock()
    lock.acquire(0, 10)
    lock.acquire(12, 10)
    assert(!lock.release(1, 13))
    assertEquals(lock.acquire(14, 10), None, "the second holder still has it")
    assert(lock.release(2, 15))
    assertEquals(lock.acquire(15, 10), Some(3))

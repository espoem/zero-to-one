package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class LockQueueTest extends ScalaCheckSuite:

  test(
    "sequential lock queue guarantees FIFO fairness without thundering herds"
  ) {
    val lock = DistributedLockQueue()
    val l1 = lock.acquire("client_1")
    assertEquals(l1.acquiredImmediately, true)
    assertEquals(l1.seq, 1)
    assertEquals(lock.currentHolder, Some("client_1"))

    val l2 = lock.acquire("client_2")
    assertEquals(l2.acquiredImmediately, false)
    assertEquals(l2.seq, 2)

    val l3 = lock.acquire("client_3")
    assertEquals(l3.acquiredImmediately, false)
    assertEquals(l3.seq, 3)

    var client2Woken = 0
    var client3Woken = 0
    assert(lock.watchPredecessor("client_2", () => client2Woken += 1))
    assert(lock.watchPredecessor("client_3", () => client3Woken += 1))

    assertEquals(lock.release("client_1"), true)
    assertEquals(client2Woken, 1)
    assertEquals(client3Woken, 0)
    assertEquals(lock.currentHolder, Some("client_2"))

    assertEquals(lock.release("client_2"), true)
    assertEquals(client3Woken, 1)
    assertEquals(lock.currentHolder, Some("client_3"))

    assertEquals(lock.release("client_3"), true)
    assertEquals(lock.currentHolder, None)
    assertEquals(lock.release("client_3"), false)
  }

  test(
    "lock queue edge cases: non-holder release, head/unknown watch, duplicate client"
  ) {
    val lock = DistributedLockQueue()
    assertEquals(lock.currentHolder, None)
    assertEquals(lock.release("ghost"), false)
    assertEquals(lock.watchPredecessor("ghost", () => ()), false)

    val first = lock.acquire("a")
    assertEquals(first, LockRequest(acquiredImmediately = true, seq = 1))
    // Watching while already head is rejected.
    assertEquals(lock.watchPredecessor("a", () => ()), false)
    // Release by non-holder fails and leaves holder unchanged.
    val second = lock.acquire("b")
    assertEquals(second, LockRequest(acquiredImmediately = false, seq = 2))
    assertEquals(lock.release("b"), false)
    assertEquals(lock.currentHolder, Some("a"))

    // Re-acquiring as current holder immediately reports acquired and appends a duplicate.
    val duplicate = lock.acquire("a")
    assertEquals(duplicate, LockRequest(acquiredImmediately = true, seq = 3))
    assertEquals(lock.release("a"), true)
    // The duplicate 'a' ticket remains behind 'b'; FIFO still promotes 'b' first.
    assertEquals(lock.currentHolder, Some("b"))

    // watchPredecessor finds the first occurrence of a client in the queue.
    val dupLog = scala.collection.mutable.ArrayBuffer.empty[String]
    assertEquals(lock.watchPredecessor("b", () => dupLog += "b"), false)
    assert(lock.watchPredecessor("a", () => dupLog += "a"))
    assertEquals(lock.release("b"), true)
    assertEquals(dupLog.toSeq, Seq("a"))
    assertEquals(lock.currentHolder, Some("a"))
    assertEquals(lock.release("a"), true)
    assertEquals(lock.currentHolder, None)

    // watchPredecessor overwrites a previous callback for the same predecessor.
    val lock2 = DistributedLockQueue()
    lock2.acquire("x")
    lock2.acquire("y")
    val log = scala.collection.mutable.ArrayBuffer.empty[String]
    assertEquals(lock2.watchPredecessor("y", () => log += "first"), true)
    assertEquals(lock2.watchPredecessor("y", () => log += "second"), true)
    assertEquals(lock2.release("x"), true)
    assertEquals(log.toSeq, Seq("second"))
    assertEquals(lock2.currentHolder, Some("y"))
    assertEquals(lock2.release("y"), true)
    assertEquals(lock2.currentHolder, None)

    // Sequence counter is never reused even after the queue empties.
    val lock3 = DistributedLockQueue()
    lock3.acquire("p")
    lock3.release("p")
    assertEquals(lock3.acquire("q").seq, 2)
  }

  property(
    "FIFO acquisition, wakeup and release order hold for any number of clients"
  ) {
    forAll(Gen.choose(1, 8)) { k =>
      val lock = DistributedLockQueue()
      val names = (0 until k).map(i => s"client_$i")
      val woken = Array.fill(k)(0)

      for i <- 0 until k do
        val res = lock.acquire(names(i))
        assertEquals(res.seq, i + 1)
        assertEquals(res.acquiredImmediately, i == 0)
        assertEquals(lock.currentHolder, Some(names(0)))
        if i > 0 then assert(lock.watchPredecessor(names(i), () => woken(i) += 1))
      assertEquals(lock.watchPredecessor(names(0), () => ()), false)

      for i <- 0 until k do
        assertEquals(lock.currentHolder, Some(names(i)))
        assertEquals(lock.release(names(i)), true)
        val nextHolder = if i + 1 < k then Some(names(i + 1)) else None
        assertEquals(lock.currentHolder, nextHolder)
        if i + 1 < k then
          assertEquals(woken(i + 1), 1)
          for j <- (i + 2) until k do assertEquals(woken(j), 0)
        else assertEquals(woken.sum, k - 1)
      assertEquals(lock.currentHolder, None)
    }
  }

  property("acquire/release decisions match a naive FIFO list oracle") {
    val genOp = for
      isAcquire <- Gen.choose(0, 1)
      client <- Gen.choose(0, 2)
    yield (isAcquire == 1, client)
    forAll(Gen.listOf(genOp)) { ops =>
      val lock = DistributedLockQueue()
      var queue = List.empty[Int]
      var seqCounter = 0
      for (isAcquire, client) <- ops do
        if isAcquire then
          seqCounter += 1
          queue = queue :+ client
          val res = lock.acquire(s"c$client")
          assertEquals(res.seq, seqCounter)
          assertEquals(res.acquiredImmediately, queue.head == client)
        else
          val expected =
            queue.headOption match
              case Some(head) if head == client => true
              case _                            => false
          assertEquals(lock.release(s"c$client"), expected)
          if expected then queue = queue.tail
        assertEquals(lock.currentHolder, queue.headOption.map(c => s"c$c"))
    }
  }

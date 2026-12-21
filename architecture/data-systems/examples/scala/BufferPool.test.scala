package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class BufferPoolTest extends munit.ScalaCheckSuite:

  test("loads pages into frames and tracks pin counts") {
    val bpm = new BufferPoolManager(3)

    val f1 = bpm.fetchPage(1)
    assertEquals(f1.pageId, Some(1))
    assertEquals(f1.pinCount, 1)

    val f2 = bpm.fetchPage(2)
    assertEquals(f2.pageId, Some(2))
    assertEquals(f2.pinCount, 1)

    val f1Again = bpm.fetchPage(1)
    assertEquals(f1Again.frameId, f1.frameId)
    assertEquals(f1Again.pinCount, 2)

    bpm.unpinPage(1, false)
    bpm.unpinPage(1, false)
    assertEquals(f1.pinCount, 0)
    assertEquals(f1.usageBit, 1)
  }

  test("evicts unpinned pages using a deterministic CLOCK second-chance sweep") {
    val bpm = new BufferPoolManager(2)

    bpm.fetchPage(10)
    bpm.unpinPage(10, false)
    bpm.fetchPage(20)
    bpm.unpinPage(20, false)
    bpm.fetchPage(10)
    bpm.unpinPage(10, false)

    bpm.fetchPage(30)

    assertEquals(bpm.pageTable.size, 2)
    assertEquals(bpm.pageTable.get(30), Some(0))
    assertEquals(bpm.pageTable.get(20), Some(1))
    assert(!bpm.pageTable.contains(10))
    assertEquals(bpm.frames(0).pageId, Some(30))
    assertEquals(bpm.frames(1).pageId, Some(20))
    assertEquals(bpm.clockHand, 1)
  }

  test("strictly enforces the Write-Ahead Log invariant before flushing a dirty page") {
    val bpm = new BufferPoolManager(2)
    val frame = bpm.fetchPage(100)
    frame.data(0) = 42
    frame.pageLsn = 500L
    bpm.unpinPage(100, isDirty = true)

    bpm.flushedLsn = 400L
    val error = intercept[IllegalStateException] {
      bpm.flushPage(100)
    }
    assert(error.getMessage.contains("WAL Invariant Violation"))
    assert(error.getMessage.contains("Cannot flush dirty page before WAL"))
    assertEquals(frame.isDirty, true)
    assert(!bpm.diskStorage.contains(100))

    bpm.flushedLsn = 500L
    bpm.flushPage(100)
    assertEquals(frame.isDirty, false)
    assertEquals(bpm.diskStorage.get(100).map(_(0)), Some(42.toByte))

    frame.data(0) = 99
    assertEquals(bpm.diskStorage.get(100).map(_(0)), Some(42.toByte))
  }

  test("edge and negative cases: pinned exhaustion, unknown pages, and dirty victim write-back") {
    val bpm = new BufferPoolManager(1)
    val first = bpm.fetchPage(1)
    val error = intercept[IllegalStateException] {
      bpm.fetchPage(2)
    }
    assertEquals(
      error.getMessage,
      "All buffer frames are currently pinned! Buffer pool exhausted."
    )

    bpm.unpinPage(999, isDirty = false)
    bpm.flushPage(999)
    assertEquals(first.pinCount, 1)

    first.data(0) = 7
    first.pageLsn = 10L
    bpm.unpinPage(1, isDirty = true)
    bpm.flushedLsn = 10L
    val second = bpm.fetchPage(2)

    assertEquals(first.frameId, second.frameId)
    assertEquals(second.pageId, Some(2))
    assertEquals(second.pinCount, 1)
    assertEquals(second.isDirty, false)
    assertEquals(second.pageLsn, 0L)
    assertEquals(bpm.diskStorage.get(1).map(_(0)), Some(7.toByte))
    assertEquals(second.data(0), 0.toByte)
    assert(!bpm.pageTable.contains(1))

    bpm.unpinPage(2, isDirty = false)
    val reloaded = bpm.fetchPage(1)
    assertEquals(reloaded.pageId, Some(1))
    assertEquals(reloaded.data(0), 7.toByte)
    assertEquals(reloaded.pageLsn, 0L)
  }

  test("pinned pages are never chosen as CLOCK victims") {
    val bpm = new BufferPoolManager(2)
    bpm.fetchPage(1)
    bpm.fetchPage(2)
    bpm.unpinPage(1, isDirty = false)

    val third = bpm.fetchPage(3)
    assertEquals(third.pageId, Some(3))
    assert(!bpm.pageTable.contains(1))
    assert(bpm.pageTable.contains(2))
    assertEquals(bpm.frames(bpm.pageTable(2)).pinCount, 1)

    val exhausted = intercept[IllegalStateException] {
      bpm.fetchPage(4)
    }
    assert(exhausted.getMessage.contains("Buffer pool exhausted"))
  }

  private val genOp: Gen[(Int, Int)] =
    for
      kind <- Gen.choose(0, 3)
      pageId <- Gen.choose(0, 5)
    yield (kind, pageId)

  private val genOps: Gen[List[(Int, Int)]] =
    for
      count <- Gen.choose(5, 40)
      ops <- Gen.listOfN(count, genOp)
    yield ops

  property("random pool operations preserve page-table, frame, and pin invariants") {
    forAll(genOps) { operations =>
      val poolSize = 3
      val bpm = new BufferPoolManager(poolSize)
      bpm.flushedLsn = Long.MaxValue

      operations.foreach { case (kind, pageId) =>
        kind match
          case 0 =>
            val allPinned = bpm.frames.forall(_.pinCount > 0)
            val loaded = bpm.frames.exists(_.pageId.contains(pageId))
            if allPinned && !loaded then
              intercept[IllegalStateException] {
                bpm.fetchPage(pageId)
              }
            else
              val frame = bpm.fetchPage(pageId)
              assertEquals(frame.pageId, Some(pageId))
              assert(frame.pinCount >= 1)
          case 1 => bpm.unpinPage(pageId, isDirty = false)
          case 2 => bpm.unpinPage(pageId, isDirty = true)
          case _ => bpm.flushPage(pageId)

        assertEquals(bpm.pageTable.size, bpm.frames.count(_.pageId.isDefined))
        assert(bpm.pageTable.size <= poolSize)
        bpm.pageTable.foreach { case (mappedPageId, frameId) =>
          assertEquals(bpm.frames(frameId).frameId, frameId)
          assertEquals(bpm.frames(frameId).pageId, Some(mappedPageId))
        }
        bpm.frames.foreach { frame =>
          assert(frame.pinCount >= 0)
          assert(frame.usageBit == 0 || frame.usageBit == 1)
          assertEquals(frame.data.length, 4096)
          frame.pageId match
            case Some(pageId) =>
              assertEquals(bpm.pageTable.get(pageId), Some(frame.frameId))
            case None =>
              assert(!bpm.pageTable.values.exists(_ == frame.frameId))
        }
      }
    }
  }

package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.collection.mutable

class AriesWalRecoveryTest extends munit.ScalaCheckSuite:

  test("executes Analysis, Redo, and Undo with CLR logging") {
    val aries = new AriesRecoveryEngine()

    val l1 = aries.appendLog(1, LogRecordType.Begin, 0)
    val l2 = aries.appendLog(
      1,
      LogRecordType.Update,
      l1.lsn,
      pageId = Some(10),
      beforeVal = Some(0),
      afterVal = Some(100)
    )
    aries.diskPages(10) = new DiskPage(100, l2.lsn)
    aries.appendLog(1, LogRecordType.Commit, l2.lsn)

    val l4 = aries.appendLog(2, LogRecordType.Begin, 0)
    val l5 = aries.appendLog(
      2,
      LogRecordType.Update,
      l4.lsn,
      pageId = Some(20),
      beforeVal = Some(0),
      afterVal = Some(999)
    )
    aries.diskPages(20) = new DiskPage(999, l5.lsn)

    val result = aries.recover()
    assertEquals(result.loserTxns, Set(2))
    assertEquals(result.redoneLsns, Vector.empty)
    assert(result.undoneLsns.contains(l5.lsn))
    assertEquals(aries.diskPages(20).value, 0)
    assertEquals(aries.diskPages(10).value, 100)

    val lastRecord = aries.log.last
    assertEquals(lastRecord.recordType, LogRecordType.Clr)
    assertEquals(lastRecord.afterVal, Some(0))
    assertEquals(lastRecord.pageId, Some(20))
    assertEquals(lastRecord.undoNextLsn, Some(l4.lsn))
    assertEquals(aries.diskPages(20).pageLsn, lastRecord.lsn)
  }

  test("guarantees crash-during-recovery idempotency via Compensation Log Records") {
    val aries = new AriesRecoveryEngine()

    val l1 = aries.appendLog(1, LogRecordType.Begin, 0)
    val l2 = aries.appendLog(
      1,
      LogRecordType.Update,
      l1.lsn,
      pageId = Some(10),
      beforeVal = Some(0),
      afterVal = Some(50)
    )
    aries.diskPages(10) = new DiskPage(50, l2.lsn)

    val clr = aries.appendLog(
      1,
      LogRecordType.Clr,
      l2.lsn,
      pageId = Some(10),
      beforeVal = Some(50),
      afterVal = Some(0),
      undoNextLsn = Some(l1.lsn)
    )
    aries.diskPages(10) = new DiskPage(0, clr.lsn)

    val result = aries.recover()
    assertEquals(aries.diskPages(10).value, 0)
    assertEquals(result.undoneLsns, Vector.empty)
    assertEquals(aries.log.length, 3)
  }

  test(
    "repeats history for unflushed committed and loser updates, then undoes multiple losers in descending LSN order"
  ) {
    val aries = new AriesRecoveryEngine()
    val t1Begin = aries.appendLog(1, LogRecordType.Begin, 0)
    val t1Update = aries.appendLog(
      1,
      LogRecordType.Update,
      t1Begin.lsn,
      pageId = Some(10),
      beforeVal = Some(0),
      afterVal = Some(10)
    )
    aries.appendLog(1, LogRecordType.Commit, t1Update.lsn)
    val t2Begin = aries.appendLog(2, LogRecordType.Begin, 0)
    val t2Update = aries.appendLog(
      2,
      LogRecordType.Update,
      t2Begin.lsn,
      pageId = Some(10),
      beforeVal = Some(10),
      afterVal = Some(20)
    )

    val result = aries.recover()
    assertEquals(result.loserTxns, Set(2))
    assertEquals(result.redoneLsns, Vector(t1Update.lsn, t2Update.lsn))
    assertEquals(result.undoneLsns, Vector(t2Update.lsn))
    assertEquals(aries.diskPages(10).value, 10)
    val last = aries.log.last
    assertEquals(last.recordType, LogRecordType.Clr)
    assertEquals(last.afterVal, Some(10))
    assertEquals(last.undoNextLsn, Some(t2Begin.lsn))

    val twoLosers = new AriesRecoveryEngine()
    val b1 = twoLosers.appendLog(1, LogRecordType.Begin, 0)
    val u1 = twoLosers.appendLog(
      1,
      LogRecordType.Update,
      b1.lsn,
      pageId = Some(10),
      beforeVal = Some(0),
      afterVal = Some(100)
    )
    val b2 = twoLosers.appendLog(2, LogRecordType.Begin, 0)
    val u2 = twoLosers.appendLog(
      2,
      LogRecordType.Update,
      b2.lsn,
      pageId = Some(10),
      beforeVal = Some(100),
      afterVal = Some(200)
    )
    val twoResult = twoLosers.recover()
    assertEquals(twoResult.loserTxns, Set(1, 2))
    assertEquals(twoResult.undoneLsns, Vector(u2.lsn, u1.lsn))
    assertEquals(twoLosers.diskPages(10).value, 0)
  }

  test("rolls back a transaction that was open at the checkpoint") {
    val aries = new AriesRecoveryEngine()
    val begin = aries.appendLog(2, LogRecordType.Begin, 0)
    val update = aries.appendLog(
      2,
      LogRecordType.Update,
      begin.lsn,
      pageId = Some(20),
      beforeVal = Some(0),
      afterVal = Some(999)
    )
    aries.checkpoint()

    val result = aries.recover()
    assertEquals(result.loserTxns, Set(2))
    assertEquals(result.undoneLsns, Vector(update.lsn))
    assertEquals(aries.diskPages(20).value, 0)
  }

  test("supports checkpoints and handles empty recovery") {
    val empty = new AriesRecoveryEngine()
    empty.checkpoint()
    assertEquals(empty.checkpointLsn, Some(0))
    val emptyResult = empty.recover()
    assertEquals(emptyResult.loserTxns, Set.empty[Int])
    assertEquals(emptyResult.redoneLsns, Vector.empty)
    assertEquals(emptyResult.undoneLsns, Vector.empty)

    val aries = new AriesRecoveryEngine()
    val b1 = aries.appendLog(1, LogRecordType.Begin, 0)
    val u1 = aries.appendLog(
      1,
      LogRecordType.Update,
      b1.lsn,
      pageId = Some(10),
      beforeVal = Some(0),
      afterVal = Some(5)
    )
    aries.appendLog(1, LogRecordType.Commit, u1.lsn)
    aries.checkpoint()
    assertEquals(aries.checkpointLsn, Some(3))
    val b2 = aries.appendLog(2, LogRecordType.Begin, 0)
    val u2 = aries.appendLog(
      2,
      LogRecordType.Update,
      b2.lsn,
      pageId = Some(20),
      beforeVal = Some(7),
      afterVal = Some(9)
    )

    val result = aries.recover()
    assertEquals(result.loserTxns, Set(2))
    assertEquals(result.undoneLsns, Vector(u2.lsn))
    assertEquals(aries.diskPages(10).value, 5)
    assertEquals(aries.diskPages(20).value, 7)
  }

  private val genTxnSpec: Gen[(Boolean, List[(Int, Boolean)])] =
    for
      committed <- Gen.oneOf(true, false)
      count <- Gen.choose(1, 3)
      updates <- Gen.listOfN(
        count,
        for
          delta <- Gen.choose(1, 50)
          flushed <- Gen.oneOf(true, false)
        yield (delta, flushed)
      )
    yield (committed, updates)

  private val genTransactions: Gen[List[(Boolean, List[(Int, Boolean)])]] =
    for
      count <- Gen.choose(1, 4)
      txns <- Gen.listOfN(count, genTxnSpec)
    yield txns

  property(
    "recovery preserves committed values, reverts loser values, logs CLRs, and is idempotent"
  ) {
    forAll(genTransactions) { transactions =>
      val aries = new AriesRecoveryEngine()
      val expectedValues = mutable.LinkedHashMap.empty[Int, Int]
      val loserIds = mutable.Set.empty[Int]
      val loserUpdateLsns = mutable.Set.empty[Int]

      transactions.zipWithIndex.foreach { case ((committed, updates), index) =>
        val txnId = index + 1
        val pageId = txnId
        val begin = aries.appendLog(txnId, LogRecordType.Begin, 0)
        var prevLsn = begin.lsn
        var pageValue = 0
        val updateLsns = mutable.ArrayBuffer.empty[Int]

        updates.foreach { case (delta, flushed) =>
          val before = pageValue
          val after = before + delta
          val record = aries.appendLog(
            txnId,
            LogRecordType.Update,
            prevLsn,
            pageId = Some(pageId),
            beforeVal = Some(before),
            afterVal = Some(after)
          )
          prevLsn = record.lsn
          updateLsns += record.lsn
          pageValue = after
          if flushed then aries.diskPages(pageId) = new DiskPage(after, record.lsn)
        }

        if committed then
          aries.appendLog(txnId, LogRecordType.Commit, prevLsn)
          expectedValues(pageId) = pageValue
        else
          loserIds += txnId
          loserUpdateLsns ++= updateLsns
          expectedValues(pageId) = 0
      }

      val preRecoveryLogLength = aries.log.length
      val result = aries.recover()

      assertEquals(result.loserTxns, loserIds.toSet)
      assertEquals(result.undoneLsns.toSet, loserUpdateLsns.toSet)
      expectedValues.foreach { case (pageId, expectedValue) =>
        assertEquals(aries.diskPages(pageId).value, expectedValue)
      }
      assertEquals(aries.log.length, preRecoveryLogLength + loserUpdateLsns.size)
      assert(aries.log.takeRight(loserUpdateLsns.size).forall(_.recordType == LogRecordType.Clr))

      val second = aries.recover()
      assertEquals(second.undoneLsns, Vector.empty)
      assertEquals(aries.log.length, preRecoveryLogLength + loserUpdateLsns.size)
      expectedValues.foreach { case (pageId, expectedValue) =>
        assertEquals(aries.diskPages(pageId).value, expectedValue)
      }
    }
  }

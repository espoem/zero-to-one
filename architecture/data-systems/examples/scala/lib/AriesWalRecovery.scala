package datasys

import scala.collection.mutable

enum LogRecordType:
  case Begin, Update, Commit, Clr

final class DiskPage(var value: Int, var pageLsn: Int)

final case class LogRecord(
    lsn: Int,
    prevLsn: Int,
    txnId: Int,
    recordType: LogRecordType,
    pageId: Option[Int] = None,
    beforeVal: Option[Int] = None,
    afterVal: Option[Int] = None,
    undoNextLsn: Option[Int] = None
)

final case class RecoveryResult(
    loserTxns: Set[Int],
    redoneLsns: Vector[Int],
    undoneLsns: Vector[Int]
)

/** ARIES recovery engine with Analysis, repeating-history Redo, and CLR-based Undo. */
final class AriesRecoveryEngine:
  val log: mutable.ArrayBuffer[LogRecord] = mutable.ArrayBuffer.empty
  var currentLsn: Int = 1
  var checkpointLsn: Option[Int] = None

  /** The open transactions at the checkpoint, each with its last LSN. */
  var checkpointTxns: Map[Int, Int] = Map.empty
  val diskPages: mutable.Map[Int, DiskPage] = mutable.LinkedHashMap.empty

  def appendLog(
      txnId: Int,
      recordType: LogRecordType,
      prevLsn: Int,
      pageId: Option[Int] = None,
      beforeVal: Option[Int] = None,
      afterVal: Option[Int] = None,
      undoNextLsn: Option[Int] = None
  ): LogRecord =
    val lsn = currentLsn
    currentLsn += 1
    val record = LogRecord(
      lsn = lsn,
      prevLsn = prevLsn,
      txnId = txnId,
      recordType = recordType,
      pageId = pageId,
      beforeVal = beforeVal,
      afterVal = afterVal,
      undoNextLsn = undoNextLsn
    )
    log += record
    record

  def checkpoint(): Unit =
    checkpointTxns = log.foldLeft(Map.empty[Int, Int]) { (open, rec) =>
      if rec.recordType == LogRecordType.Commit then open - rec.txnId
      else open.updated(rec.txnId, rec.lsn)
    }
    checkpointLsn = Some(currentLsn - 1)

  def recover(): RecoveryResult =
    val startLsn = checkpointLsn.getOrElse(1)

    // 1. Analysis pass
    val activeTxns = mutable.LinkedHashSet.from(checkpointTxns.keys)
    val dirtyPageTable = mutable.LinkedHashMap.empty[Int, Int]
    val txnLastLsn = mutable.LinkedHashMap.from(checkpointTxns)

    var i = math.max(startLsn - 1, 0)
    while i < log.length do
      val rec = log(i)
      txnLastLsn(rec.txnId) = rec.lsn
      rec.recordType match
        case LogRecordType.Begin  => activeTxns += rec.txnId
        case LogRecordType.Commit => activeTxns -= rec.txnId
        case LogRecordType.Update =>
          rec.pageId.foreach { pageId =>
            if !dirtyPageTable.contains(pageId) then dirtyPageTable(pageId) = rec.lsn
          }
        case LogRecordType.Clr => ()
      i += 1

    val loserTxns: Set[Int] = activeTxns.toSet
    var minRecLsn = if log.nonEmpty then log(0).lsn else 1
    dirtyPageTable.values.foreach { recLsn =>
      if recLsn < minRecLsn then minRecLsn = recLsn
    }

    // 2. Redo pass (repeating history)
    val redoneLsns = mutable.ArrayBuffer.empty[Int]
    i = math.max(minRecLsn - 1, 0)
    while i < log.length do
      val rec = log(i)
      rec.recordType match
        case LogRecordType.Update | LogRecordType.Clr =>
          val pageId = rec.pageId.getOrElse(
            throw new IllegalStateException(s"Log record ${rec.lsn} lacks a pageId")
          )
          val page = diskPages.getOrElse(pageId, new DiskPage(0, 0))
          if page.pageLsn < rec.lsn then
            page.value = rec.afterVal.getOrElse(
              throw new IllegalStateException(s"Log record ${rec.lsn} lacks an afterVal")
            )
            page.pageLsn = rec.lsn
            diskPages(pageId) = page
            redoneLsns += rec.lsn
        case _ => ()
      i += 1

    // 3. Undo pass (rolling back loser transactions from highest LSN down)
    val undoneLsns = mutable.ArrayBuffer.empty[Int]
    val undoCandidates = mutable.ArrayBuffer.empty[Int]
    loserTxns.foreach { loser =>
      txnLastLsn.get(loser).foreach { lastLsn =>
        if lastLsn != 0 then undoCandidates += lastLsn
      }
    }

    while undoCandidates.nonEmpty do
      val lsnToUndo = undoCandidates.max
      undoCandidates.remove(undoCandidates.indexOf(lsnToUndo))
      val rec = log(lsnToUndo - 1)

      rec.recordType match
        case LogRecordType.Update =>
          val clr = appendLog(
            txnId = rec.txnId,
            recordType = LogRecordType.Clr,
            prevLsn = lsnToUndo,
            pageId = rec.pageId,
            beforeVal = rec.afterVal,
            afterVal = rec.beforeVal,
            undoNextLsn = Some(rec.prevLsn)
          )

          val pageId = rec.pageId.getOrElse(
            throw new IllegalStateException(s"Update record ${rec.lsn} lacks a pageId")
          )
          val page = diskPages.getOrElseUpdate(pageId, new DiskPage(0, 0))
          page.value = rec.beforeVal.getOrElse(
            throw new IllegalStateException(s"Update record ${rec.lsn} lacks a beforeVal")
          )
          page.pageLsn = clr.lsn
          diskPages(pageId) = page
          undoneLsns += rec.lsn

          if rec.prevLsn > 0 then undoCandidates += rec.prevLsn

        case LogRecordType.Clr if rec.undoNextLsn.exists(_ > 0) =>
          undoCandidates += rec.undoNextLsn.get

        case _ =>
          if rec.prevLsn > 0 then undoCandidates += rec.prevLsn

    RecoveryResult(loserTxns, redoneLsns.toVector, undoneLsns.toVector)

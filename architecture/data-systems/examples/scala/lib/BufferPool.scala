package datasys

import scala.collection.mutable

final class Frame(val frameId: Int):
  var pageId: Option[Int] = None
  val data: Array[Byte] = new Array[Byte](BufferPoolManager.PageSize)
  var pinCount: Int = 0
  var isDirty: Boolean = false
  var usageBit: Int = 0
  var pageLsn: Long = 0L

object BufferPoolManager:
  val PageSize: Int = 4096
  val InitialPoolSize: Int = 4

/** Fixed-size buffer pool with pinning, CLOCK replacement, and the WAL flush invariant. */
final class BufferPoolManager(val poolSize: Int = BufferPoolManager.InitialPoolSize):
  val frames: Vector[Frame] = Vector.tabulate(poolSize)(i => new Frame(i))
  val pageTable: mutable.Map[Int, Int] = mutable.Map.empty
  var clockHand: Int = 0
  var flushedLsn: Long = 0L
  val diskStorage: mutable.Map[Int, Array[Byte]] = mutable.Map.empty

  def fetchPage(pageId: Int): Frame =
    pageTable.get(pageId) match
      case Some(frameId) =>
        val frame = frames(frameId)
        frame.pinCount += 1
        frame.usageBit = 1
        frame
      case None =>
        findVictimFrame() match
          case None =>
            throw new IllegalStateException(
              "All buffer frames are currently pinned! Buffer pool exhausted."
            )
          case Some(victimFrame) =>
            if victimFrame.isDirty then
              victimFrame.pageId.foreach(oldPageId => flushPage(oldPageId))

            victimFrame.pageId.foreach(oldPageId => pageTable.remove(oldPageId))

            val diskData =
              diskStorage.getOrElse(pageId, new Array[Byte](BufferPoolManager.PageSize))
            victimFrame.pageId = Some(pageId)
            System.arraycopy(diskData, 0, victimFrame.data, 0, diskData.length)
            victimFrame.pinCount = 1
            victimFrame.isDirty = false
            victimFrame.usageBit = 1
            victimFrame.pageLsn = 0L

            pageTable(pageId) = victimFrame.frameId
            victimFrame

  def unpinPage(pageId: Int, isDirty: Boolean): Unit =
    pageTable.get(pageId).foreach { frameId =>
      val frame = frames(frameId)
      if frame.pinCount > 0 then frame.pinCount -= 1
      if isDirty then frame.isDirty = true
    }

  def flushPage(pageId: Int): Unit =
    pageTable.get(pageId).foreach { frameId =>
      val frame = frames(frameId)
      if flushedLsn < frame.pageLsn then
        throw new IllegalStateException(
          s"WAL Invariant Violation: flushedLsn ($flushedLsn) < pageLsn (${frame.pageLsn}). Cannot flush dirty page before WAL!"
        )

      diskStorage(pageId) = frame.data.clone()
      frame.isDirty = false
    }

  private def findVictimFrame(): Option[Frame] =
    var attempts = 0
    var victim: Option[Frame] = None
    while attempts < poolSize * 2 && victim.isEmpty do
      val frame = frames(clockHand)
      clockHand = (clockHand + 1) % poolSize

      if frame.pinCount == 0 then
        if frame.usageBit == 0 then victim = Some(frame)
        else frame.usageBit = 0
      attempts += 1
    victim

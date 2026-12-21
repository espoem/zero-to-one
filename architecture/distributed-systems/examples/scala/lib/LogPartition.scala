package distsys

import scala.collection.mutable

final case class MessageRecord(offset: Int, key: String, payload: String)

/** Log partition where consumers may only read up to the high watermark. */
final class LogPartition:
  val records: mutable.ArrayBuffer[MessageRecord] = mutable.ArrayBuffer.empty
  var highWatermark = 0

  def append(key: String, payload: String): Int =
    val offset = records.length
    records += MessageRecord(offset, key, payload)
    offset

  def advanceHighWatermark(newHW: Int): Unit =
    highWatermark = math.min(newHW, records.length)

  def readConsumer(fromOffset: Int): Vector[MessageRecord] =
    val safeEnd = highWatermark
    if fromOffset >= safeEnd then Vector.empty
    else
      // Match JS Array.prototype.slice semantics, including negative offsets.
      val length = records.length
      val end =
        if safeEnd < 0 then math.max(length + safeEnd, 0)
        else math.min(safeEnd, length)
      val start =
        if fromOffset < 0 then math.max(length + fromOffset, 0)
        else math.min(fromOffset, length)
      if start >= end then Vector.empty else records.slice(start, end).toVector

  def LEO: Int = records.length

/** Simple hash mapping partition keys to partitions. */
def hashPartitionKey(key: String, numPartitions: Int): Int =
  var hash = 0
  var i = 0
  while i < key.length do
    hash = hash * 31 + key.charAt(i).toInt
    i += 1
  ((hash.toLong & 0xffffffffL) % numPartitions).toInt

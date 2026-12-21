package datasys

import scala.collection.mutable

final case class StreamEvent(
    offset: Int,
    key: String,
    value: Option[String],
    timestamp: Long
)

/** Append-only mutation log and stream-table materialization with log compaction. */
final class StreamTableEngine:
  val events: mutable.ArrayBuffer[StreamEvent] = mutable.ArrayBuffer.empty
  private var currentOffset: Int = 0

  def append(
      key: String,
      value: Option[String],
      timestamp: Long = System.currentTimeMillis()
  ): StreamEvent =
    val event = StreamEvent(currentOffset, key, value, timestamp)
    currentOffset += 1
    events += event
    event

  def materializeTable(): Map[String, String] =
    val table = mutable.LinkedHashMap.empty[String, String]
    events.foreach { event =>
      event.value match
        case None        => table.remove(event.key)
        case Some(value) => table(event.key) = value
    }
    table.toMap

  def compactLog(): Vector[StreamEvent] =
    val latestPerKey = mutable.LinkedHashMap.empty[String, StreamEvent]
    events.foreach(event => latestPerKey(event.key) = event)
    latestPerKey.values.filter(_.value.isDefined).toVector.sortBy(_.offset)

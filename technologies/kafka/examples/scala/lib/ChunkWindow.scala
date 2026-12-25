package kafkatrack

enum TableLogEntry:
  case Low
  case High

  /** A row of None means that the row was deleted. */
  case Change(key: String, row: Option[String])

final case class RowEvent(
    key: String,
    row: Option[String],
    fromSnapshot: Boolean
)

/** Merges one chunk of a table with the changes that happen while the chunk is
  * read.
  */
class ChunkWindow:
  private var changed: Option[Set[String]] = None
  private var chunk: Option[Map[String, String]] = None

  /** Takes the rows that were selected after the low and before the high
    * watermark.
    */
  def load(rows: Map[String, String]): Unit = chunk = Some(rows)

  /** Handles the next entry of the database log and returns the events to send.
    */
  def read(entry: TableLogEntry): Vector[RowEvent] = entry match
    case TableLogEntry.Change(key, row) =>
      changed = changed.map(_ + key)
      Vector(RowEvent(key, row, fromSnapshot = false))
    case TableLogEntry.Low =>
      changed = Some(Set.empty)
      Vector.empty
    case TableLogEntry.High =>
      val unchanged =
        for
          keys <- changed
          rows <- chunk
        yield rows -- keys
      // A refused high watermark must leave the window as it was.
      val fresh = unchanged.getOrElse(
        throw IllegalStateException("high watermark without a chunk")
      )
      changed = None
      chunk = None
      fresh
        .map((key, row) => RowEvent(key, Some(row), fromSnapshot = true))
        .toVector

package kafkatrack

import scala.collection.mutable

/** Debezium sends this text for a large PostgreSQL value that the update did
  * not change.
  */
val Unavailable = "__debezium_unavailable_value"

type Row = Map[String, String]

/** `lsn` is the position in the database log. An `after` of None means that the
  * row was deleted.
  */
final case class ChangeEvent(key: String, lsn: Long, after: Option[Row])

/** Copies a table from change events that may arrive more than once. */
class TableCopy:
  private val entries = mutable.Map.empty[String, ChangeEvent]

  /** Returns false if this change or a newer one was applied before. */
  def apply(event: ChangeEvent): Boolean =
    val known = entries.get(event.key)
    if known.exists(event.lsn <= _.lsn) then false
    else
      val before = known.flatMap(_.after).getOrElse(Map.empty)
      entries(event.key) =
        event.copy(after = event.after.map(complete(_, before)))
      true

  def get(key: String): Option[Row] = entries.get(key).flatMap(_.after)

  private def complete(after: Row, before: Row): Row = after.map {
    case (column, Unavailable) =>
      column -> before.getOrElse(
        column,
        throw IllegalArgumentException(
          s"the old value of $column is not known"
        )
      )
    case other => other
  }

package valkeytrack

enum SyncKind:
  case Partial, Full

/** One server. Its data are the list of all writes, so that two servers are
  * easy to compare.
  */
final class ReplicatedLog(firstHistory: String, backlogLength: Int):
  private var writes = Vector.empty[String]

  /** Names one history of the data. */
  private var history = firstHistory

  /** The history before the promotion, valid only up to this offset. */
  private var previous = Option.empty[(String, Int)]

  def data: Vector[String] = writes
  def write(value: String): Unit = writes :+= value

  /** Makes a replica the new primary. From here on its data can differ from the
    * old primary.
    */
  def promote(newHistory: String): Unit =
    previous = Some(history -> writes.length)
    history = newHistory

  /** Brings this server to the state of the primary, if possible only with the
    * missing part.
    */
  def syncFrom(primary: ReplicatedLog): SyncKind =
    val offset = writes.length
    val partial = primary.canContinue(history, offset)
    if partial then writes ++= primary.writes.drop(offset)
    else writes = primary.writes
    history = primary.history
    previous = primary.previous
    if partial then SyncKind.Partial else SyncKind.Full

  private def canContinue(name: String, offset: Int): Boolean =
    val known = (name == history && offset <= writes.length) ||
      previous.exists((old, until) => name == old && offset <= until)
    known && writes.length - offset <= backlogLength

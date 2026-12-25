package kafkatrack

private final class Pending(val offset: Int, var done: Boolean = false)

class CommitTracker(initialPosition: Int):
  private val pending = scala.collection.mutable.ArrayDeque.empty[Pending]
  private var committable = initialPosition

  def position: Int = committable

  def start(offset: Int): Unit =
    val last = if pending.nonEmpty then pending.last.offset else committable - 1
    if offset <= last then
      throw IllegalArgumentException(s"offset $offset is not after $last")
    pending.append(Pending(offset))

  def finish(offset: Int): Unit =
    val record = pending
      .find(_.offset == offset)
      .getOrElse(
        throw IllegalArgumentException(s"offset $offset is not in progress")
      )
    record.done = true
    while pending.nonEmpty && pending.head.done do
      committable = pending.removeHead().offset + 1

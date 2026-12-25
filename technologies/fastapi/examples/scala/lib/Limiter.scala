package fastapitrack

/** Who works and who waits, in the order of arrival. */
final case class Limiter(
    limit: Int,
    active: Vector[Int] = Vector.empty,
    waiting: Vector[Int] = Vector.empty
):
  /** A task asks for a place. It starts at once or goes to the end of the
    * queue.
    */
  def enter(task: Int): Limiter =
    if active.size < limit then copy(active = active :+ task)
    else copy(waiting = waiting :+ task)

  /** A task is finished, or it gives up while it waits. A free place goes to
    * the first in the queue.
    */
  def leave(task: Int): Limiter =
    val working = active.filterNot(_ == task)
    val (next, rest) =
      waiting.filterNot(_ == task).splitAt(limit - working.size)
    copy(active = working ++ next, waiting = rest)

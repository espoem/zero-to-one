package fastapitrack

final case class FeedEvent[T](id: Int, data: T)

/** The last events, at most `size` of them. The ids are 1, 2, 3, … without a
  * gap.
  */
final case class EventFeed[T](
    size: Int,
    newest: Int = 0,
    events: Vector[FeedEvent[T]] = Vector.empty[FeedEvent[T]]
):
  def publish(data: T): EventFeed[T] =
    val next = FeedEvent(newest + 1, data)
    copy(newest = next.id, events = (events :+ next).takeRight(size))

  /** Everything after the last event that a client has seen. `None` means that
    * the feed no longer has all of it, or that the id is newer than the feed.
    */
  def after(seen: Int): Option[Vector[FeedEvent[T]]] =
    val oldest = newest - events.size + 1
    Option.when(seen >= oldest - 1 && seen <= newest)(
      events.drop(seen - oldest + 1)
    )

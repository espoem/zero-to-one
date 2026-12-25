package nesttrack

/** The last events of a feed, for clients that lose the connection for a
  * moment. `run` is a new number after each start of the server, because the
  * IDs begin again.
  */
final case class EventFeed[T](
    run: Int,
    keep: Int,
    lastId: Int = 0,
    events: Vector[(Int, T)] = Vector.empty
):
  def publish(data: T): EventFeed[T] =
    val id = lastId + 1
    copy(lastId = id, events = (events :+ (id, data)).takeRight(keep))

  /** The events that a client has missed. `None` means: the feed does not know
    * them any more, reload.
    */
  def resume(clientRun: Int, seen: Int): Option[Vector[(Int, T)]] =
    val oldest = lastId - events.size + 1
    Option.when(clientRun == run && seen + 1 >= oldest)(
      events.filter(_._1 > seen)
    )

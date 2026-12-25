package nesttrack

enum ServerEvent:
  /** `DelayOver` comes when all routers have seen that the server is not ready.
    */
  case Signal, DelayOver, RequestStarts, RequestEnds

/** What a server does when it has to stop. Routers send new requests only to
  * ready servers.
  */
final case class ServerState(
    ready: Boolean = true,
    listening: Boolean = true,
    active: Int = 0,
    database: Boolean = true
):
  def next(event: ServerEvent): ServerState =
    val changed = event match
      case ServerEvent.Signal                     => copy(ready = false)
      case ServerEvent.DelayOver if !ready        => copy(listening = false)
      case ServerEvent.RequestStarts if listening => copy(active = active + 1)
      case ServerEvent.RequestEnds if active > 0  => copy(active = active - 1)
      case _                                      => this
    // The last request closes the door behind it.
    if !changed.listening && changed.active == 0
    then changed.copy(database = false)
    else changed

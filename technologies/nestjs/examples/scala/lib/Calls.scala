package nesttrack

/** The open calls of a client that shares one connection. */
final case class Calls(lastId: Int = 0, waiting: Set[Int] = Set.empty):
  /** The ID travels with the request, and the answer brings it back. */
  def begin: (Calls, Int) =
    val id = lastId + 1
    (Calls(id, waiting + id), id)

  /** An answer or a timeout. `false` means: the call has ended before, ignore
    * the answer.
    */
  def finish(id: Int): (Calls, Boolean) =
    (copy(waiting = waiting - id), waiting(id))

  /** The connection is gone. All returned calls end with an error. */
  def disconnect: (Calls, Set[Int]) = (copy(waiting = Set.empty), waiting)

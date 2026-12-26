package githubactions

enum Queue:
  case Single(cancelInProgress: Boolean = false)
  case Max(limit: Int = 100)

/** The state of one concurrency group. Runs are numbered in the order in which
  * they arrive.
  */
final case class ConcurrencyGroup(
    queue: Queue,
    running: Option[Int] = None,
    pending: Vector[Int] = Vector.empty,
    finished: Vector[Int] = Vector.empty,
    cancelled: Vector[Int] = Vector.empty,
    stopping: Boolean = false
):

  def arrive(run: Int): ConcurrencyGroup = queue match
    case _ if running.isEmpty                      => copy(running = Some(run))
    case Queue.Max(limit) if pending.size >= limit =>
      copy(cancelled = cancelled :+ run)
    case Queue.Max(_)                   => copy(pending = pending :+ run)
    case Queue.Single(cancelInProgress) =>
      copy(
        pending = Vector(run),
        cancelled = cancelled ++ pending,
        stopping = cancelInProgress
      )

  /** The running run ends, and only then does the next one start. */
  def leave: ConcurrencyGroup =
    val next = copy(
      running = pending.headOption,
      pending = pending.drop(1),
      stopping = false
    )
    if stopping then next.copy(cancelled = cancelled ++ running)
    else next.copy(finished = finished ++ running)

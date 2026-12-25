package kafkatrack

final case class WindowCount(key: String, start: Long, count: Int)

/** Counts records per key and time window, and closes a window when enough time
  * has passed.
  */
class WindowedCount(size: Long, grace: Long):
  private var open = Map.empty[Long, Map[String, Int]]
  private var streamTime = 0L

  /** Counts one record. Returns the new count, or None if its window is already
    * closed.
    */
  def add(key: String, timestamp: Long): Option[WindowCount] =
    streamTime = math.max(streamTime, timestamp)
    val start = timestamp - (timestamp % size)
    if isClosed(start) then None
    else
      val counts = open.getOrElse(start, Map.empty)
      val count = counts.getOrElse(key, 0) + 1
      open = open.updated(start, counts.updated(key, count))
      Some(WindowCount(key, start, count))

  /** Removes the closed windows and returns their final counts, oldest window
    * first.
    */
  def takeClosed(): Vector[WindowCount] =
    val starts = open.keys.filter(isClosed).toVector.sorted
    starts.flatMap { start =>
      val counts = open.getOrElse(start, Map.empty)
      open = open - start
      counts.toVector.map((key, count) => WindowCount(key, start, count))
    }

  private def isClosed(start: Long): Boolean =
    start + size + grace <= streamTime

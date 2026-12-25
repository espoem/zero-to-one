package kafkatrack

private final class Sample(
    val start: Long,
    var last: Long,
    var bytes: Long
)

/** Measures the byte rate of one group of clients and says how long they must
  * wait.
  */
class QuotaMeter(quota: Double, count: Int = 11, length: Long = 1000L):
  private var samples = Vector.empty[Sample]

  /** Counts a request and returns the delay in milliseconds. 0 means no
    * throttling.
    */
  def record(bytes: Long, now: Long): Long =
    samples.lastOption match
      case Some(current) if now - current.start < length =>
        current.last = now
        current.bytes += bytes
      case _ =>
        samples = samples :+ Sample(now, now, bytes)
        // One sample more than needed, because the oldest may lie only partly in the window.
        if samples.length > count + 1 then samples = samples.tail
    samples =
      samples.filter(sample => now - sample.last < count.toLong * length)

    val span = window(now)
    val total = samples.iterator.map(_.bytes).sum.toDouble
    val rate = total / (span.toDouble / 1000.0)
    if rate > quota then math.round(((rate - quota) / quota) * span) else 0L

  /** A new client counts as if it had been silent before, so a short burst is
    * allowed.
    */
  private def window(now: Long): Long =
    val elapsed = now - samples.head.start
    val missing =
      math.max(
        0L,
        count.toLong - 1L - math
          .floor(elapsed.toDouble / length.toDouble)
          .toLong
      )
    math.max(elapsed + missing * length, 1L)

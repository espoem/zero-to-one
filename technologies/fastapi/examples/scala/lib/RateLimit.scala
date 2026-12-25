package fastapitrack

/** `interval` time units per request on average, and `burst` requests at once
  * after a quiet time.
  */
final case class Rate(interval: Int, burst: Int)

object RateLimit:

  /** Decides about one request. `free` is the moment when everything used so
    * far is paid back. Returns the new moment and how long the client has to
    * wait. A wait of 0 means yes.
    */
  def take(free: Int, now: Int, rate: Rate): (Int, Int) =
    val start = free.max(now)
    val wait = start - now - (rate.burst - 1) * rate.interval
    if wait > 0 then (free, wait) else (start + rate.interval, 0)

package valkeytrack

/** All times are in the same unit, and `loadTime` is how long the last load
  * took. A `beta` of more than 1 refreshes earlier, less than 1 later.
  */
final case class Freshness(
    now: Double,
    expiresAt: Double,
    loadTime: Double,
    beta: Double = 1
):
  /** Decides at each read whether this reader loads the value again before it
    * expires.
    */
  def refreshEarly(random: () => Double): Boolean =
    // 1 − random() is never 0, so the logarithm is always finite.
    val lead = -loadTime * beta * math.log(1 - random())
    now + lead >= expiresAt

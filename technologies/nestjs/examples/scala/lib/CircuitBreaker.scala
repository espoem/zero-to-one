package nesttrack

enum BreakerMode:
  case Closed, Open, Probing

/** A circuit breaker for calls to another service. The epoch grows when the
  * breaker opens and when a probe starts. Results of older calls do not count.
  */
final case class CircuitBreaker(
    maxFailures: Int,
    pause: Int,
    mode: BreakerMode = BreakerMode.Closed,
    failures: Int = 0,
    openUntil: Int = 0,
    epoch: Int = 1
):
  /** May a call start now? The caller keeps the epoch and gives it to `record`.
    */
  def allow(now: Int): (CircuitBreaker, Boolean) = mode match
    case BreakerMode.Closed                   => (this, true)
    case BreakerMode.Open if now >= openUntil =>
      (copy(mode = BreakerMode.Probing, epoch = epoch + 1), true)
    case _ => (this, false)

  def record(called: Int, success: Boolean, now: Int): CircuitBreaker =
    if called != epoch then this
    else if success then copy(mode = BreakerMode.Closed, failures = 0)
    else if mode == BreakerMode.Closed && failures + 1 < maxFailures then
      copy(failures = failures + 1)
    else
      copy(
        mode = BreakerMode.Open,
        failures = failures + 1,
        openUntil = now + pause,
        epoch = epoch + 1
      )

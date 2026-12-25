package valkeytrack

/** A lock with an expiry time. Every successful request gets a higher token
  * than all before.
  */
final class FencedLock:
  private var holder = Option.empty[Int]
  private var until = 0
  private var lastToken = 0

  def acquire(now: Int, lifetime: Int): Option[Int] =
    if holder.isDefined && now < until then None
    else
      lastToken += 1
      holder = Some(lastToken)
      until = now + lifetime
      holder

  /** Only the present holder can release. Returns false for everybody else. */
  def release(token: Int, now: Int): Boolean =
    val own = holder.contains(token) && now < until
    if own then holder = None
    own

/** Data that remembers the highest token it has seen and refuses lower ones. */
final class FencedResource[V]:
  private var highest = 0
  private var current = Option.empty[V]

  def value: Option[V] = current

  def write(token: Int, value: V): Boolean =
    val accepted = token >= highest
    if accepted then
      highest = token
      current = Some(value)
    accepted

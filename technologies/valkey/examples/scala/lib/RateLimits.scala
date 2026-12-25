package valkeytrack

enum Decision:
  case Allowed
  case Refused(retryAfter: Int)

/** Counts requests in fixed windows, like `INCREX key EX … ENX UBOUND limit`.
  */
final class FixedWindow(limit: Int, length: Int):
  private var count = 0
  private var endsAt = 0

  def request(now: Int): Decision =
    if now >= endsAt then
      count = 0
      endsAt = now + length
    if count >= limit then Decision.Refused(endsAt - now)
    else
      count += 1
      Decision.Allowed

/** The generic cell rate algorithm. It allows one request per `interval` on
  * average and up to `burst` at once, and it stores one number.
  */
final class Gcra(interval: Int, burst: Int):
  /** The theoretical arrival time: when the bucket would be empty again. */
  private var arrival = 0

  def request(now: Int): Decision =
    val next = math.max(arrival, now) + interval
    val allowedAt = next - interval * burst
    if now < allowedAt then Decision.Refused(allowedAt - now)
    else
      arrival = next
      Decision.Allowed

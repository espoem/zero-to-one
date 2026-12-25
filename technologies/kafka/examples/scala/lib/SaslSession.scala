package kafkatrack

final case class Login(
    principal: String,
    // Time of the successful login.
    at: Long,
    // End of a token. A password has no end.
    credentialEnds: Long = Long.MaxValue
)

/** One connection of a client that logged in with SASL, as the broker sees it.
  */
class SaslSession(login: Login, maxAge: Long):
  private val user = login.principal
  private var ends = endOf(login)
  private var open = true

  def principal: String = user

  /** A normal request. The broker closes the connection when the session is
    * over.
    */
  def request(now: Long): Boolean =
    if now > ends then open = false
    open

  /** A successful new login on the same connection. */
  def loginAgain(next: Login): Boolean =
    if next.principal != user then open = false
    if open then ends = endOf(next)
    open

  /** The broker closes the connection after a failed login. */
  def loginFailed(): Unit =
    open = false

  private def endOf(current: Login): Long =
    val limit =
      if maxAge > 0 then current.at + maxAge
      else Long.MaxValue
    math.min(current.credentialEnds, limit)

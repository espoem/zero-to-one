package fastapitrack

/** One sign-in of one user. Each refresh token of the session has a number.
  *
  * @param replacedAt
  *   when the newest token replaced the one before
  */
final case class RefreshSession(
    replacedAt: Int,
    newest: Int = 1,
    revoked: Boolean = false
):
  /** Exchanges the refresh token with this number for the next one. The token
    * before the newest works for `grace` more time units, because an answer can
    * get lost. Every older use ends the session.
    */
  def refresh(used: Int, now: Int, grace: Int): (RefreshSession, Option[Int]) =
    if revoked then (this, None)
    else if used == newest then
      (copy(replacedAt = now, newest = used + 1), Some(used + 1))
    else if used == newest - 1 && now - replacedAt <= grace then
      (this, Some(newest))
    else (copy(revoked = true), None)

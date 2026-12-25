package nesttrack

enum RefreshResult:
  case Renewed, Refused, Reuse

/** All refresh tokens that come from one sign-in, numbered 1, 2, 3, … Only the
  * token `current` still works.
  */
final case class TokenFamily(current: Int = 1, revoked: Boolean = false):
  /** Each token works once. A second use means that two parties have it, so the
    * family ends.
    */
  def refresh(token: Int): (TokenFamily, RefreshResult) =
    if revoked || token > current then (this, RefreshResult.Refused)
    else if token < current then (copy(revoked = true), RefreshResult.Reuse)
    else (copy(current = token + 1), RefreshResult.Renewed)

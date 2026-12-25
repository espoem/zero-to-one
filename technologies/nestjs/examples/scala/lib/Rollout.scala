package nesttrack

enum RolloutStep:
  case StopOld, StartNew, Wait, Done

/** The processes of one application while a new version replaces the old one.
  * `starting` processes do not answer yet.
  */
final case class Fleet(old: Int, starting: Int = 0, ready: Int = 0):
  /** The caller asks again after each change. `extra` processes may run above
    * `size`.
    */
  def next(size: Int, extra: Int): RolloutStep =
    val fresh = starting + ready
    if old == 0 && ready >= size then RolloutStep.Done
    else if old > 0 && old + ready > size then RolloutStep.StopOld
    else if fresh < size && old + fresh < size + extra then RolloutStep.StartNew
    else RolloutStep.Wait

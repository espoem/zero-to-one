package fastapitrack

enum JobState:
  case Open, Done, Failed

/** A job in a queue. Nobody may take an open job before `freeAt`. `attempt`
  * says how often a worker has taken it, and is also the pass for the newest
  * worker.
  */
final case class JobLease(
    freeAt: Int,
    attempt: Int = 0,
    state: JobState = JobState.Open
):

  /** A worker takes the job until `now + lease`. After the last attempt, the
    * job has failed.
    */
  def claim(now: Int, lease: Int, attempts: Int): Option[JobLease] =
    Option.when(state == JobState.Open && now >= freeAt):
      if attempt >= attempts then copy(state = JobState.Failed)
      else copy(attempt = attempt + 1, freeAt = now + lease)

  /** The worker of this attempt is ready. `None` means that somebody else has
    * the job now.
    */
  def finish(worker: Int): Option[JobLease] =
    Option.when(state == JobState.Open && attempt == worker)(
      copy(state = JobState.Done)
    )

  /** The worker needs more time, or it gives the job back and wants a pause
    * before the next try.
    */
  def postpone(worker: Int, until: Int): Option[JobLease] =
    Option.when(state == JobState.Open && attempt == worker)(
      copy(freeAt = until)
    )

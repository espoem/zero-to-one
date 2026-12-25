package kafkatrack

/** One look at a partition of a group. */
final case class LagSample(
    at: Long,
    // The committed offset of the group.
    committed: Long,
    // The end of the log.
    end: Long
)

enum LagState:
  case Ok, Behind, Stuck

/** Judges a partition by its movement, not by the size of the lag. Samples are
  * ordered by time. A single sample shows no movement and counts as `Ok`.
  */
def lagState(samples: Seq[LagSample]): LagState =
  if samples.length < 2 then LagState.Ok
  else
    val first = samples.head
    val last = samples.last
    if samples.exists(sample => sample.committed >= sample.end) then LagState.Ok
    else if last.committed == first.committed then LagState.Stuck
    else
      val lags = samples.map(sample => sample.end - sample.committed)
      val everGrowing = lags.zip(lags.tail).forall((prev, next) => next > prev)
      if everGrowing then LagState.Behind else LagState.Ok

/** How old is the oldest record that waits? Looks for the time when the log
  * ended where the group is now. Returns `None` if the samples do not reach
  * back far enough.
  */
def lagInTime(samples: Seq[LagSample]): Option[Double] =
  samples.lastOption match
    case None                                     => None
    case Some(last) if last.committed >= last.end => Some(0.0)
    case Some(last)                               =>
      samples
        .zip(samples.tail)
        .findLast((older, newer) =>
          older.end <= last.committed && last.committed < newer.end
        )
        .map { (older, newer) =>
          val share =
            (last.committed - older.end).toDouble / (newer.end - older.end).toDouble
          last.at.toDouble - (older.at.toDouble + share * (newer.at - older.at).toDouble)
        }

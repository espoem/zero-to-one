package kafkatrack

import scala.collection.mutable

final case class Segment(
    start: Int,
    /** The first offset after the segment. */
    end: Int
)

private enum SegmentCopy:
  case Idle, Running, Finished

private final class TrackedSegment(
    val segment: Segment,
    var local: Boolean,
    var remote: SegmentCopy
)

/** One partition whose closed segments move to remote storage. */
class TieredLog:
  private val segments = mutable.ArrayBuffer.empty[TrackedSegment]
  private var stableEnd = 0

  /** Closes the active segment, so that it can be copied. */
  def roll(records: Int): Unit =
    val start = segments.lastOption.map(_.segment.end).getOrElse(0)
    segments.append(
      TrackedSegment(Segment(start, start + records), true, SegmentCopy.Idle)
    )

  /** Every record before `offset` is committed and belongs to no open
    * transaction.
    */
  def stable(offset: Int): Unit =
    stableEnd = math.max(stableEnd, offset)

  /** Starts the copy of the oldest segment that is not remote yet. */
  def startCopy(): Option[Segment] =
    segments.find(_.remote != SegmentCopy.Finished) match
      case Some(next)
          if next.remote == SegmentCopy.Idle && next.segment.end <= stableEnd =>
        next.remote = SegmentCopy.Running
        Some(next.segment)
      case _ => None

  def finishCopy(): Unit =
    segments.find(_.remote == SegmentCopy.Running).foreach { running =>
      running.remote = SegmentCopy.Finished
    }

  /** The local retention time has passed for the oldest local segment. */
  def expireLocal(): Boolean =
    segments.find(_.local) match
      case Some(oldest) if oldest.remote == SegmentCopy.Finished =>
        oldest.local = false
        true
      case _ => false

  /** Where a consumer gets this offset from. */
  def source(offset: Int): "local" | "remote" | "nowhere" =
    segments.find(tracked =>
      tracked.segment.start <= offset && offset < tracked.segment.end
    ) match
      case None                                                    => "nowhere"
      case Some(tracked) if tracked.local                          => "local"
      case Some(tracked) if tracked.remote == SegmentCopy.Finished => "remote"
      case Some(_)                                                 => "nowhere"

  def end: Int =
    segments.lastOption.map(_.segment.end).getOrElse(0)

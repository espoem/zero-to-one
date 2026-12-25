package ansibletrack

import scala.annotation.tailrec

/** The size of a batch. */
enum Serial:
  case Hosts(count: Int)
  case Share(percent: Int)

object RollingUpdate:

  /** Splits hosts the way `serial` does: the last size repeats, and a share is rounded down. */
  def rollingBatches(hosts: Seq[String], sizes: List[Serial]): Seq[Seq[String]] =
    def count(serial: Serial): Int = serial match
      case Serial.Hosts(number)  => if number > 0 then number else hosts.size
      case Serial.Share(percent) => (percent * hosts.size / 100).max(1)
    @tailrec
    def split(rest: Seq[String], sizes: List[Serial], done: Seq[Seq[String]]): Seq[Seq[String]] =
      if rest.isEmpty then done
      else
        val (batch, later) = rest.splitAt(sizes.headOption.fold(hosts.size)(count))
        split(later, if sizes.sizeIs > 1 then sizes.tail else sizes, done :+ batch)
    split(hosts, sizes, Vector.empty)

  /** Whether more than the allowed share failed, or all of the batch. */
  def batchStops(failed: Int, size: Int, maxFailPercentage: Int): Boolean =
    failed == size || failed * 100 > maxFailPercentage * size

  /** The hosts that were changed before the update ended or stopped. */
  def rollingUpdate(
      batches: Seq[Seq[String]],
      maxFailPercentage: Int,
      bad: Set[String]
  ): Seq[String] =
    val stop = batches.indexWhere(b => batchStops(b.count(bad), b.size, maxFailPercentage))
    (if stop < 0 then batches else batches.take(stop + 1)).flatten

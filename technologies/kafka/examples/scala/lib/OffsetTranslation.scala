package kafkatrack

/** The same record has the offset `source` in one cluster and `target` in the
  * other.
  */
final case class OffsetSync(
    source: Int,
    target: Int
)

/** Finds a position in the copy for a group that has committed `committed` in
  * the original. Returns `None` if the group stands before everything that was
  * copied.
  */
def translateOffset(
    syncs: Seq[OffsetSync],
    committed: Int
): Option[Int] =
  syncs.findLast(_.source <= committed).map { sync =>
    // Between two known pairs we cannot know how many records were dropped, so we go back.
    if committed == sync.source then sync.target else sync.target + 1
  }

package kafkatrack

type Assignment = Map[String, Vector[Int]]

def rangeAssign(members: Seq[String], partitions: Int): Assignment =
  val sorted = members.sorted
  val share = partitions / sorted.size
  val remainder = partitions % sorted.size
  var next = 0
  sorted.zipWithIndex.map { case (member, index) =>
    val count = share + (if index < remainder then 1 else 0)
    val owned = Vector.range(next, next + count)
    next += count
    member -> owned
  }.toMap

def stickyAssign(
    previous: Assignment,
    members: Seq[String],
    partitions: Int
): Assignment =
  // Members that already own the most partitions get the larger shares, so fewer partitions move.
  val byOwned = members.sortBy(member =>
    (-previous.getOrElse(member, Vector.empty).size, member)
  )
  val share = partitions / members.size
  val remainder = partitions % members.size
  def quota(index: Int): Int = share + (if index < remainder then 1 else 0)

  val initial = byOwned.zipWithIndex.map { case (member, index) =>
    member -> previous.getOrElse(member, Vector.empty).take(quota(index))
  }.toMap
  val kept = initial.values.flatten.toSet
  var free = Vector.range(0, partitions).filterNot(kept)
  byOwned.zipWithIndex.map { case (member, index) =>
    val owned = initial(member)
    val needed = quota(index) - owned.size
    val (taken, rest) = free.splitAt(needed)
    free = rest
    member -> (owned ++ taken)
  }.toMap

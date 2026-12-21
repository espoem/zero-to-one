package distsys

import scala.collection.mutable

/** Grow-only counter (G-Counter). */
final class GCounter(val nodeId: String):
  val counts: mutable.Map[String, Int] = mutable.Map.empty
  def inc(value: Int = 1): Unit =
    counts(nodeId) = counts.getOrElse(nodeId, 0) + value
  def value: Int = counts.values.sum

object GCounter:
  def merge(a: GCounter, b: GCounter): GCounter =
    val res = GCounter("merged")
    for k <- (a.counts.keySet ++ b.counts.keySet) do
      res.counts(k) = math.max(a.counts.getOrElse(k, 0), b.counts.getOrElse(k, 0))
    res

/** Observed-remove set (OR-Set) with add-wins semantics. */
final class ORSet[T]:
  val addSet: mutable.Map[T, mutable.Set[String]] = mutable.Map.empty
  val tombstoneSet: mutable.Set[String] = mutable.Set.empty

  def add(elem: T, tag: String): Unit =
    val tags = addSet.getOrElseUpdate(elem, mutable.Set.empty)
    tags += tag

  def remove(elem: T): Unit =
    addSet.get(elem).foreach(tags => tombstoneSet ++= tags)

  def has(elem: T): Boolean =
    addSet
      .get(elem)
      .exists(tags => tags.exists(tag => !tombstoneSet.contains(tag)))

  def merge(other: ORSet[T]): Unit =
    for (elem, tags) <- other.addSet do
      val myTags = addSet.getOrElseUpdate(elem, mutable.Set.empty)
      myTags ++= tags
    tombstoneSet ++= other.tombstoneSet

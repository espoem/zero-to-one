package datasys

import scala.collection.mutable

final case class RingEntry(hash: Long, node: String)

/** Consistent hash ring with virtual nodes, FNV-1a hashing, and Murmur3-style avalanche mixing. */
final class ConsistentHashRing(val vnodes: Int = 50):
  private val ring: mutable.ArrayBuffer[RingEntry] = mutable.ArrayBuffer.empty

  def hash(str: String): Long =
    var h = 0x811c9dc5L.toInt
    var i = 0
    while i < str.length do
      h = h ^ str.charAt(i).toInt
      h = h * 0x01000193
      i += 1
    h = h ^ (h >>> 16)
    h = h * 0x85ebca6bL.toInt
    h = h ^ (h >>> 13)
    h = h * 0xc2b2ae35L.toInt
    h = h ^ (h >>> 16)
    h.toLong & 0xffffffffL

  def addNode(node: String): Unit =
    var i = 0
    while i < vnodes do
      val vnodeKey = s"$node#vn$i"
      ring += RingEntry(hash(vnodeKey), node)
      i += 1
    val sorted = ring.toVector.sortBy(_.hash)
    ring.clear()
    ring ++= sorted

  def removeNode(node: String): Unit =
    val kept = ring.filterNot(_.node == node)
    ring.clear()
    ring ++= kept

  def getNode(key: String): String =
    if ring.isEmpty then throw new IllegalStateException("Ring is empty")

    val keyHash = hash(key)
    val last = ring.length - 1

    if keyHash > ring(last).hash then ring(0).node
    else
      var left = 0
      var right = last
      var resultIdx = 0
      while left <= right do
        val mid = (left + right) >>> 1
        if ring(mid).hash >= keyHash then
          resultIdx = mid
          right = mid - 1
        else left = mid + 1
      ring(resultIdx).node

  private[datasys] def ringSnapshot: Vector[RingEntry] = ring.toVector

  def ringSize: Int = ring.length

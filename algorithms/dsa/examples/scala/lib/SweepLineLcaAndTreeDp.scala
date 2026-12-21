package dsa

final case class Interval(id: String, start: Int, end: Int)

/** Maximum overlap of half-open intervals [start, end) via sorted sweep events. */
def swipeMaxOverlap(intervals: Seq[Interval]): Int = {
  final case class Event(coordinate: Int, delta: Int)
  val events = intervals.flatMap { interval =>
    Seq(Event(interval.start, 1), Event(interval.end, -1))
  }
  val sortedEvents = events.sortBy(event => (event.coordinate, event.delta))
  var active = 0
  var peak = 0
  for (event <- sortedEvents) {
    active += event.delta
    if (active > peak) peak = active
  }
  peak
}

import scala.collection.mutable.ArrayBuffer

final case class Tree(
    parent: Vector[Int],
    depth: Vector[Int],
    children: Vector[Vector[Int]]
)

def buildTree(n: Int, parent: IndexedSeq[Int]): Tree = {
  val children = Array.fill(n)(ArrayBuffer.empty[Int])
  val depth = Array.fill(n)(0)
  var v = 1
  while (v < n) {
    val p = parent(v)
    children(p) += v
    depth(v) = depth(p) + 1
    v += 1
  }
  Tree(parent.toVector, depth.toVector, children.map(_.toVector).toVector)
}

def lcaClimb(tree: Tree, u0: Int, v0: Int): Int = {
  var u = u0
  var v = v0
  while (tree.depth(u) > tree.depth(v)) u = tree.parent(u)
  while (tree.depth(v) > tree.depth(u)) v = tree.parent(v)
  while (u != v) {
    u = tree.parent(u)
    v = tree.parent(v)
  }
  u
}

final class BinaryLifting(tree: Tree) {
  private val n = tree.parent.length
  private val depth = tree.depth
  private val levels = {
    val ceilLog = if (n > 1) 32 - Integer.numberOfLeadingZeros(n - 1) else 0
    math.max(1, ceilLog + 1)
  }
  private val up: Array[Array[Int]] = {
    val table = Array.fill(levels)(new Array[Int](n))
    var node = 0
    while (node < n) {
      table(0)(node) = tree.parent(node)
      node += 1
    }
    var level = 1
    while (level < levels) {
      node = 0
      while (node < n) {
        table(level)(node) = table(level - 1)(table(level - 1)(node))
        node += 1
      }
      level += 1
    }
    table
  }

  def lca(u0: Int, v0: Int): Int = {
    var u = u0
    var v = v0
    if (depth(u) < depth(v)) {
      val tmp = u
      u = v
      v = tmp
    }
    var diff = depth(u) - depth(v)
    var k = 0
    while (diff > 0) {
      if ((diff & 1) != 0) u = up(k)(u)
      diff >>= 1
      k += 1
    }
    if (u == v) u
    else {
      var level = up.length - 1
      while (level >= 0) {
        if (up(level)(u) != up(level)(v)) {
          u = up(level)(u)
          v = up(level)(v)
        }
        level -= 1
      }
      up(0)(u)
    }
  }
}

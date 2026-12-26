package dsa

final class TreeNode[T](val value: T) {
  var left: Option[TreeNode[T]] = None
  var right: Option[TreeNode[T]] = None
}

/** Morris in-order traversal: O(1) auxiliary space using temporary right threads. */
def morrisInOrder[T](root: Option[TreeNode[T]]): Vector[T] = {
  val result = Vector.newBuilder[T]
  var curr = root
  while (curr.isDefined) {
    val node = curr.get
    if (node.left.isEmpty) {
      result += node.value
      curr = node.right
    } else {
      var pred = node.left.get
      while (pred.right.isDefined && !pred.right.contains(node)) {
        pred = pred.right.get
      }
      if (pred.right.isEmpty) {
        pred.right = Some(node)
        curr = node.left
      } else {
        pred.right = None
        result += node.value
        curr = node.right
      }
    }
  }
  result.result()
}

/** Fenwick tree (binary indexed tree) over 0-indexed positions. */
final class FenwickTree(size: Int) {
  require(size >= 0, "size must be non-negative")
  private val tree: Array[Long] = Array.fill(size + 1)(0L)

  def add(index: Int, delta: Long): Unit = {
    require(index >= 0 && index < size, "index out of bounds")
    var i = index + 1
    while (i < tree.length) {
      tree(i) += delta
      i += i & -i
    }
  }

  def prefixSum(index: Int): Long = {
    require(index >= -1 && index < size, "index out of bounds")
    var sum = 0L
    var i = index + 1
    while (i > 0) {
      sum += tree(i)
      i -= i & -i
    }
    sum
  }

  def rangeSum(left: Int, right: Int): Long = {
    prefixSum(right) - (if (left > 0) prefixSum(left - 1) else 0L)
  }
}

/** The k largest values of a stream, largest first. Keeps at most k values in memory. */
def largestK(values: Iterator[Int], k: Int): Vector[Int] = {
  require(k >= 0, "k must be a non-negative integer")
  val kept = scala.collection.mutable.PriorityQueue.empty[Int](using Ordering.Int.reverse)
  values.foreach { value =>
    if (kept.size < k) kept.enqueue(value)
    else if (k > 0 && value > kept.head) {
      kept.dequeue()
      kept.enqueue(value)
    }
  }
  kept.dequeueAll[Int].toVector.reverse
}

/** Merges sorted lists. Equal values keep the order of the lists. */
def mergeSorted(lists: IndexedSeq[IndexedSeq[Int]]): Vector[Int] = {
  // (value, list, position), smallest first
  val heads =
    scala.collection.mutable.PriorityQueue
      .empty[(Int, Int, Int)](using Ordering[(Int, Int, Int)].reverse)
  def pushHead(list: Int, position: Int): Unit =
    if (position < lists(list).length) heads.enqueue((lists(list)(position), list, position))
  lists.indices.foreach(pushHead(_, 0))

  val merged = Vector.newBuilder[Int]
  while (heads.nonEmpty) {
    val (value, list, position) = heads.dequeue()
    merged += value
    pushHead(list, position + 1)
  }
  merged.result()
}

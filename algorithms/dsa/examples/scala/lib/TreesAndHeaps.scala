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

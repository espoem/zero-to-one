package dsa

import scala.collection.mutable
import scala.collection.mutable.ArrayBuffer

def topologicalSortKahn(numNodes: Int, edges: Seq[(Int, Int)]): Option[Vector[Int]] = {
  val adj = Array.fill(numNodes)(ArrayBuffer.empty[Int])
  val inDegree = Array.fill(numNodes)(0)
  for ((u, v) <- edges) {
    adj(u) += v
    inDegree(v) += 1
  }

  val queue = new HeadIndexQueue[Int]()
  var i = 0
  while (i < numNodes) {
    if (inDegree(i) == 0) queue.enqueue(i)
    i += 1
  }

  val result = Vector.newBuilder[Int]
  var visited = 0
  while (queue.length > 0) {
    val u = queue.dequeue().get
    result += u
    visited += 1
    for (v <- adj(u)) {
      inDegree(v) -= 1
      if (inDegree(v) == 0) queue.enqueue(v)
    }
  }
  if (visited == numNodes) Some(result.result()) else None
}

def tarjanSCC(numNodes: Int, edges: Seq[(Int, Int)]): Vector[Vector[Int]] = {
  val adj = Array.fill(numNodes)(ArrayBuffer.empty[Int])
  for ((u, v) <- edges) adj(u) += v

  val discovery = Array.fill(numNodes)(-1)
  val low = Array.fill(numNodes)(-1)
  val onStack = Array.fill(numNodes)(false)
  val stack = ArrayBuffer.empty[Int]
  val components = ArrayBuffer.empty[Vector[Int]]
  var time = 0

  def dfs(u: Int): Unit = {
    discovery(u) = time
    low(u) = time
    time += 1
    stack += u
    onStack(u) = true

    for (v <- adj(u)) {
      if (discovery(v) == -1) {
        dfs(v)
        low(u) = math.min(low(u), low(v))
      } else if (onStack(v)) {
        low(u) = math.min(low(u), discovery(v))
      }
    }

    if (low(u) == discovery(u)) {
      val component = ArrayBuffer.empty[Int]
      var done = false
      while (!done) {
        val v = stack.remove(stack.length - 1)
        onStack(v) = false
        component += v
        if (v == u) done = true
      }
      components += component.sorted.toVector
    }
  }

  var i = 0
  while (i < numNodes) {
    if (discovery(i) == -1) dfs(i)
    i += 1
  }
  components.sortBy(_.head).toVector
}

/** 0-1 BFS: distances from `source` with 0-weight edges pushed to the deque front. */
def zeroOneBFS(
    numNodes: Int,
    edges: Seq[(Int, Int, Int)],
    source: Int
): Vector[Option[Int]] = {
  val adj = Array.fill(numNodes)(ArrayBuffer.empty[(Int, Int)])
  for ((u, v, w) <- edges) adj(u) += ((v, w))

  val dist = Array.fill[Option[Int]](numNodes)(None)
  dist(source) = Some(0)

  val deque = mutable.ArrayDeque.empty[(Int, Int)]
  deque.append((source, 0))

  while (deque.nonEmpty) {
    val (u, d) = deque.removeHead()
    if (dist(u).contains(d)) {
      for ((v, weight) <- adj(u)) {
        val nd = d + weight
        if (dist(v).forall(old => nd < old)) {
          dist(v) = Some(nd)
          if (weight == 0) deque.prepend((v, nd))
          else deque.append((v, nd))
        }
      }
    }
  }
  dist.toVector
}

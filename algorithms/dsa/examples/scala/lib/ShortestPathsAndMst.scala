package dsa

import scala.collection.mutable

final class DisjointSetUnion(size: Int) {
  private val parent: Array[Int] = Array.tabulate(size)(identity)
  private val rank: Array[Int] = Array.fill(size)(0)

  def find(x: Int): Int = {
    if (parent(x) != x) parent(x) = find(parent(x))
    parent(x)
  }

  def union(x: Int, y: Int): Boolean = {
    val rootX = find(x)
    val rootY = find(y)
    if (rootX == rootY) false
    else {
      if (rank(rootX) < rank(rootY)) parent(rootX) = rootY
      else if (rank(rootX) > rank(rootY)) parent(rootY) = rootX
      else {
        parent(rootY) = rootX
        rank(rootX) += 1
      }
      true
    }
  }
}

def dijkstra(
    numNodes: Int,
    edges: Seq[(Int, Int, Int)],
    source: Int
): Vector[Option[Int]] = {
  val adj = Array.fill(numNodes)(mutable.ArrayBuffer.empty[(Int, Int)])
  for ((u, v, w) <- edges) adj(u) += ((v, w))

  val dist = Array.fill[Option[Int]](numNodes)(None)
  dist(source) = Some(0)

  val ordering: Ordering[(Int, Int)] = Ordering.by[(Int, Int), Int](_._1).reverse
  val pq = mutable.PriorityQueue.empty[(Int, Int)](using ordering)
  pq.enqueue((0, source))

  while (pq.nonEmpty) {
    val (d, u) = pq.dequeue()
    if (dist(u).contains(d)) {
      for ((v, weight) <- adj(u)) {
        val nd = d + weight
        if (dist(v).forall(old => nd < old)) {
          dist(v) = Some(nd)
          pq.enqueue((nd, v))
        }
      }
    }
  }
  dist.toVector
}

final case class BellmanFordResult(
    dist: Vector[Option[Int]],
    hasNegativeCycle: Boolean
)

def bellmanFord(
    numNodes: Int,
    edges: Seq[(Int, Int, Int)],
    source: Int
): BellmanFordResult = {
  val dist = Array.fill[Option[Int]](numNodes)(None)
  dist(source) = Some(0)

  var i = 0
  while (i < numNodes - 1) {
    for ((u, v, w) <- edges) {
      dist(u).foreach { du =>
        val nd = du + w
        if (dist(v).forall(old => nd < old)) dist(v) = Some(nd)
      }
    }
    i += 1
  }

  var hasNegativeCycle = false
  var edgeIndex = 0
  while (edgeIndex < edges.length && !hasNegativeCycle) {
    val (u, v, w) = edges(edgeIndex)
    dist(u) match {
      case Some(du) if dist(v).forall(old => du + w < old) =>
        hasNegativeCycle = true
      case _ => ()
    }
    edgeIndex += 1
  }
  BellmanFordResult(dist.toVector, hasNegativeCycle)
}

final case class KruskalResult(
    totalWeight: Int,
    mstEdges: Vector[(Int, Int, Int)]
)

def kruskalMST(numNodes: Int, edges: Seq[(Int, Int, Int)]): KruskalResult = {
  val sortedEdges = edges.sortBy(_._3)
  val dsu = new DisjointSetUnion(numNodes)
  var totalWeight = 0
  val mstEdges = Vector.newBuilder[(Int, Int, Int)]
  var edgeCount = 0
  var i = 0
  var continuing = true
  while (i < sortedEdges.length && continuing) {
    val edge = sortedEdges(i)
    val (u, v, w) = edge
    if (dsu.union(u, v)) {
      totalWeight += w
      mstEdges += edge
      edgeCount += 1
      if (edgeCount == numNodes - 1) continuing = false
    }
    i += 1
  }
  KruskalResult(totalWeight, mstEdges.result())
}

package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable
import scala.collection.mutable.ArrayBuffer

class GraphTraversalsSuite extends ScalaCheckSuite {
  private def hasDirectedCycle(numNodes: Int, edges: Vector[(Int, Int)]): Boolean = {
    val adj = Array.fill(numNodes)(ArrayBuffer.empty[Int])
    for ((u, v) <- edges) adj(u) += v
    val state = Array.fill(numNodes)(0)

    def visit(u: Int): Boolean = {
      state(u) = 1
      var found = false
      var i = 0
      while (i < adj(u).length && !found) {
        val v = adj(u)(i)
        if (state(v) == 1) found = true
        else if (state(v) == 0 && visit(v)) found = true
        i += 1
      }
      state(u) = 2
      found
    }

    var start = 0
    var cyclic = false
    while (start < numNodes && !cyclic) {
      if (state(start) == 0 && visit(start)) cyclic = true
      start += 1
    }
    cyclic
  }

  private def bruteSccs(numNodes: Int, edges: Vector[(Int, Int)]): Vector[Vector[Int]] = {
    val reach = Array.fill(numNodes, numNodes)(false)
    var i = 0
    while (i < numNodes) {
      reach(i)(i) = true
      i += 1
    }
    for ((u, v) <- edges) reach(u)(v) = true
    var k = 0
    while (k < numNodes) {
      i = 0
      while (i < numNodes) {
        var j = 0
        while (j < numNodes) {
          if (reach(i)(k) && reach(k)(j)) reach(i)(j) = true
          j += 1
        }
        i += 1
      }
      k += 1
    }

    val unseen = mutable.Set.from(0 until numNodes)
    val components = Vector.newBuilder[Vector[Int]]
    while (unseen.nonEmpty) {
      val start = unseen.min
      val component = unseen.filter(v => reach(start)(v) && reach(v)(start)).toVector.sorted
      component.foreach(unseen.remove)
      components += component
    }
    components.result().sortBy(_.head)
  }

  private def bellmanDistances(
      numNodes: Int,
      edges: Vector[(Int, Int, Int)],
      source: Int
  ): Vector[Option[Int]] = {
    val dist = Array.fill[Option[Int]](numNodes)(None)
    dist(source) = Some(0)
    var iter = 0
    while (iter < numNodes - 1) {
      for ((u, v, w) <- edges) {
        dist(u).foreach { du =>
          val nd = du + w
          if (dist(v).forall(old => nd < old)) dist(v) = Some(nd)
        }
      }
      iter += 1
    }
    dist.toVector
  }

  test("topologicalSortKahn produces valid DAG order, detects cycles and handles isolated nodes") {
    val dag = Vector((0, 1), (0, 2), (1, 3), (2, 3))
    val order = topologicalSortKahn(4, dag)
    assert(order.isDefined)
    val sorted = order.get
    assertEquals(sorted.length, 4)
    assertEquals(sorted.head, 0)
    assertEquals(sorted.last, 3)
    val position = sorted.zipWithIndex.toMap
    for ((u, v) <- dag) assert(position(u) < position(v))

    assertEquals(topologicalSortKahn(0, Vector.empty), Some(Vector.empty))
    assertEquals(topologicalSortKahn(3, Vector.empty), Some(Vector(0, 1, 2)))
    assertEquals(topologicalSortKahn(3, Vector((0, 1), (1, 2), (2, 0))), None)
    assertEquals(topologicalSortKahn(2, Vector((0, 0))), None)
  }

  property("topologicalSortKahn respects edges and agrees with a DFS cycle oracle") {
    val genEdge = for {
      u <- Gen.choose(0, 7)
      v <- Gen.choose(0, 7)
    } yield (u, v)
    val genGraph = for {
      n <- Gen.choose(1, 8)
      length <- Gen.choose(0, 14)
      raw <- Gen.listOfN(length, genEdge)
    } yield (n, raw)

    forAll(genGraph) { data =>
      val (n, raw) = data
      val edges = raw.map { case (u, v) => (u % n, v % n) }.toVector
      val cyclic = hasDirectedCycle(n, edges)
      val order = topologicalSortKahn(n, edges)
      if (cyclic) assertEquals(order, None)
      else {
        assert(order.isDefined)
        val nodes = order.get
        assertEquals(nodes.length, n)
        assertEquals(nodes.distinct.length, n)
        val position = nodes.zipWithIndex.toMap
        for ((u, v) <- edges) assert(position(u) < position(v))
      }
      true
    }
  }

  test("tarjanSCC decomposes sample graphs, isolated nodes and empty graphs") {
    val edges = Vector((0, 1), (1, 2), (2, 0), (2, 3), (3, 4), (4, 3))
    assertEquals(tarjanSCC(5, edges), Vector(Vector(0, 1, 2), Vector(3, 4)))
    assertEquals(tarjanSCC(0, Vector.empty), Vector.empty)
    assertEquals(
      tarjanSCC(3, Vector.empty),
      Vector(Vector(0), Vector(1), Vector(2))
    )
    assertEquals(tarjanSCC(2, Vector((0, 1))), Vector(Vector(0), Vector(1)))
    assertEquals(tarjanSCC(1, Vector((0, 0))), Vector(Vector(0)))
  }

  property("tarjanSCC matches the mutual-reachability brute-force partition") {
    val genEdge = for {
      u <- Gen.choose(0, 6)
      v <- Gen.choose(0, 6)
    } yield (u, v)
    val genGraph = for {
      n <- Gen.choose(1, 7)
      length <- Gen.choose(0, 16)
      raw <- Gen.listOfN(length, genEdge)
    } yield (n, raw)

    forAll(genGraph) { data =>
      val (n, raw) = data
      val edges = raw.map { case (u, v) => (u % n, v % n) }.toVector
      assertEquals(tarjanSCC(n, edges), bruteSccs(n, edges))
      true
    }
  }

  test("zeroOneBFS finds shortest paths with 0/1 weights and marks unreachable nodes") {
    val edges = Vector((0, 1, 1), (1, 2, 0), (0, 3, 0), (3, 2, 1))
    assertEquals(
      zeroOneBFS(4, edges, 0),
      Vector(Some(0), Some(1), Some(1), Some(0))
    )
    assertEquals(
      zeroOneBFS(3, Vector((0, 1, 0)), 0),
      Vector(Some(0), Some(0), None)
    )
    assertEquals(zeroOneBFS(1, Vector.empty, 0), Vector(Some(0)))
    assertEquals(
      zeroOneBFS(2, Vector((0, 1, 0), (1, 0, 0)), 0),
      Vector(Some(0), Some(0))
    )
  }

  property("zeroOneBFS matches a Bellman-Ford oracle on random 0/1 weighted graphs") {
    val genEdge = for {
      u <- Gen.choose(0, 6)
      v <- Gen.choose(0, 6)
      w <- Gen.oneOf(0, 1)
    } yield (u, v, w)
    val genGraph = for {
      n <- Gen.choose(1, 7)
      sourceRaw <- Gen.choose(0, 6)
      length <- Gen.choose(0, 16)
      raw <- Gen.listOfN(length, genEdge)
    } yield (n, sourceRaw, raw)

    forAll(genGraph) { data =>
      val (n, sourceRaw, raw) = data
      val source = sourceRaw % n
      val edges = raw.map { case (u, v, w) => (u % n, v % n, w) }.toVector
      assertEquals(
        zeroOneBFS(n, edges, source),
        bellmanDistances(n, edges, source)
      )
      true
    }
  }
}

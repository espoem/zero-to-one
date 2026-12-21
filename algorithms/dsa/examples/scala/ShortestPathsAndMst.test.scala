package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable.ArrayBuffer

class ShortestPathsAndMstSuite extends ScalaCheckSuite {
  private def floydOracle(
      numNodes: Int,
      edges: Vector[(Int, Int, Int)],
      source: Int
  ): (Vector[Option[Int]], Boolean) = {
    val dist = Array.fill[Option[Int]](numNodes, numNodes)(None)
    var i = 0
    while (i < numNodes) {
      dist(i)(i) = Some(0)
      i += 1
    }
    for ((u, v, w) <- edges) {
      dist(u)(v) = dist(u)(v) match {
        case Some(old) if old <= w => Some(old)
        case _                     => Some(w)
      }
    }

    val reach = Array.fill(numNodes)(false)
    val stack = ArrayBuffer.empty[Int]
    if (source >= 0 && source < numNodes) {
      reach(source) = true
      stack += source
    }
    while (stack.nonEmpty) {
      val u = stack.remove(stack.length - 1)
      for ((a, v, _) <- edges if a == u && !reach(v)) {
        reach(v) = true
        stack += v
      }
    }

    var k = 0
    while (k < numNodes) {
      i = 0
      while (i < numNodes) {
        var j = 0
        while (j < numNodes) {
          for {
            ik <- dist(i)(k)
            kj <- dist(k)(j)
          } {
            val nd = ik + kj
            if (dist(i)(j).forall(old => nd < old)) dist(i)(j) = Some(nd)
          }
          j += 1
        }
        i += 1
      }
      k += 1
    }

    val hasNegativeCycle = (0 until numNodes).exists { v =>
      reach(v) && dist(v)(v).exists(_ < 0)
    }
    val distances = (0 until numNodes).map { v =>
      if (v == source) Some(0) else dist(source)(v)
    }.toVector
    (distances, hasNegativeCycle)
  }

  private def primTotalWeight(numNodes: Int, edges: Vector[(Int, Int, Int)]): Int = {
    val adj = Array.fill(numNodes)(ArrayBuffer.empty[(Int, Int)])
    for ((u, v, w) <- edges) {
      adj(u) += ((v, w))
      adj(v) += ((u, w))
    }
    val best = Array.fill(numNodes)(Int.MaxValue)
    val used = Array.fill(numNodes)(false)
    best(0) = 0
    var total = 0
    var iter = 0
    while (iter < numNodes) {
      var u = -1
      var i = 0
      while (i < numNodes) {
        if (!used(i) && (u == -1 || best(i) < best(u))) u = i
        i += 1
      }
      used(u) = true
      total += best(u)
      for ((v, w) <- adj(u) if !used(v) && w < best(v)) best(v) = w
      iter += 1
    }
    total
  }

  test("DisjointSetUnion merges components with path compression and rank") {
    val dsu = new DisjointSetUnion(6)
    assert(dsu.union(0, 1))
    assert(dsu.union(2, 3))
    assert(!dsu.union(0, 1))
    assert(dsu.union(1, 2))
    assert(dsu.find(0) == dsu.find(3))
    assert(dsu.find(4) != dsu.find(5))
    assertEquals(dsu.find(4), 4)
  }

  test("dijkstra finds shortest paths and leaves unreachable nodes as None") {
    val edges = Vector((0, 1, 4), (1, 2, 1), (0, 3, 2), (3, 1, 1))
    assertEquals(
      dijkstra(4, edges, 0),
      Vector(Some(0), Some(3), Some(4), Some(2))
    )
    assertEquals(
      dijkstra(3, Vector((0, 1, 5)), 0),
      Vector(Some(0), Some(5), None)
    )
    assertEquals(
      dijkstra(2, Vector.empty, 0),
      Vector(Some(0), None)
    )
    assertEquals(
      dijkstra(2, Vector((0, 1, 7), (0, 1, 3)), 0),
      Vector(Some(0), Some(3))
    )
  }

  test("bellmanFord handles negative edges, negative cycles and unreachable cycles") {
    val edgesNoCycle = Vector((0, 1, 4), (0, 2, 5), (1, 2, -2))
    val result1 = bellmanFord(3, edgesNoCycle, 0)
    assertEquals(result1.hasNegativeCycle, false)
    assertEquals(result1.dist, Vector(Some(0), Some(4), Some(2)))

    val edgesWithCycle = Vector((0, 1, 5), (1, 2, 1), (2, 3, -3), (3, 1, 1))
    val result2 = bellmanFord(4, edgesWithCycle, 0)
    assertEquals(result2.hasNegativeCycle, true)

    val unreachableCycle = Vector((0, 1, 1), (2, 3, -2), (3, 2, 1))
    val result3 = bellmanFord(4, unreachableCycle, 0)
    assertEquals(result3.hasNegativeCycle, false)
    assertEquals(result3.dist, Vector(Some(0), Some(1), None, None))

    val result4 = bellmanFord(1, Vector((0, 0, -1)), 0)
    assertEquals(result4.hasNegativeCycle, true)

    val result5 = bellmanFord(2, Vector.empty, 0)
    assertEquals(result5.hasNegativeCycle, false)
    assertEquals(result5.dist, Vector(Some(0), None))
  }

  property("dijkstra matches an independent Floyd-Warshall oracle on non-negative graphs") {
    val genEdge = for {
      u <- Gen.choose(0, 6)
      v <- Gen.choose(0, 6)
      w <- Gen.choose(0, 12)
    } yield (u, v, w)
    val genGraph = for {
      n <- Gen.choose(1, 7)
      sourceRaw <- Gen.choose(0, 6)
      length <- Gen.choose(0, 18)
      raw <- Gen.listOfN(length, genEdge)
    } yield (n, sourceRaw, raw)

    forAll(genGraph) { data =>
      val (n, sourceRaw, raw) = data
      val source = sourceRaw % n
      val edges = raw.map { case (u, v, w) => (u % n, v % n, w) }.toVector
      val (expected, hasNegativeCycle) = floydOracle(n, edges, source)
      assert(!hasNegativeCycle)
      assertEquals(dijkstra(n, edges, source), expected)
      true
    }
  }

  property("bellmanFord matches a Floyd-Warshall oracle on random graphs with negative edges") {
    val genEdge = for {
      u <- Gen.choose(0, 6)
      v <- Gen.choose(0, 6)
      w <- Gen.choose(-5, 12)
    } yield (u, v, w)
    val genGraph = for {
      n <- Gen.choose(1, 6)
      sourceRaw <- Gen.choose(0, 5)
      length <- Gen.choose(0, 12)
      raw <- Gen.listOfN(length, genEdge)
    } yield (n, sourceRaw, raw)

    forAll(genGraph) { data =>
      val (n, sourceRaw, raw) = data
      val source = sourceRaw % n
      val edges = raw.map { case (u, v, w) => (u % n, v % n, w) }.toVector
      val result = bellmanFord(n, edges, source)
      val (expectedDist, expectedNegativeCycle) = floydOracle(n, edges, source)
      assertEquals(result.hasNegativeCycle, expectedNegativeCycle)
      if (!expectedNegativeCycle) assertEquals(result.dist, expectedDist)
      true
    }
  }

  test("kruskalMST finds the sample MST and handles self-loops, parallel edges and disconnection") {
    val edges = Vector((0, 1, 1), (1, 2, 2), (2, 3, 3), (0, 3, 4), (0, 2, 5))
    val result = kruskalMST(4, edges)
    assertEquals(result.totalWeight, 6)
    assertEquals(result.mstEdges.length, 3)
    assertEquals(
      result.mstEdges.sortBy(_._3),
      Vector((0, 1, 1), (1, 2, 2), (2, 3, 3))
    )

    val empty = kruskalMST(4, Vector.empty)
    assertEquals(empty.totalWeight, 0)
    assertEquals(empty.mstEdges, Vector.empty)

    val parallel = kruskalMST(2, Vector((0, 1, 7), (0, 1, 3), (0, 0, 1)))
    assertEquals(parallel.totalWeight, 3)
    assertEquals(parallel.mstEdges, Vector((0, 1, 3)))

    val disconnected = kruskalMST(4, Vector((0, 1, 2), (2, 3, 4)))
    assertEquals(disconnected.totalWeight, 6)
    assertEquals(disconnected.mstEdges.length, 2)

    assertEquals(kruskalMST(1, Vector.empty).totalWeight, 0)
    assertEquals(kruskalMST(2, Vector((0, 1, -5))).totalWeight, -5)
  }

  property("kruskalMST matches Prim's weight and satisfies the cut property") {
    val genRaw = for {
      a <- Gen.choose(0, 20)
      b <- Gen.choose(0, 20)
      w <- Gen.choose(1, 20)
    } yield (a, b, w)
    val genGraph = for {
      n <- Gen.choose(2, 7)
      raw <- Gen.listOfN(12, genRaw)
    } yield (n, raw)

    forAll(genGraph) { data =>
      val (n, raw) = data
      val edges = ArrayBuffer.empty[(Int, Int, Int)]
      var v = 1
      while (v < n) {
        val (a, _, w) = raw(v - 1)
        edges += ((a % v, v, (w % 20) + 1))
        v += 1
      }
      var k = n - 1
      while (k < raw.length) {
        val (a, b, w) = raw(k)
        edges += ((a % n, b % n, (w % 20) + 1))
        k += 1
      }
      val edgeVec = edges.toVector
      val result = kruskalMST(n, edgeVec)
      assertEquals(result.totalWeight, primTotalWeight(n, edgeVec))
      assertEquals(result.mstEdges.length, n - 1)
      assert(result.mstEdges.forall(edge => edgeVec.contains(edge)))

      val adj = Array.fill(n)(ArrayBuffer.empty[Int])
      for ((u, v, _) <- result.mstEdges) {
        adj(u) += v
        adj(v) += u
      }
      val seen = Array.fill(n)(false)
      val stack = ArrayBuffer(0)
      seen(0) = true
      while (stack.nonEmpty) {
        val u = stack.remove(stack.length - 1)
        for (v <- adj(u) if !seen(v)) {
          seen(v) = true
          stack += v
        }
      }
      assert(seen.forall(identity))

      for (cutIndex <- result.mstEdges.indices) {
        val (cutU, cutV, cutW) = result.mstEdges(cutIndex)
        val cutAdj = Array.fill(n)(ArrayBuffer.empty[Int])
        for (i <- result.mstEdges.indices if i != cutIndex) {
          val (a, b, _) = result.mstEdges(i)
          cutAdj(a) += b
          cutAdj(b) += a
        }
        val reachable = Array.fill(n)(false)
        val cutStack = ArrayBuffer(cutU)
        reachable(cutU) = true
        while (cutStack.nonEmpty) {
          val u = cutStack.remove(cutStack.length - 1)
          for (v <- cutAdj(u) if !reachable(v)) {
            reachable(v) = true
            cutStack += v
          }
        }
        assert(!reachable(cutV))
        val lightest = edgeVec.iterator
          .filter { case (a, b, _) => reachable(a) != reachable(b) }
          .map(_._3)
          .min
        assertEquals(lightest, cutW)
      }
      true
    }
  }
}

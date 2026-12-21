package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class SweepLineLcaAndTreeDpSuite extends ScalaCheckSuite {
  test("swipeMaxOverlap handles touching half-open intervals, nesting and zero-length intervals") {
    val intervals = Vector(
      Interval("a", 0, 2),
      Interval("b", 2, 4),
      Interval("c", 1, 3)
    )
    assertEquals(swipeMaxOverlap(intervals), 2)
    assertEquals(swipeMaxOverlap(Vector(Interval("a", 0, 1), Interval("b", 1, 2))), 1)
    assertEquals(
      swipeMaxOverlap(
        Vector(Interval("a", 0, 10), Interval("b", 1, 5), Interval("c", 3, 9))
      ),
      3
    )
    assertEquals(swipeMaxOverlap(Vector(Interval("a", 0, 1), Interval("b", 5, 6))), 1)
    assertEquals(swipeMaxOverlap(Vector.empty), 0)
    assertEquals(swipeMaxOverlap(Vector(Interval("zero", 3, 3))), 0)
    assertEquals(swipeMaxOverlap(Vector(Interval("z", 1, 1), Interval("a", 1, 2))), 1)
    assertEquals(swipeMaxOverlap(Vector(Interval("a", -5, -1), Interval("b", -3, 0))), 2)
  }

  property("swipeMaxOverlap equals the maximum brute-force active count at start coordinates") {
    val genInterval = for {
      start <- Gen.choose(-5, 10)
      length <- Gen.choose(1, 8)
    } yield Interval("x", start, start + length)
    forAll(Gen.listOf(genInterval)) { intervals =>
      val coordinates = (intervals.map(_.start) ++ intervals.map(_.end)).distinct
      val expected =
        if (coordinates.isEmpty) 0
        else coordinates.map(p => intervals.count(i => i.start <= p && p < i.end)).max
      assertEquals(swipeMaxOverlap(intervals), expected)
      true
    }
  }

  test("BinaryLifting matches parent climbing on a sample tree and deep chains") {
    val tree = buildTree(7, Vector(0, 0, 0, 1, 1, 2, 2))
    assertEquals(tree.depth, Vector(0, 1, 1, 2, 2, 2, 2))
    val lift = new BinaryLifting(tree)
    val pairs = Vector(
      (3, 4, 1),
      (3, 5, 0),
      (5, 6, 2),
      (0, 4, 0),
      (3, 3, 3),
      (4, 6, 0)
    )
    for ((u, v, expected) <- pairs) {
      assertEquals(lift.lca(u, v), expected)
      assertEquals(lcaClimb(tree, u, v), expected)
    }

    val chainParent = Vector.tabulate(64)(i => if (i == 0) 0 else i - 1)
    val chain = buildTree(64, chainParent)
    val chainLift = new BinaryLifting(chain)
    for (u <- Vector(0, 1, 7, 31, 63); v <- Vector(0, 2, 15, 31, 63)) {
      assertEquals(chainLift.lca(u, v), math.min(u, v))
      assertEquals(lcaClimb(chain, u, v), math.min(u, v))
    }
  }

  property("BinaryLifting agrees with lcaClimb and returns a common ancestor on random trees") {
    forAll(Gen.choose(1, 40), Gen.listOfN(40, Gen.choose(0, 40))) { (n, raw) =>
      val parent = Array.fill(n)(0)
      var v = 1
      while (v < n) {
        parent(v) = raw(v) % v
        v += 1
      }
      val tree = buildTree(n, parent.toVector)
      val lift = new BinaryLifting(tree)
      def isAncestor(u: Int, w: Int): Boolean = {
        var cur = u
        while (cur != 0) {
          if (cur == w) return true
          cur = tree.parent(cur)
        }
        w == 0
      }
      var i = 0
      while (i < 8) {
        val u = raw(i) % n
        val w = raw(i + 7) % n
        val expected = lcaClimb(tree, u, w)
        val actual = lift.lca(u, w)
        assertEquals(actual, expected)
        assert(isAncestor(u, actual) && isAncestor(w, actual))
        i += 1
      }
      true
    }
  }
}

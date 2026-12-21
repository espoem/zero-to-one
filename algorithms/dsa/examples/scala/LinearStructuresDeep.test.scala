package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable

class LinearStructuresDeepSuite extends ScalaCheckSuite {
  private def naivePopcount(x: Int): Int = {
    var v = x
    var count = 0
    while (v != 0) {
      count += v & 1
      v = v >>> 1
    }
    count
  }

  test("reverseList handles empty and single-node lists") {
    var checks = 0
    val empty = reverseList[Int](
      None,
      (_, _) => {
        checks += 1
        ()
      }
    )
    assertEquals(empty, None)
    assertEquals(checks, 0)

    val node = new LNode(7)
    val reversed = reverseList(Some(node))
    assertEquals(reversed, Some(node))
  }

  property(
    "reverseList restores the reversed chain and checks prefix/suffix invariants each step"
  ) {
    forAll(Gen.choose(0, 60)) { n =>
      val nodes = Vector.tabulate(n)(i => new LNode(i))
      var i = 0
      while (i < n - 1) {
        nodes(i).next = Some(nodes(i + 1))
        i += 1
      }
      val head = if (n == 0) None else Some(nodes(0))
      var iteration = 0
      var observedChecks = 0
      val out = reverseList(
        head,
        (prev, curr) => {
          observedChecks += 1
          assertEquals(iteration, observedChecks - 1)
          assertEquals(curr, if (iteration < n) Some(nodes(iteration)) else None)
          assertEquals(prev, if (iteration == 0) None else Some(nodes(iteration - 1)))
          var p = prev
          var index = iteration - 1
          while (p.isDefined) {
            assertEquals(p, Some(nodes(index)))
            p = p.get.next
            index -= 1
          }
          assertEquals(p, None)
          assertEquals(index, -1)
          iteration += 1
        }
      )
      assertEquals(observedChecks, n)
      val seen = Vector.newBuilder[Int]
      var cur = out
      while (cur.isDefined) {
        seen += cur.get.value
        cur = cur.get.next
      }
      assertEquals(seen.result(), (0 until n).reverse.toVector)
      assertEquals(out, if (n == 0) None else Some(nodes(n - 1)))
      true
    }
  }

  test("popcountSwar handles unsigned 32-bit boundary words") {
    assertEquals(popcountSwar(0), 0)
    assertEquals(popcountSwar(1), 1)
    assertEquals(popcountSwar(-1), 32)
    assertEquals(popcountSwar(Int.MinValue), 1)
    assertEquals(popcountSwar(Int.MaxValue), 31)
    assertEquals(popcountSwar(0x55555555), 16)
    assertEquals(popcountSwar(0x12345678), naivePopcount(0x12345678))
  }

  property("popcountSwar equals the naive bit loop for arbitrary 32-bit words") {
    forAll { (x: Int) =>
      assertEquals(popcountSwar(x), naivePopcount(x))
      true
    }
  }
}

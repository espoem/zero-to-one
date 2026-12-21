package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RecurrencesAndAmortizationSuite extends ScalaCheckSuite {
  test("insertionSortChecked matches exact best, worst and duplicate comparison/swap counts") {
    val sorted = insertionSortChecked(Vector(1, 2, 3, 4))
    assertEquals(sorted.sorted, Vector(1, 2, 3, 4))
    assertEquals(sorted.comparisons, 3)
    assertEquals(sorted.swaps, 0)

    val reversed = insertionSortChecked(Vector(4, 3, 2, 1))
    assertEquals(reversed.sorted, Vector(1, 2, 3, 4))
    assertEquals(reversed.comparisons, 6)
    assertEquals(reversed.swaps, 6)

    val empty = insertionSortChecked(Vector.empty)
    assertEquals(empty.sorted, Vector.empty[Int])
    assertEquals(empty.comparisons, 0)
    assertEquals(empty.swaps, 0)

    val single = insertionSortChecked(Vector(9))
    assertEquals(single.sorted, Vector(9))
    assertEquals(single.comparisons, 0)
    assertEquals(single.swaps, 0)

    val allEqual = insertionSortChecked(Vector(2, 2, 2))
    assertEquals(allEqual.sorted, Vector(2, 2, 2))
    assertEquals(allEqual.comparisons, 2)
    assertEquals(allEqual.swaps, 0)

    val mixed = insertionSortChecked(Vector(2, 1, 2))
    assertEquals(mixed.sorted, Vector(1, 2, 2))
    assertEquals(mixed.comparisons, 2)
    assertEquals(mixed.swaps, 1)

    for (n <- Vector(2, 5, 17, 64)) {
      val asc = (0 until n).toVector
      val desc = asc.reverse
      val ascResult = insertionSortChecked(asc)
      assertEquals(ascResult.sorted, asc)
      assertEquals(ascResult.comparisons, n - 1)
      assertEquals(ascResult.swaps, 0)
      val descResult = insertionSortChecked(desc)
      assertEquals(descResult.sorted, asc)
      assertEquals(descResult.comparisons, n * (n - 1) / 2)
      assertEquals(descResult.swaps, n * (n - 1) / 2)
    }
  }

  property("insertionSortChecked matches sorted, inversion-count and comparison-bound oracles") {
    forAll(Gen.listOf(Gen.choose(-50, 50))) { raw =>
      val xs = raw.toVector
      val result = insertionSortChecked(xs)
      assertEquals(result.sorted, xs.sorted)
      var inversions = 0
      var i = 0
      while (i < xs.length) {
        var j = i + 1
        while (j < xs.length) {
          if (xs(i) > xs(j)) inversions += 1
          j += 1
        }
        i += 1
      }
      assertEquals(result.swaps, inversions)
      val n = xs.length
      assert(result.comparisons >= math.max(0, n - 1))
      assert(result.comparisons <= n * (n - 1) / 2)
      true
    }
  }
}

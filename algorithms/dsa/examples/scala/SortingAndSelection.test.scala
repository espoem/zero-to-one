package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class SortingAndSelectionSuite extends ScalaCheckSuite {
  private val asc: (Int, Int) => Int = (a, b) => a - b

  private def inversions(xs: IndexedSeq[Int]): Int = {
    var count = 0
    var i = 0
    while (i < xs.length) {
      var j = i + 1
      while (j < xs.length) {
        if (xs(i) > xs(j)) count += 1
        j += 1
      }
      i += 1
    }
    count
  }

  test("bubbleSortWithStats reports exact counts on sorted, reversed and edge inputs") {
    val sorted = bubbleSortWithStats(Vector(1, 2, 3, 4), asc)
    assertEquals(sorted.sorted, Vector(1, 2, 3, 4))
    assertEquals(sorted.stats, SortStats(3, 0))

    val reversed = bubbleSortWithStats(Vector(4, 3, 2, 1), asc)
    assertEquals(reversed.sorted, Vector(1, 2, 3, 4))
    assertEquals(reversed.stats, SortStats(6, 6))

    assertEquals(bubbleSortWithStats(Vector.empty[Int], asc).stats, SortStats(0, 0))
    assertEquals(bubbleSortWithStats(Vector(7), asc).stats, SortStats(0, 0))
    assertEquals(bubbleSortWithStats(Vector(2, 2, 2, 2), asc).stats, SortStats(3, 0))
    assertEquals(bubbleSortWithStats(Vector(2, 1, 2), asc).stats, SortStats(3, 1))

    for (size <- Vector(2, 5, 17)) {
      val sortedInput = (1 to size).toVector
      val reversedInput = sortedInput.reverse
      assertEquals(
        bubbleSortWithStats(sortedInput, asc).stats,
        SortStats(size - 1, 0)
      )
      assertEquals(
        bubbleSortWithStats(reversedInput, asc).stats,
        SortStats(size * (size - 1) / 2, size * (size - 1) / 2)
      )
    }
  }

  test("selectionSortWithStats reports exact counts and preserves the instability counterexample") {
    for (size <- Vector(2, 5, 17)) {
      val sortedInput = (1 to size).toVector
      val reversedInput = sortedInput.reverse
      val expectedComparisons = size * (size - 1) / 2
      val sortedResult = selectionSortWithStats(sortedInput, asc)
      assertEquals(sortedResult.sorted, sortedInput)
      assertEquals(sortedResult.stats, SortStats(expectedComparisons, 0))
      val reversedResult = selectionSortWithStats(reversedInput, asc)
      assertEquals(reversedResult.sorted, sortedInput)
      assertEquals(reversedResult.stats, SortStats(expectedComparisons, size / 2))
    }

    assertEquals(selectionSortWithStats(Vector.empty[Int], asc).stats, SortStats(0, 0))
    assertEquals(selectionSortWithStats(Vector(7), asc).stats, SortStats(0, 0))
    assertEquals(selectionSortWithStats(Vector(2, 2, 2, 2), asc).stats, SortStats(6, 0))
    assertEquals(selectionSortWithStats(Vector(2, 1, 2), asc).stats, SortStats(3, 1))

    final case class Tagged(key: Int, id: String)
    val byKey: (Tagged, Tagged) => Int = (a, b) => a.key - b.key
    val input = Vector(Tagged(2, "a"), Tagged(2, "b"), Tagged(1, "c"))
    val result = selectionSortWithStats(input, byKey)
    assertEquals(
      result.sorted.map(item => (item.key, item.id)),
      Vector((1, "c"), (2, "b"), (2, "a"))
    )
  }

  property("bubble and selection sort match sorted/inversion/comparison oracles") {
    forAll(Gen.listOf(Gen.choose(-20, 20))) { raw =>
      val keys = raw.toVector
      val expected = keys.sorted
      val n = keys.length

      val bubble = bubbleSortWithStats(keys, asc)
      assertEquals(bubble.sorted, expected)
      assertEquals(bubble.stats.swaps, inversions(keys))
      assert(bubble.stats.comparisons >= math.max(0, n - 1))
      assert(bubble.stats.comparisons <= n * (n - 1) / 2)

      val selection = selectionSortWithStats(keys, asc)
      assertEquals(selection.sorted, expected)
      assertEquals(selection.stats.comparisons, n * (n - 1) / 2)
      assert(selection.stats.swaps <= math.max(0, n - 1))
      true
    }
  }

  property("bubbleSortWithStats is stable on tagged equal keys") {
    final case class Tagged(key: Int, id: Int)
    val byKey: (Tagged, Tagged) => Int = (a, b) => a.key - b.key
    forAll(Gen.listOf(Gen.choose(-5, 5))) { raw =>
      val tagged = raw.zipWithIndex.map { case (key, id) => Tagged(key, id) }.toVector
      val result = bubbleSortWithStats(tagged, byKey)
      assertEquals(result.sorted.map(_.key), raw.sorted.toVector)
      var i = 1
      while (i < result.sorted.length) {
        val prev = result.sorted(i - 1)
        val cur = result.sorted(i)
        if (prev.key == cur.key) assert(prev.id < cur.id)
        i += 1
      }
      true
    }
  }

  test("quickSort3Way sorts duplicates, empty, singleton, sorted, reverse and all-equal arrays") {
    val cases = Vector(
      Vector(4, 2, 4, 3, 4, 1, 4, 2, 4, 4) -> Vector(1, 2, 2, 3, 4, 4, 4, 4, 4, 4),
      Vector.empty[Int] -> Vector.empty[Int],
      Vector(7) -> Vector(7),
      Vector(1, 2, 3, 4) -> Vector(1, 2, 3, 4),
      Vector(4, 3, 2, 1) -> Vector(1, 2, 3, 4),
      Vector.fill(200)(5) -> Vector.fill(200)(5),
      Vector(3, 1, 2, 1, 3) -> Vector(1, 1, 2, 3, 3)
    )
    for ((input, expected) <- cases) {
      val arr = input.toArray
      quickSort3Way(arr)
      assertEquals(arr.toVector, expected)
    }
  }

  property("quickSort3Way matches the library sort for arbitrary arrays") {
    forAll(Gen.listOf(Gen.choose(-1000, 1000))) { raw =>
      val arr = raw.toArray
      quickSort3Way(arr)
      assertEquals(arr.toVector, raw.sorted.toVector)
      true
    }
  }

  property("searchRotated agrees with a linear scan, also with duplicates") {
    forAll(Gen.listOf(Gen.choose(0, 6)), Gen.choose(0, 20), Gen.choose(-1, 7)) {
      (values, shift, target) =>
        val sorted = values.sorted.toVector
        val cut = if (sorted.isEmpty) 0 else shift % sorted.length
        val rotated = sorted.drop(cut) ++ sorted.take(cut)

        val start = rotationStart(rotated)
        assertEquals(rotated.drop(start) ++ rotated.take(start), sorted)

        val found = searchRotated(rotated, target)
        assertEquals(found != -1, rotated.contains(target))
        if (found != -1) assertEquals(rotated(found), target)
        true
    }
  }

  test("rotationStart keeps the start when the last element is equal") {
    assertEquals(rotationStart(Vector(1, 1, 1, 0, 1)), 3)
    assertEquals(rotationStart(Vector(1, 1, 2, 1)), 3)
  }
}

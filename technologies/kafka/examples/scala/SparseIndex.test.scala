package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class SparseIndexSuite extends ScalaCheckSuite:
  property(
    "sparse index lookup returns the closest entry at or before the target"
  ) {
    forAll(Gen.listOf(Gen.choose(0, 500)), Gen.choose(0, 600)) {
      (offsets, target) =>
        val entries = offsets.distinct.sorted
          .take(20)
          .map(offset => IndexEntry(offset, offset * 100))
        val oracle =
          entries.reverse.find(_.offset <= target).getOrElse(IndexEntry(0, 0))
        assertEquals(sparseIndexLookup(entries, 0, target), oracle)
    }
  }

  test("an empty index falls back to the base offset at position zero") {
    assertEquals(sparseIndexLookup(Vector.empty, 42, 100), IndexEntry(42, 0))
    assertEquals(sparseIndexLookup(Vector.empty, 42, -1), IndexEntry(42, 0))
  }

  test(
    "targets before the first entry and between entries resolve to the preceding entry"
  ) {
    val entries = Vector(
      IndexEntry(10, 1000),
      IndexEntry(20, 2000),
      IndexEntry(30, 3000)
    )
    assertEquals(sparseIndexLookup(entries, 5, 0), IndexEntry(5, 0))
    assertEquals(sparseIndexLookup(entries, 5, 9), IndexEntry(5, 0))
    assertEquals(sparseIndexLookup(entries, 5, 10), IndexEntry(10, 1000))
    assertEquals(sparseIndexLookup(entries, 5, 25), IndexEntry(20, 2000))
    assertEquals(sparseIndexLookup(entries, 5, 30), IndexEntry(30, 3000))
    assertEquals(sparseIndexLookup(entries, 5, 10000), IndexEntry(30, 3000))
  }

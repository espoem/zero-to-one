package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ModelsAndAsymptoticsSuite extends ScalaCheckSuite {
  test("lowerBound finds the first index >= target including duplicates and boundaries") {
    val sorted = Vector(10, 20, 20, 20, 30, 40, 50)
    assertEquals(lowerBound(sorted, 5), 0)
    assertEquals(lowerBound(sorted, 20), 1)
    assertEquals(lowerBound(sorted, 25), 4)
    assertEquals(lowerBound(sorted, 50), 6)
    assertEquals(lowerBound(sorted, 60), 7)
    assertEquals(lowerBound(Vector.empty[Int], 42), 0)
    assertEquals(lowerBound(Vector(7), 7), 0)
    assertEquals(lowerBound(Vector(7), 8), 1)
  }

  property("lowerBound returns the sorted insertion point for arbitrary arrays and targets") {
    forAll(Gen.listOf(Gen.choose(-1000, 1000)), Gen.choose(-1000, 1000)) { (raw, target) =>
      val sorted = raw.map(_.toInt).sorted.toVector
      val index = lowerBound(sorted, target)
      val firstAtLeast = sorted.indexWhere(_ >= target)
      val expected = if (firstAtLeast < 0) sorted.length else firstAtLeast
      assertEquals(index, expected)
      assert(index >= 0 && index <= sorted.length)
      assert(sorted.take(index).forall(_ < target))
      if (index < sorted.length) assert(sorted(index) >= target)
      true
    }
  }
}

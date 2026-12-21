package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class InterviewPatternsLinearSuite extends ScalaCheckSuite {
  test("maxSubArray handles canonical, all-negative, singleton and empty inputs") {
    assertEquals(maxSubArray(Vector(-2, 1, -3, 4, -1, 2, 1, -5, 4)), 6)
    assertEquals(maxSubArray(Vector(-2, -1, -3)), -1)
    assertEquals(maxSubArray(Vector(5)), 5)
    assertEquals(maxSubArray(Vector(-7, 0, -2)), 0)
    intercept[IllegalArgumentException] {
      maxSubArray(Vector.empty)
    }
  }

  property("maxSubArray matches exhaustive quadratic brute force") {
    val genNonEmpty = for {
      length <- Gen.choose(1, 30)
      values <- Gen.listOfN(length, Gen.choose(-50, 50))
    } yield values.toVector
    forAll(genNonEmpty) { nums =>
      var best = Int.MinValue
      var start = 0
      while (start < nums.length) {
        var sum = 0
        var end = start
        while (end < nums.length) {
          sum += nums(end)
          if (sum > best) best = sum
          end += 1
        }
        start += 1
      }
      assertEquals(maxSubArray(nums), best)
      true
    }
  }
}

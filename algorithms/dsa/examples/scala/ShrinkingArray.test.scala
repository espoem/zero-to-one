package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ShrinkingArraySuite extends ScalaCheckSuite:
  test("shrinking at size = cap/2 thrashes; shrinking at cap/4 keeps copies O(operations)") {
    def run(shrinkAt: Double): (Int, Int) =
      val values = new ShrinkingArray(shrinkAt)
      var i = 0
      while i < 1024 do
        values.push()
        i += 1
      values.push()
      val start = values.copies
      val ops = 2000
      i = 0
      while i < ops do
        if i % 2 == 0 then values.pop()
        else values.push()
        i += 1
      (values.copies - start, ops)

    val (extraNaive, opsNaive) = run(0.5)
    assert(extraNaive > opsNaive * 500, s"naive copies $extraNaive")
    val (extraQuarter, _) = run(0.25)
    assertEquals(extraQuarter, 0)
  }

  property("quarter policy performs at most 3n element copies for any operation sequence") {
    forAll(Gen.listOf(Gen.oneOf(true, false))) { ops =>
      val values = new ShrinkingArray(0.25)
      var n = 0
      ops.foreach { push =>
        if push || values.size == 0 then values.push()
        else values.pop()
        n += 1
      }
      assert(values.copies <= 3 * n, s"${values.copies} copies in $n ops")
    }
  }

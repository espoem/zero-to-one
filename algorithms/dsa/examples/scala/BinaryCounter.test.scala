package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class BinaryCounterSuite extends ScalaCheckSuite:
  test("binary counter potential Phi = popcount gives amortized cost <= 2 per increment") {
    val counter = new BinaryCounter(24)
    var total = 0
    var i = 1
    while i <= 5000 do
      val before = counter.ones
      val flips = counter.increment()
      val amortized = flips + (counter.ones - before)
      assert(amortized <= 2, s"amortized cost $amortized at step $i")
      total += flips
      i += 1
    assertEquals(total, 2 * 5000 - popcount(5000))
  }

  test("negative test: alternating increment/decrement costs k+1 flips per op") {
    val k = 16
    val counter = new BinaryCounter(k + 1)
    var i = 0
    while i < (1 << k) - 1 do
      counter.increment()
      i += 1
    var total = 0
    val ops = 200
    i = 0
    while i < ops do
      total += (if i % 2 == 0 then counter.increment() else counter.decrement())
      i += 1
    assertEquals(total, ops * (k + 1))
  }

  property("popcount matches Integer.bitCount for non-negative values") {
    forAll(Gen.choose(0, 10000)) { n =>
      assertEquals(popcount(n), Integer.bitCount(n))
    }
  }

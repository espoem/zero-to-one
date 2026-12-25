package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ExpiryCycleSuite extends ScalaCheckSuite:
  test("an expired key is invisible at once, but it can stay in memory"):
    val keys = ExpiringKeys()
    keys.set("a", 10)
    keys.set("b", 10)
    assert(keys.has("a", 10))
    assert(!keys.has("a", 11))
    assertEquals(keys.stored, 1, "nobody asked for b")
    keys.cycle(11)
    assertEquals(keys.stored, 0)

  private def filled(expiredPercent: Int): ExpiringKeys =
    val keys = ExpiringKeys()
    for i <- 0 until 1000 do
      keys.set(s"k$i", if i % 100 < expiredPercent then 1 else 1000)
    keys

  test(
    "the cycle stops early if few keys are expired, and works on if many are"
  ):
    assertEquals(filled(5).cycle(5), CycleResult(2, 5, hitLimit = false))
    assertEquals(filled(100).cycle(5), CycleResult(16, 320, hitLimit = true))

  property("cycles remove exactly the expired keys in the end"):
    forAll(Gen.listOf(Gen.choose(0, 100)), Gen.choose(0, 100)): (times, now) =>
      val keys = ExpiringKeys()
      times.zipWithIndex.foreach((time, index) => keys.set(s"k$index", time))
      for _ <- 1 to 20 do keys.cycle(now, acceptableStale = -1)
      assertEquals(keys.stored, times.count(_ >= now))

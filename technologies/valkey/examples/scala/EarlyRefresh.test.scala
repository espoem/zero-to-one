package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class EarlyRefreshSuite extends ScalaCheckSuite:
  property("an expired value is always refreshed"):
    forAll(Gen.choose(0, 1000), Gen.choose(0.0, 0.999)): (late, random) =>
      assert(Freshness(100 + late, 100, 5).refreshEarly(() => random))

  test("a refresh is rarer the more time is left"):
    for left <- Seq(0, 1, 2, 10) do
      val entry = Freshness(now = 0, expiresAt = left, loadTime = 2)
      val refreshed =
        (0 until 10000).count(i => entry.refreshEarly(() => i / 10000.0))
      // With d as the load time, the chance with r left is e^(−r / d).
      assertEqualsDouble(refreshed / 10000.0, math.exp(-left / 2.0), 0.001)

package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RateLimitSuite extends ScalaCheckSuite:
  private val rates =
    Gen.zip(Gen.choose(1, 5), Gen.choose(1, 4)).map(Rate(_, _))

  property(
    "no window contains more than the burst and one request per interval"
  ):
    forAll(rates, Gen.listOf(Gen.choose(0, 6))): (rate, pauses) =>
      val times = pauses.scanLeft(0)(_ + _).tail
      val (_, allowed) = times.foldLeft((0, Vector.empty[Int])):
        case ((free, allowed), now) =>
          RateLimit.take(free, now, rate) match
            case (next, 0)    => (next, allowed :+ now)
            case (next, wait) =>
              // The promise is true.
              assertEquals(RateLimit.take(next, now + wait, rate)._2, 0)
              (next, allowed)
      for
        i <- allowed.indices
        j <- i until allowed.size
      do
        assert(
          j - i + 1 <= rate.burst + (allowed(j) - allowed(i)) / rate.interval
        )

  test("a quiet time gives back the burst and nothing more"):
    val (_, waits) =
      List(1000, 1000, 1000, 1000, 1010).foldLeft((0, List.empty[Int])):
        case ((free, waits), now) =>
          val (next, wait) = RateLimit.take(free, now, Rate(10, 3))
          (next, waits :+ wait)
    assertEquals(waits, List(0, 0, 0, 10, 0))

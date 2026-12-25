package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RateLimitsSuite extends ScalaCheckSuite:
  import Decision.*

  test("a fixed window lets twice the limit through at its border"):
    val limiter = FixedWindow(10, 60)
    def allowed(now: Int, requests: Int): Int =
      List.fill(requests)(limiter.request(now)).count(_ == Allowed)
    assertEquals(allowed(0, 1), 1)
    assertEquals(allowed(59, 20), 9)
    assertEquals(allowed(60, 20), 10, "19 requests within one second")
    assertEquals(limiter.request(61), Refused(59))

  test("GCRA allows a burst and then one request per interval"):
    val limiter = Gcra(10, 3)
    val burst = List(Allowed, Allowed, Allowed, Refused(10))
    assertEquals(List.fill(4)(limiter.request(0)), burst)
    assertEquals(limiter.request(9), Refused(1))
    assertEquals(limiter.request(10), Allowed)
    assertEquals(List.fill(4)(limiter.request(1000)), burst, "full again")

  property(
    "GCRA never allows more than the burst plus one request per interval"
  ):
    forAll(
      Gen.listOf(Gen.choose(0, 15)),
      Gen.choose(1, 10),
      Gen.choose(1, 5)
    ): (pauses, interval, burst) =>
      val limiter = Gcra(interval, burst)
      val times = pauses.scanLeft(0)(_ + _).tail
      val accepted = times.filter(limiter.request(_) == Allowed)
      for
        rest <- accepted.tails.toList
        start <- rest.headOption
        (end, more) <- rest.zipWithIndex
      do assert(more + 1 <= burst + (end - start) / interval)

  property("a refused caller that waits as told is allowed"):
    forAll(Gen.listOf(Gen.choose(0, 5))): pauses =>
      val limiter = Gcra(7, 2)
      var now = 0
      pauses.foreach: pause =>
        now += pause
        limiter.request(now) match
          case Allowed          => ()
          case Refused(waiting) =>
            now += waiting
            assertEquals(limiter.request(now), Allowed)

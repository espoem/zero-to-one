package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CircuitBreakerSuite extends ScalaCheckSuite:
  private val start = CircuitBreaker(maxFailures = 3, pause = 10)
  private val broken =
    List(1, 2, 3).foldLeft(start)((b, now) => b.record(b.epoch, false, now))

  test("one probe after the pause"):
    assert(!broken.allow(12)._2)
    val (probing, allowed) = broken.allow(13)
    assert(allowed)
    assert(!probing.allow(13)._2)
    assert(probing.record(probing.epoch, true, 14).allow(14)._2)

  test("a late answer does not close the breaker"):
    assertEquals(broken.record(1, true, 4).mode, BreakerMode.Open)

  property("a dead service gets at most one call per pause"):
    forAll(Gen.listOf(Gen.choose(0, 4))) { steps =>
      val (_, now, calls) = steps.foldLeft((start, 0, 0)) {
        case ((breaker, before, calls), step) =>
          val now = before + step
          val (next, allowed) = breaker.allow(now)
          if allowed then (next.record(next.epoch, false, now), now, calls + 1)
          else (next, now, calls)
      }
      assert(calls <= 3 + now / 10)
    }

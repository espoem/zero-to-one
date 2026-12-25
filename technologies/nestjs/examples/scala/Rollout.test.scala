package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.annotation.tailrec

class RolloutSuite extends ScalaCheckSuite:
  @tailrec
  private def release(
      fleet: Fleet,
      size: Int,
      extra: Int,
      isBroken: Boolean
  ): Fleet =
    assert(fleet.old + fleet.ready >= size, "too few processes answer")
    assert(
      fleet.old + fleet.starting + fleet.ready <= size + extra,
      "too many processes run"
    )
    import fleet.*
    fleet.next(size, extra) match
      case RolloutStep.StartNew =>
        release(fleet.copy(starting = starting + 1), size, extra, isBroken)
      case RolloutStep.StopOld =>
        release(fleet.copy(old = old - 1), size, extra, isBroken)
      case RolloutStep.Wait if starting > 0 && !isBroken =>
        release(Fleet(old, starting - 1, ready + 1), size, extra, isBroken)
      case _ => fleet

  private val sizes = Gen.zip(Gen.choose(1, 8), Gen.choose(1, 4))

  property("a good version replaces all processes"):
    forAll(sizes) { (size, extra) =>
      assertEquals(
        release(Fleet(size), size, extra, false),
        Fleet(0, 0, size)
      )
    }

  property("a version that never gets ready stops the release"):
    forAll(sizes) { (size, extra) =>
      assertEquals(
        release(Fleet(size), size, extra, true),
        Fleet(size, size.min(extra), 0)
      )
    }

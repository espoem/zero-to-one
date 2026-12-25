package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.*

class OffsetTranslationSuite extends ScalaCheckSuite:
  test("the translated position is just after the last known pair") {
    val syncs = Seq(
      OffsetSync(0, 0),
      OffsetSync(100, 90)
    )
    assertEquals(translateOffset(syncs, 100), Some(90))
    assertEquals(
      translateOffset(syncs, 180),
      Some(91),
      "up to 79 records are read again"
    )
    assertEquals(translateOffset(syncs.drop(1), 50), None)
  }

  property("after a move no record is skipped, whatever the mirror left out") {
    // true: the record was copied; false: it was left out, for example a transaction marker.
    val input =
      for
        len <- Gen.choose(1, 60)
        copied <- Gen.listOfN(len, Gen.oneOf(true, false))
        committed <- Gen.choose(0, 60)
        every <- Gen.choose(1, 10)
      yield (copied, committed, every)
    forAll(input) { (copied, committed, every) =>
      val targetOf = copied.zipWithIndex
        .filter(_._1)
        .zipWithIndex
        .map { case ((_, source), target) => source -> target }
      val syncs = targetOf.zipWithIndex
        .collect {
          case ((source, target), index) if index % every == 0 =>
            OffsetSync(source, target)
        }
      translateOffset(syncs, committed).foreach { position =>
        targetOf.foreach { case (source, target) =>
          if source >= committed then
            assert(target >= position, s"record $source is skipped")
        }
      }
      true
    }
  }

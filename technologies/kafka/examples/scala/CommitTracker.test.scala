package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.util.Random

class CommitTrackerSuite extends ScalaCheckSuite:
  private val runGen: Gen[(Vector[Int], Vector[Int])] =
    for
      chosen <- Gen.someOf(0 to 40).suchThat(_.nonEmpty)
      offsets = chosen.toVector.sorted.take(12)
      seed <- Gen.long
      count <- Gen.choose(0, offsets.size)
      order = Random(seed).shuffle(offsets).take(count)
    yield (offsets, order)

  property("the committed position never passes an unfinished record") {
    forAll(runGen) { case (offsets, order) =>
      val tracker = CommitTracker(0)
      offsets.foreach(tracker.start)
      val finished = scala.collection.mutable.Set.empty[Int]
      order.foreach { offset =>
        tracker.finish(offset)
        finished += offset
        val open = offsets.find(candidate => !finished.contains(candidate))
        val lastDone =
          offsets.filter(candidate => open.forall(candidate < _)).lastOption
        assertEquals(tracker.position, lastDone.fold(0)(_ + 1))
      }
    }
  }

  test(
    "one slow record holds the commit back and then releases all finished ones"
  ) {
    val tracker = CommitTracker(10)
    Seq(10, 11, 12).foreach(tracker.start)
    tracker.finish(11)
    tracker.finish(12)
    assertEquals(tracker.position, 10)
    tracker.finish(10)
    assertEquals(tracker.position, 13)
  }

  test("a record that was never started cannot be finished") {
    interceptMessage[IllegalArgumentException]("offset 0 is not in progress") {
      CommitTracker(0).finish(0)
    }
  }

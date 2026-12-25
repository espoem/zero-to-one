package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.*

class RollingRestartSuite extends ScalaCheckSuite:
  test("the next broker stops only after the last one has caught up") {
    val restart = new RollingRestart(Seq(PartitionPlan(Seq(1, 2, 3), 2)))
    assertEquals(restart.stop(1), true)
    assertEquals(restart.next(), None)
    restart.start(1)
    assertEquals(restart.next(), None, "the broker runs, but its copy is old")
    restart.caughtUp(1)
    assertEquals(restart.next(), Some(2))
  }

  test("a second broker waits even if the minimum would allow it") {
    val restart = new RollingRestart(Seq(PartitionPlan(Seq(1, 2, 3), 1)))
    restart.stop(1)
    assertEquals(restart.next(), None)
  }

  test("a partition without a spare replica blocks the restart") {
    val restart = new RollingRestart(
      Seq(
        PartitionPlan(Seq(1, 2, 3), 2),
        PartitionPlan(Seq(2, 3), 2)
      )
    )
    assertEquals(restart.stop(2), false)
    assertEquals(
      restart.next(),
      Some(1),
      "only broker 1 holds no such partition"
    )
  }

  property(
    "a restart never leaves a partition below its minimum and always finishes"
  ) {
    val partition: Gen[PartitionPlan] =
      for
        len <- Gen.choose(2, 4)
        replicas <- Gen.pick(len, 1 to 6).map(_.toVector)
        minInSync <- Gen.choose(1, replicas.length - 1)
      yield PartitionPlan(replicas, minInSync)
    val plans = Gen.choose(1, 8).flatMap(n => Gen.listOfN(n, partition))
    forAll(plans) { partitions =>
      val restart = new RollingRestart(partitions)
      while !restart.finished do
        var stopped = List.empty[Int]
        var nextId = restart.next()
        while nextId.isDefined do
          nextId.foreach { id =>
            assert(restart.stop(id))
            stopped = id :: stopped
            for plan <- partitions do
              assert(restart.inSync(plan) >= plan.minInSync)
          }
          nextId = restart.next()
        assert(stopped.nonEmpty, "some broker can always stop")
        for id <- stopped do
          restart.start(id)
          restart.caughtUp(id)
      true
    }
  }

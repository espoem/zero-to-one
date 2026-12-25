package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class SharePartitionSuite extends ScalaCheckSuite:
  private def withRecords(
      count: Int,
      partition: SharePartition = new SharePartition(3, 10)
  ): SharePartition =
    for _ <- 0 until count do partition.append()
    partition

  private def offsets(delivered: Vector[Delivered]): Vector[Int] =
    delivered.map(_.offset)

  private val stepsGen: Gen[List[(String, String, Int)]] =
    val step = for
      member <- Gen.oneOf("a", "b", "c")
      action <- Gen.frequency(
        2 -> Gen.const("acquire"),
        1 -> Gen.const("accept"),
        1 -> Gen.const("release"),
        1 -> Gen.const("reject"),
        1 -> Gen.const("renew"),
        1 -> Gen.const("wait")
      )
      offset <- Gen.choose(0, 5)
    yield (member, action, offset)
    Gen.choose(0, 80).flatMap(count => Gen.listOfN(count, step))

  test("two members read different records of the same partition") {
    val partition = withRecords(4)
    assertEquals(offsets(partition.acquire("a", 2, 0)), Vector(0, 1))
    assertEquals(offsets(partition.acquire("b", 2, 0)), Vector(2, 3))
  }

  test("a released record is delivered again after later records") {
    val partition = withRecords(3)
    partition.acquire("a", 1, 0)
    assertEquals(offsets(partition.acquire("b", 1, 0)), Vector(1))
    partition.acknowledge("a", 0, "release", 1)
    assertEquals(
      partition.acquire("b", 1, 1),
      Vector(Delivered(0, 2))
    )
  }

  test("an acknowledgement after the lock expired is refused") {
    val partition = withRecords(1)
    partition.acquire("slow", 1, 0)
    assertEquals(
      partition.acquire("b", 1, 10),
      Vector(Delivered(0, 2))
    )
    assertEquals(partition.acknowledge("slow", 0, "accept", 11), false)
    assertEquals(partition.acknowledge("b", 0, "accept", 11), true)
  }

  test("renewing keeps the lock without a new delivery") {
    val partition = withRecords(1)
    partition.acquire("a", 1, 0)
    assertEquals(partition.acknowledge("a", 0, "renew", 9), true)
    assertEquals(partition.acquire("b", 1, 15), Vector.empty)
    assertEquals(partition.records(0).count, 1)
  }

  test("a record that no member finishes is archived at the delivery limit") {
    val partition = withRecords(1)
    for now <- Seq(0, 10, 20) do
      assertEquals(partition.acquire("a", 1, now).length, 1)
    assertEquals(partition.acquire("a", 1, 30), Vector.empty)
    assertEquals(partition.records(0).state, "archived")
    assertEquals(partition.startOffset, 1)
  }

  test("unfinished records use up the lock limit and stop the partition") {
    val partition = withRecords(5, new SharePartition(3, 10, 2))
    assertEquals(offsets(partition.acquire("a", 5, 0)), Vector(0, 1))
    assertEquals(partition.acquire("b", 5, 0), Vector.empty)
    partition.acknowledge("a", 1, "accept", 1)
    assertEquals(offsets(partition.acquire("b", 5, 1)), Vector(2))
    assertEquals(partition.startOffset, 0)
  }

  property("every record ends once, whatever the members do") {
    forAll(stepsGen) { steps =>
      val partition = withRecords(6)
      val finished = scala.collection.mutable.Set.empty[Int]
      var now = 0
      steps.foreach { case (member, action, offset) =>
        if action == "wait" then now += 4
        else if action == "acquire" then
          partition.acquire(member, 2, now).foreach { record =>
            assert(!finished.contains(record.offset))
            assert(record.deliveryCount <= 3)
          }
        else if partition.acknowledge(member, offset, action, now) then
          assert(!finished.contains(offset))
          if action == "accept" || action == "reject" then finished += offset
      }
      for _ <- 0 until 3 do
        now += 10
        partition.acquire("last", 6, now)
      partition.acquire("last", 6, now + 10)
      assertEquals(partition.startOffset, 6)
    }
  }

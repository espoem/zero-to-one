package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ReplicatedPartitionSuite extends ScalaCheckSuite:
  private def catchUp(partition: ReplicatedPartition, followers: Int*): Unit =
    followers.foreach { follower =>
      for _ <- 0 until 10 do partition.replicate(follower)
    }

  private def values(partition: ReplicatedPartition, id: Int): Seq[String] =
    partition.replicas(id).log.map(_.value).toSeq

  private val stepsGen: Gen[List[(String, Int)]] =
    val step = Gen.frequency(
      3 -> Gen.const(("produce", 0)),
      6 -> Gen.choose(0, 2).map(id => ("replicate", id)),
      1 -> Gen.choose(0, 2).map(id => ("dropLagging", id)),
      1 -> Gen.choose(0, 2).map(id => ("crash", id)),
      2 -> Gen.choose(0, 2).map(id => ("restart", id))
    )
    Gen.choose(0, 80).flatMap(count => Gen.listOfN(count, step))

  test("a record is committed when all in-sync replicas have it") {
    val partition = new ReplicatedPartition(3, 2)
    partition.produce("a")
    catchUp(partition, 1)
    assertEquals(partition.highWatermark, 0)
    catchUp(partition, 2)
    assertEquals(partition.highWatermark, 1)
  }

  test("removing a slow follower lets the high watermark advance") {
    val partition = new ReplicatedPartition(3, 2)
    partition.produce("a")
    catchUp(partition, 1)
    partition.dropLagging(2)
    assertEquals(partition.highWatermark, 1)
  }

  test(
    "below min.insync.replicas the partition refuses writes and commits nothing"
  ) {
    val partition = new ReplicatedPartition(3, 2)
    partition.crash(1)
    partition.produce("a")
    partition.crash(2)
    assertEquals(partition.produce("b"), "not-enough-replicas")
    assertEquals(partition.highWatermark, 0)
  }

  test("an unconfirmed record on a crashed leader is cut when it returns") {
    val partition = new ReplicatedPartition(3, 2)
    partition.produce("only on the leader")
    partition.crash(0)
    partition.produce("b")
    partition.restart(0)
    catchUp(partition, 0, 1, 2)
    assertEquals(values(partition, 0), Seq("b"))
  }

  test(
    "a new leader does not count records a follower copied from the old one"
  ) {
    val partition = new ReplicatedPartition(3, 2)
    partition.produce("a")
    partition.replicate(2)
    partition.crash(0)
    partition.produce("b")
    assertEquals(
      partition.highWatermark,
      0,
      "replica 2 holds a different record at offset 0"
    )
    catchUp(partition, 2)
    assertEquals(partition.highWatermark, 1)
    assertEquals(values(partition, 2), Seq("b"))
  }

  test("an eligible leader replica takes over when the in-sync set is empty") {
    val partition = new ReplicatedPartition(3, 2)
    partition.produce("a")
    catchUp(partition, 1, 2)
    partition.crash(2)
    partition.crash(1)
    partition.crash(0)
    assertEquals(
      (partition.leader, partition.isr, partition.elr),
      (None, Vector.empty[Int], Vector(1, 0))
    )
    partition.restart(2)
    assertEquals(
      partition.leader,
      None,
      "replica 2 left while others could still commit"
    )
    partition.restart(1)
    assertEquals(partition.leader, Some(1))
    assertEquals(values(partition, 1), Seq("a"))
  }

  property(
    "confirmed records survive any order of crashes, restarts and slow followers"
  ) {
    forAll(stepsGen) { steps =>
      val partition = new ReplicatedPartition(3, 2)
      val confirmed = scala.collection.mutable.ArrayBuffer.empty[String]
      steps.zipWithIndex.foreach { case ((action, id), index) =>
        action match
          case "produce"     => partition.produce(index.toString)
          case "replicate"   => partition.replicate(id)
          case "dropLagging" => partition.dropLagging(id)
          case "crash"       => partition.crash(id)
          case "restart"     => partition.restart(id)
        partition.leader.foreach { leader =>
          val log = values(partition, leader)
          assertEquals(log.take(confirmed.size), confirmed.toSeq)
          confirmed ++= log.slice(confirmed.size, partition.highWatermark)
        }
      }
    }
  }

package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.*
import org.apache.kafka.common.Uuid
import org.apache.kafka.metadata.placement.{
  ClusterDescriber,
  PlacementSpec,
  StripedReplicaPlacer,
  UsableBroker
}
import java.util.{Iterator, Optional, Random}
import scala.jdk.CollectionConverters.*

class ReplicaPlacementSuite extends ScalaCheckSuite:
  private def zones(sizes: Int*): Seq[RackedBroker] =
    sizes.zipWithIndex
      .flatMap { case (size, zone) => Seq.fill(size)(s"zone-$zone") }
      .zipWithIndex
      .map { case (rack, id) => RackedBroker(id, rack) }

  test("three zones survive the loss of one, two zones do not") {
    val three = zones(2, 2, 2)
    assertEquals(survivesRackLoss(three, placeReplicas(three, 12, 3), 2), true)
    val two = zones(3, 3)
    assertEquals(survivesRackLoss(two, placeReplicas(two, 12, 3), 2), false)
  }

  test("a small zone gets as many replicas as a large one") {
    val load = placeReplicas(zones(4, 4, 1), 40, 3).flatten
      .groupBy(identity)
      .view
      .mapValues(_.length)
      .toMap
    assertEquals(
      load.get(8),
      Some(40),
      "the only broker of the third zone holds every partition"
    )
    assertEquals(load.get(0), Some(10))
  }

  test("in equal zones every broker leads equally often") {
    val leaders = placeReplicas(zones(3, 3, 3), 9, 3).map(_.head)
    assertEquals(leaders.toSet.size, 9)
  }

  test(
    "Kafka gives nine partitions in three zones of three only three leaders"
  ) {
    val cluster = new ClusterDescriber:
      def usableBrokers(): Iterator[UsableBroker] =
        zones(3, 3, 3)
          .map(b => UsableBroker(b.id, Optional.of(b.rack), false))
          .iterator
          .asJava
      def defaultDir(brokerId: Int): Uuid = Uuid.ZERO_UUID
    (1 to 20).foreach { seed =>
      val placer = StripedReplicaPlacer(Random(seed.toLong))
      val topic = placer.place(PlacementSpec(0, 9, 3.toShort), cluster)
      val leaders = topic.assignments.asScala.map(_.replicas.get(0)).toSet
      assertEquals(leaders.size, 3)
    }
  }

  property(
    "no broker holds two replicas of a partition, and zones are used evenly"
  ) {
    val input =
      for
        len <- Gen.choose(1, 4)
        sizes <- Gen.listOfN(len, Gen.choose(1, 4))
        partitions <- Gen.choose(1, 20)
        factor <- Gen.choose(1, 4)
      yield (sizes, partitions, factor)
    forAll(input) { (sizes, partitions, factor) =>
      val brokers = zones(sizes*)
      (factor <= brokers.length) ==> {
        placeReplicas(brokers, partitions, factor).foreach { replicas =>
          assertEquals(replicas.toSet.size, factor)
          val racks = replicas.map(id => brokers(id).rack).toSet
          assertEquals(racks.size, math.min(factor, sizes.length))
        }
        true
      }
    }
  }

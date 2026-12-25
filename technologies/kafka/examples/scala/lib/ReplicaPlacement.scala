package kafkatrack

import scala.annotation.tailrec

final case class RackedBroker(
    id: Int,
    rack: String
)

/** Spreads the replicas of each partition over racks first and over brokers
  * second. The first replica of a list is the preferred leader.
  */
def placeReplicas(
    brokers: Seq[RackedBroker],
    partitions: Int,
    replicationFactor: Int
): Seq[Seq[Int]] =
  if replicationFactor > brokers.length then
    throw IllegalArgumentException(
      s"$replicationFactor replicas need as many brokers"
    )
  val byRack = brokers.groupBy(_.rack)
  val racks = brokers.map(_.rack).distinct.map(byRack)

  (0 until partitions).map { partition =>
    val round = partition / racks.length
    @tailrec
    def fill(step: Int, replicas: Vector[Int]): Vector[Int] =
      if replicas.length == replicationFactor then replicas
      else
        val rack = racks((partition + step) % racks.length)
        val (later, first) = rack.splitAt((round + step) % rack.length)
        val broker = (first ++ later).map(_.id).find(!replicas.contains(_))
        fill(step + 1, replicas ++ broker)

    fill(0, Vector.empty)
  }

/** Can every partition still accept writes with `acks=all` after the loss of
  * any one rack?
  */
def survivesRackLoss(
    brokers: Seq[RackedBroker],
    assignment: Seq[Seq[Int]],
    minInSync: Int
): Boolean =
  val rackOf = brokers.map(broker => broker.id -> broker.rack).toMap
  rackOf.values.toSet.forall { lost =>
    assignment.forall { replicas =>
      replicas.count(id => !rackOf.get(id).contains(lost)) >= minInSync
    }
  }

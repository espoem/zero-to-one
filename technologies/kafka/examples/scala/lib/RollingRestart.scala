package kafkatrack

import scala.collection.mutable

final case class PartitionPlan(
    replicas: Seq[Int],
    minInSync: Int
)

private enum Broker:
  case Waiting, Stopped, CatchingUp, Done

/** Chooses which broker may stop next, so that every partition keeps accepting
  * writes.
  */
class RollingRestart(partitions: Seq[PartitionPlan]):
  private val brokers = mutable.TreeMap.from(
    partitions.flatMap(_.replicas).distinct.map(id => id -> Broker.Waiting)
  )

  /** The replicas that have all committed records. */
  def inSync(partition: PartitionPlan): Int =
    partition.replicas.count(isInSync)

  /** A broker that may stop now, or `None` if the operator must wait or
    * everything is done.
    */
  def next(): Option[Int] =
    brokers.collectFirst {
      case (id, Broker.Waiting) if mayStop(id) => id
    }

  def stop(id: Int): Boolean =
    if !brokers.get(id).contains(Broker.Waiting) || !mayStop(id) then false
    else
      brokers.update(id, Broker.Stopped)
      true

  def start(id: Int): Unit =
    if brokers.get(id).contains(Broker.Stopped) then
      brokers.update(id, Broker.CatchingUp)

  def caughtUp(id: Int): Unit =
    if brokers.get(id).contains(Broker.CatchingUp) then
      brokers.update(id, Broker.Done)

  def finished: Boolean =
    brokers.values.forall(_ == Broker.Done)

  private def isInSync(id: Int): Boolean =
    brokers
      .get(id)
      .exists(state => state == Broker.Waiting || state == Broker.Done)

  private def mayStop(id: Int): Boolean =
    partitions.forall(partition =>
      !partition.replicas
        .contains(id) || (inSync(partition) == partition.replicas.length &&
        partition.replicas.length > partition.minInSync)
    )

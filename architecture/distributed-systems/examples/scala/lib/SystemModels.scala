package distsys

import scala.collection.mutable
import scala.util.Random

final case class TwoGeneralsResult(agreed: Boolean, roundsUsed: Int, totalAcks: Int)

/** Two Generals simulation demonstrating that consensus over an unreliable channel requires
  * infinite acknowledgements.
  */
def simulateTwoGenerals(
    maxRounds: Int,
    packetDropRate: Double,
    randomFn: () => Double = () => Random.nextDouble()
): TwoGeneralsResult =
  var g1Confirmed = false
  var g2Confirmed = false
  var rounds = 0
  var totalAcks = 0
  var r = 1
  var done = false
  while r <= maxRounds && !done do
    rounds = r
    if randomFn() >= packetDropRate then
      totalAcks += 1
      if randomFn() >= packetDropRate then
        g1Confirmed = true
        if randomFn() >= packetDropRate then
          g2Confirmed = true
          done = true
    r += 1
  TwoGeneralsResult(g1Confirmed && g2Confirmed, rounds, totalAcks)

/** Gilbert-Lynch CAP trade-off simulation with CP and AP write modes. */
final class PartitionedKVStore(nodeIds: Seq[String]):
  private final case class NodeState(var value: Int = 0, var partition: Int = 1)
  private val nodes: mutable.LinkedHashMap[String, NodeState] =
    mutable.LinkedHashMap.from(nodeIds.map(id => id -> NodeState()))

  def setPartition(nodeId: String, partitionId: Int): Unit =
    nodes.get(nodeId).foreach(_.partition = partitionId)

  def writeCP(nodeId: String, value: Int): Boolean =
    nodes.get(nodeId) match
      case None => false
      case Some(node) =>
        val countInPartition = nodes.values.count(_.partition == node.partition)
        val majority = nodes.size / 2 + 1
        if countInPartition >= majority then
          nodes.values.foreach { candidate =>
            if candidate.partition == node.partition then candidate.value = value
          }
          true
        else false

  def writeAP(nodeId: String, value: Int): Boolean =
    nodes.get(nodeId) match
      case None => false
      case Some(node) =>
        nodes.values.foreach { candidate =>
          if candidate.partition == node.partition then candidate.value = value
        }
        true

  def read(nodeId: String): Int = nodes.get(nodeId).map(_.value).getOrElse(0)

package datasys

import scala.collection.mutable

final case class RecordVersion(value: String, version: Int)

final class ReplicaNode(val id: Int):
  val storage: mutable.Map[String, RecordVersion] = mutable.LinkedHashMap.empty

  def write(key: String, value: String, version: Int): Boolean =
    storage.get(key) match
      case None =>
        storage(key) = RecordVersion(value, version)
        true
      case Some(existing) if version >= existing.version =>
        storage(key) = RecordVersion(value, version)
        true
      case Some(_) => false

  def read(key: String): Option[RecordVersion] = storage.get(key)

/** Replicated key-value cluster with quorum writes, quorum reads, and synchronous read repair. */
final class QuorumCluster(val n: Int = 5):
  val nodes: Vector[ReplicaNode] = Vector.tabulate(n)(i => new ReplicaNode(i))

  private def resolveTargets(targetNodes: Option[Seq[Int]]): Seq[ReplicaNode] =
    targetNodes match
      case Some(ids) => ids.map(id => nodes(id))
      case None      => nodes

  def writeQuorum(
      key: String,
      value: String,
      version: Int,
      w: Int,
      targetNodes: Option[Seq[Int]] = None
  ): Boolean =
    val targets = resolveTargets(targetNodes)
    var acks = 0
    var done = false
    var i = 0
    while i < targets.length && !done do
      if targets(i).write(key, value, version) then
        acks += 1
        if acks >= w then done = true
      i += 1
    acks >= w

  def readQuorum(
      key: String,
      r: Int,
      targetNodes: Option[Seq[Int]] = None,
      enableReadRepair: Boolean = true
  ): Option[RecordVersion] =
    val targets = resolveTargets(targetNodes)
    val responses = mutable.ArrayBuffer.empty[(ReplicaNode, Option[RecordVersion])]

    var i = 0
    var done = false
    while i < targets.length && !done do
      val node = targets(i)
      responses += ((node, node.read(key)))
      i += 1
      if responses.length >= r then done = true

    if responses.length < r then
      throw new IllegalStateException(
        s"Read quorum failed: only ${responses.length} nodes available, required $r"
      )

    var highest: Option[RecordVersion] = None
    responses.foreach { case (_, record) =>
      record.foreach { candidate =>
        if highest.isEmpty || candidate.version > highest.get.version then highest = Some(candidate)
      }
    }

    if enableReadRepair then
      highest.foreach { top =>
        responses.foreach { case (node, record) =>
          if record.isEmpty || record.get.version < top.version then
            node.write(key, top.value, top.version)
        }
      }

    highest

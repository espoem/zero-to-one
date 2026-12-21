package distsys

import scala.collection.mutable

final case class ShardConfig(
    configNum: Int,
    shards: IndexedSeq[Int],
    groups: Map[Int, Seq[String]]
)

/** Shard controller maintaining cluster configuration versions. */
final class ShardController(numShards: Int = 10):
  private var configNum = 1
  private val shardToGroup: Array[Int] = Array.fill(numShards)(100)

  def getGroupForShard(shardId: Int): Int =
    if shardId >= 0 && shardId < shardToGroup.length then shardToGroup(shardId)
    else 100

  def reassignShard(shardId: Int, targetGroupId: Int): Int =
    shardToGroup(shardId) = targetGroupId
    configNum += 1
    configNum

/** Replica group acting as a localized Raft state-machine partition. */
final class ReplicaGroup(val groupId: Int, initialShards: Seq[Int]):
  private val store = mutable.Map.empty[String, String]
  private val activeShards = mutable.Set.empty[Int]
  initialShards.foreach(activeShards += _)

  def assignShard(
      shardId: Int,
      snapshotData: scala.collection.Map[String, String]
  ): Unit =
    activeShards += shardId
    for (k, v) <- snapshotData do store(k) = v

  def freezeAndExtractShard(shardId: Int): Map[String, String] =
    if !activeShards.contains(shardId) then
      throw new IllegalStateException(
        s"Group $groupId does not own shard $shardId"
      )
    activeShards -= shardId
    store.toMap

  def put(shardId: Int, key: String, value: String): Boolean =
    if !activeShards.contains(shardId) then false
    else
      store(key) = value
      true

  def get(shardId: Int, key: String): Option[String] =
    if !activeShards.contains(shardId) then None else store.get(key)

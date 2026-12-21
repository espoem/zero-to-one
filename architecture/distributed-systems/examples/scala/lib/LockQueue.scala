package distsys

import scala.collection.mutable

final case class LockRequest(acquiredImmediately: Boolean, seq: Int)

/** Fair lock queue (ZooKeeper sequential-node pattern): FIFO waiters, each watching only its
  * immediate predecessor.
  */
final class DistributedLockQueue:
  private var sequenceCounter = 0
  private val queue = mutable.ArrayBuffer.empty[(String, Int)]
  private val notifications = mutable.Map.empty[String, () => Unit]

  def acquire(clientId: String): LockRequest =
    sequenceCounter += 1
    val seq = sequenceCounter
    queue += ((clientId, seq))
    LockRequest(queue.head._1 == clientId, seq)

  def watchPredecessor(clientId: String, onWakeup: () => Unit): Boolean =
    val idx = queue.indexWhere(_._1 == clientId)
    if idx <= 0 then false
    else
      val predecessor = queue(idx - 1)._1
      notifications(predecessor) = onWakeup
      true

  def release(clientId: String): Boolean =
    if queue.isEmpty || queue.head._1 != clientId then false
    else
      queue.remove(0)
      notifications.remove(clientId).foreach(wakeup => wakeup())
      true

  def currentHolder: Option[String] = queue.headOption.map(_._1)

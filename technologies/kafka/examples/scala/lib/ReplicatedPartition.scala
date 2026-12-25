package kafkatrack

final case class LogEntry(value: String, epoch: Int)

final class Replica(
    val log: scala.collection.mutable.ArrayBuffer[LogEntry] =
      scala.collection.mutable.ArrayBuffer.empty[LogEntry],
    var alive: Boolean = true
)

/** One partition with in-sync replicas (ISR), eligible leader replicas (ELR)
  * and a high watermark. Every broker keeps its log when it crashes.
  */
class ReplicatedPartition(replicationFactor: Int, minIsr: Int):
  val replicas: Vector[Replica] =
    Vector.tabulate(replicationFactor)(_ => new Replica())
  var leader: Option[Int] = Some(0)
  var epoch: Int = 0
  var highWatermark: Int = 0
  var isr: Vector[Int] = replicas.indices.toVector
  var elr: Vector[Int] = Vector.empty
  // How far each follower has fetched from the current leader. Unknown after an election.
  private val fetched = scala.collection.mutable.Map.empty[Int, Int]
  private val minimumIsr: Int = math.min(minIsr, replicationFactor)

  /** A write with `acks=all`. It is confirmed once the high watermark has
    * passed it.
    */
  def produce(value: String): String =
    leader match
      case None =>
        "no-leader"
      case Some(_) if isr.size < minimumIsr =>
        "not-enough-replicas"
      case Some(leaderId) =>
        replicas(leaderId).log += LogEntry(value, epoch)
        advanceHighWatermark()
        "appended"

  /** The follower drops records the leader does not have, then copies the next
    * one.
    */
  def replicate(follower: Int): Unit =
    val replica = replicas(follower)
    leader match
      case Some(leaderId) if follower != leaderId && replica.alive =>
        val source = replicas(leaderId).log
        val divergent = replica.log.zipWithIndex
          .find { case (entry, index) =>
            index >= source.size || entry.value != source(
              index
            ).value || entry.epoch != source(
              index
            ).epoch
          }
          .map(_._2)
        divergent.foreach { index =>
          while replica.log.size > index do
            replica.log.remove(replica.log.size - 1)
        }
        if replica.log.size < source.size then
          replica.log += source(replica.log.size)
        fetched(follower) = replica.log.size
        if replica.log.size == source.size && !isr.contains(follower) then
          setIsr(isr :+ follower)
        advanceHighWatermark()
      case _ =>
        ()

  /** The leader removes a follower that is too slow. */
  def dropLagging(follower: Int): Unit =
    leader match
      case Some(leaderId) if follower != leaderId && isr.contains(follower) =>
        setIsr(isr.filter(_ != follower))
        advanceHighWatermark()
      case _ =>
        ()

  def crash(id: Int): Unit =
    replicas(id).alive = false
    setIsr(isr.filter(_ != id))
    if leader.contains(id) then elect() else advanceHighWatermark()

  def restart(id: Int): Unit =
    replicas(id).alive = true
    if leader.isEmpty then elect()

  private def setIsr(next: Vector[Int]): Unit =
    val removed = isr.filter(member => !next.contains(member))
    isr = next
    // Below the minimum nothing more is committed, so whoever leaves now still has everything.
    elr =
      if next.size >= minimumIsr then Vector.empty
      else (elr ++ removed).distinct.filter(member => !next.contains(member))

  private def elect(): Unit =
    val newLeader = isr
      .find(member => replicas(member).alive)
      .orElse(elr.find(member => replicas(member).alive))
    leader = newLeader
    newLeader.foreach { elected =>
      epoch += 1
      fetched.clear()
      if !isr.contains(elected) then setIsr(isr :+ elected)
      advanceHighWatermark()
    }

  private def advanceHighWatermark(): Unit =
    leader match
      case Some(leaderId) if isr.size >= minimumIsr =>
        val ends = isr.map(member =>
          if member == leaderId then replicas(member).log.size
          else fetched.getOrElse(member, 0)
        )
        highWatermark = math.max(highWatermark, ends.min)
      case _ =>
        ()

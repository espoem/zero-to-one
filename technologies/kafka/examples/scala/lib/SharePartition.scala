package kafkatrack

final class Delivery(
    var state: String,
    var count: Int = 0,
    var owner: Option[String] = None,
    var lockedUntil: Int = 0
)

final case class Delivered(offset: Int, deliveryCount: Int)

/** What one share group knows about the records of one partition. */
class SharePartition(
    deliveryLimit: Int = 5,
    lockDuration: Int = 30_000,
    maxLocks: Int = 2000
):
  val records: scala.collection.mutable.ArrayBuffer[Delivery] =
    scala.collection.mutable.ArrayBuffer.empty[Delivery]

  def append(): Unit =
    records += Delivery("available")

  /** Every record before this offset is finished. */
  def startOffset: Int =
    val first =
      records.indexWhere(record =>
        record.state == "available" || record.state == "acquired"
      )
    if first == -1 then records.length else first

  /** Locks up to `max` available records for one member. */
  def acquire(member: String, max: Int, now: Int): Vector[Delivered] =
    releaseExpired(now)
    val locked = records.count(_.state == "acquired")
    val room = math.min(max, maxLocks - locked)
    val delivered = scala.collection.mutable.ArrayBuffer.empty[Delivered]
    var offset = startOffset
    while offset < records.length && delivered.length < room do
      val record = records(offset)
      if record.state == "available" then
        record.state = "acquired"
        record.count += 1
        record.owner = Some(member)
        record.lockedUntil = now + lockDuration
        delivered += Delivered(offset, record.count)
      offset += 1
    delivered.toVector

  /** Returns false if the member no longer holds the lock. */
  def acknowledge(
      member: String,
      offset: Int,
      action: String,
      now: Int
  ): Boolean =
    releaseExpired(now)
    if offset < 0 || offset >= records.length then false
    else
      val record = records(offset)
      if record.state != "acquired" || record.owner != Some(member) then false
      else
        if action == "renew" then record.lockedUntil = now + lockDuration
        else if action == "accept" then record.state = "acknowledged"
        else if action == "reject" then record.state = "archived"
        else release(record)
        true

  private def releaseExpired(now: Int): Unit =
    for record <- records do
      if record.state == "acquired" && record.lockedUntil <= now then
        release(record)

  private def release(record: Delivery): Unit =
    record.owner = None
    record.state =
      if record.count >= deliveryLimit then "archived" else "available"

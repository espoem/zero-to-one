package kafkatrack

enum TransactionalEntry:
  case Data(producer: Option[Int], value: String)
  case Commit(producer: Int)
  case Abort(producer: Int)

/** `position` is where the next read starts. */
final case class ReadResult(values: Vector[String], position: Int)

/** One partition that holds plain and transactional records. Producer epochs
  * fence old instances.
  */
class TransactionalLog:
  val entries: scala.collection.mutable.ArrayBuffer[TransactionalEntry] =
    scala.collection.mutable.ArrayBuffer.empty[TransactionalEntry]
  private val epochs = scala.collection.mutable.Map.empty[Int, Int]
  // First offset of the open transaction of each producer.
  private val open = scala.collection.mutable.Map.empty[Int, Int]

  /** Starts a producer instance: ends the transaction its predecessor left open
    * and fences it.
    */
  def init(producer: Int): Int =
    val epoch = epochs.getOrElse(producer, -1) + 1
    epochs(producer) = epoch
    if open.contains(producer) then end(producer, epoch, "abort")
    epoch

  def append(value: String): Unit =
    entries += TransactionalEntry.Data(None, value)

  def appendInTransaction(producer: Int, epoch: Int, value: String): Unit =
    checkEpoch(producer, epoch)
    if !open.contains(producer) then open(producer) = entries.size
    entries += TransactionalEntry.Data(Some(producer), value)

  /** Writes the marker that decides the fate of all records of the open
    * transaction.
    */
  def end(producer: Int, epoch: Int, result: String): Unit =
    checkEpoch(producer, epoch)
    if open.remove(producer).isEmpty then
      throw IllegalArgumentException("no open transaction")
    entries += (
      if result == "commit" then TransactionalEntry.Commit(producer)
      else TransactionalEntry.Abort(producer)
    )

  /** Every transaction with a record below this offset has ended. */
  def lastStableOffset: Int = open.values.foldLeft(entries.size)(math.min)

  def readUncommitted(from: Int): ReadResult =
    val values = entries
      .slice(from, entries.size)
      .collect { case TransactionalEntry.Data(_, value) => value }
      .toVector
    ReadResult(values, entries.size)

  def readCommitted(from: Int): ReadResult =
    val end = lastStableOffset
    val values = scala.collection.mutable.ArrayBuffer.empty[String]
    var offset = from
    while offset < end do
      entries(offset) match
        case TransactionalEntry.Data(producer, value) =>
          if producer.isEmpty || outcome(producer.get, offset) == "commit" then
            values += value
        case _ =>
          ()
      offset += 1
    ReadResult(values.toVector, math.max(from, end))

  /** The next marker of the same producer decides. Kafka keeps an index of
    * aborted transactions.
    */
  private def outcome(producer: Int, offset: Int): String =
    val marker = entries
      .slice(offset + 1, entries.size)
      .collectFirst {
        case TransactionalEntry.Commit(found) if found == producer => "commit"
        case TransactionalEntry.Abort(found) if found == producer  => "abort"
      }
    marker.getOrElse("open")

  private def checkEpoch(producer: Int, epoch: Int): Unit =
    if epochs.get(producer) != Some(epoch) then
      throw IllegalArgumentException(s"producer $producer is fenced")

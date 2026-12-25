package kafkatrack

final case class ProduceBatch(
    producerId: Int,
    epoch: Int,
    baseSequence: Int,
    count: Int
)

enum AppendResult:
  case Appended(baseOffset: Int)
  case Duplicate(baseOffset: Int)
  case OutOfOrderSequence
  case InvalidProducerEpoch

final case class AppendedRecord(
    producerId: Int,
    epoch: Int,
    sequence: Int
)

private final case class BatchMetadata(
    firstSequence: Int,
    lastSequence: Int,
    baseOffset: Int
)

private final class ProducerState(
    var epoch: Int,
    var batches: Vector[BatchMetadata]
)

class IdempotentPartition(retainedBatches: Int = 5):
  val log: scala.collection.mutable.ArrayBuffer[AppendedRecord] =
    scala.collection.mutable.ArrayBuffer.empty
  private val producers = scala.collection.mutable.Map.empty[Int, ProducerState]

  def append(batch: ProduceBatch): AppendResult =
    val state = producers.get(batch.producerId)
    val lastSequence =
      ((batch.baseSequence.toLong + batch.count - 1) % SequenceModulus).toInt

    state match
      case Some(producer) if batch.epoch < producer.epoch =>
        return AppendResult.InvalidProducerEpoch
      case Some(producer) if batch.epoch > producer.epoch =>
        if batch.baseSequence != 0 then return AppendResult.OutOfOrderSequence
      case Some(producer) =>
        val duplicate = producer.batches.find(found =>
          found.firstSequence == batch.baseSequence && found.lastSequence == lastSequence
        )
        duplicate match
          case Some(found) =>
            return AppendResult.Duplicate(found.baseOffset)
          case None =>
            val previous = producer.batches.last.lastSequence
            val expected = if previous == MaxSequence then 0 else previous + 1
            if batch.baseSequence != expected then
              return AppendResult.OutOfOrderSequence
      case None =>
        ()

    val baseOffset = log.size
    var index = 0
    while index < batch.count do
      log += AppendedRecord(
        batch.producerId,
        batch.epoch,
        ((batch.baseSequence.toLong + index) % SequenceModulus).toInt
      )
      index += 1

    val retained =
      state match
        case Some(producer) if producer.epoch == batch.epoch => producer.batches
        case _                                               => Vector.empty
    producers(batch.producerId) = ProducerState(
      batch.epoch,
      (retained :+ BatchMetadata(batch.baseSequence, lastSequence, baseOffset))
        .takeRight(retainedBatches)
    )
    AppendResult.Appended(baseOffset)

private val MaxSequence = 0x7fffffff
private val SequenceModulus = MaxSequence.toLong + 1L

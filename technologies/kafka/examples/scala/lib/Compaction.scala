package kafkatrack

final case class KeyedRecord(
    offset: Int,
    key: String,
    value: Option[String],
    deleteHorizon: Option[Int] = None
)

final case class CleaningOptions(
    activeBaseOffset: Int,
    now: Int,
    deleteRetentionMs: Int
)

def compactLog(
    records: Seq[KeyedRecord],
    options: CleaningOptions
): Vector[KeyedRecord] =
  val latest = scala.collection.mutable.Map.empty[String, Int]
  for record <- records if record.offset < options.activeBaseOffset do
    latest(record.key) = record.offset

  val kept = Vector.newBuilder[KeyedRecord]
  for record <- records do
    if record.offset >= options.activeBaseOffset then kept += record
    else if latest.get(record.key).contains(record.offset) then
      record.value match
        case Some(_) =>
          kept += record
        case None =>
          record.deleteHorizon match
            case None =>
              kept += record.copy(deleteHorizon =
                Some(options.now + options.deleteRetentionMs)
              )
            case Some(horizon) if options.now < horizon =>
              kept += record
            case _ =>
              ()
  kept.result()

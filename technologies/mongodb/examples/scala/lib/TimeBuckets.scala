package mongotrack

/** One measurement: the source, the time in seconds, and the type of each
  * field.
  */
final case class Measurement(
    meta: String,
    time: Int,
    types: Map[String, String]
)

final case class TimeBucket(
    meta: String,
    from: Int,
    types: Map[String, String],
    count: Int
):
  def fits(measurement: Measurement, span: Int): Boolean =
    val inTime = measurement.time >= from && measurement.time < from + span
    val sameTypes = measurement.types.forall((name, kind) =>
      types.getOrElse(name, kind) == kind
    )
    inTime && sameTypes && count < TimeBucket.MaxCount

  def add(measurement: Measurement): TimeBucket =
    copy(types = types ++ measurement.types, count = count + 1)

object TimeBucket:
  val MaxCount = 1000

/** Puts measurements into buckets, as a time series collection does. The span
  * is in seconds.
  */
def pack(
    measurements: Seq[Measurement],
    span: Int,
    rounding: Int = 60
): Vector[TimeBucket] =
  val (closed, open) =
    measurements.foldLeft(
      (Vector.empty[TimeBucket], Map.empty[String, TimeBucket])
    ):
      case ((closed, open), measurement) =>
        // invariant: each source has at most one open bucket, and all counts add up
        val (fitting, full) =
          open.get(measurement.meta).partition(_.fits(measurement, span))
        val start = measurement.time / rounding * rounding
        val bucket = fitting.headOption.getOrElse(
          TimeBucket(measurement.meta, start, Map.empty, 0)
        )
        (
          closed ++ full,
          open.updated(measurement.meta, bucket.add(measurement))
        )
  closed ++ open.values

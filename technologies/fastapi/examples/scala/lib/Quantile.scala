package fastapitrack

object Quantile:

  /** Counts values in buckets. Bucket i holds values up to `bounds(i)`; the
    * last one holds the rest.
    */
  def histogram(bounds: Vector[Int], values: Seq[Int]): Vector[Int] =
    values.foldLeft(Vector.fill(bounds.size + 1)(0)): (counts, value) =>
      val found = bounds.indexWhere(value <= _)
      val index = if found == -1 then bounds.size else found
      counts.updated(index, counts(index) + 1)

  /** Estimates the value below which `percent` of all values lie. The result is
    * in the right bucket. For the last bucket, it is the last bound, because
    * the bucket has no end.
    */
  def quantile(
      bounds: Vector[Int],
      counts: Vector[Int],
      percent: Int
  ): Option[Double] =
    Option.when(counts.sum > 0):
      val rank = 1.max(math.ceil(percent * counts.sum / 100.0).toInt)
      val before = counts.scanLeft(0)(_ + _)
      bounds.indices.find(i => before(i + 1) >= rank) match
        case None    => bounds.last.toDouble
        case Some(i) =>
          val low = if i == 0 then 0 else bounds(i - 1)
          low + (bounds(i) - low) * (rank - before(i)).toDouble / counts(i)

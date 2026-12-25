package datasys

/** One value, valid from `validFrom` up to but not including `validTo`. */
final case class DimensionVersion(value: String, validFrom: Int, validTo: Option[Int])

object DimensionHistory:

  /** Records that `value` is true from `at` until the next known version. Changes may arrive in any
    * order. A second change with the same time replaces the first.
    */
  def recordChange(
      history: Vector[DimensionVersion],
      value: String,
      at: Int
  ): Vector[DimensionVersion] =
    val later = history.filter(_.validFrom > at)
    val earlier = history
      .filter(_.validFrom < at)
      .map(version =>
        if version.validTo.forall(_ > at) then version.copy(validTo = Some(at)) else version
      )
    (earlier :+ DimensionVersion(value, at, later.headOption.map(_.validFrom))) ++ later

  /** The version that was valid at a time, or None before the first one. */
  def versionAt(history: Vector[DimensionVersion], at: Int): Option[DimensionVersion] =
    history.find(version => version.validFrom <= at && version.validTo.forall(at < _))

  /** Joins neighbours with the same value. Use the result for reading only. */
  def mergeEqualVersions(history: Vector[DimensionVersion]): Vector[DimensionVersion] =
    history.foldLeft(Vector.empty[DimensionVersion]) { (merged, version) =>
      merged.lastOption match
        case Some(last) if last.value == version.value =>
          merged.init :+ last.copy(validTo = version.validTo)
        case _ => merged :+ version
    }

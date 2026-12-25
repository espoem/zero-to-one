package jenkinstrack

/** The axis must have one of the values, or with `negated` none of them. */
final case class AxisRule(axis: String, values: Set[String], negated: Boolean = false):
  def matches(cell: Map[String, String]): Boolean = values(cell(axis)) != negated

object MatrixCells:

  /** Each combination of the axes that no exclude matches completely. */
  def matrixCells(
      axes: Seq[(String, Seq[String])],
      excludes: Seq[Seq[AxisRule]] = Nil
  ): Seq[Map[String, String]] =
    axes
      .foldLeft(Seq(Map.empty[String, String])) { case (cells, (axis, values)) =>
        for cell <- cells; value <- values yield cell + (axis -> value)
      }
      .filterNot(cell => excludes.exists(_.forall(_.matches(cell))))

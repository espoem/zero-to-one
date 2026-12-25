package mongotrack

/** Enough to finish a sum, a count, an average and a maximum later. */
final case class Partial(count: Int, sum: Int, max: Int):
  def +(other: Partial): Partial =
    Partial(count + other.count, sum + other.sum, max.max(other.max))
  def average: Double = sum.toDouble / count

/** Groups rows on several shards and joins the partial results. */
object PartialGroup:
  type Groups = Map[String, Partial]

  /** Joins the partial results of several shards. The order does not matter. */
  def merge(parts: List[Groups]): Groups =
    parts.foldLeft[Groups](Map.empty) { (merged, part) =>
      // invariant: merged describes all rows of the parts read so far
      part.foldLeft(merged) { case (all, (key, partial)) =>
        all.updatedWith(key)(old => Some(old.fold(partial)(_ + partial)))
      }
    }

  /** What one shard sends: one small partial result for each group. */
  def part(rows: List[(String, Int)]): Groups =
    merge(rows.map((key, value) => Map(key -> Partial(1, value, value))))

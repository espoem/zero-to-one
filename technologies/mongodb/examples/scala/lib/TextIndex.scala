package mongotrack

final case class Hit(id: String, score: Double)

/** The entries with the highest scores. Equal scores are sorted by ID. */
def best(scores: Map[String, Double], limit: Int): Vector[Hit] =
  scores.toVector.sortBy((id, score) => (-score, id)).take(limit).map(Hit.apply)

/** For each word it knows the documents that contain it. */
final class TextIndex(texts: Map[String, String]):
  import TextIndex.*

  private val words = texts.view.mapValues(analyze).toMap
  private val average = words.values.map(_.size).sum.toDouble / words.size
  private val counts: Map[String, Map[String, Int]] =
    words.toVector
      .flatMap((id, all) =>
        all.groupMapReduce(identity)(_ => 1)(_ + _).map((w, n) => (w, id, n))
      )
      .groupMap((word, _, _) => word)((_, id, count) => id -> count)
      .view
      .mapValues(_.toMap)
      .toMap

  /** The best documents first (BM25). A document needs at least one of the
    * words.
    */
  def search(query: String, limit: Int): Vector[Hit] =
    val parts = for
      word <- analyze(query)
      documents = counts.getOrElse(word, Map.empty)
      rarity = math.log(
        1 + (words.size - documents.size + 0.5) / (documents.size + 0.5)
      )
      (id, count) <- documents
    yield
      val length = 1 - LengthWeight + LengthWeight * words(id).size / average
      id -> rarity * count / (count + Saturation * length)
    best(parts.groupMapReduce(_._1)(_._2)(_ + _), limit)

object TextIndex:
  private val Saturation = 1.2
  private val LengthWeight = 0.75

  /** Makes words out of a text: letters and digits, in lower case. */
  def analyze(text: String): Vector[String] =
    """[\p{L}\p{N}]+""".r.findAllIn(text.toLowerCase).toVector

package mongotrack

type Embedding = Vector[Double]

private def dot(a: Embedding, b: Embedding) = a.lazyZip(b).map(_ * _).sum

/** 1 for the same direction, 0.5 for a right angle, 0 for the opposite
  * direction.
  */
def similarity(a: Embedding, b: Embedding): Double =
  (1 + dot(a, b) / math.sqrt(dot(a, a) * dot(b, b))) / 2

/** Compares the query with every vector. The time grows with their number. */
def nearest(
    vectors: Map[String, Embedding],
    query: Embedding,
    limit: Int
): Vector[Hit] =
  best(vectors.view.mapValues(similarity(_, query)).toMap, limit)

/** The part of the exact results that a fast search has found. */
def recall(found: Seq[String], exact: Seq[String]): Double =
  exact.count(found.contains).toDouble / exact.size

/** Softens the difference between the first places. */
private val Offset = 60

/** Joins result lists. Only the places count, because the scores cannot be
  * compared.
  */
def rankFusion(
    lists: Map[String, Seq[String]],
    weights: Map[String, Double] = Map.empty
): Vector[Hit] =
  val parts = for
    (name, ids) <- lists.toVector
    (id, index) <- ids.zipWithIndex
  yield id -> weights.getOrElse(name, 1.0) / (Offset + index + 1)
  best(parts.groupMapReduce(_._1)(_._2)(_ + _), parts.size)

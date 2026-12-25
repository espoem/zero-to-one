package valkeytrack

object RankFusion:
  /** Reciprocal rank fusion: joins ranked lists whose scores cannot be
    * compared.
    */
  def fuse(
      rankings: Seq[Seq[String]],
      constant: Int = 60,
      window: Int = 20
  ): Seq[(String, Double)] =
    val parts = for
      ranking <- rankings
      (key, index) <- ranking.take(window).zipWithIndex
    yield key -> 1.0 / (constant + index + 1)
    parts
      .groupMapReduce(_._1)(_._2)(_ + _)
      .toSeq
      .sortBy((key, score) => (-score, key))

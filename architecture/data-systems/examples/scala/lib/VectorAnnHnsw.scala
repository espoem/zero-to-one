package datasys

import java.util.Locale
import java.util.regex.Pattern
import scala.collection.mutable

/** Okapi BM25 lexical inverted index. */
final class InvertedIndexBM25(val k1: Double = 1.2, val b: Double = 0.75):
  val documents: mutable.LinkedHashMap[Int, Vector[String]] = mutable.LinkedHashMap.empty
  val postings: mutable.LinkedHashMap[String, mutable.LinkedHashMap[Int, Int]] =
    mutable.LinkedHashMap.empty
  var totalLength: Int = 0

  private val tokenPattern: Pattern = Pattern.compile("\\b\\w+\\b")

  private def tokenize(text: String): Vector[String] =
    val matcher = tokenPattern.matcher(text.toLowerCase(Locale.ROOT))
    val builder = Vector.newBuilder[String]
    while matcher.find() do builder += matcher.group()
    builder.result()

  def addDocument(docId: Int, text: String): Unit =
    val tokens = tokenize(text)
    documents(docId) = tokens
    totalLength += tokens.length

    tokens.foreach { token =>
      val termPostings = postings.getOrElseUpdate(token, mutable.LinkedHashMap.empty)
      termPostings(docId) = termPostings.getOrElse(docId, 0) + 1
    }

  def score(query: String): Vector[Bm25Hit] =
    val queryTokens = tokenize(query)
    val docCount = documents.size
    if docCount == 0 then Vector.empty
    else
      val avgdl = totalLength.toDouble / docCount
      val scores = mutable.LinkedHashMap.empty[Int, Double]

      queryTokens.foreach { term =>
        postings.get(term).foreach { termPostings =>
          val docFreq = termPostings.size
          val idf = math.log((docCount - docFreq + 0.5) / (docFreq + 0.5) + 1.0)

          termPostings.foreach { case (docId, tf) =>
            val docLen = documents(docId).length
            val denominator =
              tf.toDouble + k1 * (1.0 - b + b * (docLen.toDouble / avgdl))
            val tfWeight = (tf.toDouble * (k1 + 1.0)) / denominator
            scores(docId) = scores.getOrElse(docId, 0.0) + idf * tfWeight
          }
        }
      }

      scores.iterator
        .map { case (docId, score) => Bm25Hit(docId, score) }
        .toVector
        .sortBy(hit => -hit.score)

final case class Bm25Hit(docId: Int, score: Double)

def euclideanDistance(a: Seq[Double], b: Seq[Double]): Double =
  if a.length != b.length then
    throw new IllegalArgumentException(
      s"Vector dimensions must match: ${a.length} != ${b.length}"
    )
  var sum = 0.0
  var i = 0
  while i < a.length do
    val d = a(i) - b(i)
    sum += d * d
    i += 1
  math.sqrt(sum)

final class HnswNode(val id: Int, val vector: Vector[Double]):
  val neighbors: mutable.LinkedHashSet[Int] = mutable.LinkedHashSet.empty

final case class HnswHit(id: Int, dist: Double)

/** Single-layer proximity graph with greedy routing search. */
final class ToyHNSW(val m: Int = 8):
  val nodes: mutable.ArrayBuffer[HnswNode] = mutable.ArrayBuffer.empty

  def insert(id: Int, vector: Vector[Double]): Unit =
    val newNode = new HnswNode(id, vector)

    if nodes.nonEmpty then
      val connections = nodes.toVector
        .map(node => (node, euclideanDistance(vector, node.vector)))
        .sortBy { case (_, dist) => dist }
        .take(m)

      connections.foreach { case (node, _) =>
        newNode.neighbors.add(node.id)
        node.neighbors.add(newNode.id)
      }

    nodes += newNode

  def search(query: Seq[Double], k: Int): Vector[HnswHit] =
    if nodes.isEmpty then Vector.empty
    else
      var current = nodes(0)
      var currentDist = euclideanDistance(query, current.vector)
      val visited = mutable.LinkedHashSet[Int](current.id)
      val candidates = mutable.ArrayBuffer.empty[HnswHit]
      candidates += HnswHit(current.id, currentDist)

      var changed = true
      while changed do
        changed = false
        val neighborIds = current.neighbors.toVector
        neighborIds.foreach { neighborId =>
          if !visited.contains(neighborId) then
            visited += neighborId
            val neighbor = nodes
              .find(_.id == neighborId)
              .getOrElse(throw new IllegalStateException(s"Unknown neighbor node $neighborId"))
            val d = euclideanDistance(query, neighbor.vector)
            candidates += HnswHit(neighbor.id, d)

            if d < currentDist then
              current = neighbor
              currentDist = d
              changed = true
        }

      candidates.toVector.sortBy(_.dist).take(k)

package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class VectorAnnHnswTest extends munit.ScalaCheckSuite:

  test("ranks documents using Okapi BM25 relevance scoring") {
    val bm25 = new InvertedIndexBM25()

    bm25.addDocument(1, "Distributed systems use consensus protocols like Paxos and Raft.")
    bm25.addDocument(2, "Relational databases use B-Trees and Write-Ahead Logging.")
    bm25.addDocument(
      3,
      "Raft is a consensus algorithm designed for ease of understanding in distributed systems."
    )

    val results = bm25.score("consensus distributed")
    assert(results.nonEmpty)
    val topDocIds = results.take(2).map(_.docId)
    assert(topDocIds.contains(1))
    assert(topDocIds.contains(3))
    assert(!results.exists(_.docId == 2))
  }

  test(
    "computes exact BM25 weights, tokenizes case-insensitively, and counts repeated query terms"
  ) {
    val bm25 = new InvertedIndexBM25()
    bm25.addDocument(1, "a a b")
    bm25.addDocument(2, "b c")
    bm25.addDocument(3, "!!!")

    assertEquals(bm25.documents(1), Vector("a", "a", "b"))
    assertEquals(bm25.documents(3), Vector.empty)
    assertEquals(bm25.totalLength, 5)

    val hits = bm25.score("A, a!")
    val n = 3
    val df = 1
    val idf = math.log((n - df + 0.5) / (df + 0.5) + 1.0)
    val avgdl = 5.0 / 3.0
    val tf = 2.0
    val docLen = 3.0
    val expectedSingle =
      idf * (tf * (1.2 + 1.0)) / (tf + 1.2 * (1.0 - 0.75 + 0.75 * (docLen / avgdl)))

    assertEquals(hits.length, 1)
    assertEquals(hits.head.docId, 1)
    assert(math.abs(hits.head.score - 2.0 * expectedSingle) < 1e-9)

    val custom = new InvertedIndexBM25(k1 = 2.0, b = 0.5)
    assertEquals(custom.score("anything"), Vector.empty)
    custom.addDocument(7, "Hello, WORLD_2! foo-bar")
    assertEquals(custom.documents(7), Vector("hello", "world_2", "foo", "bar"))
    assertEquals(custom.score("missing"), Vector.empty)
  }

  test(
    "euclidean distance and HNSW greedy search handle empty, single-node, and k boundary cases"
  ) {
    assertEquals(euclideanDistance(Vector(0.0, 0.0), Vector(3.0, 4.0)), 5.0)
    assertEquals(euclideanDistance(Vector(1.0), Vector(1.0)), 0.0)
    val error = intercept[IllegalArgumentException] {
      euclideanDistance(Vector(1.0), Vector(1.0, 2.0))
    }
    assert(error.getMessage.contains("dimensions must match"))

    val empty = new ToyHNSW(4)
    assertEquals(empty.search(Vector(0.0, 0.0), 3), Vector.empty)

    val ann = new ToyHNSW(4)
    ann.insert(10, Vector(1.0, 1.0))
    assertEquals(ann.search(Vector(1.0, 1.0), 5), Vector(HnswHit(10, 0.0)))
    assertEquals(ann.search(Vector(1.0, 1.0), 0), Vector.empty)

    ann.insert(11, Vector(2.0, 2.0))
    ann.insert(12, Vector(10.0, 10.0))
    val results = ann.search(Vector(1.5, 1.5), 2)
    assertEquals(results.length, 2)
    assertEquals(results.map(_.id), Vector(10, 11))
    assert(results(0).dist <= results(1).dist)
  }

  test("evaluates HNSW search against brute-force ground truth on deterministic data") {
    val ann = new ToyHNSW(8)
    val dim = 16
    val count = 100
    val dataset = (0 until count).map { i =>
      val vector = (0 until dim).map(d => math.sin(i * 10.0 + d)).toVector
      ann.insert(i, vector)
      (i, vector)
    }
    val query = (0 until dim).map(d => math.cos(d.toDouble)).toVector

    val exactTopK = dataset
      .map { case (id, vector) => (id, euclideanDistance(query, vector)) }
      .sortBy { case (_, dist) => dist }
      .take(5)
      .map { case (id, _) => id }
    val annTopK = ann.search(query, 5).map(_.id)
    val overlap = annTopK.count(exactTopK.contains)
    assert(overlap >= 3, s"Expected at least 3/5 overlap, got $overlap")
  }

  private val genDoc: Gen[Vector[String]] =
    for
      length <- Gen.choose(0, 8)
      words <- Gen.listOfN(length, Gen.oneOf("alpha", "beta", "gamma", "delta", "epsilon"))
    yield words.toVector

  private val genCorpus: Gen[Vector[Vector[String]]] =
    for
      docCount <- Gen.choose(0, 5)
      docs <- Gen.listOfN(docCount, genDoc)
    yield docs.toVector

  private val genQueryTerms: Gen[Vector[String]] =
    for
      count <- Gen.choose(0, 3)
      terms <- Gen.listOfN(count, Gen.oneOf("alpha", "beta", "gamma", "delta", "missing"))
    yield terms.toVector

  property("BM25 scores match a naive oracle and are returned in non-increasing order") {
    forAll(genCorpus, genQueryTerms) { (docs, queryTerms) =>
      val bm25 = new InvertedIndexBM25()
      docs.zipWithIndex.foreach { case (tokens, index) =>
        bm25.addDocument(index, tokens.mkString(" "))
      }

      val query = queryTerms.mkString(" ")
      val hits = bm25.score(query)
      val actualScores = hits.map(hit => hit.docId -> hit.score).toMap

      if docs.isEmpty then assertEquals(hits, Vector.empty)
      else
        val avgdl = docs.map(_.length).sum.toDouble / docs.length
        val expected = scala.collection.mutable.Map.empty[Int, Double]
        queryTerms.foreach { term =>
          val postings = docs.zipWithIndex.flatMap { case (tokens, docId) =>
            val tf = tokens.count(_ == term)
            if tf > 0 then Some((docId, tf)) else None
          }
          if postings.nonEmpty then
            val df = postings.length
            val idf = math.log((docs.length - df + 0.5) / (df + 0.5) + 1.0)
            postings.foreach { case (docId, tf) =>
              val docLen = docs(docId).length.toDouble
              val denom = tf.toDouble + 1.2 * (1.0 - 0.75 + 0.75 * (docLen / avgdl))
              expected(docId) = expected.getOrElse(docId, 0.0) + idf * (tf.toDouble * 2.2) / denom
            }
        }

        assertEquals(actualScores.keySet, expected.keySet)
        expected.foreach { case (docId, score) =>
          assert(
            math.abs(actualScores(docId) - score) < 1e-9,
            s"score mismatch for doc $docId: ${actualScores(docId)} vs $score"
          )
          assert(score > 0.0)
        }
        hits.sliding(2).foreach {
          case Vector(first, second) => assert(first.score >= second.score)
          case _                     => ()
        }
    }
  }

  property("HNSW search results are valid, sorted, unique node subsets with exact distances") {
    forAll(genHnswQuery) { case (m, vectors, query, k) =>
      val ann = new ToyHNSW(m)
      val byId = vectors.zipWithIndex.map { case (vector, id) =>
        ann.insert(id, vector)
        id -> vector
      }.toMap

      val results = ann.search(query, k)
      if vectors.isEmpty || k <= 0 then assertEquals(results, Vector.empty)
      else
        assert(results.length <= k)
        assert(results.length <= vectors.length)
        assertEquals(results.map(_.id).distinct.length, results.map(_.id).length)
        results.foreach { hit =>
          assert(byId.contains(hit.id))
          val expectedDist = euclideanDistance(query, byId(hit.id))
          assert(math.abs(hit.dist - expectedDist) < 1e-9)
        }
        results.sliding(2).foreach {
          case Vector(first, second) => assert(first.dist <= second.dist)
          case _                     => ()
        }
    }
  }

  private val genCoordinate: Gen[Double] = Gen.choose(-5, 5).map(_.toDouble)

  private val genVector: Gen[Vector[Double]] =
    for
      x <- genCoordinate
      y <- genCoordinate
      z <- genCoordinate
    yield Vector(x, y, z)

  private val genHnswQuery: Gen[(Int, Vector[Vector[Double]], Vector[Double], Int)] =
    for
      count <- Gen.choose(0, 8)
      m <- Gen.choose(1, 4)
      vectors <- Gen.listOfN(count, genVector)
      query <- genVector
      k <- Gen.choose(0, count + 2)
    yield (m, vectors.toVector, query, k)

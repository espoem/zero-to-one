package gittrack

import gittrack.CommitGraph.*
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CommitGraphTest extends munit.ScalaCheckSuite:

  /** Commits c0, c1, ... where each one has one or two older parents. */
  private val graphs: Gen[CommitGraph] =
    for
      size <- Gen.choose(2, 12)
      parents <- Gen.sequence[Seq[Seq[Int]], Seq[Int]](
        (1 until size).map(index => Gen.listOfN(2, Gen.choose(0, index - 1)))
      )
    yield parents.zipWithIndex.map { (list, index) =>
      s"c${index + 1}" -> list.distinct.map(number => s"c$number")
    }.toMap + ("c0" -> Seq.empty)

  test("two branches that merged each other have two merge bases") {
    val graph =
      Map("o" -> Nil, "a" -> Seq("o"), "b" -> Seq("o"), "x" -> Seq("a", "b"), "y" -> Seq("b", "a"))
    assertEquals(mergeBases(graph, "x", "y"), Seq("a", "b"))
  }

  property("merge bases match the definition") {
    forAll(graphs, Gen.choose(0, 99), Gen.choose(0, 99)) { (graph, i, j) =>
      val names = graph.keys.toSeq.sorted
      val (left, right) = (names(i % names.size), names(j % names.size))
      val common = ancestors(graph, left) & ancestors(graph, right)
      val best = common.filterNot(c => (common - c).exists(ancestors(graph, _)(c)))
      assertEquals(mergeBases(graph, left, right), best.toSeq.sorted)
    }
  }

  property("bisect finds the commit that introduced an error") {
    forAll(graphs, Gen.choose(0, 99)) { (graph, pick) =>
      val bad = s"c${graph.size - 1}"
      val suspects = (ancestors(graph, bad) - "c0").toSeq.sorted
      val culprit = suspects(pick % suspects.size)
      assertEquals(bisect(graph, "c0", bad)(ancestors(graph, _)(culprit))._1, culprit)
    }
  }

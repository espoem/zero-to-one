package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class HybridSearchSuite extends ScalaCheckSuite:
  test("the similarity depends on the direction and not on the length"):
    assertEquals(similarity(Vector(1, 0), Vector(5, 0)), 1.0)
    assertEquals(similarity(Vector(1, 0), Vector(0, 3)), 0.5)
    assertEquals(similarity(Vector(1, 0), Vector(-2, 0)), 0.0)

  test("a filter after the search can leave too few results"):
    val vectors =
      Map(
        "shoe1" -> Vector(1.0, 0),
        "shoe2" -> Vector(0.9, 0.1),
        "lamp" -> Vector(0.0, 1)
      )
    val query = Vector(1.0, 0)
    assert(!nearest(vectors, query, 2).exists(_.id == "lamp"))
    assertEquals(
      nearest(vectors.filter(_._1 == "lamp"), query, 2).map(_.id),
      Vector("lamp")
    )

  test("the recall is the part of the right results that was found"):
    assertEquals(recall(List("a", "b", "x"), List("a", "b", "c", "d")), 0.5)

  test("a document that is good in both lists beats the winner of one list"):
    val lists = Map(
      "words" -> List("a", "both", "c"),
      "meaning" -> List("x", "both", "z")
    )
    assertEquals(rankFusion(lists).headOption.map(_.id), Some("both"))

  test("a weight changes the influence of a list"):
    val lists = Map("words" -> List("a", "b"), "meaning" -> List("b", "a"))
    assertEquals(
      rankFusion(lists, Map("words" -> 2)).headOption.map(_.id),
      Some("a")
    )
    assertEquals(
      rankFusion(lists, Map("meaning" -> 2)).headOption.map(_.id),
      Some("b")
    )

  property("every document of the lists is in the result once"):
    val list = Gen.someOf("abcde".map(_.toString)).map(_.toList)
    forAll(list, list) { (words, meaning) =>
      val fused =
        rankFusion(Map("words" -> words, "meaning" -> meaning)).map(_.id)
      assertEquals(fused.sorted, (words ++ meaning).distinct.sorted.toVector)
    }

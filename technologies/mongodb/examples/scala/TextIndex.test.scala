package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class TextIndexSuite extends ScalaCheckSuite:
  private def ids(texts: Map[String, String], query: String) =
    TextIndex(texts).search(query, 10).map(_.id)

  test("text becomes words without case and punctuation"):
    val words = TextIndex.analyze("Red RUNNING-shoes, čt. 42!")
    assertEquals(words, Vector("red", "running", "shoes", "čt", "42"))

  test("another form of a word is not found without a language analyzer"):
    assertEquals(
      ids(Map("a" -> "one shoe", "b" -> "two shoes"), "shoes"),
      Vector("b")
    )

  test("a rare word counts more than a frequent one"):
    val texts = Map(
      "a" -> "red shoes",
      "b" -> "blue shoes",
      "c" -> "green shoes",
      "d" -> "red lamp"
    )
    assertEquals(ids(texts, "blue shoes").headOption, Some("b"))

  test("a short text wins if both contain the word once"):
    val texts = Map(
      "long" -> "a lamp for the desk in your office",
      "short" -> "desk lamp"
    )
    assertEquals(ids(texts, "lamp"), Vector("short", "long"))

  property("the index finds the same documents as a look at every text"):
    val word = Gen.oneOf("red", "blue", "shoe", "lamp", "desk")
    val text = Gen.nonEmptyListOf(word).map(_.mkString(" "))
    forAll(Gen.choose(1, 9).flatMap(Gen.listOfN(_, text)), word) {
      (texts, query) =>
        val named =
          texts.zipWithIndex.map((text, n) => n.toString -> text).toMap
        assertEquals(
          ids(named, query).toSet,
          named.filter(_._2.contains(query)).keySet
        )
    }

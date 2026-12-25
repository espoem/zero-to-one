package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class EncryptedIndexSuite extends ScalaCheckSuite:
  private val key = "a key for tests"

  test("equal values have different tags"):
    val tokens = tokensOf(key, "diabetes", 1)
    val index = List("a", "b", "c").foldLeft(TagIndex())(_.add(_, tokens(0)))
    assertEquals(index.ids.size, 3)
    assertEquals(index.find(tokens).toList, List("a", "b", "c"))

  test("another key finds nothing"):
    val index = TagIndex().add("a", tokensOf(key, "flu", 1)(0))
    assertEquals(index.find(tokensOf("a guess", "flu", 1)).toList, Nil)

  property("more partitions give the same documents"):
    val value = Gen.oneOf("flu", "cold", "diabetes")
    forAll(Gen.listOf(Gen.zip(value, Gen.choose(0, 3))), value) {
      (entries, wanted) =>
        val named = entries.zipWithIndex
        val index = named.foldLeft(TagIndex()) {
          case (index, ((value, partition), n)) =>
            index.add(n.toString, tokensOf(key, value, 4)(partition))
        }
        val expected = named.collect { case ((`wanted`, _), n) =>
          n.toString
        }.toSet
        assertEquals(index.find(tokensOf(key, wanted, 4)).toSet, expected)
    }

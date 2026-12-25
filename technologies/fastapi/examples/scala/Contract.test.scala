package fastapitrack

import fastapitrack.Contract.{Shape, problems}
import munit.ScalaCheckSuite
import org.scalacheck.{Arbitrary, Gen}
import org.scalacheck.Prop.forAll

class ContractSuite extends ScalaCheckSuite:
  private val fields = for
    required <- Arbitrary.arbitrary[Boolean]
    values <- Gen.atLeastOne("1", "2", "3")
  yield Field(required, values.toSet)
  private val shapes: Gen[Shape] =
    Gen.mapOf(Gen.zip(Gen.oneOf("a", "b", "c"), fields))

  /** All messages that a writer of this shape can send. */
  private def messages(shape: Shape): List[Map[String, String]] =
    shape.foldLeft(List(Map.empty[String, String])):
      case (all, (name, field)) =>
        val longer = all.flatMap(message =>
          field.values.map(value => message.updated(name, value))
        )
        if field.required then longer else all ++ longer

  private def reads(shape: Shape, message: Map[String, String]): Boolean =
    shape.forall: (name, field) =>
      message.get(name).fold(!field.required)(field.values.contains)

  property(
    "there are no problems exactly if the reader understands every possible message"
  ):
    forAll(shapes, shapes): (writer, reader) =>
      val understood = messages(writer).forall(reads(reader, _))
      assertEquals(problems(writer, reader).isEmpty, understood)

  test("the same change can be harmless in an answer and a break in a request"):
    val old: Shape = Map("title" -> Field(true, Set("string")))
    val next = old.updated("tag", Field(true, Set("string")))
    assertEquals(problems(next, old), Nil)
    assertEquals(problems(old, next), List("tag can be missing"))

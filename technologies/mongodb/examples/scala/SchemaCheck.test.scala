package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import SchemaCheck.check
import Value.*

class SchemaCheckSuite extends ScalaCheckSuite:
  private val product = Schema(
    bsonType = List("object"),
    required = List("name", "price"),
    properties = Map(
      "name" -> Schema(bsonType = List("string")),
      "price" -> Schema(bsonType = List("number"), minimum = Some(0)),
      "state" -> Schema(enumeration =
        Some(List(Text("draft"), Text("active")))
      ),
      "sizes" -> Schema(
        bsonType = List("array"),
        maxItems = Some(3),
        items = Some(Schema(bsonType = List("int")))
      )
    )
  )

  test("a valid document breaks no rule"):
    val shoe = Doc(
      List(
        "name" -> Text("Shoe"),
        "price" -> Num(59.9),
        "state" -> Text("active")
      )
    )
    assertEquals(check(shoe, product), Nil)

  test("each broken rule gives one message with its path"):
    val sizes = Arr(List(Int32(1), Text("L"), Int32(3), Int32(4)))
    val document =
      Doc(List("price" -> Text("5"), "state" -> Text("old"), "sizes" -> sizes))
    assertEquals(
      check(document, product),
      List(
        "name: missing",
        "price: string is not number",
        "state: not in the list",
        "sizes: more than 3 items",
        "sizes.1: string is not int"
      )
    )

  test(
    "a typing error in a field name passes unless unknown fields are forbidden"
  ):
    val document = Doc(
      List("name" -> Text("Shoe"), "price" -> Int32(1), "prise" -> Int32(2))
    )
    assertEquals(check(document, product), Nil)
    assertEquals(
      check(document, product.copy(additionalProperties = false)),
      List("prise: unknown field")
    )

  test("a required field may be null if the type is not checked"):
    assertEquals(
      check(Doc(List("name" -> Null)), Schema(required = List("name"))),
      Nil
    )

  property("adding a field that has no rule never changes the result"):
    val field = Gen.zip(
      Gen.oneOf("name", "price", "state"),
      Gen.oneOf(Gen.alphaStr.map(Text(_)), Gen.chooseNum(-5, 5).map(Int32(_)))
    )
    forAll(Gen.listOf(field)) { fields =>
      assertEquals(
        check(Doc(fields :+ ("note", Bool(true))), product),
        check(Doc(fields), product)
      )
    }

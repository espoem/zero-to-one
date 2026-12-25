package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import DocumentUpdate.applyUpdate
import Value.*

class DocumentUpdateSuite extends ScalaCheckSuite:
  private val customer = Doc(List("name" -> Text("Ada")))
  private val order: Doc = Doc(
    List(
      "customer" -> customer,
      "items" -> Arr(List(Doc(List("sku" -> Text("a"), "count" -> Int32(1))))),
      "tags" -> Arr(List(Text("new")))
    )
  )
  private def field(document: Doc, name: String): Option[Value] =
    document.fields.toMap.get(name)

  test("a path reaches into documents and arrays"):
    val next =
      applyUpdate(
        order,
        Change.Set("customer.city", Text("Brno")),
        Change.Inc("items.0.count", 2)
      )
    assertEquals(
      field(next, "customer"),
      Some(Doc(List("name" -> Text("Ada"), "city" -> Text("Brno"))))
    )
    assertEquals(
      field(next, "items"),
      Some(Arr(List(Doc(List("sku" -> Text("a"), "count" -> Int32(3))))))
    )

  test("missing documents and lists are created"):
    assertEquals(
      applyUpdate(
        Doc(Nil),
        Change.Set("a.b", Int32(1)),
        Change.Push("list", Int32(2))
      ),
      Doc(
        List("a" -> Doc(List("b" -> Int32(1))), "list" -> Arr(List(Int32(2))))
      )
    )

  test("Push adds a value again, AddToSet only once"):
    val tag = Text("new")
    assertEquals(
      field(applyUpdate(order, Change.Push("tags", tag)), "tags"),
      Some(Arr(List(tag, tag)))
    )
    assertEquals(
      field(applyUpdate(order, Change.AddToSet("tags", tag)), "tags"),
      Some(Arr(List(tag)))
    )

  test("Unset of a missing path creates nothing"):
    assertEquals(applyUpdate(order, Change.Unset("b.c")), order)
    assertEquals(
      field(applyUpdate(order, Change.Unset("customer.name")), "customer"),
      Some(Doc(Nil))
    )

  test("two operators on overlapping paths are refused"):
    intercept[IllegalArgumentException](
      applyUpdate(
        order,
        Change.Set("customer", Doc(Nil)),
        Change.Inc("customer.visits", 1)
      )
    )

  test("a value that is not a number cannot be increased"):
    intercept[IllegalArgumentException](
      applyUpdate(order, Change.Inc("customer.name", 1))
    )

  property("the order of increments does not matter"):
    forAll(Gen.listOf(Gen.choose(-1000, 1000))) { amounts =>
      def total(steps: List[Int]) =
        steps.foldLeft[Doc](Doc(List("n" -> Int32(0))))((doc, n) =>
          applyUpdate(doc, Change.Inc("n", n))
        )
      assertEquals(total(amounts), total(amounts.reverse))
    }

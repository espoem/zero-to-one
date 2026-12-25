package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.immutable.VectorMap

class CreationOrderSuite extends ScalaCheckSuite:
  private val rows = Gen.choose(0, 10).flatMap { size =>
    Gen.listOfN(
      size,
      Gen.choose(0, 3).flatMap(Gen.listOfN(_, Gen.choose(0, 9)))
    )
  }

  property("every class comes after the classes that it needs, exactly once"):
    forAll(rows) { rows =>
      val graph = rows.zipWithIndex.map { (row, i) =>
        s"C$i" -> row.filter(_ < i).map(n => s"C$n")
      }
      val order = CreationOrder.of(VectorMap.from(graph.reverse))
      assertEquals(order.sorted, graph.map(_._1).toVector.sorted)
      graph.foreach { (name, needs) =>
        needs.foreach(n => assert(order.indexOf(n) < order.indexOf(name)))
      }
    }

  test("a circle is reported with its path"):
    val graph = VectorMap(
      "App" -> List("Orders"),
      "Orders" -> List("Payments"),
      "Payments" -> List("Orders")
    )
    interceptMessage[IllegalArgumentException](
      "circular: Orders -> Payments -> Orders"
    )(CreationOrder.of(graph))

  test("a class that nobody registered is reported with the way to it"):
    interceptMessage[IllegalArgumentException]("unknown: App -> Mail")(
      CreationOrder.of(VectorMap("App" -> List("Mail")))
    )

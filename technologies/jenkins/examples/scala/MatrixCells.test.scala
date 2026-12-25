package jenkinstrack

import jenkinstrack.MatrixCells.matrixCells
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class MatrixCellsTest extends munit.ScalaCheckSuite:

  private val axes = Seq("OS" -> Seq("linux", "mac", "windows"), "JDK" -> Seq("21", "25"))

  property("the number of cells is the product of the axes") {
    forAll(Gen.nonEmptyListOf(Gen.choose(1, 4)).map(_.take(4))) { sizes =>
      val generated = sizes.zipWithIndex.map((size, i) => s"A$i" -> (1 to size).map(v => s"v$v"))
      assertEquals(matrixCells(generated).size, sizes.product)
    }
  }

  test("an exclude removes only cells that match all of its axes") {
    val rule = Seq(AxisRule("OS", Set("mac")), AxisRule("JDK", Set("21")))
    val cells = matrixCells(axes, Seq(rule))
    assertEquals(cells.size, 5)
    assert(cells.contains(Map("OS" -> "mac", "JDK" -> "25")))
  }

  test("negated values exclude everything else") {
    val cells = matrixCells(axes, Seq(Seq(AxisRule("OS", Set("linux"), negated = true))))
    assertEquals(cells.map(_("OS")).toSet, Set("linux"))
  }

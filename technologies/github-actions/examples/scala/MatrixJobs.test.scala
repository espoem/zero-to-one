package githubactions

import githubactions.MatrixJobs.matrixJobs
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class MatrixJobsTest extends munit.ScalaCheckSuite:

  private val axes =
    Seq("os" -> Seq("linux", "windows"), "node" -> Seq("24", "26"))

  property("the number of jobs is the product of the axes") {
    forAll(Gen.nonEmptyListOf(Gen.choose(1, 4)).map(_.take(4))) { sizes =>
      val generated = sizes.zipWithIndex.map((size, i) =>
        s"a$i" -> (1 to size).map(_.toString)
      )
      assertEquals(matrixJobs(generated).size, sizes.product)
    }
  }

  test("an exclude needs only a part of the axes") {
    val jobs = matrixJobs(axes, exclude = Seq(Map("os" -> "windows")))
    assertEquals(jobs.map(_("os")).toSet, Set("linux"))
  }

  test("an include extends a job or adds one, but never a job that was added") {
    val fitting = Map("os" -> "windows", "node" -> "26", "npm" -> "12")
    val added = Seq(Map("os" -> "mac"), Map("os" -> "mac", "node" -> "26"))
    assertEquals(
      matrixJobs(axes, include = fitting +: added).drop(3),
      fitting +: added
    )
  }

  test("only an include gives one job for each entry") {
    val sites = Seq(Map("site" -> "eu"), Map("site" -> "us"))
    assertEquals(matrixJobs(include = sites), sites)
  }

  test("the example of the GitHub documentation") {
    val include = Seq(
      Map("color" -> "green"),
      Map("color" -> "pink", "animal" -> "cat"),
      Map("fruit" -> "apple", "shape" -> "circle"),
      Map("fruit" -> "banana"),
      Map("fruit" -> "banana", "animal" -> "cat")
    )
    val jobs = matrixJobs(
      Seq("fruit" -> Seq("apple", "pear"), "animal" -> Seq("cat", "dog")),
      include = include
    )
    val expected = Seq(
      Map(
        "fruit" -> "apple",
        "animal" -> "cat",
        "color" -> "pink",
        "shape" -> "circle"
      ),
      Map(
        "fruit" -> "apple",
        "animal" -> "dog",
        "color" -> "green",
        "shape" -> "circle"
      ),
      Map("fruit" -> "pear", "animal" -> "cat", "color" -> "pink"),
      Map("fruit" -> "pear", "animal" -> "dog", "color" -> "green"),
      Map("fruit" -> "banana"),
      Map("fruit" -> "banana", "animal" -> "cat")
    )
    assertEquals(jobs, expected)
  }

package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.*

class PathTreeSuite extends ScalaCheckSuite:
  test("a prefix is compared by bytes, not by path segments"):
    val routes = PathTree[String]()
    routes.set("app", "main")
    routes.set("app/api", "api")
    assertEquals(
      routes.longestPrefix("app/api/v1"),
      Some(PathTree.Entry("app/api", "api"))
    )
    assertEquals(
      routes.longestPrefix("apple"),
      Some(PathTree.Entry("app", "main"))
    )
    assertEquals(routes.longestPrefix("ap"), None)

  property("the tree finds the same prefixes as a search through all paths"):
    val path =
      Gen
        .choose(0, 6)
        .flatMap(length => Gen.listOfN(length, Gen.oneOf('a', 'b', '/')))
        .map(_.mkString)
    forAll(Gen.listOf(path), path): (paths, query) =>
      val tree = PathTree[Int]()
      for (each, index) <- paths.zipWithIndex do tree.set(each, index)
      val expected = paths.distinct
        .filter(each => query.startsWith(each))
        .sortBy(each => -each.length)
      assertEquals(tree.prefixes(query).map(_.path), expected)

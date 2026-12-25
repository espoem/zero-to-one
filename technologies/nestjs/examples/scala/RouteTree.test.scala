package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.math.Ordering.Implicits.seqOrdering

class RouteTreeSuite extends ScalaCheckSuite:
  private val word = Gen.oneOf("a", "b", "c")
  private val pattern =
    for
      size <- Gen.choose(0, 3)
      parts <- Gen.listOfN(size, Gen.oneOf(word, Gen.const(":id")))
      tail <- Gen.oneOf(Nil, List("*"))
    yield parts ++ tail
  private val patterns =
    Gen.choose(0, 8).flatMap(Gen.listOfN(_, pattern)).map(_.distinct)
  private val path = Gen.choose(0, 4).flatMap(Gen.listOfN(_, word))

  private def rank(segment: String): Int = segment match
    case "*"   => 2
    case ":id" => 1
    case _     => 0

  /** Tries every pattern and keeps the most specific one that fits. */
  private def search(patterns: List[List[String]], path: List[String]) =
    val fitting = patterns.filter { own =>
      val rightLength =
        if own.lastOption.contains("*") then path.size >= own.size
        else path.size == own.size
      rightLength && own.zip(path).forall((s, w) => rank(s) > 0 || s == w)
    }
    fitting.sortBy(_.map(rank) :+ 2).headOption.map(_.mkString("/"))

  property("the tree finds the same route as a search through all patterns"):
    forAll(patterns, path) { (patterns, path) =>
      val tree = patterns.foldLeft(RouteTree()) { (tree, p) =>
        tree.add(p.mkString("/"), p.mkString("/"))
      }
      assertEquals(
        tree.find(path.mkString("/")).map(_.handler),
        search(patterns, path)
      )
    }

  test("the order of the routes does not matter"):
    val tree = RouteTree().add("/rooms/:id", "one").add("/rooms/free", "free")
    assertEquals(tree.find("/rooms/free").map(_.handler), Some("free"))
    assertEquals(
      tree.find("/rooms/blue"),
      Some(RouteMatch("one", Map("id" -> "blue")))
    )

  test("a fixed word that leads nowhere gives way to a parameter"):
    val tree = RouteTree()
      .add("/rooms/free/today", "today")
      .add("/rooms/:id/bookings", "bookings")
    assertEquals(
      tree.find("/rooms/free/bookings"),
      Some(RouteMatch("bookings", Map("id" -> "free")))
    )

  test("routes that share a step keep their own parameter names"):
    val tree = RouteTree()
      .add("/rooms/:id", "one")
      .add("/rooms/:room/times", "times")
      .add("/rooms/:folder/*", "files")
    assertEquals(
      tree.find("/rooms/blue"),
      Some(RouteMatch("one", Map("id" -> "blue")))
    )
    assertEquals(
      tree.find("/rooms/blue/times"),
      Some(RouteMatch("times", Map("room" -> "blue")))
    )
    assertEquals(
      tree.find("/rooms/blue/a/b"),
      Some(RouteMatch("files", Map("folder" -> "blue", "*" -> "a/b")))
    )

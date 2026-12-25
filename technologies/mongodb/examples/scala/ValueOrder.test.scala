package mongotrack

import java.time.Instant

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import Value.*
import ValueOrder.{compare, isLessThan}

class ValueOrderSuite extends ScalaCheckSuite:
  private val one = Int32(1)
  private val inOrder: Vector[Value] = Vector(
    Null,
    Num(Double.NaN),
    Int32(-5),
    Int32(2),
    Num(2.5),
    Int64(1L << 60),
    Num(Double.PositiveInfinity),
    Text(""),
    Text("Z"),
    Text("a"),
    Text("ž"),
    Doc(Nil),
    Doc(List("a" -> one)),
    Doc(List("a" -> one, "b" -> one)),
    Doc(List("b" -> Int32(0))),
    Doc(List("a" -> Text("x"))),
    Arr(Nil),
    Arr(List(one)),
    Arr(List(one, Int32(2))),
    Arr(List(Int32(2))),
    Id(ObjectId("65920080aabbccddee000001")),
    Bool(false),
    Bool(true),
    Date(Instant.ofEpochMilli(0)),
    Date(Instant.ofEpochMilli(1))
  )

  test("types have a fixed order, and values are compared inside a type"):
    for (a, i) <- inOrder.zipWithIndex; (b, j) <- inOrder.zipWithIndex do
      assertEquals(compare(a, b), (i - j).sign, s"$a and $b")

  test("numbers of different types with the same value are equal"):
    assertEquals(compare(Int32(2), Num(2.0)), 0)
    assertEquals(compare(Num(math.pow(2, 53)), Int64((1L << 53) + 1)), -1)

  test("a comparison in a query matches only values of the same type"):
    assert(isLessThan(Int32(5), Int32(10)))
    assert(!isLessThan(Text("5"), Int32(10)))
    assert(!isLessThan(Null, Int32(10)))

  test("a comparison with an array asks whether one element matches"):
    assert(isLessThan(Arr(List(Int32(50), Int32(5))), Int32(10)))
    assert(!isLessThan(Arr(List(Int32(50), Int32(60))), Int32(10)))

  property("sorting gives the same result for every start order"):
    forAll(Gen.pick(inOrder.size, inOrder.indices)) { mixed =>
      val sorted =
        mixed.toList.sortWith((i, j) => compare(inOrder(i), inOrder(j)) < 0)
      assertEquals(sorted, inOrder.indices.toList)
    }

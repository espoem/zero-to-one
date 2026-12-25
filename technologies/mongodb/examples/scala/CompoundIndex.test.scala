package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CompoundIndexSuite extends ScalaCheckSuite:
  import Value.*

  private def between(low: Int, high: Int) =
    Range(Some(Int32(low)), Some(Int32(high)))
  private def fields(paths: String*) = paths.map(IndexField(_)).toVector

  /** 1,000 orders of 10 customers on 100 days. */
  private def orders(paths: String*) =
    val index = CompoundIndex(fields(paths*))
    for id <- 0 until 1000 do
      val order: Doc = Doc(
        List("customer" -> Int32(id % 10), "day" -> Int32(id / 10))
      )
      index.put(id, order)
    index

  test(
    "a range on the first field makes the scan touch keys of other customers"
  ):
    val few = orders("customer", "day").scan(between(3, 3), between(10, 60))
    val many = orders("day", "customer").scan(between(10, 60), between(3, 3))
    assertEquals(few.ids, many.ids)
    assertEquals(few.ids.size, 51)
    assert(few.examined <= 52)
    assert(many.examined > 100)

  test("an array gives one key for each different item"):
    val shoe: Doc =
      Doc(List("sizes" -> Arr(List(Int32(42), Int32(41), Int32(42)))))
    assertEquals(
      IndexKeys.keysOf(shoe, fields("sizes")),
      List(List(Int32(42)), List(Int32(41)))
    )

  test("fields under the same array stay together in a key"):
    def pair(k: String, v: Value) = Doc(List("k" -> Text(k), "v" -> v))
    val lamp: Doc =
      Doc(
        List(
          "attributes" -> Arr(
            List(pair("power", Int32(9)), pair("socket", Text("E27")))
          )
        )
      )
    assertEquals(
      IndexKeys.keysOf(lamp, fields("attributes.k", "attributes.v")),
      List(List(Text("power"), Int32(9)), List(Text("socket"), Text("E27")))
    )

  test("two arrays next to each other cannot share an index"):
    val both: Doc =
      Doc(List("a" -> Arr(List(Int32(1))), "b" -> Arr(List(Int32(2)))))
    val _ = intercept[IllegalArgumentException](
      IndexKeys.keysOf(both, fields("a", "b"))
    )

  test("a missing field has the key null, so a unique index allows it once"):
    val index = CompoundIndex(fields("email"), unique = true)
    val ada: Doc = Doc(List("name" -> Text("Ada")))
    index.put(1, ada)
    val _ = intercept[IllegalArgumentException](index.put(2, ada))
    assertEquals(index.size, 1)

  property("a scan finds the same documents as looking at each one"):
    val small = Gen.chooseNum(0, 4)
    val limits = Gen.zip(small, small)
    forAll(Gen.listOf(limits), limits, limits, Gen.oneOf(1, -1)) {
      (pairs, a, b, direction) =>
        val index =
          CompoundIndex(Vector(IndexField("a"), IndexField("b", direction)))
        for ((x, y), id) <- pairs.zipWithIndex do
          val document: Doc = Doc(List("a" -> Int32(x), "b" -> Int32(y)))
          index.put(id, document)
        val expected = pairs.zipWithIndex.collect {
          case ((x, y), id)
              if x >= a(0) && x <= a(1) && y >= b(0) && y <= b(1) =>
            id
        }
        assertEquals(
          index.scan(between.tupled(a), between.tupled(b)).ids.sorted.toList,
          expected
        )
    }

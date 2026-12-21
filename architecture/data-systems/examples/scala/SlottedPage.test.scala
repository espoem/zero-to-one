package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.collection.mutable.ArrayBuffer

class SlottedPageTest extends munit.ScalaCheckSuite:

  test("inserts and retrieves variable-length tuples with correct header accounting") {
    val page = SlottedPage()
    assertEquals(page.itemCount, 0)
    assertEquals(page.freeSpace, 8192 - 16)
    assertEquals(page.pageLsn, 0L)
    assertEquals(page.lowerOffset, 16)
    assertEquals(page.upperOffset, 8192)

    val tuple1 = "Alice in Wonderland".getBytes("UTF-8")
    val tuple2 = "Distributed Data Systems".getBytes("UTF-8")
    val tuple3 = "Database Internals".getBytes("UTF-8")

    val slot0 = page.insert(tuple1)
    val slot1 = page.insert(tuple2)
    val slot2 = page.insert(tuple3)

    assertEquals(slot0, Some(0))
    assertEquals(slot1, Some(1))
    assertEquals(slot2, Some(2))
    assertEquals(page.itemCount, 3)
    assertEquals(page.lowerOffset, 16 + 3 * 4)
    assertEquals(page.upperOffset, 8192 - tuple1.length - tuple2.length - tuple3.length)

    assertEquals(page.get(0).map(_.toVector), Some(tuple1.toVector))
    assertEquals(page.get(1).map(_.toVector), Some(tuple2.toVector))
    assertEquals(page.get(2).map(_.toVector), Some(tuple3.toVector))
  }

  test("preserves slot index indirection and consolidates free space upon compaction") {
    val page = SlottedPage()
    val t0 = Array.fill[Byte](100)(1)
    val t1 = Array.fill[Byte](200)(2)
    val t2 = Array.fill[Byte](300)(3)

    page.insert(t0)
    page.insert(t1)
    page.insert(t2)

    val freeBeforeDelete = page.freeSpace
    assertEquals(page.delete(1), true)
    assertEquals(page.get(1), None)
    assertEquals(page.freeSpace, freeBeforeDelete)

    page.compact()
    assertEquals(page.freeSpace, freeBeforeDelete + 200)
    assertEquals(page.get(0).map(_.toVector), Some(t0.toVector))
    assertEquals(page.get(1), None)
    assertEquals(page.get(2).map(_.toVector), Some(t2.toVector))
  }

  test("edge and negative cases: invalid slots, double delete, full page, and buffer reuse") {
    val page = SlottedPage()
    assertEquals(page.get(-1), None)
    assertEquals(page.get(0), None)
    assertEquals(page.delete(-1), false)
    assertEquals(page.delete(0), false)

    val tooLarge = new Array[Byte](8192 - 16)
    assertEquals(page.insert(tooLarge), None)
    assertEquals(page.itemCount, 0)
    assertEquals(page.freeSpace, 8192 - 16)

    val empty = Array.empty[Byte]
    assertEquals(page.insert(empty), Some(0))
    assertEquals(page.get(0).map(_.toVector), Some(Vector.empty[Byte]))
    assertEquals(page.freeSpace, 8192 - 16 - 4)
    assertEquals(page.delete(0), true)
    assertEquals(page.delete(0), false)

    val small = "abc".getBytes("UTF-8")
    assertEquals(page.insert(small), Some(1))
    page.pageLsn = 42L
    val reopened = SlottedPage(page.buffer)
    assertEquals(reopened.pageLsn, 42L)
    assertEquals(reopened.itemCount, 2)
    assertEquals(reopened.get(0), None)
    assertEquals(reopened.get(1).map(_.toVector), Some(small.toVector))
  }

  test("compaction reclaims tuple payloads but keeps slot pointer space and header metadata") {
    val page = SlottedPage()
    assertEquals(page.insert(Array.fill[Byte](100)(1)), Some(0))
    assertEquals(page.insert(Array.fill[Byte](100)(2)), Some(1))
    page.pageLsn = 7L
    assertEquals(page.delete(0), true)
    assertEquals(page.delete(1), true)
    page.compact()
    assertEquals(page.get(0), None)
    assertEquals(page.get(1), None)
    assertEquals(page.upperOffset, 8192)
    assertEquals(page.lowerOffset, 16 + 2 * 4)
    assertEquals(page.freeSpace, 8192 - 16 - 8)
    assertEquals(page.pageLsn, 7L)
  }

  test("rejects buffers whose length is not exactly 8192 bytes") {
    val error = intercept[IllegalArgumentException] {
      SlottedPage(new Array[Byte](10))
    }
    assertEquals(error.getMessage, "Buffer must be 8192 bytes")
  }

  private val genBytes: Gen[Array[Byte]] =
    for
      length <- Gen.choose(10, 200)
      bytes <- Gen.listOfN(length, Gen.choose(-128, 127).map(_.toByte))
    yield bytes.toArray

  private val genItems: Gen[Vector[Array[Byte]]] =
    for
      count <- Gen.choose(5, 20)
      items <- Gen.listOfN(count, genBytes)
    yield items.toVector

  property("arbitrary insertions, deletions, and compaction preserve all surviving tuples") {
    forAll(genItems) { items =>
      val page = SlottedPage()
      val inserted = ArrayBuffer.empty[(Int, Array[Byte])]
      items.foreach { item =>
        page.insert(item).foreach(slot => inserted += ((slot, item)))
      }

      inserted.zipWithIndex.foreach { case ((slot, _), index) =>
        if index % 2 == 0 then assertEquals(page.delete(slot), true)
      }

      page.compact()

      inserted.zipWithIndex.foreach { case ((slot, data), index) =>
        if index % 2 == 0 then assertEquals(page.get(slot), None)
        else assertEquals(page.get(slot).map(_.toVector), Some(data.toVector))
      }

      val liveBytes = inserted.zipWithIndex
        .filter { case (_, index) => index % 2 == 1 }
        .map { case ((_, data), _) => data.length }
        .sum
      assertEquals(page.freeSpace, 8192 - 16 - page.itemCount * 4 - liveBytes)
      assert(page.freeSpace >= 0)
      assert(liveBytes <= 8192)
    }
  }

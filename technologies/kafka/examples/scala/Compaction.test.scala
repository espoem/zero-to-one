package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CompactionSuite extends ScalaCheckSuite:
  private def finalState(records: Seq[KeyedRecord]): Map[String, String] =
    records
      .foldLeft(Map.empty[String, String]) { (state, record) =>
        record.value match
          case Some(value) => state.updated(record.key, value)
          case None        => state.removed(record.key)
      }
      .toSeq
      .sortBy(_._1)
      .toMap

  property(
    "compaction preserves the final state, the order and the active segment"
  ) {
    val item = for
      key <- Gen.oneOf("a", "b", "c")
      value <- Gen.option(Gen.listOfN(3, Gen.alphaChar).map(_.mkString))
    yield (key, value)
    forAll(Gen.listOf(item), Gen.choose(0, 20)) { (items, activeBaseOffset) =>
      val records = items.zipWithIndex.map { case ((key, value), offset) =>
        KeyedRecord(offset, key, value)
      }
      val options = CleaningOptions(activeBaseOffset, 0, 10)
      for result <- Seq(
          compactLog(records, options),
          compactLog(compactLog(records, options), options.copy(now = 10))
        )
      do
        assertEquals(finalState(result), finalState(records))
        assertEquals(result.map(_.offset), result.map(_.offset).sorted)
        assertEquals(
          result.filter(_.offset >= activeBaseOffset),
          records.filter(_.offset >= activeBaseOffset).toVector
        )
    }
  }

  test("a tombstone survives until its delete horizon and then disappears") {
    val records = Vector(
      KeyedRecord(0, "a", Some("1")),
      KeyedRecord(1, "a", None)
    )
    def clean(input: Seq[KeyedRecord], now: Int): Vector[KeyedRecord] =
      compactLog(input, CleaningOptions(2, now, 100))

    val first = clean(records, 1000)
    assertEquals(first, Vector(KeyedRecord(1, "a", None, Some(1100))))
    assertEquals(clean(first, 1099).size, 1)
    assertEquals(clean(first, 1100).size, 0)
  }

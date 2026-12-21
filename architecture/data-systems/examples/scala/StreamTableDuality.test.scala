package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.collection.mutable

class StreamTableDualityTest extends munit.ScalaCheckSuite:

  test("correctly folds a mutation stream into a consistent state table") {
    val engine = new StreamTableEngine()

    assertEquals(engine.append("user:1", Some("Alice v1"), 1L).offset, 0)
    engine.append("user:2", Some("Bob v1"), 2L)
    engine.append("user:1", Some("Alice v2"), 3L)
    engine.append("user:3", Some("Charlie v1"), 4L)
    engine.append("user:2", None, 5L)

    val table = engine.materializeTable()
    assertEquals(table.size, 2)
    assertEquals(table.get("user:1"), Some("Alice v2"))
    assert(!table.contains("user:2"))
    assertEquals(table.get("user:3"), Some("Charlie v1"))
  }

  test("proves that state table rebuilt from a compacted log is identical to the full raw log") {
    val engine = new StreamTableEngine()

    engine.append("k1", Some("val1_a"), 1L)
    engine.append("k2", Some("val2_a"), 2L)
    engine.append("k3", Some("val3_a"), 3L)
    engine.append("k1", Some("val1_b"), 4L)
    engine.append("k2", Some("val2_b"), 5L)
    engine.append("k1", Some("val1_c"), 6L)
    engine.append("k3", None, 7L)
    engine.append("k1", Some("val1_d"), 8L)
    engine.append("k4", Some("val4_a"), 9L)
    engine.append("k2", Some("val2_c"), 10L)

    val rawTable = engine.materializeTable()
    val compactedLog = engine.compactLog()
    assertEquals(compactedLog.length, 3)
    assertEquals(compactedLog.map(_.key), Vector("k1", "k4", "k2"))
    assertEquals(compactedLog.map(_.offset), Vector(7, 8, 9))
    assert(compactedLog.forall(_.value.isDefined))

    val tableFromCompacted = mutable.LinkedHashMap.empty[String, String]
    compactedLog.foreach(event => tableFromCompacted(event.key) = event.value.get)
    assertEquals(tableFromCompacted.toMap, rawTable)
  }

  test(
    "edge and negative cases: empty logs, tombstones, resurrection, and out-of-order timestamps"
  ) {
    val empty = new StreamTableEngine()
    assertEquals(empty.materializeTable(), Map.empty)
    assertEquals(empty.compactLog(), Vector.empty)

    val engine = new StreamTableEngine()
    val e0 = engine.append("x", Some("v1"), 100L)
    val e1 = engine.append("x", None, 50L)
    val e2 = engine.append("y", None, 10L)
    assertEquals(e0.offset, 0)
    assertEquals(e1.offset, 1)
    assertEquals(e2.offset, 2)
    assertEquals(engine.materializeTable(), Map.empty)
    assertEquals(engine.compactLog(), Vector.empty)

    val e3 = engine.append("x", Some("v2"), 5L)
    assertEquals(e3.offset, 3)
    assertEquals(engine.materializeTable(), Map("x" -> "v2"))
    val compacted = engine.compactLog()
    assertEquals(compacted, Vector(e3))
    assertEquals(compacted.head.timestamp, 5L)

    val defaulted = new StreamTableEngine()
    val event = defaulted.append("k", Some("v"))
    assertEquals(event.offset, 0)
    assert(event.timestamp > 0L)

    val tombstoneAfterUpdate = new StreamTableEngine()
    tombstoneAfterUpdate.append("a", Some("1"), 1L)
    tombstoneAfterUpdate.append("a", Some("2"), 2L)
    tombstoneAfterUpdate.append("a", None, 3L)
    tombstoneAfterUpdate.append("b", Some("3"), 4L)
    assertEquals(tombstoneAfterUpdate.materializeTable(), Map("b" -> "3"))
    assertEquals(
      tombstoneAfterUpdate.compactLog().map(ev => (ev.key, ev.value)),
      Vector(("b", Some("3")))
    )
  }

  private val genEvent: Gen[(String, Option[String])] =
    for
      key <- Gen.oneOf("k1", "k2", "k3", "k4")
      value <- Gen.oneOf(
        Gen.choose(1, 99).map(v => Some(s"v$v")),
        Gen.const(None)
      )
    yield (key, value)

  private val genEvents: Gen[List[(String, Option[String])]] =
    for
      count <- Gen.choose(0, 50)
      events <- Gen.listOfN(count, genEvent)
    yield events

  property("stream materialization and log compaction agree with a folded reference map") {
    forAll(genEvents) { specs =>
      val engine = new StreamTableEngine()
      val model = mutable.LinkedHashMap.empty[String, String]
      val latestByKey = mutable.LinkedHashMap.empty[String, (Int, Option[String])]

      specs.zipWithIndex.foreach { case ((key, value), index) =>
        val event = engine.append(key, value, timestamp = index.toLong * 10L)
        assertEquals(event.offset, index)
        assertEquals(event.timestamp, index.toLong * 10L)
        value match
          case None       => model.remove(key)
          case Some(text) => model(key) = text
        latestByKey(key) = (event.offset, value)
      }

      assertEquals(engine.materializeTable(), model.toMap)

      val compacted = engine.compactLog()
      val liveKeys = latestByKey.collect { case (key, (_, Some(_))) => key }.toSet
      assertEquals(compacted.map(_.key).toSet, liveKeys)
      assertEquals(compacted.map(_.key).distinct.length, compacted.length)
      assertEquals(compacted.map(_.offset), compacted.map(_.offset).sorted)
      assert(compacted.forall(event => engine.events.contains(event)))

      compacted.foreach { event =>
        val (latestOffset, latestValue) = latestByKey(event.key)
        assertEquals(event.offset, latestOffset)
        assertEquals(event.value, latestValue)
        assert(event.value.isDefined)
      }

      val rebuilt = mutable.LinkedHashMap.empty[String, String]
      compacted.foreach(event => rebuilt(event.key) = event.value.get)
      assertEquals(rebuilt.toMap, model.toMap)
    }
  }

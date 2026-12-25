package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class WindowedCountSuite extends ScalaCheckSuite:
  test("a record that arrives late but within the grace period is counted") {
    val windows = new WindowedCount(60, 10)
    windows.add("Brno", 50)
    windows.add("Brno", 65)
    assertEquals(windows.add("Brno", 55), Some(WindowCount("Brno", 0, 2)))
    assertEquals(windows.takeClosed(), Vector.empty)
  }

  test("a record after the grace period is dropped") {
    val windows = new WindowedCount(60, 10)
    windows.add("Brno", 50)
    windows.add("Brno", 70)
    assertEquals(windows.add("Brno", 55), None)
    assertEquals(windows.takeClosed(), Vector(WindowCount("Brno", 0, 1)))
  }

  test("one record with a future time closes the earlier windows of all keys") {
    val windows = new WindowedCount(60, 10)
    windows.add("Brno", 50)
    windows.add("Brno", 100_000)
    assertEquals(
      windows.add("Praha", 51),
      None,
      "another key is affected too"
    )
  }

  test("the last window stays open until a newer record arrives") {
    val windows = new WindowedCount(60, 10)
    windows.add("Brno", 50)
    assertEquals(windows.takeClosed(), Vector.empty)
    windows.add("Praha", 70)
    assertEquals(windows.takeClosed(), Vector(WindowCount("Brno", 0, 1)))
  }

  private val record = Gen.zip(Gen.oneOf("a", "b"), Gen.choose(0L, 100L))

  property("final counts are correct and each window is closed once") {
    forAll(Gen.listOf(record), Gen.choose(1L, 20L), Gen.choose(0L, 20L)) {
      (records, size, grace) =>
        val windows = new WindowedCount(size, grace)
        var accepted = Vector.empty[String]
        var closed = Vector.empty[WindowCount]
        var latest = 0L
        for (key, timestamp) <- records do
          latest = math.max(latest, timestamp)
          val start = math.floorDiv(timestamp, size) * size
          val update = windows.add(key, timestamp)
          assertEquals(update.isDefined, start + size + grace > latest)
          if update.isDefined then accepted = accepted :+ s"$key@$start"
          closed = closed ++ windows.takeClosed()
        for WindowCount(key, start, count) <- closed do
          assertEquals(count, accepted.count(_ == s"$key@$start"))
        val distinct =
          closed.map(w => s"${w.key}@${w.start}").toSet.size
        assertEquals(distinct, closed.length)
    }
  }

package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class TableCopySuite extends ScalaCheckSuite:
  private def event(lsn: Long, columns: (String, String)*): ChangeEvent =
    ChangeEvent("o-1", lsn, Some(columns.toMap))

  test("a repeated old event does not move the copy back") {
    val copy = new TableCopy()
    val created = event(10, "state" -> "open")
    assert(copy(created))
    assert(copy(event(20, "state" -> "paid")))
    assert(!copy(created))
    assertEquals(copy.get("o-1"), Some(Map("state" -> "paid")))
    assert(copy(ChangeEvent("o-1", 30, None)))
    assert(!copy(created))
    assertEquals(copy.get("o-1"), None)
  }

  test("an unchanged large value keeps its old content") {
    val copy = new TableCopy()
    copy(event(10, "state" -> "open", "note" -> "long text"))
    copy(event(20, "state" -> "paid", "note" -> Unavailable))
    assertEquals(
      copy.get("o-1"),
      Some(Map("state" -> "paid", "note" -> "long text"))
    )
    interceptMessage[IllegalArgumentException](
      "the old value of note is not known"
    ) {
      copy(ChangeEvent("o-2", 30, Some(Map("note" -> Unavailable))))
    }
  }

  property("repeated events never change the result") {
    val change = Gen.zip(
      Gen.oneOf("a", "b", "c"),
      Gen.option(Gen.choose(0, 9).map(n => Map("value" -> n.toString))),
      Gen.choose(0, 20)
    )
    forAll(Gen.listOf(change)) { changes =>
      val events = changes.zipWithIndex.map { case ((key, row, _), lsn) =>
        ChangeEvent(key, lsn, row)
      }
      val copy = new TableCopy()
      var expected = Map.empty[String, Option[Row]]
      for (event, index) <- events.zipWithIndex do
        expected = expected.updated(event.key, event.after)
        copy(event)
        val restart = changes(index)._3 % (index + 1)
        for repeated <- events.slice(restart, index + 1) do
          copy(repeated)
          for (key, row) <- expected do assertEquals(copy.get(key), row)
    }
  }

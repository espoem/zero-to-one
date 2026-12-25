package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import TableLogEntry.{Change, High, Low}

class ChunkWindowSuite extends ScalaCheckSuite:
  test("a row that changes while its chunk is read is sent only once") {
    val window = new ChunkWindow()
    window.read(Low)
    window.load(Map("o-1" -> "open", "o-2" -> "open", "o-3" -> "open"))
    assertEquals(
      window.read(Change("o-1", Some("paid"))),
      Vector(RowEvent("o-1", Some("paid"), fromSnapshot = false))
    )
    window.read(Change("o-3", None))
    assertEquals(
      window.read(High),
      Vector(RowEvent("o-2", Some("open"), fromSnapshot = true))
    )
  }

  test("a high watermark needs a chunk") {
    interceptMessage[IllegalStateException]("high watermark without a chunk") {
      new ChunkWindow().read(High)
    }
  }

  test("a refused high watermark keeps what the window has seen") {
    val window = new ChunkWindow()
    window.read(Low)
    window.read(Change("o-1", Some("paid")))
    intercept[IllegalStateException](window.read(High))
    window.load(Map("o-1" -> "open", "o-2" -> "open"))
    assertEquals(
      window.read(High),
      Vector(RowEvent("o-2", Some("open"), fromSnapshot = true))
    )
  }

  private val key = Gen.oneOf("a", "b", "c")
  private val value = Gen.choose(0, 9).map(_.toString)
  private val changes =
    Gen.listOf(Gen.zip(key, Gen.option(value)).map(new Change(_, _)))

  private def applied(
      table: Map[String, String],
      key: String,
      row: Option[String]
  ): Map[String, String] = row.fold(table - key)(table.updated(key, _))

  property("the copy equals the table at every position after the snapshot") {
    val start = Gen.mapOf(Gen.zip(key, value))
    forAll(start, changes, changes, changes, changes) {
      (start, before, beforeSelect, afterSelect, later) =>
        val window = new ChunkWindow()
        window.load(
          (before ++ beforeSelect)
            .foldLeft(start)((table, c) => applied(table, c.key, c.row))
        )
        val log =
          (before :+ Low) ++ beforeSelect ++ afterSelect ++ (High :: later)
        var table = start
        var copy = Map.empty[String, String]
        var complete = false
        for entry <- log do
          for delivery <- window.read(entry) do
            copy = applied(copy, delivery.key, delivery.row)
          entry match
            case Change(key, row) => table = applied(table, key, row)
            case High             => complete = true
            case Low              => ()
          if complete then assertEquals(copy, table)
          else assert(copy.forall((key, row) => table.get(key).contains(row)))
    }
  }

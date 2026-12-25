package datasys

import datasys.TableFormatCommit.*
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class TableFormatCommitTest extends munit.ScalaCheckSuite:

  /** Lets other writers commit between the read and the swap of the writer under test. */
  private class RacingCatalog(private var rivals: List[FileChange]) extends TableCatalog:
    override def swap(expectedVersion: Int, next: TableVersion): Boolean =
      rivals match
        case rival :: rest =>
          rivals = rest
          val base = load()
          applyChange(base, rival).foreach(super.swap(base.version, _))
        case Nil => ()
      super.swap(expectedVersion, next)

  private def append(files: String*): FileChange = FileChange(files.toVector)

  test("a reader keeps its version while a writer commits") {
    val catalog = new TableCatalog
    commitChange(catalog, append("a"))
    val seen = catalog.load()
    commitChange(catalog, FileChange(Vector("b"), Vector("a")))
    assertEquals(seen.files, Vector("a"))
    assertEquals(catalog.load().files, Vector("b"))
  }

  test("a rewrite of a file that another writer replaced is a conflict") {
    val catalog = RacingCatalog(List(append("a"), FileChange(Vector("a2"), Vector("a"))))
    assertEquals(commitChange(catalog, append("lost"), 1), CommitResult.GaveUp)
    assertEquals(catalog.load().files, Vector("a"))
    assertEquals(
      commitChange(catalog, FileChange(Vector("compact"), Vector("a"))),
      CommitResult.Conflict
    )
    assertEquals(catalog.load().files, Vector("a2"))
  }

  property("every acknowledged append stays in the table, whatever the rivals do") {
    forAll(Gen.choose(0, 6), Gen.choose(1, 8)) { (rivals, attempts) =>
      val catalog = RacingCatalog(List.tabulate(rivals)(index => append(s"rival-$index")))
      val result = commitChange(catalog, append("mine"), attempts)
      val table = catalog.load()
      assertEquals(result == CommitResult.Committed, attempts > rivals)
      assertEquals(table.files.contains("mine"), result == CommitResult.Committed)
      assertEquals(table.files.distinct.size, table.version)
    }
  }

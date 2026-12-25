package datasys

import scala.annotation.tailrec

final case class TableVersion(version: Int = 0, files: Vector[String] = Vector.empty)

final case class FileChange(add: Vector[String], remove: Vector[String] = Vector.empty)

enum CommitResult:
  case Committed, Conflict, GaveUp

/** Holds the pointer to the current version of one table. The swap is the only atomic step. */
class TableCatalog:
  private var current = TableVersion()

  def load(): TableVersion = current

  def swap(expectedVersion: Int, next: TableVersion): Boolean =
    val isCurrent = current.version == expectedVersion
    if isCurrent then current = next
    isCurrent

object TableFormatCommit:

  /** The next version, or None if a file that the change replaces is no longer in the table. */
  def applyChange(base: TableVersion, change: FileChange): Option[TableVersion] =
    Option.when(change.remove.forall(base.files.contains)) {
      TableVersion(base.version + 1, base.files.filterNot(change.remove.contains) ++ change.add)
    }

  /** Repeats the change on the newest version, at most `attempts` times. */
  @tailrec
  def commitChange(catalog: TableCatalog, change: FileChange, attempts: Int = 4): CommitResult =
    if attempts == 0 then CommitResult.GaveUp
    else
      val base = catalog.load()
      applyChange(base, change) match
        case None                                           => CommitResult.Conflict
        case Some(next) if catalog.swap(base.version, next) => CommitResult.Committed
        case Some(_) => commitChange(catalog, change, attempts - 1)

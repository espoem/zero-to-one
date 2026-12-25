package mongotrack

final class WriteConflict(key: String)
    extends Exception(s"$key was changed by another transaction")

/** Keeps several versions of each value, so that readers and writers do not
  * wait for each other.
  */
final class SnapshotStore:
  private final case class Version(value: Int, time: Int)
  private final case class Transaction(start: Int, writes: Map[String, Int])

  private var time = 0
  private var versions =
    Map.empty[String, Vector[Version]].withDefaultValue(Vector.empty)
  private var open = Map.empty[String, Transaction]

  /** The value for a reader outside of all transactions. */
  def committed(key: String): Option[Int] =
    versions(key).lastOption.map(_.value)

  def begin(name: String): Unit = open =
    open.updated(name, Transaction(time, Map.empty))

  def isOpen(name: String): Boolean = open.contains(name)

  /** Reads the own write, or the newest version from before the start. */
  def read(name: String, key: String): Option[Int] =
    val Transaction(start, writes) = open(name)
    writes.get(key).orElse(versions(key).findLast(_.time <= start).map(_.value))

  /** The first writer wins. The second one is aborted at once and must start
    * again.
    */
  def write(name: String, key: String, value: Int): Unit =
    val Transaction(start, writes) = open(name)
    val newer = versions(key).lastOption.exists(_.time > start)
    if newer || open.removed(name).values.exists(_.writes.contains(key)) then
      abort(name)
      throw WriteConflict(key)
    open = open.updated(name, Transaction(start, writes.updated(key, value)))

  def commit(name: String): Unit =
    time += 1
    for (key, value) <- open(name).writes do
      // invariant: the versions of a key are sorted by time, and no time appears twice
      versions = versions.updated(key, versions(key) :+ Version(value, time))
    abort(name)

  /** Forgets the transaction and everything that it wrote. */
  def abort(name: String): Unit = open = open.removed(name)

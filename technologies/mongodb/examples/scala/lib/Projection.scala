package mongotrack

/** The new value of a key, or None after a delete. */
final case class LogChange(key: String, value: Option[Int])

/** Keeps a copy of a collection up to date by following its changes. The
  * process can crash at any time.
  */
final class Projection:
  // These two are stored in a database and survive a crash.
  private var copy = Map.empty[String, Int]
  private var token = Option.empty[Int]
  // These are only in memory.
  private var position = 0
  private var applied = 0
  private var pending = Option.empty[LogChange]

  def documents: Map[String, Int] = copy

  /** True if all changes of the log are in the copy. */
  def isCurrent(log: Seq[LogChange]): Boolean = applied == log.size

  /** False until a first copy was finished and saved. A crash before this
    * means: begin again.
    */
  def hasToken: Boolean = token.isDefined

  /** Notes the end of the log before the documents are read. Only `save` stores
    * it.
    */
  def begin(end: Int): Unit =
    position = end
    applied = end
    pending = None

  /** Stores the documents that were read after `begin`. */
  def load(documents: Map[String, Int]): Unit = copy = documents

  def receive(log: Seq[LogChange]): Unit =
    if pending.isEmpty && position < log.size then
      pending = Some(log(position))
      position += 1

  /** Sets the new value. The same change can be applied again without harm. */
  def apply(): Unit =
    pending.foreach { change =>
      copy = copy.updatedWith(change.key)(_ => change.value)
      applied = position
    }
    pending = None

  /** Remembers how far the copy is. Only changes that are already in the copy
    * count.
    */
  def save(): Unit =
    // invariant: every change before the token is in the copy
    token = Some(applied)

  /** The process starts again from the stored token. */
  def crash(): Unit = begin(token.getOrElse(0))

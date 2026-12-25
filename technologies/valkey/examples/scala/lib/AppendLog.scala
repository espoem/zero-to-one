package valkeytrack

/** Counters that survive a crash: a base file, and files with the changes after
  * it.
  */
final class AppendLog:
  private type Counters = Map[String, Int]
  private type Change = (String, Int)

  private var memory: Counters = Map.empty
  private var base: Counters = Map.empty
  private var files = Vector(Vector.empty[Change])

  /** Changes that the operating system has, but not yet the disk. */
  private var unsynced = Vector.empty[Change]
  private var nextBase = Option.empty[Counters]

  def get(key: String): Int = memory.getOrElse(key, 0)

  def add(key: String, amount: Int): Unit =
    memory = applied(memory, key -> amount)
    unsynced :+= key -> amount

  def sync(): Unit =
    files = files.init :+ (files.last ++ unsynced)
    unsynced = Vector.empty

  /** From now on changes go to a new file, and a new base is written in the
    * background.
    */
  def startRewrite(): Unit =
    sync()
    files :+= Vector.empty
    nextBase = Some(memory)

  /** Replaces the old base and the old files in one step. */
  def finishRewrite(): Unit = nextBase.foreach: written =>
    base = written
    files = files.takeRight(1)
    nextBase = None

  /** The power fails. The server starts again with what the disk has. */
  def crash(): Unit =
    memory = files.flatten.foldLeft(base)(applied)
    unsynced = Vector.empty
    nextBase = None

  def entries: Int = files.map(_.length).sum

  private def applied(counters: Counters, change: Change): Counters =
    val (key, amount) = change
    counters.updated(key, counters.getOrElse(key, 0) + amount)

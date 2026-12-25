package mongotrack

/** One entry of the oplog. It sets a value, so it can be applied again without
  * harm.
  */
final case class OplogEntry(time: Int, key: String, value: Option[Int])

/** A copy, and the oplog positions when it began and ended. */
final case class Backup(documents: Map[String, Int], started: Int, ended: Int):

  /** The state at a chosen time, or None if this backup is too new for it. */
  def restore(log: Seq[OplogEntry], until: Int): Option[Map[String, Int]] =
    Option.when(until >= ended):
      log
        .filter(entry => entry.time > started && entry.time <= until)
        .foldLeft(documents)((state, entry) =>
          state.updatedWith(entry.key)(_ => entry.value)
        )

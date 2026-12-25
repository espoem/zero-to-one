package fastapitrack

import scala.annotation.tailrec

object OptimisticSave:

  /** A stored value and the number of times it has changed. */
  final case class Row[T](version: Int, value: T)

  /** Returns the new row, or `None` if somebody has changed the row since
    * `seen` was read.
    */
  def save[T](stored: Row[T], seen: Row[T], value: T): Option[Row[T]] =
    Option.when(stored.version == seen.version)(Row(stored.version + 1, value))

  /** `write` compares and stores in one step, as `UPDATE … WHERE version = …`
    * does.
    */
  trait Store[T]:
    def read(): Row[T]
    def write(seen: Row[T], value: T): Option[Row[T]]

  /** Applies a change to the newest value. After a conflict it reads again and
    * repeats.
    */
  @tailrec
  def change[T](store: Store[T], attempts: Int)(apply: T => T): Option[Row[T]] =
    if attempts == 0 then None
    else
      val seen = store.read()
      store.write(seen, apply(seen.value)) match
        case None   => change(store, attempts - 1)(apply)
        case result => result

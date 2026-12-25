package valkeytrack

import scala.collection.mutable

enum Command:
  case Set(key: String, value: String)
  case IncrBy(key: String, amount: Int)

enum Condition:
  case IfEq(key: String, value: String)
  case IfNe(key: String, value: String)
  case Nx(key: String)
  case Xx(key: String)

/** One reply for each command: an error or a value. A failed command does not
  * undo or stop the others.
  */
type CommandReply = Either[String, String]

/** A server that remembers for each key how often it was changed. */
final class TransactionStore:
  private val values = mutable.HashMap.empty[String, String]
  private val changes = mutable.HashMap.empty[String, Int]

  def get(key: String): Option[String] = values.get(key)
  def changesOf(key: String): Int = changes.getOrElse(key, 0)

  def run(command: Command): CommandReply = command match
    case Command.Set(key, value) =>
      write(key, value)
      Right("OK")
    case Command.IncrBy(key, amount) =>
      values.getOrElse(key, "0").toIntOption match
        case None          => Left("ERR value is not an integer")
        case Some(present) =>
          val next = (present + amount).toString
          write(key, next)
          Right(next)

  private def write(key: String, value: String): Unit =
    values(key) = value
    changes(key) = changesOf(key) + 1

/** What one connection remembers between WATCH and EXEC. */
final class Transaction(store: TransactionStore):
  private val watched = mutable.HashMap.empty[String, Int]

  /** The first WATCH of a key counts. */
  def watch(key: String): Unit =
    watched.getOrElseUpdate(key, store.changesOf(key))

  /** Returns None and does nothing if a watched key was changed or a condition
    * does not hold.
    */
  def exec(
      commands: Seq[Command],
      conditions: Condition*
  ): Option[Seq[CommandReply]] =
    val unchanged = watched.forall((key, seen) => store.changesOf(key) == seen)
    watched.clear()
    Option.when(unchanged && conditions.forall(holds)):
      commands.map(store.run)

  private def holds(condition: Condition): Boolean = condition match
    case Condition.IfEq(key, value) => store.get(key).contains(value)
    case Condition.IfNe(key, value) => !store.get(key).contains(value)
    case Condition.Nx(key)          => store.get(key).isEmpty
    case Condition.Xx(key)          => store.get(key).isDefined

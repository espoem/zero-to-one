package mongotrack

import scala.collection.mutable

/** Runs each numbered write of a session once, however often it arrives. */
final class WriteServer:
  private case class LastWrite(number: Int, result: Long)
  private var value = 0L
  private val lastWrites = mutable.Map.empty[String, LastWrite]

  def counter: Long = value

  def increment(session: String, number: Int, amount: Long): Long =
    lastWrites.get(session) match
      case Some(last) if number < last.number =>
        throw IllegalStateException("TransactionTooOld")
      case Some(last) if number == last.number => last.result
      case _                                   =>
        value += amount
        // invariant: the counter and the record of the write change together
        lastWrites(session) = LastWrite(number, value)
        value

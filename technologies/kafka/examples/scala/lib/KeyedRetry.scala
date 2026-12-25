package kafkatrack

import scala.collection.mutable

final case class KeyedEvent(key: String, sequence: Int)

private final class Waiting(
    val events: mutable.ArrayBuffer[KeyedEvent],
    var attempts: Int
)

/** Lets the events of other keys pass while a failed event waits for its next
  * attempt. Later events of the same key wait behind it, so that each key keeps
  * its order.
  */
class KeyedRetry(maxAttempts: Int):
  private val waiting = mutable.Map.empty[String, Waiting]

  /** May this new event be handled now? If not, it waits behind the others of
    * its key.
    */
  def admit(event: KeyedEvent): Boolean =
    waiting.get(event.key) match
      case None        => true
      case Some(entry) =>
        entry.events.append(event)
        false

  /** The first attempt failed for an event that was admitted. */
  def failed(event: KeyedEvent): Unit =
    waiting(event.key) = Waiting(mutable.ArrayBuffer(event), 1)

  /** The event of this key to try next, or `None` if none waits or a person
    * must decide.
    */
  def due(key: String): Option[KeyedEvent] =
    waiting.get(key) match
      case Some(entry) if entry.attempts < maxAttempts =>
        entry.events.headOption
      case _ => None

  /** Reports the result of trying `due(key)`. */
  def retried(key: String, succeeded: Boolean): Unit =
    waiting.get(key) match
      case Some(entry) if entry.attempts < maxAttempts =>
        if succeeded then removeFirst(key)
        else entry.attempts += 1
      case _ => ()

  /** A person repaired the cause: the first event may be tried again. */
  def resume(key: String): Unit =
    waiting.get(key).foreach(_.attempts = 0)

  /** A person gives up the first event. Returns it for the dead-letter topic.
    */
  def skip(key: String): Option[KeyedEvent] =
    val first = waiting.get(key).flatMap(_.events.headOption)
    removeFirst(key)
    first

  def waitingFor(key: String): Int =
    waiting.get(key).map(_.events.length).getOrElse(0)

  private def removeFirst(key: String): Unit =
    waiting.get(key).foreach { entry =>
      val _ = entry.events.remove(0)
      entry.attempts = 0
      if entry.events.isEmpty then
        val _ = waiting.remove(key)
    }

package valkeytrack

import scala.collection.mutable

/** `attempt` is 1 for the first delivery. A high number points to an entry that
  * nobody can handle.
  */
final case class Delivery(id: Int, value: String, attempt: Int)

object ValkeyStream:
  private final case class Pending(
      consumer: String,
      deliveredAt: Int,
      attempt: Int
  )

  private final class Group:
    /** Entries after this ID have not been delivered to the group. */
    var last = 0
    val pending = mutable.LinkedHashMap.empty[Int, Pending]
    def needs(id: Int): Boolean = id > last || pending.contains(id)

/** A log with consumer groups. Each group handles every entry on its own. */
final class ValkeyStream:
  import ValkeyStream.*

  private val entries = mutable.LinkedHashMap.empty[Int, String]
  private val groups = mutable.HashMap.empty[String, Group]
  private var lastId = 0

  def contains(id: Int): Boolean = entries.contains(id)

  def add(value: String): Int =
    lastId += 1
    entries(lastId) = value
    lastId

  def createGroup(name: String): Unit = groups(name) = Group()

  /** Delivers entries that no consumer of the group has seen, and notes who has
    * them.
    */
  def readNew(
      name: String,
      consumer: String,
      now: Int,
      count: Int
  ): List[Delivery] =
    val group = groups(name)
    val found = entries.keysIterator.filter(_ > group.last).take(count).toList
    found.lastOption.foreach(id => group.last = id)
    found.map(deliver(group, _, Pending(consumer, now, 1)))

  /** Takes over entries that their consumer has held for too long. */
  def claim(
      name: String,
      consumer: String,
      now: Int,
      minIdle: Int,
      count: Int
  ): List[Delivery] =
    val group = groups(name)
    val old = group.pending.toList.filter: (_, pending) =>
      now - pending.deliveredAt >= minIdle
    val (present, trimmed) = old.partition((id, _) => contains(id))
    // A trimmed entry is gone. Nobody can handle it any more.
    trimmed.foreach((id, _) => group.pending.remove(id))
    present
      .take(count)
      .map: (id, pending) =>
        deliver(group, id, Pending(consumer, now, pending.attempt + 1))

  /** Returns false if the entry was not pending, for example after a second
    * confirmation.
    */
  def acknowledge(name: String, id: Int): Boolean =
    groups(name).pending.remove(id).isDefined

  /** Confirms, and deletes the entry as soon as no group needs it. Returns true
    * if deleted.
    */
  def acknowledgeAndDelete(name: String, id: Int): Boolean =
    acknowledge(name, id) && !isNeeded(id) && entries.remove(id).isDefined

  /** Keeps only the newest entries, also if somebody still works on the others.
    */
  def trim(length: Int): Unit =
    entries.keysIterator.toList.dropRight(length).foreach(entries.remove)

  /** True if some group has not seen the entry or has not confirmed it. */
  def isNeeded(id: Int): Boolean = groups.values.exists(_.needs(id))
  def isNeededBy(name: String, id: Int): Boolean = groups(name).needs(id)

  private def deliver(group: Group, id: Int, pending: Pending): Delivery =
    group.pending(id) = pending
    Delivery(id, entries(id), pending.attempt)

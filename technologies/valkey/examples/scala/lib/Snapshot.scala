package valkeytrack

import scala.collection.mutable

/** A store that can write a snapshot of one moment while clients go on writing.
  */
final class SnapshotStore:
  private val values = mutable.LinkedHashMap.empty[String, String]

  /** Keys that existed at the start of the snapshot and are not saved yet. */
  private val waiting = mutable.LinkedHashSet.empty[String]
  private var saved = Map.empty[String, String]

  def get(key: String): Option[String] = values.get(key)

  def set(key: String, value: String): Unit =
    save(key)
    values(key) = value

  def delete(key: String): Unit =
    save(key)
    values.remove(key)

  def startSnapshot(): Unit =
    waiting.clear()
    waiting ++= values.keys
    saved = Map.empty

  /** Saves the next key. The background thread calls this until nothing is
    * left.
    */
  def saveNext(): Boolean =
    waiting.headOption.foreach(save)
    waiting.nonEmpty

  /** The finished snapshot, or None while keys are missing. */
  def snapshot: Option[Map[String, String]] =
    Option.when(waiting.isEmpty)(saved)

  /** Must run before each change, so that the snapshot gets the old value. */
  private def save(key: String): Unit =
    if waiting.remove(key) then saved = saved.updated(key, values(key))

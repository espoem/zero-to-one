package valkeytrack

import scala.annotation.tailrec
import scala.collection.mutable
import scala.collection.mutable.ArrayBuffer

/** The best keys to evict that were seen so far, with the best one last. */
final class EvictionPool(capacity: Int = 16):
  private val entries = ArrayBuffer.empty[(String, Double)]

  /** A higher score means a better key to evict. A full pool drops its worst
    * entry.
    */
  def offer(key: String, score: Double): Unit =
    val found = entries.indexWhere((_, other) => other >= score)
    val index = if found == -1 then entries.length else found
    if entries.length < capacity then entries.insert(index, (key, score))
    else if index > 0 then
      entries.remove(0)
      entries.insert(index - 1, (key, score))

  /** Takes the best key that still exists and drops the others that it meets.
    */
  @tailrec
  def take(exists: String => Boolean): Option[String] =
    if entries.isEmpty then None
    else
      val (key, _) = entries.remove(entries.length - 1)
      if exists(key) then Some(key) else take(exists)

enum Policy:
  case Lru, Lfu

object SampledCache:
  val newKeyFrequency = 5

  /** Counts one access. The higher the counter, the less likely it grows. It
    * ends at 255.
    */
  def touchFrequency(
      counter: Int,
      random: () => Double,
      logFactor: Int = 10
  ): Int =
    val aboveStart = math.max(0, counter - newKeyFrequency)
    if counter < 255 && random() < 1.0 / (aboveStart * logFactor + 1) then
      counter + 1
    else counter

  /** Takes one off for each full decay period without access. */
  def decayFrequency(counter: Int, minutes: Double, decayTime: Int = 1): Int =
    if decayTime == 0 then counter
    else math.max(0, counter - (minutes / decayTime).toInt)

  /** `lastAccess` is in seconds. */
  private final class Entry[V](
      var value: V,
      var lastAccess: Double,
      var frequency: Int,
      var position: Int
  )

/** A cache that evicts like the server: from a few random keys and a pool of
  * earlier ones.
  */
final class SampledCache[V](
    capacity: Int,
    random: () => Double,
    now: () => Double,
    policy: Policy = Policy.Lru,
    samples: Int = 5
):
  import SampledCache.*

  private val entries = mutable.HashMap.empty[String, Entry[V]]

  /** All keys in no particular order, so that a random one can be read in one
    * step.
    */
  private val keys = ArrayBuffer.empty[String]
  private val pool = EvictionPool()

  def size: Int = keys.length
  def contains(key: String): Boolean = entries.contains(key)

  def get(key: String): Option[V] = entries
    .get(key)
    .map: entry =>
      touch(entry)
      entry.value

  /** Returns the evicted key, if there was one. */
  def set(key: String, value: V): Option[String] = entries.get(key) match
    case Some(entry) =>
      entry.value = value
      touch(entry)
      None
    case None =>
      val evicted = if size == capacity then evict() else None
      entries(key) = Entry(value, now(), newKeyFrequency, keys.length)
      keys += key
      evicted

  def delete(key: String): Boolean = entries.remove(key) match
    case None        => false
    case Some(entry) =>
      val last = keys.remove(keys.length - 1)
      if last != key then
        keys(entry.position) = last
        entries(last).position = entry.position
      true

  private def touch(entry: Entry[V]): Unit =
    entry.frequency = touchFrequency(frequency(entry), random)
    entry.lastAccess = now()

  private def frequency(entry: Entry[V]): Int =
    decayFrequency(entry.frequency, (now() - entry.lastAccess) / 60)

  private def score(entry: Entry[V]): Double = policy match
    case Policy.Lru => now() - entry.lastAccess
    case Policy.Lfu => 255 - frequency(entry)

  // invariant: every key in the pool was in the cache when it was sampled
  @tailrec
  private def evict(): Option[String] =
    if keys.isEmpty then None
    else
      for _ <- 1 to samples do
        val key = keys((random() * size).toInt)
        pool.offer(key, score(entries(key)))
      pool.take(contains) match
        case None   => evict()
        case victim =>
          victim.foreach(delete)
          victim

package datasys

import scala.collection.mutable

final case class CacheEntry[T](value: T, delta: Double, expiryTime: Double)

/** Cache with XFetch probabilistic early-expiration evaluation. */
final class XFetchCache[T]:
  private val store: mutable.LinkedHashMap[String, CacheEntry[T]] = mutable.LinkedHashMap.empty

  var dbQueryCount: Int = 0

  def get(key: String, _now: Double): Option[CacheEntry[T]] = store.get(key)

  def set(key: String, value: T, ttlMs: Double, deltaMs: Double, now: Double): Unit =
    store(key) = CacheEntry(value, deltaMs, now + ttlMs)

  def shouldRecompute(entry: CacheEntry[T], beta: Double, now: Double): Boolean =
    shouldRecompute(entry, beta, now, None)

  def shouldRecompute(
      entry: CacheEntry[T],
      beta: Double,
      now: Double,
      randomVal: Double
  ): Boolean =
    shouldRecompute(entry, beta, now, Some(randomVal))

  def shouldRecompute(
      entry: CacheEntry[T],
      beta: Double,
      now: Double,
      randomVal: Option[Double]
  ): Boolean =
    val ttlRemaining = entry.expiryTime - now
    if ttlRemaining <= 0.0 then true
    else
      val rand = randomVal.getOrElse(math.random())
      val safeRand = math.max(rand, 0.0001)
      val earlyWindow = -beta * entry.delta * math.log(safeRand)
      earlyWindow > ttlRemaining

  def computeValue(key: String): String =
    dbQueryCount += 1
    s"computed_value_for_$key"

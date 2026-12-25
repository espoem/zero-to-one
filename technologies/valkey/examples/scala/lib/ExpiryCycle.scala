package valkeytrack

import scala.annotation.tailrec
import scala.collection.mutable
import scala.collection.mutable.ArrayBuffer

final case class CycleResult(rounds: Int, expired: Int, hitLimit: Boolean)

/** Keys with an expiry time that are removed when somebody reads them or by a
  * cycle.
  */
final class ExpiringKeys:
  /** Slots like in a hash table. A removed key leaves an empty slot. */
  private val slots = ArrayBuffer.empty[Option[(String, Int)]]
  private val position = mutable.HashMap.empty[String, Int]
  private var cursor = 0

  /** Keys in memory, also those that are expired but not removed yet. */
  def stored: Int = position.size

  def set(key: String, expiresAt: Int): Unit = position.get(key) match
    case Some(known) => slots(known) = Some((key, expiresAt))
    case None        =>
      position(key) = slots.length
      slots += Some((key, expiresAt))

  /** Expiry on access: an expired key is never visible, whether it is still
    * stored or not.
    */
  def has(key: String, now: Int): Boolean =
    position.get(key).flatMap(slots(_)) match
      case None                 => false
      case Some((_, expiresAt)) =>
        if now > expiresAt then remove(key)
        now <= expiresAt

  /** Expiry in the background: goes on where the last cycle stopped. A round
    * looks at `keysPerRound` keys. The cycle goes on while a larger share than
    * `acceptableStale` percent was expired. `maxRounds` stands for the time
    * limit of the server.
    */
  def cycle(
      now: Int,
      keysPerRound: Int = 20,
      acceptableStale: Int = 10,
      maxRounds: Int = 16
  ): CycleResult =
    // invariant: expired keys were removed in this cycle, and no key before its time
    @tailrec
    def next(rounds: Int, before: Int): CycleResult =
      val (sampled, found, done) = round(now, keysPerRound)
      val expired = before + found
      if done || found * 100 <= acceptableStale * sampled then
        CycleResult(rounds, expired, hitLimit = false)
      else if rounds == maxRounds then
        CycleResult(rounds, expired, hitLimit = true)
      else next(rounds + 1, expired)
    next(1, 0)

  /** Returns how many keys it saw, how many of them were expired, and whether
    * it reached the end.
    */
  private def round(now: Int, keysPerRound: Int): (Int, Int, Boolean) =
    var sampled = 0
    var found = 0
    var done = slots.isEmpty
    while sampled < keysPerRound && !done do
      slots(cursor).foreach: (key, expiresAt) =>
        sampled += 1
        if now > expiresAt then
          remove(key)
          found += 1
      cursor = (cursor + 1) % slots.length
      done = cursor == 0
    (sampled, found, done)

  private def remove(key: String): Unit =
    position.remove(key).foreach(slots(_) = None)

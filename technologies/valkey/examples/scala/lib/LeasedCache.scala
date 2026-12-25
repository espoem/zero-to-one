package valkeytrack

import scala.collection.mutable

enum Lookup[+V]:
  case Hit(value: V)

  /** The caller has to load the value and store it with this lease. */
  case Load(lease: Int)

  /** Somebody else is loading the value. */
  case Wait

/** A cache in which only the holder of a valid lease may store a value. */
final class LeasedCache[V]:
  import Lookup.*

  /** A lease is stored as `Load`, a value as `Hit`. */
  private val entries = mutable.HashMap.empty[String, Lookup[V]]
  private var lastLease = 0

  def get(key: String): Lookup[V] = entries.get(key) match
    case Some(hit: Hit[V]) => hit
    case Some(_)           => Wait
    case None              =>
      lastLease += 1
      entries(key) = Load(lastLease)
      Load(lastLease)

  /** Reads without taking a lease. */
  def peek(key: String): Option[V] = entries
    .get(key)
    .collect:
      case Hit(value) => value

  /** Returns false if the lease is not valid any more. Then the value may be
    * old.
    */
  def store(key: String, lease: Int, value: V): Boolean =
    val valid = entries.get(key).contains(Load(lease))
    if valid then entries(key) = Hit(value)
    valid

  /** For a change of the data, for a lost lease and for the end of the
    * lifetime.
    */
  def remove(key: String): Unit = entries.remove(key)

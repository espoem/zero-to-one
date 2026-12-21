package datasys

import scala.collection.mutable
import scala.concurrent.{ExecutionContext, Future, Promise}
import scala.util.{Failure, Success}
import scala.util.control.NonFatal

enum WritePolicy:
  case WriteThrough, WriteAround

/** Bounded LRU cache supporting write-through (write-allocate) and write-around
  * (no-write-allocate).
  */
final class BoundedPolicyCache[V](
    val capacity: Int,
    val db: mutable.Map[String, V],
    val policy: WritePolicy
):
  private val entries: mutable.LinkedHashMap[String, V] = mutable.LinkedHashMap.empty

  var dbReads: Int = 0
  var dbWrites: Int = 0
  var cacheHits: Int = 0
  var cacheMisses: Int = 0

  def size: Int = entries.size

  def has(key: String): Boolean = entries.contains(key)

  def peek(key: String): Option[V] = entries.get(key)

  private def touch(key: String, value: V): Unit =
    entries.remove(key)
    entries(key) = value
    if entries.size > capacity then
      entries.headOption.foreach { case (oldest, _) => entries.remove(oldest) }

  def read(key: String): Option[V] =
    entries.get(key) match
      case Some(cached) =>
        cacheHits += 1
        touch(key, cached)
        Some(cached)
      case None =>
        cacheMisses += 1
        dbReads += 1
        db.get(key) match
          case Some(fromDb) =>
            touch(key, fromDb)
            Some(fromDb)
          case None => None

  def write(key: String, value: V): Unit =
    dbWrites += 1
    db(key) = value
    if policy == WritePolicy.WriteThrough then touch(key, value)
    else entries.remove(key)

/** Single-flight request coalescer collapsing concurrent misses on one key into a single load. */
final class SingleFlightCache[V]:
  private val store: mutable.HashMap[String, V] = mutable.HashMap.empty
  private val inflight: mutable.HashMap[String, Future[V]] = mutable.HashMap.empty

  var dbLoads: Int = 0

  def get(key: String, loader: String => Future[V])(using ec: ExecutionContext): Future[V] =
    val resolved: Either[Future[V], Promise[V]] = synchronized {
      store.get(key) match
        case Some(value) => Left(Future.successful(value))
        case None =>
          inflight.get(key) match
            case Some(pending) => Left(pending)
            case None =>
              dbLoads += 1
              val promise = Promise[V]()
              inflight(key) = promise.future
              Right(promise)
    }

    resolved match
      case Left(future) => future
      case Right(promise) =>
        val loaded =
          try loader(key)
          catch case NonFatal(error) => Future.failed(error)

        loaded.onComplete { result =>
          synchronized {
            result match
              case Success(value) => store(key) = value
              case Failure(_)     => ()
            inflight.remove(key)
          }
          promise.complete(result)
        }

        promise.future

/** Exclusive lock manager maintaining a directed wait-for graph (waiter to holder). */
final class WaitForLockManager:
  import WaitForLockManager.*

  private val holders: mutable.LinkedHashMap[String, String] = mutable.LinkedHashMap.empty
  private val waitingFor: mutable.LinkedHashMap[String, mutable.LinkedHashSet[String]] =
    mutable.LinkedHashMap.empty

  def acquire(txn: String, resource: String): Boolean =
    holders.get(resource) match
      case None =>
        holders(resource) = txn
        true
      case Some(owner) if owner == txn =>
        holders(resource) = txn
        true
      case Some(owner) =>
        val edges = waitingFor.getOrElseUpdate(txn, mutable.LinkedHashSet.empty)
        edges += owner
        false

  def abort(txn: String): Unit =
    val heldResources = holders.collect {
      case (resource, owner) if owner == txn => resource
    }.toVector
    heldResources.foreach(holders.remove)
    waitingFor.remove(txn)
    waitingFor.values.foreach(edges => edges.remove(txn))

  def detectCycle(): Option[Vector[String]] =
    val state = mutable.HashMap.empty[String, VisitState]
    val stack = mutable.ArrayBuffer.empty[String]

    def dfs(node: String): Option[Vector[String]] =
      state(node) = VisitState.Visiting
      stack += node

      val neighbors = waitingFor.get(node).map(_.toVector).getOrElse(Vector.empty)
      var result: Option[Vector[String]] = None
      var i = 0
      while i < neighbors.length && result.isEmpty do
        val next = neighbors(i)
        state.get(next) match
          case Some(VisitState.Visiting) =>
            val cycleStart = stack.indexOf(next)
            result = Some((stack.slice(cycleStart, stack.length) :+ next).toVector)
          case None =>
            val childCycle = dfs(next)
            if childCycle.isDefined then result = childCycle
          case Some(VisitState.Visited) => ()
        i += 1

      if result.isEmpty then
        stack.remove(stack.length - 1)
        state(node) = VisitState.Visited
      result

    val starts = waitingFor.keys.toVector
    var cycle: Option[Vector[String]] = None
    var i = 0
    while i < starts.length && cycle.isEmpty do
      val start = starts(i)
      if !state.contains(start) then cycle = dfs(start)
      i += 1
    cycle

object WaitForLockManager:
  private enum VisitState:
    case Visiting, Visited

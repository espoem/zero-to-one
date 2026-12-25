package nesttrack

import scala.collection.immutable.ListMap
import scala.concurrent.{ExecutionContext, Future, Promise}

/** Collects the keys that many callers ask for and loads them together.
  * `loadMany` returns a map, so the order of the rows does not matter, and a
  * row may be missing. `schedule` decides when a batch is complete.
  */
final class Loader[K, V](
    loadMany: List[K] => Future[Map[K, V]],
    schedule: (() => Unit) => Unit
)(using ExecutionContext):
  private var batch = ListMap.empty[K, Promise[Option[V]]]

  def load(key: K): Future[Option[V]] = synchronized {
    if batch.isEmpty then schedule(run)
    val caller = batch.getOrElse(key, Promise[Option[V]]())
    batch = batch.updated(key, caller)
    caller.future
  }

  private def run(): Unit =
    val current = synchronized {
      val taken = batch
      batch = ListMap.empty
      taken
    }
    val found = loadMany(current.keys.toList)
    for (key, caller) <- current do caller.completeWith(found.map(_.get(key)))
